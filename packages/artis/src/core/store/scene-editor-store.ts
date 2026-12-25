import { EventEmitter } from '../../shared';
import type { spec } from '../../shared';
import { deepClone, isEqual } from '../../utils/common-utils';
import { ArtisItemType } from '../item';
import type { ArtisItem } from '../item';
import { normalizeRulerData } from '../types/page';
import type { RulerSceneData } from '../types/page';
import { BaseStore } from './base-store';

/**
 * Adaptive Configuration: Generate parameters for a scene variant from an original JSONScene.
 */
export type AdaptConfig = {
  /** Target for viewport dimensions */
  viewSize: [number, number];
  /** safety zone [top, bottom, left, right] */
  safeArea: [number, number, number, number];
  /** Adapt to direction */
  direction?: 'x' | 'y';
  /** Sample frame (gotoAndStop freezes the frame) */
  tick?: number;
}

/**
 * A single scenario entry.
 * Data elements: Pure persistent data for each scenario + Edit model data.
 * - scene is the persistent source (adapted JSON, post-edited to reflect changes).
 * - `items` is an assembled editing model data (with behaviors/references to domain objects) by runtime.
 */
export type SceneEntry = SceneEntrySnapshot & {
  /** This scenario involves an ArtisItem list (editing model data, assembled from SceneDataAssembler during runtime). */
  items: ArtisItem[];
}

/** Snapshot without runtime element models in JSON-safe scenario. */
export type SceneEntrySnapshot = {
  /** Unique identifier. */
  id: string;
  /** Clone the JSONScene object for deep cloning (with editing to write back). */
  scene: spec.JSONScene;
  /** Clone the JSONScene (use sizeAdapt for restoration, otherwise equal to the scene itself) */
  originScene?: spec.JSONScene;
  /** Set the ruler; use an empty ruler if not provided. */
  ruler?: RulerSceneData;
  /** Generate adaptive configuration for the current scenario (use `origin` if none is provided). */
  adapt?: AdaptConfig;
  /** The source scenario. */
  source: 'origin' | 'adapted' | 'external-json';
  /** Content dimensions [width, height] */
  contentSize: [number, number];
  /** Read-only marker (reverts to read-only state upon page restoration) */
  readonly?: boolean;
}

/**
 * "Event on SceneEditorStore"
 * - sceneChange / activeSceneChange: Current scene change.
 * - scenesUpdate: Scene update operation, including add and delete operations.
 * - sceneDataMutate: Event triggered when scene data (items, ruler, scene) is modified.
 */
export type SceneEditorStoreEventMap = {
  'sceneChange': [info: { prevIndex: number; nextIndex: number }];
  'activeSceneChange': [info: { prevId: string | undefined; nextId: string | undefined }];
  'scenesUpdate': [];
  'sceneDataMutate': [info: { sceneId: string; fields: ('items' | 'ruler' | 'scene')[] }];
}

/** The editor holds the scene and session state. To switch scenes, use the public operations provided by SceneArtis. */
export class SceneEditorStore extends BaseStore {
  private readonly events = new EventEmitter<SceneEditorStoreEventMap>();
  private _scenes: SceneEntry[] = [];
  private _activeIndex = -1;
  /** Load service temporary access target entries from the transaction, ensuring that the activeScene is submitted only after the load is successful. */
  private loadingEntry?: SceneEntry;
  /** Session area: Current playback/ editing cursor */
  private _time = 0;
  /** Session area: Playback state */
  private _playing = false;

  /** The service directly accesses the scene entry without maintaining a current scene data copy. */
  private get editingEntry (): SceneEntry | undefined {
    return this.loadingEntry ?? this.getMutableEntry();
  }

  override get items (): ArtisItem[] {
    return this.editingEntry?.items ?? [];
  }

  override set items (items: ArtisItem[]) {
    const entry = this.requireEditingEntry();

    entry.items = items;
    this.emit('sceneDataMutate', { sceneId: entry.id, fields: ['items'] });
  }

  override get ruler (): RulerSceneData {
    return normalizeRulerData(this.editingEntry?.ruler);
  }

  override set ruler (ruler: RulerSceneData) {
    this.setEntryRuler(this.requireEditingEntry(), ruler);
  }

  /** Capture entry identity; undoing a nonactive scene's ruler must not modify the current scene or refresh its Gizmo. @hidden */
  override captureRulerTarget (): Pick<BaseStore, 'ruler'> {
    const entry = this.requireEditingEntry();
    const update = (value: RulerSceneData): void => this.setEntryRuler(entry, value);

    return {
      get ruler () { return normalizeRulerData(entry.ruler); },
      set ruler (value: RulerSceneData) { update(value); },
    };
  }

  /** Bind service data during target-scene loading; the returned function must run in finally. @internal */
  bindLoadingScene (id: string): () => void {
    const entry = this.getMutableEntry(id);

    if (!entry) {
      throw new Error(`[SceneEditorStore] Scene not found: ${id}`);
    }
    const previous = this.loadingEntry;

    this.loadingEntry = entry;

    return () => { this.loadingEntry = previous; };
  }

  private requireEditingEntry (): SceneEntry {
    const entry = this.editingEntry;

    if (!entry) {
      throw new Error('[SceneEditorStore] No scene is available for editing');
    }

    return entry;
  }

  private setEntryRuler (entry: SceneEntry, ruler: RulerSceneData): void {
    if (this.getMutableEntry(entry.id) !== entry) {
      throw new Error(`[SceneEditorStore] Ruler scene is no longer available: ${entry.id}`);
    }
    const snapshot = normalizeRulerData(ruler);

    if (isEqual(normalizeRulerData(entry.ruler), snapshot)) {
      return;
    }
    entry.ruler = snapshot;
    this.emit('sceneDataMutate', { sceneId: entry.id, fields: ['ruler'] });
    if (entry === this.editingEntry) {
      this.notifyRulerChange();
    }
  }

  /** Subscribe to scene library events and session events, returning the unsubscription function. */
  on<K extends keyof SceneEditorStoreEventMap> (event: K, listener: (...args: SceneEditorStoreEventMap[K]) => void): () => void {
    return this.events.on(event, listener);
  }

  /** Unbind scene events. */
  off<K extends keyof SceneEditorStoreEventMap> (event: K, listener: (...args: SceneEditorStoreEventMap[K]) => void): void {
    this.events.off(event, listener);
  }

  private emit<K extends keyof SceneEditorStoreEventMap> (event: K, ...args: SceneEditorStoreEventMap[K]): void {
    this.events.emit(event, ...args);
  }

  /** Isolated scene-store copy; mutating the returned value does not change Store or runtime items. */
  get scenes (): readonly SceneEntry[] {
    return this._scenes.map(entry => this.cloneEntry(entry));
  }

  /** The index of the currently active scene (-1 indicates no active scene). */
  get activeIndex (): number {
    return this._activeIndex;
  }

  /** The isolated copy of the current active scene (undefined when no active scene is present). */
  get activeScene (): SceneEntry | undefined {
    const entry = this.getMutableEntry();

    return entry ? this.cloneEntry(entry) : undefined;
  }

  /** Get the number of scenarios in the scenario library. */
  get sceneCount (): number {
    return this._scenes.length;
  }

  // Current session state in the current work scenario.

  /** Current rendering/editing scene id; use id rather than index to avoid drift when scenes are added/removed. */
  get activeSceneId (): string | undefined {
    return this._scenes[this._activeIndex]?.id;
  }

  /** Current playback/pause cursor (session-level, not stored in individual entries) */
  get time (): number {
    return this._time;
  }

  /** Set the current playback/record position value.
   * @param value Cursor time value */
  set time (value: number) {
    this._time = value;
  }

  /** Playback state */
  get playing (): boolean {
    return this._playing;
  }

  /** Set the playback state.
   * @param value Whether playback is active */
  set playing (value: boolean) {
    this._playing = value;
  }

  // scene library data

  /**
   * Add a scene and return the index of the new scene.
   * @param entry "Scene Entry"
   * @returns New scene index
   */
  addScene (entry: SceneEntry): number {
    if (this._scenes.some(scene => scene.id === entry.id)) {
      throw new Error(`[SceneEditorStore] Duplicate scene id: ${entry.id}`);
    }
    this._scenes.push(this.cloneEntry(entry));
    this.emit('scenesUpdate');

    return this._scenes.length - 1;
  }

  /**
   * Clear all scenes and reset the active/cursor state, ready for `run` or `reproduce` to reset before reconstruction.
   *
   * addScene does not deduplicate by id, so repeated run/reproduce calls accumulate duplicate scenes; clear the rebuilding target before importing.
   * Unlike {@link dispose}, this method only resets data and keeps the instance usable; dispose ends the lifecycle.
   */
  clearScenes (): void {
    this._scenes = [];
    this._activeIndex = -1;
    this.loadingEntry = undefined;
    this._time = 0;
    this._playing = false;
    this.notifyRulerChange();
  }

  /** Unbind the scene library from session data. */
  override unbind (): void {
    this.clearScenes();
  }

  /**
   * Create an isolated copy of the scene item by ID.
   * @param id Scene id
   * @returns Scene copy (undefined when no match)
   */
  getEntry (id: string): SceneEntry | undefined {
    const entry = this.getMutableEntry(id);

    return entry ? this.cloneEntry(entry) : undefined;
  }

  /**
   * Read internal entries for use in scene loading and JSON rewrites. The changes are published by the caller.
   * @param id scene id; default to the current active scene
   * @internal
   */
  getMutableEntry (id?: string): SceneEntry | undefined {
    return id === undefined ? this._scenes[this._activeIndex] : this._scenes.find(entry => entry.id === id);
  }

  /** Returns the internal scene order for use by the adapter layer to query and switch; does not allow external business to hold mutable references. @internal */
  getMutableEntries (): readonly SceneEntry[] {
    return this._scenes;
  }

  /**
   * Copy scene data to domain model without retaining Player/FrameManager bindings.
   * @param entry Copy the scene entry.
   */
  private cloneEntry (entry: SceneEntry): SceneEntry {
    return {
      ...entry,
      scene: deepClone(entry.scene),
      originScene: deepClone(entry.originScene),
      ruler: entry.ruler ? normalizeRulerData(entry.ruler) : undefined,
      adapt: deepClone(entry.adapt),
      contentSize: [...entry.contentSize],
      items: entry.items.map(item => {
        const copy = item.clone();

        copy.id = item.id;
        copy.vfxItemId = item.vfxItemId;
        if (copy.type === ArtisItemType.FRAME && item.type === ArtisItemType.FRAME) {
          copy.subCompositionItemId = item.subCompositionItemId;
        } else if (copy.type === ArtisItemType.EFFECTS && item.type === ArtisItemType.EFFECTS) {
          copy.subCompositionItemId = item.subCompositionItemId;
          copy.effectsScene = deepClone(item.effectsScene);
        }
        copy.pendingResource = item.pendingResource;
        copy.loadError = item.loadError instanceof Error ? new Error(item.loadError.message) : item.loadError;

        return copy;
      }),
    };
  }

  /**
   * Remove the scene and return the removed item.
   * @param index "Scene index"
   * @returns The removed scenario entry (undefined when index is out of bounds).
   */
  removeScene (index: number): SceneEntry | undefined {
    if (index < 0 || index >= this._scenes.length) {
      return undefined;
    }
    const prevIndex = this._activeIndex;
    const prevId = this.activeSceneId;
    const [removed] = this._scenes.splice(index, 1);

    if (this._scenes.length === 0 || prevIndex < 0) {
      this._activeIndex = -1;
    } else if (index < prevIndex) {
      this._activeIndex = prevIndex - 1;
    } else if (index === prevIndex) {
      this._activeIndex = Math.min(prevIndex, this._scenes.length - 1);
    }

    this.emit('scenesUpdate');
    const nextId = this.activeSceneId;

    if (prevIndex !== this._activeIndex || prevId !== nextId) {
      this.emit('sceneChange', { prevIndex, nextIndex: this._activeIndex });
    }
    if (prevId !== nextId) {
      this.notifyRulerChange();
      this.emit('activeSceneChange', { prevId, nextId });
    }

    return this.cloneEntry(removed);
  }

  // Control activation scenarios by using an ID as the primary key.

  /**
   * Activate a scene by id, the recommended entry point to avoid index drift after additions/removals.
   * Change only active state without side effects; external consumers handle Player reload and similar work.
   * The `activeSceneChange` event is unified by the `setActiveIndex` method.
   * @param id id of the activated scenario
   */
  setActiveScene (id: string): void {
    const index = this._scenes.findIndex(s => s.id === id);

    if (index < 0) {
      console.warn(`[SceneEditorStore] Scene not found: ${id}`);

      return;
    }
    if (this.activeSceneId === id) {
      return;
    }
    this.setActiveIndex(index);
  }

  /**
   * Switch the active scene by index, changing Store state only without Player reload or other side effects.
   * The setActiveScene(id) method should be used to update the active scene when the scene index changes.
   * @param index "Target scene index"
   */
  setActiveIndex (index: number): void {
    if (index < 0 || index >= this._scenes.length) {
      console.warn(`[SceneEditorStore] Invalid scene index: ${index}`);

      return;
    }
    const prevIndex = this._activeIndex;

    if (prevIndex === index) {
      return;
    }
    const prevId = this.activeSceneId;

    this._activeIndex = index;
    this.emit('sceneChange', { prevIndex, nextIndex: index });
    const nextId = this.activeSceneId;

    if (prevId !== nextId) {
      this.notifyRulerChange();
      this.emit('activeSceneChange', { prevId, nextId });
    }
  }

  /**
   * The scene (JSON) with the activated scene has been overwritten, and the `sceneDataMutate` event has been emitted.
   * @param sceneId "Modified scene ID"
   * @hidden
   */
  markSceneMutated (sceneId: string): void {
    this.emit('sceneDataMutate', { sceneId, fields: ['scene'] });
  }

  // Export scenario

  /**
   * Export a scene's JSONScene with a protective deep clone so external mutations cannot affect Store.
   * @param id Scene id, defaulting to the active scene
   * @returns Clone the JSONScene; return undefined if the scene does not exist.
   */
  exportEntry (id?: string): spec.JSONScene | undefined {
    const entry = this.getMutableEntry(id);

    if (!entry) {
      return undefined;
    }

    return deepClone(entry.scene);
  }

  /**
   * Export all JSONScene (shallow clones of each scene)
   * @returns Array of JSONScene objects cloned from all scenarios.
   */
  exportAll (): spec.JSONScene[] {
    return this._scenes.map(s => deepClone(s.scene));
  }

  /**
   * Export all scene structures snapshots.
   * @returns Deep copy of the scene snapshot
   */
  exportEntries (): SceneEntrySnapshot[] {
    return this._scenes.map(s => ({
      id: s.id,
      scene: deepClone(s.scene),
      originScene: s.originScene ? deepClone(s.originScene) : undefined,
      ruler: normalizeRulerData(s.ruler),
      adapt: s.adapt ? deepClone(s.adapt) : undefined,
      source: s.source,
      contentSize: [...s.contentSize] as [number, number],
      readonly: s.readonly,
    }));
  }

  /**
   * Destroy and clear all data.
   */
  dispose (): void {
    this.clearRulerListeners();
    this.clearScenes();
  }
}
