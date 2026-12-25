import { computeBuildOrder } from '../core/command/commands/item/item-create-command';
import type { InteractionConfig } from '../core/service/interaction/types';
import type { LoadingTipController } from '../core/gizmo/loading-tip-controller';
import type { ElementIdentityStrategy } from '../core/element-registry/element-identity-strategy';
import { normalizeRulerData } from '../core/types/page';
import {
  ElementRegistry,
  InteractionService,
  OfficialStateId,
  PerfPhase,
  RegistryIdentityStrategy,
  ViewService,
  createCameraProvider,
  createItemTransformProvider,
  createStatesByIds,
  createViewportProvider,
} from '../core';
import type {
  ArtisBackgroundConfig,
  ArtisItem,
  AssetImportService,
  AssetManager,
  BaseArtisEvents,
  BaseState,
  CommandService,
  Disposable,
  ErrorMonitorCallback,
  GizmoRegistry,
  HistoryManager,
  InitArtisData,
  ItemService,
  KeyBindingController,
  PerfMonitorCallback,
  PerfMonitorFacade,
  PluginSystem,
  Renderer,
  StabilityMonitorCallback,
  StabilityMonitorOptions,
  StatsReport,
  ElementsSnapshot,
  StateChangeEvent,
  StateManager,
  BaseStore,
  UserPreferencesManager,
  VariantErrorSnapshot,
} from '../core';
import { applyGizmoConfigs } from '../core/gizmo/internal';
import type { StateGizmoController } from '../core/gizmo/internal';
import type { GizmoCommandBinder } from '../core/gizmo/gizmo-command-binder';
import { registerBuiltinCommandBindings, registerGeometryCommandBindings } from '../core/gizmo/bindings';
import { createGeometryGizmoHost } from '../core/gizmo/state-gizmo-controller';
import type { HTMLCardService, ScreenshotService } from '../features';
import { Vector2, getPlayerItemById, EventEmitter } from '../shared';
import type {
  Player,
  Editor2D,
  GeometryGizmoHost,
  Selection,
  GizmoManager,
  FrameManager,
} from '../shared';
import { getContainerSize } from '../utils';
import { ArtisLifecycleController } from './artis-lifecycle-controller';
import { ArtisMonitoringController } from './artis-monitoring-controller';
import { ArtisPreferencesController } from './artis-preferences-controller';
import { ArtisRecoveryController } from './artis-recovery-controller';
import { applyArtisCanvasLayerOrder } from './canvas-layer-order';
import { createEditorFeatures } from './create-editor-features';
import { createEditorInfrastructure } from './create-editor-infrastructure';
import { createEditorServices, createEditorStateRuntime } from './create-editor-runtime';
import { IgnoredInteractionError } from './ignored-interaction-error';
import { Operations } from './operations/operations';
import { trackEventSubscriptions } from './track-event-subscriptions';
import type {
  ArtisLifecycleState,
  ArtisOptions,
  ArtisOwnedResources,
  ArtisRecreationInitializer,
  ContextRecoveryOptions,
} from './types';
import { setupCommands, setupCoreEventBindings, setupKeyBindings, setupPlugins, setupSelectionBindings } from './wiring/index';
import { registerBaseCommands, registerGeometryCommands } from './wiring/register-commands';
import type { RegisterCommandsContext } from './wiring/register-commands';
import { registerBaseKeyBindings, registerGeometryKeyBindings } from './wiring/setup-keybindings';
import type { KeyBindingWiringContext } from './wiring/setup-keybindings';
import type { ArtisResources } from '../core/asset/resource-resolver';

/**
 * Base class for custom editors. Derived classes must implement `createStore()` and `createInstance()` to reuse `run()` for initialization.
 * @remarks The factory and registration hooks called during the construction phase must not rely on derived class fields.
 */
export abstract class BaseArtis<
  TRunInput = unknown,
  TEvents extends BaseArtisEvents = BaseArtisEvents,
> extends EventEmitter<TEvents> implements Disposable {
  private _ownedResources?: ArtisOwnedResources;
  private _lifecycleState?: ArtisLifecycleState;
  private _recoveryController?: ArtisRecoveryController;
  private _lifecycleController?: ArtisLifecycleController;

  private _preferencesController?: ArtisPreferencesController;

  private _monitoringController?: ArtisMonitoringController;

  /** Viewport service. */
  readonly view: ViewService;
  /** Element Write-Read Service. */
  readonly item: ItemService;
  /** @internal Loading controller */
  readonly loadingTips: LoadingTipController;
  /** Resource import service. @internal */
  readonly assetImport: AssetImportService;
  /** Command execution service. */
  readonly command: CommandService;
  /** Tool status registration, switching, and temporary state stack. */
  readonly states: StateManager;
  /** Gizmo Factory Registry, used by State to combine tools by registration ID. */
  readonly gizmos: GizmoRegistry;
  /** @internal */
  readonly stateGizmos: StateGizmoController;
  /** Undo and Redo History */
  readonly history: HistoryManager;
  /** Instance-level resource parsing capability; the resolver used for custom reading and exporting is the same. */
  readonly resources: ArtisResources;
  /** Instance-level runtime resources, adaptors, and reference management. */
  readonly assets: AssetManager;
  /** Plugin registration and lifecycle management. @internal */
  readonly plugins: PluginSystem;
  /** User Preference Manager. */
  readonly preferences: UserPreferencesManager;
  /** The registration, content update, and communication entry point for HTML cards. */
  readonly htmlCard: HTMLCardService;
  /** Local scenario and PNG screenshot entry point. */
  readonly screenshot: ScreenshotService;

  /** Read-only reference to a shared warehouse; created by `createStore`, content is written/read via the warehouse's own interface. */
  readonly store: BaseStore;
  /** @internal */
  readonly renderer: Renderer;
  /** The two-dimensional viewport of the current editor. */
  readonly editor2D: Editor2D;
  /** Coordinate transformations and interactive computation. */
  readonly interaction: InteractionService;

  /** Instance-mounted DOM container; reused upon recreation. */
  readonly container: HTMLElement;

  /**
   * Construct shallow copies of the options; nested configurations are shared by the caller.
   * @internal
   */
  private readonly optionsSnapshot?: ArtisOptions;
  /** Initial reference to the input parameter; default re-creation uses it, editable variant must capture the current data. */
  protected runInputSnapshot?: TRunInput;
  /** prepareGizmo is reusable for assembly, but events bound to the same Selection can only be bound once. */
  private gizmoPrepared = false;

  private get ownedResources (): ArtisOwnedResources {
    return this._ownedResources ??= {};
  }
  /**
   * Shared monitoring handle is managed by the base class, which is responsible for releasing it.
   * @internal
   */
  protected get perfFacade (): PerfMonitorFacade | undefined {
    return this.ownedResources.perfFacade;
  }
  /** Initialization, restoration, and destruction share the same state to ensure that asynchronous tasks use the same lifecycle generation. */
  private get lifecycleState (): ArtisLifecycleState {
    return this._lifecycleState ??= {
      _disposed: false, runAttempted: false, runInProgress: false, lifecycleGeneration: 0,
      pluginSetupCompletion: Promise.resolve(), rebuilding: false, restoring: false, contextLost: false,
    };
  }
  /** Read the entire instance to rebuild its state, to be used for variant blocking concurrent edits. */
  protected get rebuilding (): boolean {
    return this.lifecycleState.rebuilding;
  }
  private get recoveryController (): ArtisRecoveryController {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Getter ports must read the original host's current service.
    const owner = this;

    return this._recoveryController ??= new ArtisRecoveryController({
      instance: this,
      state: this.lifecycleState,
      emitBase: (event, ...args) => {
        owner.emitBase(event, ...args);
      },
      captureRecreationInitializer: (...args) => owner.captureRecreationInitializer(...args),
      get optionsSnapshot () {
        return owner.optionsSnapshot;
      },
      createInstance: (...args) => owner.createInstance(...args),
    });
  }

  private get lifecycleController (): ArtisLifecycleController {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Getter ports must read the original host's current service.
    const owner = this;

    return this._lifecycleController ??= new ArtisLifecycleController({
      resources: this.ownedResources,
      instance: this,
      state: this.lifecycleState,
      emitBase: (event, ...args) => {
        owner.emitBase(event, ...args);
      },
      disposeVariantResources: (...args) => owner.disposeVariantResources(...args),
    });
  }
  private get preferencesController (): ArtisPreferencesController {
    return this._preferencesController ??= new ArtisPreferencesController(this);
  }
  private get monitoringController (): ArtisMonitoringController {
    return this._monitoringController ??= new ArtisMonitoringController({
      resources: this.ownedResources,
      instance: this,
      captureErrorSnapshot: (...args) => this.captureErrorSnapshot(...args),
      captureStatsElements: () => this.captureStatsElements(),
    });
  }

  /** @internal */
  get frameManager (): FrameManager {
    return this.editor2D.getFrameManager();
  }

  /**
   * Instance Service Assembly; Scene Data Loaded by Run.
   * @param container Mounted and non-empty DOM container
   * @param options Instance configuration, use default values when omitted.
   */
  constructor (container: HTMLElement, options: ArtisOptions = {}) {
    super();
    this.ownedResources.publicEventsOff = trackEventSubscriptions(this);
    this.container = container;

    // Start monitoring first, as it covers the time spent on subsequent service assembly and readiness assessment.
    this.monitoringController.installPerfFacade(options);
    this.ownedResources.perfFacade?.monitor?.mark('init');
    this.ownedResources.perfFacade?.monitor?.mark('ready');

    const infrastructure = createEditorInfrastructure(container, options, this.createStore());

    this.preferences = infrastructure.userPreferences;
    this.store = infrastructure.store;
    this.plugins = infrastructure.pluginSystem;
    this.assets = infrastructure.assetManager;
    this.resources = { resolve: reference => this.assets.resolveResource(reference) };
    this.history = infrastructure.historyManager;
    this.command = infrastructure.commandService;
    this.ownedResources.commandTraceBuffer = infrastructure.commandTraceBuffer;
    this.renderer = infrastructure.renderer;

    const identityStrategy = this.createIdentityStrategy();
    const runtime = createEditorStateRuntime(this.renderer, {
      // Here, the service associated with the item has not been assigned, and should be read from the host at the time the tool is activated.
      createGeometryHost: () => createGeometryGizmoHost({
        editor2D: this.editor2D,
        itemService: this.item,
      }),
      commandService: this.command,
      historyManager: this.history,
      resolveTextItem: id => {
        const item = this.item.getArtisItem(this.item.toElementId(id));

        if (!item || item.isLocked || this.preferences.page.ignoredInteractionNames.includes(item.name)) { return; }

        return this.item.findPlayerItemById(item.id);
      },
      onTransitionError: (error, stateId, phase) => {
        this.ownedResources.errorFacade?.monitor?.report(error, 'interaction', { methodName: `state.${phase}:${stateId}` });
      },
    });

    this.editor2D = runtime.editor2D;
    this.ownedResources.gizmoComposition = runtime.gizmoComposition;
    this.gizmos = runtime.gizmos;
    this.stateGizmos = runtime.stateGizmos;
    this.states = runtime.states;
    this.ownedResources.stateRuntimeOff = runtime.stateRuntimeOff;
    this.initStates(options);
    this.states.reapply();

    applyGizmoConfigs(this.gizmoManager, options.gizmoConfigs);

    const [containerWidth, containerHeight] = getContainerSize(container);

    this.view = this.createViewService(new Vector2(containerWidth, containerHeight), container);

    this.interaction = this.createInteractionService();
    const services = createEditorServices(this, identityStrategy, options, {
      perfMonitor: this.ownedResources.perfFacade?.monitor,
      emitBase: (event, ...args) => {
        this.emitBase(event, ...args);
      },
      captureErrorSnapshot: (error, phase, ctx) => this.ownedResources.errorFacade?.monitor?.captureSnapshot(error, phase, ctx),
    });

    this.item = services.itemService;
    this.loadingTips = services.loadingTips;
    this.assetImport = services.assetImportService;

    const assembled = createEditorFeatures({
      instance: this,
      getActiveItems: (...args) => this.getActiveItems(...args),
      emitBase: (event, ...args) => {
        this.emitBase(event, ...args);
      },
      registerGizmoBindings: binder => this.registerGizmoBindings(binder),
    }, options);

    this.htmlCard = assembled.htmlCard;
    this.screenshot = assembled.screenshot;
    this.ownedResources.gizmoBootstrap = assembled.gizmoBootstrap;

    // Shortcuts must be registered before the Gizmo input listener to handle and intercept key presses in the order they are registered.
    setupCommands(this, context => this.registerCommands(context));
    this.ownedResources.keybinding = setupKeyBindings(this, (controller, context) => this.registerKeyBindings(controller, context));
    this.lifecycleState.pluginSetupCompletion = setupPlugins(this);

    this.ownedResources.coreEventBindingsOff = setupCoreEventBindings(this);
    this.htmlCard.attach();
    applyArtisCanvasLayerOrder({
      gesture: this.renderer.playerAdapter.player.engine.canvas,
      htmlCard: this.htmlCard.layerElement,
    });

    this.ownedResources.gizmoBootstrap.assemble();
    this.ownedResources.perfFacade?.monitor?.measure('init', PerfPhase.INIT);
    this.emitBase('artis.init');
    this.states.activate(options.defaultState ?? 'move');

    this.command.setEditableGuard((commandId, args) => {
      this.assertEditable(commandId, args);
    });
    this.preferencesController.syncIgnoreNamesToSelection();
    // Firstly, complete event binding to avoid missing context notifications upon enabling the recovery policy.
    if (options.contextRecovery) {
      this.enableContextRecovery(options.contextRecovery);
    }

    this.optionsSnapshot = { ...options };
  }

  /** Create item/runtime-object identity mappings during construction; do not depend on derived-class fields. */
  protected createIdentityStrategy (): ElementIdentityStrategy {
    return new RegistryIdentityStrategy(new ElementRegistry({
      resolveVfxItemById: vfxItemId => getPlayerItemById(this.player.getCompositions()[0], vfxItemId),
    }));
  }

  /**
   * Constrain base-class notifications to BaseArtisEvents; derived classes publish their own extended events.
   * @internal
   */
  protected emitBase<K extends keyof BaseArtisEvents> (event: K, ...args: BaseArtisEvents[K]): void {
    (this.emit as unknown as (event: K, ...args: BaseArtisEvents[K]) => void)(event, ...args);
  }

  /** Wait for the command to be executed and the direct schema update to complete, to be used before exporting and rebuilding. */
  async waitForPendingWrites (): Promise<void> {
    await this.item.waitForSchemaPatches();
    await this.command.waitForPendingWrites();
  }

  /** When visiting the operations page for the first time, a new operation facade is created. Subsequent visits reuse the same instance. */
  protected createOperations (): Operations {
    return new Operations(this);
  }

  /** Cross-domain operation entry; whether to record history is decided by the specific operation. */
  get operations (): Operations {
    return this.ownedResources.operations ??= this.createOperations();
  }

  /** Command execution pre-edit guard; must call `super` during override, preserving write restrictions during rebuild. */
  protected assertEditable (commandId: string, _args?: unknown): void {
    if (this.lifecycleState.rebuilding && !this.isRecreationSystemCommand(commandId)) {
      throw new IgnoredInteractionError(commandId, '', 'recreate-pending');
    }
  }

  /**
   * The command to allow internal tasks during the reconstruction period, by default, is denied.
   * @internal
   */
  protected isRecreationSystemCommand (_commandId: string): boolean {
    return false;
  }

  /**
   * Create viewport services during construction; do not depend on derived-class fields.
   * @param containerSize Initial container dimensions, measured in pixels.
   * @param container The DOM container mounted on the canvas.
   */
  protected createViewService (containerSize: Vector2, container: HTMLElement): ViewService {
    return new ViewService(containerSize, {
      container,
      minZoom: this.preferences.page?.minZoom ?? 0.05,
      maxZoom: this.preferences.page?.maxZoom ?? 10,
    });
  }

  /** Assemble interaction services after viewport creation; called during construction, so do not depend on derived-class fields. */
  protected createInteractionService (): InteractionService {
    return new InteractionService(this.createInteractionConfig());
  }

  /** Periodic construction can be achieved by reusing the unmodified Provider through `super.createInteractionConfig()`. */
  protected createInteractionConfig (): InteractionConfig {
    return {
      viewportProvider: createViewportProvider(this.container, this.view),
      cameraProvider: createCameraProvider(this.renderer),
      itemTransformProvider: createItemTransformProvider(this.renderer),
    };
  }

  private initStates (options: ArtisOptions): void {
    for (const state of this.createStates()) {
      this.states.register(state);
    }
    this.registerExtraStates();
    for (const state of options.states ?? []) {
      this.states.register(state);
    }
  }

  /** Create built-in states during construction; each editor must use fresh State objects rather than sharing them across instances. */
  protected createStates (): BaseState[] {
    const ids = [OfficialStateId.MOVE, OfficialStateId.HAND];

    if (this.geometryEditingEnabled) { ids.push(OfficialStateId.SHAPE, OfficialStateId.PEN); }

    return createStatesByIds(ids);
  }

  /** Register variant states during construction after built-in states and before options.states; do not depend on derived-class fields. */
  protected registerExtraStates (): void {
    // Subclasses are registered or replaced as needed to provide additional state.
  }

  /** Provide variant diagnostic snapshots; default does not include variant data. */
  protected captureErrorSnapshot (): VariantErrorSnapshot | undefined {
    return undefined;
  }
  /**
   * Enable error monitoring before running.
   * @param callback Callback containing error information and scenario snapshots.
   */
  enableErrorMonitor (callback: ErrorMonitorCallback): void {
    this.monitoringController.enableErrorMonitor(callback);
  }

  /**
   * Enable stability monitoring.
   * @param callback Health Change Callback
   * @param options FPS state-machine thresholds and diagnostic report callback; onStatsReport enables automatic collection
   */
  enableStabilityMonitor (callback: StabilityMonitorCallback, options?: StabilityMonitorOptions): void {
    this.monitoringController.enableStabilityMonitor(callback, options);
  }

  /**
   * Manually collect FPS and error snapshots, process the returned value by the caller.
   * Do not trigger automatic message callback or upload.
   */
  collectStatsReport (): Promise<StatsReport> {
    return this.monitoringController.collectStatsReport();
  }

  /**
   * Provide a snapshot of shared elements that can be used for both manual and automatic collection.
   * Propagate read failures for the collector to log, rather than reporting them as empty scenes.
   */
  protected captureStatsElements (): ElementsSnapshot {
    return {
      items: this.item.getItemSchemas(undefined, false),
      selectedIds: [...(this.selection?.getSelectedIds() ?? [])],
    };
  }

  /**
   * Enable performance monitoring reporting.
   * @param callback Performance Reporting Callback
   */
  enablePerfMonitor (callback: PerfMonitorCallback): void {
    this.monitoringController.enablePerfMonitor(callback);
  }

  /**
   * Capture the current data, destroy the old instance, create a new instance of the same type, and attempt to restore the viewport and selection.
   * @returns New instance completed; host must replace the reference and rebind the business listener.
   */
  recreate (): Promise<BaseArtis> {
    return this.recoveryController.recreate();
  }

  /**
   * Capture the initialization task for a new instance; default replay the initial run input.
   * Editing variants must save current data here. The old instance is destroyed before the returned task runs, so that task must not read old resources.
   */
  protected async captureRecreationInitializer (): Promise<ArtisRecreationInitializer> {
    const input = this.runInputSnapshot;

    return next => next.run(input);
  }

  /** Required hook creating the current variant's data store; called by the base constructor, so do not depend on derived-class fields. */
  protected abstract createStore (): BaseStore;

  /**
   * Notify the context lost and restored events for the current instance's WebGL context. Calling the function repeatedly will replace the original configuration.
   * @param options The callback for the loss and recovery of the same instance; no new instance will be automatically created.
   */
  enableContextRecovery (options: ContextRecoveryOptions = {}): void {
    this.recoveryController.configureContextRecovery(options);
  }

  /** @internal */
  handleRendererContextLost (): void {
    this.recoveryController.handleRendererContextLost();
  }

  /** @internal */
  handleRendererContextRestored (): void {
    this.recoveryController.handleRendererContextRestored();
  }

  /** @internal */
  handleStateChange (event: StateChangeEvent): void {
    this.onStateChange(event);
  }

  /**
   * To retain state event adapters for specific Artis variants; the base class defaults not to publish.
   * @param _event Status Switch Event
   */
  protected onStateChange (_event: StateChangeEvent): void { /** Empty implementation */ }

  /** Destroying immediately starts as true; asynchronous resource release may not be complete. */
  get disposed (): boolean {
    return this.lifecycleState._disposed;
  }

  /** Check if the WebGL context is in the lost restore period. */
  get isContextLost (): boolean {
    return this.lifecycleState.contextLost;
  }

  /** Construct the period to cover this switch, enabling the appearance, pen state, command, Gizmo binding, and shortcut. */
  protected get geometryEditingEnabled (): boolean {
    return false;
  }

  /** After reloading the player, the existing model is used to reconstruct the mapping between business ID and runtime ID. */
  protected rebuildRuntimeBindings (items: readonly ArtisItem[]): void {
    this.item.clearElementRegistry();
    for (const item of items) { this.item.bindRuntimeItem(item); }
  }

  /** Set up a write-host and read-host host for subsequent pen and sculpt conversations. Pass undefined to restore the default implementation. */
  protected setGeometryGizmoHost (host?: GeometryGizmoHost): void {
    this.stateGizmos.setGeometryHost(host);
  }

  /** The Effects player manages the lifecycle of this instance. */
  get player (): Player {
    return this.renderer.playerAdapter.player;
  }

  /** Get the Gizmo lifetime manager owned by Editor2D. */
  get gizmoManager (): GizmoManager {
    return this.editor2D.getGizmoManager();
  }

  /** Get the selection manager. */
  get selection (): Selection {
    return this.editor2D.getSelection();
  }

  /** Get the shortcut key controller. */
  get keybinding (): KeyBindingController {
    if (!this.ownedResources.keybinding) {
      throw new Error('[Artis] keybinding 尚未装配');
    }

    return this.ownedResources.keybinding;
  }
  /**
   * This instance has a unique opportunity for initialization once, returning the generation of the lifecycle of the asynchronous task.
   * Once initialization is entered, it cannot be retried even if it fails; custom run implementations may call this non-overridable method.
   * @param operation Initial entry name
   * @sealed
   */
  protected beginRun (operation: 'run' | 'reproduce'): number {
    const generation = this.lifecycleController.beginRun(operation);
    const state = this.lifecycleState;
    const options = this.optionsSnapshot;

    if (options?.setupExtensions) {
      state.pluginSetupCompletion = state.pluginSetupCompletion.then(() => {
        if (!this.disposed) { return options.setupExtensions?.(this); }
      });
    }

    return generation;
  }

  /**
   * Wait for the built-in plugin and instance extension to complete initialization. The custom `run` should be called after `beginRun`, and it is not supported to override.
   * @sealed
   */
  protected waitForPluginSetup (): Promise<void> {
    return this.lifecycleController.waitForPluginSetup();
  }

  /**
   * Verification of asynchronous initialization remains applicable to the current live instance.
   * Custom `run` should be called after the async step, and it is not supported to override.
   * @param generation The generation number returned by beginRun.
   * @sealed
   */
  protected assertRunActive (generation: number): void {
    this.lifecycleController.assertRunActive(generation);
  }

  /**
   * End the initialization mutex without restoring the opportunity; must be called in the finally block of `beginRun` after its success; does not support overriding.
   * @sealed
   */
  protected endRun (): void {
    this.lifecycleController.endRun();
  }

  /**
   * Initialize and load the scene; a single instance should only allow one initialization attempt, and a new instance should be created upon failure.
   * Custom variants should cover all stages hooks; when rewriting this method, retain `beginRun`, asynchronous epoch validation, and `finally`'s `endRun`.
   * @param artisData Pass initialization data to the `loadSceneData` function.
   */
  async run (artisData?: TRunInput): Promise<void> {
    const generation = this.beginRun('run');

    this.runInputSnapshot = artisData;
    try {
      await this.waitForPluginSetup();
      this.assertRunActive(generation);
      await this.initRenderer();
      this.assertRunActive(generation);
      this.prepareGizmo();
      this.assertRunActive(generation);
      await this.loadSceneData(artisData, generation);
      this.assertRunActive(generation);
      this.onReady();
    } finally {
      this.endRun();
    }
  }

  /**
   * Initialize the rendering engine and bind the Player error listener.
   */
  protected async initRenderer (): Promise<void> {
    await this.renderer.run();
    // Error monitoring can be enabled before the `run` function is executed, and it must be bound to the `Player` after its creation.
    this.ownedResources.errorFacade?.tryBindRendererErrorListener();
  }

  /** Synchronize the Gizmo interaction layer with the selection service; call `super` when needed, and keep public binding. */
  protected prepareGizmo (): void {
    this.ownedResources.gizmoBootstrap!.assemble();
    this.item.setSelection(this.selection);
    this.preferencesController.syncIgnoreNamesToSelection();
    // Assemble by reusing the same `Selection`, repeated binding will trigger multiple notifications upon a single selection change.
    if (!this.gizmoPrepared) {
      this.ownedResources.selectionBindingsOff = setupSelectionBindings(this);
      this.gizmoPrepared = true;
    }
  }

  /**
   * By default, elements and rulers are loaded using `InitArtisData`. Custom data sources are also supported.
   * @param artisData Initialize data; the default implementation requires compliance with the `InitArtisData` structure.
   * @param generation The current iteration is used to prevent the submission of data by an already canceled initialization.
   */
  protected async loadSceneData (artisData?: TRunInput, generation?: number): Promise<void> {
    const data = artisData as InitArtisData | undefined;

    this.store.ruler = normalizeRulerData(data?.ruler);

    if (data?.items) {
      // Synchronous submission of elements to maintain the hierarchical order; resource requests are settled in parallel, and the renderer is refreshed only once after the settlement.
      const resourcePromises: Promise<void>[] = [];

      for (const index of computeBuildOrder(data.items)) {
        const { resourcePromise } = this.item.createItemCore(data.items[index], { goto: false });

        if (resourcePromise) {
          resourcePromises.push(resourcePromise);
        }
      }
      await Promise.all(resourcePromises);
      if (generation !== undefined) {
        this.assertRunActive(generation);
      }
      this.renderer.gotoEdit(undefined, this.store.items);
    }
  }

  /** Ready notifications are published, and the monitoring status is updated. The coverage must call `super`, and notifications and monitoring are retained. */
  protected onReady (): void {
    this.ownedResources.perfFacade?.monitor?.measure('ready', PerfPhase.READY);
    this.ownedResources.perfFacade?.monitor?.report();
    // Create the FPS snapshot data source only after scene loading to avoid choosing an internal plugin composition.
    this.monitoringController.notifyStatsReady();
    this.emitBase('artis.ready');
  }

  /**
   * Return interactive items; defaults to the store list. Overrides may filter it but must not mutate it.
   */
  protected getActiveItems (): ArtisItem[] {
    return this.store.items;
  }

  /**
   * To recreate an instance of the same variant and re-install instance-level adaptors, commands, etc.
   * The old instance is already destroyed when called; return a new object. Restore data through the task returned by captureRecreationInitializer.
   * @param container New instance's canvas container
   * @param options Reusability of New Instance Initialization Options
   */
  protected abstract createInstance (container: HTMLElement, options: ArtisOptions): BaseArtis
  /** Set the canvas background. */
  setBackground (config: ArtisBackgroundConfig): void {
    this.preferencesController.setBackground(config);
  }

  /** Set group elements to be interdependent in visibility. */
  setGroupVisibleEnabled (enabled: boolean): void {
    this.preferencesController.setGroupVisibleEnabled(enabled);
  }

  /** Remove duplicates, add new element names to the filter list, and retain the existing configuration. */
  addFilterItemNames (itemNames: string | string[]): void {
    this.preferencesController.addFilterItemNames(itemNames);
  }

  /** Remove duplicates, add interactions, ignore list, and synchronize to the selection zone; elements are still rendered. */
  addIgnoredInteractionNames (itemNames: string | string[]): void {
    this.preferencesController.addIgnoredInteractionNames(itemNames);
  }
  /** Enable static preview mode. */
  setStaticPreviewEnabled (enabled: boolean): void {
    this.preferencesController.setStaticPreviewEnabled(enabled);
  }

  /** Set the static preview name. */
  setStaticPreviewName (name: string): void {
    this.preferencesController.setStaticPreviewName(name);
  }

  /** Enable asynchronous resource loading. */
  setAsyncEnabled (enabled: boolean): void {
    this.preferencesController.setAsyncEnabled(enabled);
  }

  /** Enable screenshot functionality. */
  setScreenShotEnabled (enabled: boolean): void {
    this.preferencesController.setScreenShotEnabled(enabled);
  }

  /** Start batch historical conversations; support nesting, commands will immediately modify data. */
  beginBatch (): void {
    this.command.beginBatch();
  }

  /**
   * End one level of the batch session; commit aggregated history only when the outermost level ends.
   * @param commandId The optional compound command ID
   */
  endBatch (commandId?: string): void {
    this.command.endBatch(commandId);
  }

  /** Cancel batch command sessions; no rollbacks for executed data changes. */
  cancelBatch (): void {
    this.command.cancelBatch();
  }

  /**
   * Clean up variant-owned resources before releasing plugin, element service, and renderer.
   * Asynchronous cleanup must return a complete Promise; base class resources are released by a unified destruction process.
   */
  protected disposeVariantResources (): void | Promise<void> {
    // Subclasses should override as needed.
  }
  /** Start destroying the transaction. Synchronize the instance of the marker instance, release it asynchronously, and log any errors to the console; use `disposeAsync` to wait for the result. */
  dispose (): void {
    this.lifecycleController.dispose();
  }

  /** Wait for the complete destruction; repeatedly call the same Promise to reuse it, continue cleaning at each step even if one step fails, and finally aggregate and throw the error. */
  disposeAsync (): Promise<void> {
    return this.lifecycleController.disposeAsync();
  }

  /** Register Gizmo command bindings during construction; preserve required super assembly when overriding, without depending on derived-class fields. */
  protected registerGizmoBindings (binder: GizmoCommandBinder): void {
    registerBuiltinCommandBindings(binder);
    if (this.geometryEditingEnabled) { registerGeometryCommandBindings(binder); }
  }

  /** Register commands during construction; preserve required super assembly when overriding, without depending on derived-class fields. */
  protected registerCommands (context: RegisterCommandsContext): void {
    registerBaseCommands(context);
    if (this.geometryEditingEnabled) { registerGeometryCommands(context); }
  }

  /** Register keyboard shortcuts during construction; preserve required super assembly when overriding, without depending on derived-class fields. */
  protected registerKeyBindings (controller: KeyBindingController, context: KeyBindingWiringContext): void {
    registerBaseKeyBindings(controller, context);
    if (this.geometryEditingEnabled) { registerGeometryKeyBindings(controller, context); }
  }
}
