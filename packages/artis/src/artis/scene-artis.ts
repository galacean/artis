import type { ElementIdentityStrategy } from '../core/element-registry/element-identity-strategy';
import { syncItemVisibilityToPlayer } from '../core/item/item-visibility';
import { registerEditingCommands } from './wiring/register-commands';
import type { RegisterCommandsContext } from './wiring/register-commands';
import { registerEditingCommandBindings } from '../core/gizmo/bindings';
import type { GizmoCommandBinder } from '../core/gizmo/gizmo-command-binder';
import { isAnimatedImageCandidate } from '../core/asset/load-sprite-texture';
import type { SceneEntry } from '../core/store/scene-editor-store';
import { BaseArtis } from './base-artis';
import { IgnoredInteractionError } from './ignored-interaction-error';
import {
  IOPlugin,
  ArtisItemType,
  BaseState,
  OfficialStateId,
  createStatesByIds,
  PerfPhase,
  SceneEditorStore,
  SceneDataAssembler,
  SceneSwitchCommand,
  JsonSceneSyncService,
} from '../core';
import type {
  ArtisItem,
  ViewportRatios,
  ArtisItemTypeTable,
  SceneEntrySnapshot,
  VariantErrorSnapshot,
  SceneArtisSnapshotExtras,
  ElementsSnapshot,
} from '../core';
import { SceneBuilder } from '../features';
import type { SceneView, SceneSourceInput } from '../features';
import {
  spec,
  Vector2,
  GizmoTool,
  GizmoType,
  MoveGizmoTool,
  CornerRotationGizmo,
  ResizeSelectionGizmo,
  ViewportOverlayGizmo,
  viewportOverlayConfig,
  createSelectionInteractionGizmo,
} from '../shared';
import type { Gizmo } from '../shared';
import type { ArtisOptions, ArtisRecreationInitializer, SceneSwitchResult } from './types';
import { createMaskScene } from '../features/scene-runtime/scene-mask';
import { normalizeSceneJSON } from '../core/scene-io/protocol/migrations';
import { createResourceError } from '../core/asset/resource-error';
import { SceneOperations } from './operations/scene-operations';
import type { Operations } from './operations/operations';

const READONLY_VIEW_STATE_ID = 'readonly-view';

// Preserve the appearance of the selected area; write restrictions to the scene are enforced by command guards.
class ViewOnlyGizmoTool extends GizmoTool {
  override createGizmos (): Gizmo[] {
    const resize = new ResizeSelectionGizmo(this.owner);

    return [
      new ViewportOverlayGizmo(this.owner),
      new CornerRotationGizmo(this.owner, resize),
      resize,
      createSelectionInteractionGizmo(this.owner),
    ];
  }
}

class ViewOnlyState extends BaseState {
  constructor () {
    super(READONLY_VIEW_STATE_ID, '只读查看', ViewOnlyGizmoTool);
  }
}

const PLAY_STATE_ID = 'play';

class PlayGizmoTool extends GizmoTool {
  override createGizmos (): Gizmo[] {
    return [new ViewportOverlayGizmo(this.owner)];
  }
}

/** Playback tool state; retain only the viewport overlay. */
export class PlayState extends BaseState {
  constructor () {
    super(PLAY_STATE_ID, '播放', PlayGizmoTool);
  }
}

class SceneMoveGizmoTool extends MoveGizmoTool {
  override createGizmos (): Gizmo[] {
    return [
      ...super.createGizmos(),
      new ViewportOverlayGizmo(this.owner),
    ];
  }
}

/** Scene selection tool. Add viewport overlay to the base move tool. */
export class SceneMoveState extends BaseState {
  constructor () {
    super('move', '选择', SceneMoveGizmoTool);
  }
}

export type { SceneSourceInput, SceneView };

/** SceneArtis's Multi-Scene Running Input */
export type SceneArtisRunInput = {
  /** Scene source list, at least one item. */
  sources: SceneSourceInput[];
  /** Initial scene ID is the default ID for the first scene built. */
  activeSceneId?: string;
  /** Mapping of Element IDs to ArtisItemType to eliminate ambiguity in GENERATOR, CARD, and EFFECTS types. */
  typeTable?: ArtisItemTypeTable;
  /** When true, mark the first origin scenario as read-only; default false. */
  showStandardProduct?: boolean;
}

/** Input for rebuilding SceneArtis from editing snapshots. */
export type SceneArtisReproduceInput = {
  /** Scene snapshots from exportSnapshot, containing at least one entry. */
  entries: SceneEntrySnapshot[];
  /** Initial scene ID; defaults to the first snapshot's ID. */
  activeSceneId?: string;
  /** true marks the first origin scene read-only; false or omission retains the snapshot's readonly flag. */
  showStandardProduct?: boolean;
  /** Initial cursor position, in seconds, defaults to 0. */
  sceneTime?: number;
  /** Initial session marker for playback is enabled by default, false. */
  scenePlaying?: boolean;
}

/**
 * Multi-scene editor accepting Effects JSONScene input; extend {@link BaseArtis} for custom variants.
 * @sealed
 */
export class SceneArtis extends BaseArtis<SceneArtisRunInput> {
  /** Read-only reference to the multi-scene editing store. */
  declare readonly store: SceneEditorStore;
  /**
   * JSON + runtime → ArtisItem assembler, centrally managed by the SceneArtis lifecycle.
   */
  private readonly sceneDataAssembler: SceneDataAssembler;
  /**
   * ArtisItem → JSONScene writeback service, centrally managed by commands and scene synchronization.
   */
  private readonly jsonSceneSync: JsonSceneSyncService;

  private readonly sceneBuilder: SceneBuilder;
  private jsonSyncInstalled = false;
  /** Load scenes serially to prevent interleaving asynchronous stages of switch commands and their undo/redo. */
  private switchChain: Promise<void> = Promise.resolve();
  /** Create switch commands serially so each history snapshot reads the scene after the previous request completes. */
  private switchRequestChain: Promise<void> = Promise.resolve();
  /** While a request is unsettled, allow only scene.switch commands. */
  private pendingSwitchRequests = 0;
  /** Capture the snapshot rebuild only after existing switches are completed. New external requests are intercepted by `rebuilding`. */
  private capturingRecreationSwitch = false;
  /** Cache the model's JSON identity; Player generates a new instance ID on every load. */
  private readonly itemDefinitions = new WeakMap<ArtisItem, string>();
  private disposeProgressSync: (() => void) | undefined;
  private disposeResizeSync: (() => void) | undefined;
  private stateBeforePlay: string | undefined;
  /** @internal Sync the actual write of the current command to the original scene before the public event is emitted. */
  get commandPersistence () {
    return {
      target: () => this.store.getMutableEntry(),
      sync: () => {
        if (this.jsonSyncInstalled) { this.syncActiveSceneToJson(); }
      },
    };
  }

  /**
   * Capture the scene, read-only flag, and selection independently with fallbacks, retaining other results if one read fails.
   * @internal
   * @override
   */
  protected override captureErrorSnapshot (): VariantErrorSnapshot {
    let scenes: spec.JSONScene[];
    let sceneEntries: SceneEntrySnapshot[];

    try {
      scenes = this.store.exportAll();
    } catch {
      scenes = [];
    }
    try {
      const entries = this.store.exportEntries();

      sceneEntries = entries.length > 0 ? entries : [];
    } catch {
      sceneEntries = [];
    }
    let standardProduct: boolean | undefined;

    try {
      const firstOrigin = this.store.getMutableEntries().find(s => s.source === 'origin');

      standardProduct = firstOrigin ? firstOrigin.readonly === true : undefined;
    } catch {
      standardProduct = undefined;
    }
    let selectedItems: string[];

    try {
      selectedItems = [...(this.editor2D?.getSelection().selectedIds ?? [])];
    } catch {
      selectedItems = [];
    }
    const widthRatio = this.view.widthRatio;
    const heightRatio = this.view.heightRatio;
    const snapshot: SceneArtisSnapshotExtras = {
      scenes,
      sceneEntries,
      activeSceneId: this.store.activeSceneId,
      selectedItems,
      widthRatio,
      heightRatio,
      sceneTime: this.store.time,
      scenePlaying: this.store.playing,
      standardProduct,
    };

    return { variant: 'SceneArtis', snapshot };
  }

  /**
   * Propagate collection failures directly for the collector to log, rather than misreporting them as empty scenes.
   * @internal
   */
  protected override captureStatsElements (): ElementsSnapshot {
    return {
      sceneId: this.store.activeSceneId,
      items: this.item.getItemSchemas(undefined, false),
      selectedIds: [...(this.editor2D?.getSelection().selectedIds ?? [])],
    };
  }

  /**
   * Assemble scene services, then call run or reproduce to initialize.
   * @param container Mounted and non-empty DOM container
   * @param options Instance configuration; editGotoPlaying defaults to false.
   */
  constructor (container: HTMLElement, options: ArtisOptions = {}) {
    const merged: ArtisOptions = {
      ...options,
      // Remain stopped after editing by default so subsequent edits continue to pass the playback-state guard.
      editGotoPlaying: options.editGotoPlaying ?? false,
    };

    super(container, merged);

    this.gizmoManager.configs.set(viewportOverlayConfig, { outerMaskEnabled: false });

    this.view.keepViewRatio = true;
    this.sceneDataAssembler = new SceneDataAssembler({
      readCustomItem: item => this.item.readCustomItem(item),
      interactionService: this.interaction,
      renderer: this.renderer,
      frameManager: this.frameManager,
    });
    this.jsonSceneSync = new JsonSceneSyncService({
      serializeCustomItem: item => this.item.serializeCustomItem(item),
      store: this.store,
      renderer: this.renderer,
    });
    this.sceneBuilder = new SceneBuilder({
      resolveScene: src => this.resolveScene(src),
    });

    // Run guards before execute/beginInteraction/updateInteraction; record only records operations already executed.
    this.command.setEditableGuard((commandId, args) => {
      this.assertEditable(commandId, args);
    });
  }

  protected override createStore (): SceneEditorStore {
    return new SceneEditorStore();
  }

  /**
   * Switch freezes other commands during the transition period; allow only system commands during playback and read-only periods.
   * Also allow name-only edits in playing, non-read-only scenes; still reject updates mixing properties.
   * @internal
   */
  protected override assertEditable (commandId: string, args?: unknown): void {
    super.assertEditable(commandId, args);
    if (this.pendingSwitchRequests > 0 && commandId !== 'scene.switch') {
      throw new IgnoredInteractionError(commandId, '', 'scene-switch-pending');
    }
    const readonly = this.store.getMutableEntry()?.readonly === true;

    if (!this.store.playing && !readonly) {
      return;
    }
    if (commandId === 'scene.switch' || commandId === 'state.hand' || commandId === 'media.playback'
      || commandId.startsWith('selection.') || commandId.startsWith('viewport.')) {
      return;
    }
    const commandArgs = args as {
      itemId?: string;
      itemIds?: string[];
      childrenIds?: string[];
      groupId?: string;
      property?: Record<string, unknown>;
    } | undefined;
    const keys = Object.keys(commandArgs?.property ?? {});

    if (!readonly && commandId === 'item.updateProperty' && keys.length === 1 && keys[0] === 'name') {
      return;
    }
    const itemId = commandArgs?.itemId
      ?? commandArgs?.itemIds?.[0]
      ?? commandArgs?.childrenIds?.[0]
      ?? commandArgs?.groupId
      ?? '';

    throw new IgnoredInteractionError(commandId, itemId, readonly ? 'readonly-scene' : 'play-state');
  }

  /** @internal */
  protected override registerCommands (context: RegisterCommandsContext): void {
    super.registerCommands(context);
    registerEditingCommands(context);
    context.commandService.registerCommand('scene.switch', ({ targetIndex }) => {
      // Capture the historical start point only when the actual creation occurs, and do not read it early when enqueueing a switch request.
      const activeIndex = this.store.activeIndex;

      return new SceneSwitchCommand({
        targetIndex,
        previousIndex: activeIndex,
        applySwitchScene: (index: number) => this.applySwitchSceneByIndex(index),
      });
    });
  }

  /** @internal */
  protected override registerGizmoBindings (binder: GizmoCommandBinder): void {
    super.registerGizmoBindings(binder);
    registerEditingCommandBindings(binder);
  }

  protected override get geometryEditingEnabled (): boolean {
    return true;
  }

  /** @internal */
  protected override createStates (): BaseState[] {
    return [...super.createStates(), ...createStatesByIds([
      OfficialStateId.TEXT_EDIT, OfficialStateId.ITEM_CREATE,
    ])];
  }

  /** @internal */
  protected override registerExtraStates (): void {
    this.states.replace(new SceneMoveState());
    this.states.register(new ViewOnlyState());
    this.states.register(new PlayState());
  }

  /** ID of the currently activated scenario; `undefined` if there is no activated scenario. */
  get activeSceneId (): string | undefined {
    return this.store.activeSceneId;
  }

  /** Current playback or cursor position, in seconds. */
  get time (): number {
    return this.store.time;
  }

  /** Is the current session in a playing state. */
  get playing (): boolean {
    return this.store.playing;
  }

  /** Isolation copy for the current scenario, modifications to it will not be written back; it is `undefined` when there is no active scenario. */
  get activeScene (): SceneEntry | undefined {
    return this.store.activeScene;
  }

  /**
   * Initialize from scene sources; share the instance's single initialization opportunity with reproduce.
   * @param input Must be provided, and `sources` must contain at least one item.
   */
  override async run (input?: SceneArtisRunInput): Promise<void> {
    if (input?.sources == null || input.sources.length === 0) {
      throw new Error('[SceneArtis] run() requires at least one source');
    }
    const generation = this.beginRun('run');

    this.runInputSnapshot = input;
    try {
      await this.waitForPluginSetup();
      this.assertRunActive(generation);
      const sizeAdaptEnabled = this.preferences.sizeAdapt.enabled;
      const entries = await this.sceneBuilder.build(input.sources, sizeAdaptEnabled);

      this.assertRunActive(generation);
      this.hydrateScenes(entries, input.showStandardProduct);

      const activeId = input.activeSceneId ?? entries[0]?.id;

      if (!activeId) {
        throw new Error('[SceneArtis] no scene to activate');
      }
      await this.bootstrapActiveScene(activeId, input.typeTable, 0, false);
      this.assertRunActive(generation);
    } finally {
      this.endRun();
    }
  }

  private hydrateScenes (entries: SceneEntry[], showStandardProduct?: boolean): void {
    // Release the resource of the element first, then clear the entries it belongs to. Entries that used to belong to the element can still access the original data during the cleanup period.
    this.item.releaseCustomItems();
    this.store.clearScenes();
    if (showStandardProduct ?? false) {
      const firstOrigin = entries.find(e => e.source === 'origin');

      if (firstOrigin) {
        firstOrigin.readonly = true;
      }
    }
    this.perfFacade?.monitor?.mark('scene-build');
    for (const entry of entries) {
      this.store.addScene(entry);
    }
    this.perfFacade?.monitor?.measure('scene-build', PerfPhase.SCENE_BUILD, { sceneCount: entries.length });
  }

  /** Run and reproduce use the initial sequence of events when assembled; the target scenario must be already written to the repository. */
  private async bootstrapActiveScene (
    activeId: string,
    typeTable: ArtisItemTypeTable | undefined,
    time: number,
    playing: boolean,
  ): Promise<void> {
    this.store.setActiveScene(activeId);
    const activeEntry = this.store.getMutableEntry();

    if (!activeEntry) {
      throw new Error('[SceneArtis] no scene to activate');
    }
    this.installResizeSync();
    this.perfFacade?.monitor?.mark('scene-render');
    this.perfFacade?.monitor?.measure('scene-render', PerfPhase.SCENE_RENDER);

    this.item.clearElementRegistry();
    this.perfFacade?.monitor?.mark('gizmo-prepare');
    this.prepareGizmo();
    this.perfFacade?.monitor?.measure('gizmo-prepare', PerfPhase.GIZMO_PREPARE);

    // Write the session state first to allow the service during loading to read the target cursor and play marker.
    this.store.time = time;
    this.store.playing = playing;

    this.perfFacade?.monitor?.mark('scene-render');
    await this.loadSceneEntry(activeEntry, typeTable, time);
    this.perfFacade?.monitor?.measure('scene-render', PerfPhase.SCENE_RENDER);

    this.installJsonSync();
    this.installProgressSync();
    this.onReady();
  }

  /**
   * Initialize from editing snapshots; share the instance's single initialization opportunity with run.
   * @param input Scene snapshot and session state, entries must contain at least one item.
   */
  async reproduce (input: SceneArtisReproduceInput): Promise<void> {
    if (!input?.entries?.length) {
      throw new Error('[SceneArtis] reproduce() requires at least one scene entry');
    }
    const generation = this.beginRun('reproduce');

    try {
      await this.waitForPluginSetup();
      this.assertRunActive(generation);
      // Normalize only editable scenes and retain the original backup; reassemble runtime items after Player loads.
      const entries: SceneEntry[] = input.entries.map(snap => ({
        id: snap.id,
        scene: normalizeSceneJSON(snap.scene),
        originScene: snap.originScene,
        ruler: snap.ruler,
        items: [],
        adapt: snap.adapt,
        source: snap.source,
        contentSize: snap.contentSize,
        readonly: snap.readonly,
      }));

      this.hydrateScenes(entries, input.showStandardProduct);

      const activeId = input.activeSceneId ?? input.entries[0].id;

      await this.bootstrapActiveScene(activeId, undefined, input.sceneTime ?? 0, input.scenePlaying ?? false);
      this.assertRunActive(generation);
    } finally {
      this.endRun();
    }
  }

  /**
   * Switch scenes serially and record history; block other commands while waiting.
   * @param sceneId Target Scenario ID; Skip switch activation when the queue is already active.
   * @returns Check if `ok` is true; return a failure result for rejection, invalid scenario, or loading failure.
   */
  async switchScene (sceneId: string): Promise<SceneSwitchResult> {
    if (this.rebuilding) {
      return { ok: false, sceneId, reason: 'rejected' };
    }
    if (!this.store.getMutableEntry(sceneId)) {
      return { ok: false, sceneId, reason: 'not-found' };
    }
    this.pendingSwitchRequests++;
    const request = this.switchRequestChain.then(async () => {
      const targetIndex = this.store.getMutableEntries().findIndex(s => s.id === sceneId);

      if (targetIndex < 0 || targetIndex === this.store.activeIndex) {
        return;
      }
      const command = this.command.execute('scene.switch', { targetIndex });

      await command.completion;
    });

    // Queue absorbs failure at the tail to continue subsequent requests. The original Promise still returns the failure reason for this invocation.
    this.switchRequestChain = request.catch(() => undefined);
    try {
      await request;

      return { ok: true, sceneId };
    } catch (error) {
      return { ok: false, sceneId, reason: 'loading-failed', error };
    } finally {
      this.pendingSwitchRequests--;
    }
  }

  /**
   * Equal-ratio adapt the complete scene to the container; if any size is neither positive nor finite, retain the original ratio.
   * @param previewSize Scene preview size [width, height], units in pixels.
   * @param clipMode Decide whether to set the viewport ratio based on the width axis or the height axis.
   */
  refreshContentScale (previewSize: spec.vec2, clipMode: spec.CameraClipMode): void {
    const [previewWidth, previewHeight] = previewSize;

    const { x: containerWidth, y: containerHeight } = this.view.size;

    // Hidden containers may temporarily have no dimensions; never let Infinity/NaN enter the viewport scale.
    if (!Number.isFinite(previewWidth) || !Number.isFinite(previewHeight) || previewWidth <= 0 || previewHeight <= 0 ||
        !Number.isFinite(containerWidth) || !Number.isFinite(containerHeight) || containerWidth <= 0 || containerHeight <= 0) {
      return;
    }

    // Prioritize filling the height, and when the width exceeds the limit, adapt based on the width to ensure the entire scene is visible.
    let height = containerHeight;
    let width = height / previewHeight * previewWidth;

    if (width > containerWidth) {
      height = containerWidth / width * containerHeight;
      width = containerWidth;
    }

    const ratios: ViewportRatios = { pixelRatio: width / previewWidth };

    if (clipMode === spec.CameraClipMode.portrait) {
      ratios.widthRatio = width / containerWidth;
    } else {
      ratios.heightRatio = height / containerHeight;
    }

    this.view.setRatios(ratios);
  }

  private applySwitchSceneByIndex (targetIndex: number): Promise<void> {
    this.pendingSwitchRequests++;
    const task = this.switchChain.then(async () => {
      await this.waitForPendingWrites();
      if (this.disposed) {
        throw new Error('[SceneArtis] Scene switch was canceled by dispose.');
      }
      await this.doApplySwitch(targetIndex);
    }).finally(() => {
      this.pendingSwitchRequests--;
    });

    this.switchChain = task.catch(() => undefined);

    return task;
  }

  /** Successfully submit the activity scene upon successful loading; in case of failure, attempt to restore the viewport, tool state, selection, and original scene. */
  private async doApplySwitch (targetIndex: number): Promise<void> {
    const previousIndex = this.store.activeIndex;
    const previousEntry = this.store.getMutableEntry();
    const targetEntry = this.store.getMutableEntries()[targetIndex] as SceneEntry | undefined;

    if (!previousEntry || !targetEntry || previousIndex === targetIndex) {
      return;
    }
    const previousSelection = this.selection.getSelectedIds();
    const previousViewport = this.view.state;
    const previousTime = this.store.time;
    const previousPlaying = this.store.playing;
    const previousStateId = String(this.states.activeState.id);
    const previousStateBeforePlay = this.stateBeforePlay;
    const previousRuntimeScene = this.renderer.playerAdapter.currentScene;

    // Data editing has been assigned to the entry; do not submit activeIndex until loading is complete. External querying of the old scenario is still possible.
    this.selection.clearSelectedItems();
    this.view.reset();
    try {
      await this.loadSceneEntry(targetEntry);
      if (this.disposed) {
        throw new Error('[SceneArtis] Scene switch was canceled by dispose.');
      }
      this.store.setActiveIndex(targetIndex);
      this.store.playing = false;
      this.stateBeforePlay = undefined;
    } catch (error) {
      if (this.disposed) {
        throw error;
      }
      const rollbackErrors: unknown[] = [];
      // Each recovery step executes independently to avoid a failed rollback preventing the recovery of other states.
      const restore = async (action: () => void | Promise<void>): Promise<void> => {
        try {
          await action();
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      };

      if (this.renderer.playerAdapter.currentScene !== previousRuntimeScene) {
        await restore(() => this.loadSceneEntry(previousEntry, undefined, previousTime));
      } else {
        await restore(() => this.item.restoreLoadingFeedback());
      }
      await restore(() => {
        this.states.activate(previousStateId, { sceneId: previousEntry.id, rollback: true });
      });
      await restore(() => {
        this.view.applyViewport(
          previousViewport.zoom,
          new Vector2(...previousViewport.translation),
          undefined,
          'view',
        );
      });
      await restore(() => {
        this.renderer.goto(previousTime, previousPlaying);
      });
      this.store.time = previousTime;
      this.store.playing = previousPlaying;
      this.stateBeforePlay = previousStateBeforePlay;
      await restore(() => {
        this.selection.setSelectedItems(previousSelection);
      });

      if (rollbackErrors.length > 0) {
        throw new AggregateError(
          [error, ...rollbackErrors],
          '[SceneArtis] Scene switch failed and rollback was incomplete.',
          { cause: error },
        );
      }
      throw error;
    }
  }

  /** Filter the interaction ignore list; return the list of repositories directly without filtering if it is not filtered. */
  protected override getActiveItems (): ArtisItem[] {
    const items = this.store.items;
    const ignoredNames = this.preferences.page.ignoredInteractionNames;

    return ignoredNames.length === 0 ? items : items.filter(item => !ignoredNames.includes(item.name));
  }

  /** {@inheritDoc BaseArtis.recreate} */
  override recreate (): Promise<SceneArtis> {
    return super.recreate() as Promise<SceneArtis>;
  }

  /**
   * One must wait for the existing switch to complete and write back the edited results before capturing a consistent snapshot rebuild.
   * @internal
   */
  protected override async captureRecreationInitializer (): Promise<ArtisRecreationInitializer> {
    this.capturingRecreationSwitch = true;
    try {
      await this.switchRequestChain;
      await this.switchChain;
      this.syncActiveSceneToJson();
      const input = this.exportSnapshot();

      if (input.entries.length === 0) {
        throw new Error('[SceneArtis] 无场景数据，无法重建');
      }

      return async next => {
        if (!(next instanceof SceneArtis)) {
          throw new Error('[SceneArtis] 重建工厂必须返回 SceneArtis');
        }
        await next.reproduce(input);
        if (input.scenePlaying === true) {
          next.play(input.sceneTime);
        }
      };
    } finally {
      this.capturingRecreationSwitch = false;
    }
  }

  /**
   * Allow already-queued scene switches only during snapshot capture; switchScene rejects new requests.
   * @internal
   */
  protected override isRecreationSystemCommand (commandId: string): boolean {
    return this.capturingRecreationSwitch && commandId === 'scene.switch';
  }

  protected override createInstance (container: HTMLElement, options: ArtisOptions): SceneArtis {
    return new SceneArtis(container, options);
  }

  /**
   * New elements use the `Player` instance ID; the scene is reloaded and the cached model must be re-bound to the new runtime object.
   * @internal
   */
  protected override createIdentityStrategy (): ElementIdentityStrategy {
    const strategy = super.createIdentityStrategy();

    strategy.resolveItemId = (_schemaId, item) => item.getInstanceId();

    return strategy;
  }

  /** @internal */
  protected override createOperations (): Operations {
    return new SceneOperations(this);
  }

  /**
   * Begin playback and enter the playback tool state. Subsequent commands are constrained by the playback state editor guard.
   * @param time Start time, in seconds; omit it with the current cursor.
   */
  play (time?: number): void {
    const t = time ?? this.store.time;

    this.store.time = t;
    this.store.playing = true;
    this.stateBeforePlay = this.states.activeState.id;
    this.states.activate(PLAY_STATE_ID, { time: t });
    this.reapplyPreferenceViewport();
    this.renderer.goto(t, true);
  }

  /**
   * Stop playback and revert to the previous tool state. If there are no valid records, revert to move. Read-only scenarios are still subject to the edit guard restrictions.
   * @param time The time to pause after stopping, in seconds; use the current cursor if omitted.
   */
  stop (time?: number): void {
    const t = time ?? this.store.time;

    this.store.time = t;
    this.store.playing = false;
    const restore = this.stateBeforePlay != null && this.stateBeforePlay !== '' && this.stateBeforePlay !== PLAY_STATE_ID
      ? this.stateBeforePlay
      : 'move';

    this.states.activate(restore, { time: t });
    this.stateBeforePlay = undefined;
    this.reapplyPreferenceViewport();
    this.renderer.goto(t, false);
  }

  /**
   * Jump to the specified time while maintaining the current playback or stop state.
   * @param time Target time, expressed in seconds.
   */
  seek (time: number): void {
    this.store.time = time;
    this.renderer.goto(time, this.store.playing);
  }

  /** Use the current cursor to call `play` or `stop`, and switch to the corresponding tool state. */
  setPlaying (playing: boolean): void {
    if (playing) {
      this.play();
    } else {
      this.stop();
    }
  }

  /** Set security area visibility. */
  setSafeAreaEnabled (enabled: boolean): void {
    this.gizmoManager.configs.set(viewportOverlayConfig, { safeAreaEnabled: enabled });
  }

  /** Set whether to run the adaptive size scenario during a build scenario execution; do not re-layout already loaded scenes. */
  setSizeAdaptEnabled (enabled: boolean): void {
    this.preferences.setSizeAdapt({ enabled });
  }

  /** Directly modified Schema via ItemService does not go through command post-processing. Submit and retry the writeback of the previous attempt that failed. */
  override async waitForPendingWrites (): Promise<void> {
    await super.waitForPendingWrites();
    if (this.jsonSyncInstalled && !this.disposed) { this.syncActiveSceneToJson(); }
  }

  /** Wait for the requested scene switch and data submission before exporting. The `exportScene` function only reads submitted data. */
  async exportSceneAsync (): Promise<spec.JSONScene | undefined> {
    await this.switchRequestChain;
    await this.switchChain;
    await this.waitForPendingWrites();

    return this.exportScene();
  }

  /**
   * Export a deep clone of the current scene's playback JSON, excluding session data such as rulers and other editing sessions.
   * @returns Undefined if no activation scenario is activated.
   */
  exportScene (): spec.JSONScene | undefined {
    return this.store.exportEntry();
  }

  /**
   * Export the scene play JSON by ID in a deep clone, excluding session data such as rulers and other editing sessions.
   * @param id Target Scenario ID
   * @returns Return `undefined` when the ID does not exist.
   */
  exportSceneById (id: string): spec.JSONScene | undefined {
    return this.store.exportEntry(id);
  }

  /**
   * Clone the scene play JSON in a deep manner, excluding ruler and other session editing data.
   * @param index Scene Index Starting from 0
   * @returns Return `undefined` if the index has no corresponding scenario.
   */
  exportSceneByIndex (index: number): spec.JSONScene | undefined {
    const entry = this.store.getMutableEntries()[index];

    return entry != null ? this.store.exportEntry(entry.id) : undefined;
  }

  /** Clone all exported play JSONs in the order of the repository, excluding ruler and other session editing data. */
  exportAllScenes (): spec.JSONScene[] {
    return this.store.exportAll();
  }

  /** Export an independent snapshot editor, containing rulers for each scenario, the original scenario, and the replay session. It can be given to a new instance for reproduction. */
  exportSnapshot (): SceneArtisReproduceInput {
    return {
      entries: this.store.exportEntries(),
      activeSceneId: this.store.activeSceneId,
      sceneTime: this.store.time,
      scenePlaying: this.store.playing,
    };
  }

  private async initRendererWithScene (entry: SceneEntry): Promise<void> {
    const maskScene = this.assets.resolveSceneResources(createMaskScene(entry.scene));

    // End the editing transaction when editing in an old scene to avoid holding invalid references to elements in edit mode.
    this.editor2D.resetEditMode();
    // Cancel old tasks before asynchronous scene replacement; late image/resource results must not write back.
    this.item.resetLoadingFeedback();
    await this.renderer.run(maskScene);

    this.refreshContentScale(this.resolvePreviewSize(entry), this.resolveClipMode(entry));
    this.syncSceneLoadViewport();
  }

  /** Subsequent element assembly will recompute the player transformation and must immediately synchronize the viewport, not waiting for the merge refresh in the next frame. */
  private syncSceneLoadViewport (): void {
    this.renderer.applyViewportToPlayer(this.view.state, this.view.size);
    this.interaction.refreshViewport();
    this.interaction.refreshCamera();
    this.interaction.initInteractionPlane();
  }

  /** Assembly target entry; after the method succeeds, the activity index is submitted by the caller when switching scenes. */
  private async loadSceneEntry (
    entry: SceneEntry,
    typeTable?: ArtisItemTypeTable,
    gotoTime: number = this.store.time,
  ): Promise<void> {
    // Loading will recreate the Player instance. A JSON definition ID must be saved first to be used by the cached model to re-bind.
    for (const item of this.store.items) {
      const definitionId: unknown = this.item.findPlayerItemById(item.id)?.definition.id;

      if (typeof definitionId === 'string') { this.itemDefinitions.set(item, definitionId); }
    }
    this.item.releaseCustomItems();
    await this.initRendererWithScene(entry);
    const runtimeItems = this.renderer.player.getCompositions()[0]?.items ?? [];
    const byDefinition = new Map(runtimeItems.map(item => [item.definition.id, item]));

    // Visited scenes retain the edit model and business ID and simply rebind them to the new runtime object.
    if (!entry.items.length) {
      entry.items = this.sceneDataAssembler.assemble(undefined, typeTable, entry.scene.fonts);
    } else {
      entry.items = entry.items.map(item => {
        const definitionId = this.itemDefinitions.get(item);

        if (definitionId === undefined) { return item; }
        const runtime = byDefinition.get(definitionId);

        if (!runtime) { return item; }
        const restored = this.item.readCustomItem(runtime) ?? item;

        restored.id = item.id;
        restored.vfxItemId = runtime.getInstanceId();
        if (restored.type === ArtisItemType.FRAME && runtime.type === spec.ItemType.composition) {
          restored.subCompositionItemId = restored.vfxItemId;
        }
        this.itemDefinitions.set(restored, definitionId);

        return restored;
      });
    }
    this.rebuildRuntimeBindings(entry.items);
    // Temporarily bind editing services to the target entry; the outer transaction still commits the public active index. Always unbind in finally.
    const release = this.store.bindLoadingScene(entry.id);

    try {
      this.item.restoreLoadingFeedback();
      await Promise.all(entry.items.map(async item => {
        syncItemVisibilityToPlayer(item, this.item.findPlayerItemById(item.id));
        if (item.type === ArtisItemType.SPRITE && item.property.image && isAnimatedImageCandidate(item.property.image)) {
          await this.item.loadItemAsset(item.id, item.property.image);
        }
      }));
      this.applyPreferenceViewport(entry);
      this.applyReadonlyState(entry);
      // Business coordinates shall adhere to the Scene JSON and Artis metadata, and shall not be overridden by the Player matrix decomposition results.
      this.renderer.gotoEdit(gotoTime);
      this.jsonSceneSync.captureBaseline(entry.scene, entry.items);
    } finally {
      release();
    }
  }

  private resolvePreviewSize (entry: SceneEntry): [number, number] {
    if (entry.source === 'adapted' && entry.adapt?.viewSize) {
      return entry.adapt.viewSize;
    }
    const previewSize = (entry.scene as spec.JSONScene & { compositions?: { previewSize?: number[] }[] }).compositions?.[0]?.previewSize;

    if (Array.isArray(previewSize) && previewSize.length >= 2) {
      return [previewSize[0], previewSize[1]];
    }

    return entry.contentSize;
  }

  private resolveClipMode (entry: SceneEntry): spec.CameraClipMode {
    const clipMode = (entry.scene as spec.JSONScene & {
      compositions?: { camera?: { clipMode?: spec.CameraClipMode } }[];
    }).compositions?.[0]?.camera?.clipMode;

    return clipMode ?? spec.CameraClipMode.portrait;
  }

  private applyPreferenceViewport (entry: SceneEntry): void {
    const pref = this.gizmoManager.get(GizmoType.VIEWPORT_OVERLAY);

    if (!(pref instanceof ViewportOverlayGizmo)) {
      return;
    }
    const preview = this.resolvePreviewSize(entry);

    pref.viewProperty = {
      size: preview,
      safeArea: entry.adapt?.safeArea ?? [0, 0, 0, 0],
      previewSafeAreas: [],
    };
  }

  /** Viewport switching may rebuild the viewport. In this case, the current scene's size and safe area need to be re-injected. */
  private reapplyPreferenceViewport (): void {
    const entry = this.store.getMutableEntry();

    if (entry) {
      this.applyPreferenceViewport(entry);
    }
  }

  private applyReadonlyState (entry: SceneEntry): void {
    const source = { sceneId: entry.id, readonly: entry.readonly };

    if (entry.readonly === true) {
      this.states.activate(READONLY_VIEW_STATE_ID, source);
    } else if (String(this.states.activeState.id) === READONLY_VIEW_STATE_ID) {
      this.states.activate('move', source);
    }
  }

  private async resolveScene (source: spec.JSONScene | string): Promise<spec.JSONScene> {
    if (typeof source !== 'string') {
      return source;
    }
    const requestUrl = this.resources.resolve(source);
    const response = await fetch(requestUrl, {
      mode: 'cors',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw createResourceError(new Error('[SceneArtis] Failed to fetch scene'), {
        requestUrl,
        resourceUrl: source,
        status: response.status,
        statusText: response.statusText,
      });
    }

    return (await response.json()) as spec.JSONScene;
  }

  private installJsonSync (): void {
    if (this.jsonSyncInstalled) {
      return;
    }
    this.jsonSyncInstalled = true;

    // Plugin for IO is not activated, the service writes back by exporting through structural skeleton degradation.
    const ioPlugin = this.plugins.getActivePlugin(IOPlugin.pluginId) as IOPlugin | undefined;

    this.jsonSceneSync.setIOPlugin(ioPlugin);
  }

  private syncActiveSceneToJson (): void {
    this.jsonSceneSync.syncDirty(this.store.items);
  }

  private installProgressSync (): void {
    if (this.disposeProgressSync) {
      return;
    }
    this.disposeProgressSync = this.renderer.playerAdapter.on('progress', info => {
      this.store.time = info.time;
    });
  }

  private installResizeSync (): void {
    if (this.disposeResizeSync) {
      return;
    }
    this.disposeResizeSync = this.view.on('resize', () => {
      const entry = this.store.getMutableEntry();

      if (!entry) {
        return;
      }
      this.refreshContentScale(this.resolvePreviewSize(entry), this.resolveClipMode(entry));
    });
  }

  /** @internal */
  protected override disposeVariantResources (): void {
    const errors: unknown[] = [];
    // Steps for cleanup are independent of each other; attempt all of them and then report any failures together.
    const run = (action: () => void): void => {
      try {
        action();
      } catch (error) {
        errors.push(error);
      }
    };

    run(() => this.disposeProgressSync?.());
    this.disposeProgressSync = undefined;
    run(() => this.disposeResizeSync?.());
    this.disposeResizeSync = undefined;
    run(() => {
      this.command.setEditableGuard(undefined);
    });
    run(() => this.item.releaseCustomItems());
    run(() => {
      this.store.dispose();
    });
    if (errors.length > 0) {
      throw new AggregateError(errors, '[SceneArtis] variant dispose failed');
    }
  }
}
