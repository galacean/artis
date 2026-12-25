import { spec } from '../../shared';
import type { Texture } from '../../shared';
import { createAbortError } from '../../utils/abort-error';
import type { ImageAnimationHandle } from './load-sprite-texture';
import { createResourceError } from './resource-error';
import { normalizeSpriteColorAdjustment } from '../types';
import type { SpriteColorAdjustment } from '../types';
import { resourceExtension } from './resource-resolver';
import type { ResourceResolver } from './resource-resolver';
import { resolveSceneResources } from './resolve-scene-resources';

// Resource type
/**
 * Resource ownership: the SDK manages sdk lifecycles; external resources are only dereferenced and retain externally managed lifecycles.
 */
export type AssetOwnership = 'sdk' | 'external';

/**
 * Resource type identifier, used for categorizing resource entries and querying by type.
 */
export enum AssetType {
  /** Static images or GIF animations. */
  IMAGE = 'image',
  /** Video texture resource. */
  VIDEO = 'video',
  /** Audio resource. */
  AUDIO = 'audio',
  /** Document font resources. */
  FONT = 'font',
  /** Effect Scene Resources */
  EFFECT = 'effect',
}

/**
 * The resource loading status, used to distinguish between pending, in transit, available, and failed resources.
 */
export enum AssetLoadState {
  /** Wait for loading to begin. */
  PENDING = 'pending',
  /** Loading resources. */
  LOADING = 'loading',
  /** The resource has been loaded successfully. */
  LOADED = 'loaded',
  /** The resource loading failed this time. */
  ERROR = 'error',
}

/**
 * Base fields of resource item
 */
export type BaseAssetEntry = {
  /** Resource ID */
  id: string;
  /** Resource name */
  name: string;
  /** Resource URL */
  url: string;
  /** Loading state */
  state: AssetLoadState;
  /** List of element IDs referencing this resource. */
  readonly users: readonly string[];
  /** The SDK disposes of sdk resources; external resources are only dereferenced. */
  readonly ownership: AssetOwnership;
}

/**
 * Image resource entry, storing the preview URL, color correction parameters, and the currently displayed texture.
 * The patterns for GIF and SVG images are managed by the animation handle.
 */
export type ImageAssetEntry = BaseAssetEntry & {
  /** Color-adjustment values for an image's derived texture. */
  colorAdjustment?: SpriteColorAdjustment;
  /** The field for distinguishing between types of image resources. */
  type: AssetType.IMAGE;
  /** The address used to create a GPU Texture after the preview resource callback is invoked. */
  previewUrl?: string;
  /** Image width, in pixels; GIF uses the full logical canvas width. */
  width: number;
  /** Image height, in pixels; for GIF, use the full logical canvas height. */
  height: number;
  /** Current image texture; points to the current frame during GIF playback, or null after release. */
  texture: Texture | null;
  /** Animation handle; Stop listening to resources during unload and release textures. */
  animation?: ImageAnimationHandle;
}

/**
 * Entry in the video resource list
 * gpuAsset corresponds to the GPU VideoTexture initialized by the Player.
 */
export type VideoAssetEntry = BaseAssetEntry & {
  /** The field for distinguishing the type of video resources. */
  type: AssetType.VIDEO;
  /** Video width */
  width: number;
  /** Video height */
  height: number;
  /** Video duration (seconds) */
  duration: number;
  /** GPU VideoTexture (Player Layer Creation) */
  gpuAsset: Texture | null;
}

/**
 * Audio resource entry
 */
export type AudioAssetEntry = BaseAssetEntry & {
  /** The field for distinguishing the type of audio resources. */
  type: AssetType.AUDIO;
  /** Audio duration (seconds) */
  duration: number;
}

/**
 * Font resource entry
 */
export type FontAssetEntry = BaseAssetEntry & {
  /** The type discriminator for font resources. */
  type: AssetType.FONT;
  /** Font Family Name */
  family: string;
  /** Is the font registered in the document? */
  registered: boolean;
}

/**
 * Effect resource entry
 */
export type EffectAssetEntry = BaseAssetEntry & {
  /** The type identifier for the animation resource. */
  type: AssetType.EFFECT;
  /** Effect JSON data (patched with the JSONScene for endBehavior) */
  effectData: unknown;
  /** The main composite dimensions of the animation effect [w, h] (derived from the main composite previewSize of the parsed JSON, fallback [750, 1624]). */
  mainCompositionSize: [number, number];
}

/**
 * Expand resource types by declaring `@galacean/artis` as a module. Each entry's `type` is the same as its key name.
 */
export interface ArtisAssetMap {
  image: ImageAssetEntry;
  video: VideoAssetEntry;
  audio: AudioAssetEntry;
  font: FontAssetEntry;
  effect: EffectAssetEntry;
}

/** The registered resource types vary as ArtisAssetMap is extended. */
export type AssetKind = keyof ArtisAssetMap
/** Canvas resources, categorized by resource type, are recorded. Each field is distinguished by the resource type. */
export type AssetEntry = ArtisAssetMap[AssetKind]

/** The adapter's own fields, ID, reference, and status are always managed by the manager. */
type AssetFields<T extends BaseAssetEntry> = Omit<T, keyof BaseAssetEntry | 'type'>

type AdapterEntry<T extends BaseAssetEntry> = T extends BaseAssetEntry
  ? Readonly<Pick<T, keyof BaseAssetEntry | Extract<'type', keyof T>>> & AssetFields<T>
  : never;

/** Instance-level resource adapter. `load` initializes own fields and should settle upon receiving a cancellation signal. `dispose` releases own resources only. */
export interface AssetAdapter<T extends BaseAssetEntry> {
  /** Return an ordinary object containing only enumerable data fields. The behavior is implemented by the adapter, with snapshots preserving the identity of nested resources. */
  create(base: Readonly<BaseAssetEntry>, fields: AssetFields<T>): T;
  load(entry: AdapterEntry<T>, signal: AbortSignal): Promise<void> | void;
  dispose(entry: AdapterEntry<T>): void | Promise<void>;
}

/** Resource registration parameters. Custom types must explicitly specify `type` and corresponding own fields. */
export type LoadAssetOptions<K extends AssetKind = AssetKind> = K extends `${AssetType}`
  ? BuiltinAssetOptions & { type?: K }
  : AssetFields<ArtisAssetMap[K]> & { type: K; name?: string; ownership?: BaseAssetEntry['ownership'] }

/** Replace the resource sets of specified items in a batch; an empty array unbinds all resources for that item. */
export type AssetBindingUpdate = { elementId: string; assetIds: readonly string[] }

type BuiltinAssetOptions = {
  ownership?: AssetOwnership;
  /** Color-adjustment values for an image's derived texture. */
  colorAdjustment?: SpriteColorAdjustment;
  /** Resource name (default to URL if not provided) */
  name?: string;
  /** Resource type; infer from the URL suffix when omitted. */
  type?: `${AssetType}`;
  /** Image or video width, in pixels. */
  width?: number;
  /** Image or video height, in pixels. */
  height?: number;
  /** Video or audio duration, in seconds. */
  duration?: number;
  /** Font Family Name */
  fontFamily?: string;
  /** Effect JSON data */
  effectData?: unknown;
  /** Fade effect composition size */
  mainCompositionSize?: [number, number];
  /** GPU Texture (transferred from the Player layer) */
  texture?: Texture;
  /** Animation image handle; Resource manager takes responsibility for releasing. */
  animation?: ImageAnimationHandle;
  /** The preview resource address for images (only for image resources). */
  previewUrl?: string;
}

// Resource management

/** Custom resource internal load record. The same resource ID is reused in retries. */
type CustomAssetRecord = {
  /** Create fresh entries and independent metadata for registration/retry so old entries cannot see the new loading attempt's state. */
  readonly create: () => { entry: AssetEntry; meta: BaseAssetEntry };
  /** The adapter selected during registration, responsible for loading resources and releasing SDK-held resources. */
  readonly adapter: AssetAdapter<AssetEntry>;
  /** The metadata of the current item, updated by the manager. It is replaced along with the item during retries. */
  meta: BaseAssetEntry;
  /** Load the same resource concurrently, sharing this task, and clear the task upon completion. */
  task?: Promise<void>;
  /** When the first caller cancels, unloads the resource, or destroys the manager, it aborts the current loading. */
  controller?: AbortController;
}

/**
 * Manages resource registration, loading, element binding, and reference release.
 */
export class AssetManager {
  constructor (private readonly resourceResolver?: ResourceResolver) {}

  /** Resolve the loading URL; resource tables and nodes retain the original reference as identity. @param reference Resource reference */
  resolveResource (reference: string): string {
    const resolved = this.resourceResolver === undefined ? reference : this.resourceResolver(reference);

    if (typeof resolved !== 'string' || resolved.trim().length === 0) {
      throw new TypeError('resourceResolver must return a non-empty resource URL.');
    }

    return resolved;
  }

  /** Create only a loadable scene resource view without rewriting original scene data. @param scene Scene data @param sourceUrl Scene source URL */
  resolveSceneResources (scene: spec.JSONScene, sourceUrl?: string): spec.JSONScene {
    return this.resourceResolver !== undefined || sourceUrl !== undefined ? resolveSceneResources(scene, reference => this.resolveResource(reference), sourceUrl) : scene;
  }

  private assets = new Map<string, AssetEntry>();
  private readonly users = new Map<string, Set<string>>();
  private readonly adapters = new Map<string, AssetAdapter<AssetEntry>>();
  /** Save the loading record of a custom resource by its resource ID, storing the resource entries in the assets. */
  private readonly customAssets = new Map<string, CustomAssetRecord>();
  /** The binding relationship between element IDs and resource IDs. */
  private elementBindings = new Map<string, Set<string>>();
  /** Same Effect URL Shares the same in-progress request. */
  private effectLoadTasks = new Map<string, Promise<EffectAssetEntry>>();
  /** Dispose when cancelling outstanding Effect requests. */
  private effectLoadControllers = new Map<string, AbortController>();
  private disposed = false;
  private closing = false;
  // Tasks that include adapters explicitly uninstalled, but ignore cancellation, and may still return GPU objects.
  private readonly pendingCleanup = new Set<Promise<void>>();
  private readonly cleanupErrors: unknown[] = [];
  private readonly pendingPurge = new Set<string>();

  /** @internal The old instance no longer accepts asynchronously returned image and video textures. */
  get isDisposed (): boolean {
    return this.closing;
  }

  /** Register this instance-specific resource type. Internal types cannot be overridden. */
  registerAssetAdapter<K extends AssetKind> (kind: K, adapter: AssetAdapter<ArtisAssetMap[K]>): void {
    this.assertActive();
    if (Object.values(AssetType).some(type => type === kind)) {
      throw new Error(`[AssetManager] Cannot override built-in asset type: ${kind}`);
    }
    if (this.adapters.has(kind)) {
      throw new Error(`[AssetManager] Asset adapter already registered: ${kind}`);
    }
    this.adapters.set(kind, adapter);
  }

  private assertActive (): void {
    if (this.isDisposed) {
      throw new Error('[AssetManager] Cannot register assets after dispose.');
    }
  }

  /**
   * Register the caller-provided resources by constructing entries and writing them to the resource table.
   * This method does not initiate image or video requests, nor does it start GIF playback; it releases texture and GIF handle upon uninstallation.
   *
   * @param url Resource URL
   * @param options Resources metadata and created textures, defaulting to type based on URL.
   * @returns New resource ID
   */
  registerAsset (url: string, options: LoadAssetOptions = {}): string {
    this.assertActive();
    const assetId = this.generateId();
    const type = options.type ?? this.inferType(url);
    const resolved = options.type === undefined ? { ...options, type } : options;
    const name = options.name ?? url.split('/').pop() ?? assetId;
    const users = new Set<string>();

    const baseFields: BaseAssetEntry = {
      id: assetId,
      name,
      url,
      state: AssetLoadState.LOADED,
      users: [],
      ownership: options.ownership ?? 'sdk',
    };

    let entry: AssetEntry;

    switch (resolved.type) {
      case AssetType.IMAGE:
        entry = {
          ...baseFields,
          type: AssetType.IMAGE,
          previewUrl: resolved.previewUrl,
          colorAdjustment: resolved.colorAdjustment ? { ...resolved.colorAdjustment } : undefined,
          width: resolved.width ?? 0,
          height: resolved.height ?? 0,
          texture: resolved.texture ?? null,
          animation: resolved.animation,
        };

        break;
      case AssetType.VIDEO:
        entry = {
          ...baseFields,
          type: AssetType.VIDEO,
          width: resolved.width ?? 0,
          height: resolved.height ?? 0,
          duration: resolved.duration ?? 0,
          gpuAsset: resolved.texture ?? null,
        };

        break;
      case AssetType.AUDIO:
        entry = {
          ...baseFields,
          type: AssetType.AUDIO,
          duration: resolved.duration ?? 0,
        };

        break;
      case AssetType.FONT:
        entry = {
          ...baseFields,
          type: AssetType.FONT,
          family: resolved.fontFamily ?? name,
          registered: false,
        };

        break;
      case AssetType.EFFECT:
        entry = {
          ...baseFields,
          type: AssetType.EFFECT,
          state: resolved.effectData == null ? AssetLoadState.PENDING : AssetLoadState.LOADED,
          effectData: resolved.effectData ?? null,
          mainCompositionSize: resolved.mainCompositionSize ?? [0, 0],
        };

        break;
      default: {
        const adapter = this.adapters.get(type);

        if (!adapter) {
          throw new Error(`[AssetManager] No asset adapter registered for: ${String(type)}`);
        }
        baseFields.state = AssetLoadState.PENDING;
        const { type: _type, name: _name, ownership: _ownership, ...fields } = options;
        const create = () => {
          const meta = { ...baseFields };
          const custom = adapter.create({ ...meta }, { ...fields });

          const prototype: unknown = Object.getPrototypeOf(custom);

          if (custom?.type !== type || (prototype !== Object.prototype && prototype !== null)) {
            throw new TypeError(`[AssetManager] Expected a plain asset object for: ${String(type)}`);
          }
          // Load independently held state. Adapter can update business fields, Manager holds metadata.
          for (const [key, value] of Object.entries({ id: assetId, name, url, type, ownership: meta.ownership })) {
            Object.defineProperty(custom, key, { value, enumerable: true, configurable: false, writable: false });
          }
          Object.defineProperties(custom, {
            state: { enumerable: true, configurable: false, get: () => meta.state },
            users: { enumerable: false, configurable: false, get: () => Object.freeze([...users]) },
          });

          return { entry: custom, meta };
        };
        const attempt = create();

        entry = attempt.entry;
        this.customAssets.set(assetId, { create, adapter, meta: attempt.meta });
      }
    }
    this.users.set(assetId, users);
    this.assets.set(assetId, entry);

    return assetId;
  }

  /**
   * Load registered custom resources. Concurrency calls shared in-progress tasks, canceling the first call using the signal.
   * After a failure, the same ID can be used to retry, with the retry creating a new adapter entry.
   */
  loadAsset (assetId: string, signal?: AbortSignal): Promise<void> {
    if (this.isDisposed) { return Promise.reject(createAbortError('Asset manager disposed.')); }
    const record = this.customAssets.get(assetId);
    let entry = this.assets.get(assetId);

    if (!record || !entry) {
      return Promise.reject(new Error(`[AssetManager] Unknown custom asset: ${assetId}`));
    }
    if (record.task) { return record.task; }
    if (entry.state === AssetLoadState.LOADED) { return Promise.resolve(); }
    if (signal?.aborted === true) { return Promise.reject(createAbortError('Asset load cancelled.')); }
    if (entry.state === AssetLoadState.ERROR) {
      try {
        const attempt = record.create();

        entry = attempt.entry;
        record.meta = attempt.meta;
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
      this.assets.set(assetId, entry);
    }

    const controller = new AbortController();
    const abort = (): void => controller.abort();
    const current = entry;

    record.controller = controller;
    signal?.addEventListener('abort', abort, { once: true });
    record.meta.state = AssetLoadState.LOADING;
    record.task = Promise.resolve().then(async () => {
      try {
        if (!controller.signal.aborted) {
          await record.adapter.load(current, controller.signal);
        }
        if (controller.signal.aborted || this.assets.get(assetId) !== current) {
          throw createAbortError('Asset load cancelled.');
        }
        record.meta.state = AssetLoadState.LOADED;
      } catch (error) {
        record.meta.state = AssetLoadState.ERROR;
        if (current.ownership === 'sdk') {
          try {
            await record.adapter.dispose(current);
          } catch (cleanupError) {
            if (this.closing) { this.cleanupErrors.push(cleanupError); }
            throw new AggregateError([error, cleanupError], '[AssetManager] load and cleanup failed', { cause: cleanupError });
          }
        }
        throw error;
      } finally {
        signal?.removeEventListener('abort', abort);
        record.controller = undefined;
        record.task = undefined;
        this.finishPurge(assetId);
      }
    });

    if (current.ownership === 'sdk') { this.trackCleanup(record.task); }

    return record.task;
  }

  private trackCleanup (task: Promise<void>): void {
    this.pendingCleanup.add(task);
    const remove = (): void => { this.pendingCleanup.delete(task); };

    void task.then(remove, remove);
  }

  /**
   * @internal
   * Load and cache animation scene resources.
   * @param url Animation file URL
   * @returns The loaded animation resource entry
   */
  loadEffectAsset (url: string): Promise<EffectAssetEntry> {
    if (this.isDisposed) {
      return Promise.reject(new Error('[AssetManager] Cannot load an Effect asset after dispose.'));
    }
    // 1. Prioritize reusing resources that have already been loaded from the same URL.
    const existing = this.findLoadedEffectByUrl(url);

    if (existing) {
      return Promise.resolve(existing);
    }
    const pending = this.effectLoadTasks.get(url);

    if (pending) {
      return pending;
    }

    // 2. Create a loading entry that manages success and failure states uniformly for this load.
    const assetId = this.registerAsset(url, { type: AssetType.EFFECT });
    const entry = this.assets.get(assetId) as EffectAssetEntry;

    entry.state = AssetLoadState.LOADING;
    const controller = new AbortController();

    this.effectLoadControllers.set(url, controller);

    // 3. Pull and normalize the main synthesis after submission to the cache; remove incomplete entries on failure.
    const task = (async () => {
      const requestUrl = this.resolveResource(url);
      const response = await fetch(requestUrl, {
        mode: 'cors',
        credentials: 'omit',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw createResourceError(new Error(`fetch effect '${url}' failed`), {
          requestUrl,
          resourceUrl: url,
          status: response.status,
          statusText: response.statusText,
        });
      }
      const scene = this.resolveSceneResources((await response.json()) as spec.JSONScene, requestUrl);

      if (this.isDisposed || controller.signal.aborted) {
        throw createAbortError(`Effect asset load was cancelled: ${url}`);
      }

      // Normalize only the main composition's end behavior; do not recursively modify nested subcompositions.
      const mainComp = this.findMainComposition(scene);

      if (
        mainComp &&
        mainComp.endBehavior !== spec.EndBehavior.forward &&
        mainComp.endBehavior !== spec.EndBehavior.restart
      ) {
        mainComp.endBehavior = spec.EndBehavior.restart;
      }

      entry.effectData = scene;
      entry.mainCompositionSize = this.getMainCompositionSize(scene);
      entry.state = AssetLoadState.LOADED;

      return entry;
    })().catch((error: unknown) => {
      entry.state = AssetLoadState.ERROR;
      this.unloadAsset(assetId);
      throw error;
    }).finally(() => {
      this.finishPurge(assetId);
      if (this.effectLoadTasks.get(url) === task) {
        this.effectLoadTasks.delete(url);
        this.effectLoadControllers.delete(url);
      }
    });

    this.effectLoadTasks.set(url, task);

    return task;
  }

  /**
   * @internal
   * Search for animated effects resources that are already loaded (LOADED) by their URL.
   *
   * Only return effect entries with the status `LOADED`. These entries are intended for safe reuse by `loadEffectAsset`.
   * @param url Animation file URL
   * @returns The translated code comment is: The entry with the effect; return undefined for entries that are not hit or are loading.
   */
  findLoadedEffectByUrl (url: string): EffectAssetEntry | undefined {
    for (const asset of this.assets.values()) {
      if (
        asset.type === AssetType.EFFECT &&
        asset.url === url &&
        asset.state === AssetLoadState.LOADED
      ) {
        return asset;
      }
    }

    return undefined;
  }

  /**
   * @internal
   * Retrieve the main dimensions [w, h] of the JSONScene effect.
   *
   * The composition is composed of `compositionId` if it exists, or uses `compositions[0]` if not; the size is taken from `previewSize`.
   * When no valid `previewSize` is provided, return the default size [750, 1624].
   * @param scene Effect JSONScene
   * @returns [Width, Height]
   */
  getMainCompositionSize (scene: spec.JSONScene): [number, number] {
    const mainComp = this.findMainComposition(scene);
    const ps = mainComp?.previewSize;

    if (ps && ps[0] > 0 && ps[1] > 0) {
      return [ps[0], ps[1]];
    }

    return [750, 1624];
  }

  /**
   * @internal
   * Parse composition: compositionId or compositions[0].
   *
   * @param scene Parsing-ready scenario data
   * @returns The main synthesis; returns undefined when no scene synthesis is available.
   */
  private findMainComposition (scene: spec.JSONScene): spec.CompositionData | undefined {
    const comps = scene.compositions;

    if (comps == null || comps.length === 0) {
      return undefined;
    }

    return comps.find(c => c.id === scene.compositionId) ?? comps[0];
  }

  /** Explicitly unload resources and remove all references. Use purgeUnused for reference recycling. */
  unloadAsset (assetId: string): void {
    const asset = this.assets.get(assetId);

    if (!asset) { return; }
    const record = this.customAssets.get(assetId);

    this.assets.delete(assetId);
    this.customAssets.delete(assetId);
    this.pendingPurge.delete(assetId);
    for (const elementId of this.users.get(assetId) ?? []) {
      this.unbindAssetFromElement(assetId, elementId);
    }
    this.users.delete(assetId);
    if (asset.type === AssetType.EFFECT && asset.state === AssetLoadState.LOADING) {
      this.effectLoadControllers.get(asset.url)?.abort();
      this.effectLoadControllers.delete(asset.url);
      this.effectLoadTasks.delete(asset.url);
    }
    if (record?.controller) {
      // Even if the adapter ignores cancellation, resources that are late will still be released during task settlement.
      record.controller.abort();
    } else if (asset.ownership === 'sdk') {
      if (!record) {
        this.releaseGpuResource(asset);
      } else if (asset.state !== AssetLoadState.ERROR) {
        const cleanup = record.adapter.dispose(asset);

        if (cleanup) {
          this.trackCleanup(Promise.resolve(cleanup).catch((error: unknown) => { this.cleanupErrors.push(error); }));
        }
      }
    }
  }

  /** Return a snapshot, independent of the manager, reference list, and runtime objects such as textures. */
  private snapshot<T extends AssetEntry> (entry: T): Readonly<T> {
    return Object.freeze({ ...entry, users: Object.freeze([...(this.users.get(entry.id) ?? [])]) });
  }

  /** Read resource snapshots by ID. */
  getAsset (assetId: string): Readonly<AssetEntry> | undefined {
    const entry = this.assets.get(assetId);

    return entry && this.snapshot(entry);
  }

  /**
   * @internal
   * Search for resources that hold image or video textures by URL.
   *
   * For resource reuse: when creating/updating an item with resources, if a Texture with the same URL already exists,
   * Direct reuse is available to avoid redundant loading. GIF reuses the same playback handle and its current frame texture.
   *
   * @param url Resource URL
   * @param type Resource type (image / video)
   * @param colorAdjustment Reusable color parameters for the image, only for images with consistent coloring.
   * @returns The resource entries that match; return `undefined` if no match is found.
   */
  findLoadedAssetByUrl (url: string, type: AssetType.IMAGE | AssetType.VIDEO, colorAdjustment?: SpriteColorAdjustment): ImageAssetEntry | VideoAssetEntry | undefined {
    for (const asset of this.assets.values()) {
      if (asset.url !== url || asset.type !== type) {
        continue;
      }
      if (asset.type === AssetType.IMAGE && asset.texture) {
        if (JSON.stringify(normalizeSpriteColorAdjustment(asset.colorAdjustment)) !== JSON.stringify(normalizeSpriteColorAdjustment(colorAdjustment))) {
          continue;
        }

        return asset;
      }
      if (asset.type === AssetType.VIDEO && asset.gpuAsset) {
        return asset;
      }
    }

    return undefined;
  }

  /** Read snapshots by type, preserving fields of extended types. */
  getAssetsByType<K extends AssetKind> (type: K): readonly Readonly<ArtisAssetMap[K]>[] {
    const result: Readonly<ArtisAssetMap[K]>[] = [];

    for (const asset of this.assets.values()) {
      if (asset.type === type) {
        result.push(this.snapshot(asset as ArtisAssetMap[K]));
      }
    }

    return result;
  }

  /** Enumerate all resources, including loading items. */
  getAllAssets (): readonly Readonly<AssetEntry>[] {
    return Array.from(this.assets.values(), asset => this.snapshot(asset));
  }

  /** Bind references without side effects. */
  bindAssetToElement (assetId: string, elementId: string): void {
    const users = this.users.get(assetId);

    if (!users) { return; }
    let bindings = this.elementBindings.get(elementId);

    if (!bindings) {
      bindings = new Set();
      this.elementBindings.set(elementId, bindings);
    }
    this.pendingPurge.delete(assetId);
    bindings.add(assetId);
    users.add(elementId);
  }

  /** Unbind all resources from the element. */
  unbindElement (elementId: string): void {
    for (const id of this.elementBindings.get(elementId) ?? []) {
      this.users.get(id)?.delete(elementId);
    }
    this.elementBindings.delete(elementId);
  }

  /** Remove a reference relationship. */
  unbindAssetFromElement (assetId: string, elementId: string): void {
    const bindings = this.elementBindings.get(elementId);

    bindings?.delete(assetId);
    if (bindings?.size === 0) {
      this.elementBindings.delete(elementId);
    }
    this.users.get(assetId)?.delete(elementId);
  }

  /**
   * Replace the reference of a specified element atomically. First, validate the entire resource, handling repeated elements according to the last declaration.
   * When `purge` is true, only the cache is purged if it no longer has a reference to the last item.
   */
  updateBindings (updates: readonly AssetBindingUpdate[], purge = false): void {
    this.assertActive();
    const next = new Map<string, Set<string>>();
    const removed = new Set<string>();

    for (const { elementId, assetIds } of updates) {
      for (const id of assetIds) {
        if (!this.assets.has(id)) { throw new Error(`[AssetManager] Unknown asset: ${id}`); }
      }
      next.set(elementId, new Set(assetIds));
    }
    for (const [elementId, ids] of next) {
      const current = this.elementBindings.get(elementId);

      for (const id of current ?? []) {
        if (!ids.has(id)) {
          this.unbindAssetFromElement(id, elementId);
          removed.add(id);
        }
      }
      for (const id of ids) {
        if (current?.has(id) !== true) { this.bindAssetToElement(id, elementId); }
      }
    }
    if (purge) { this.unloadMany(removed, true); }
  }

  /** @internal Read references for synchronous serialization and source changes without copying shared resources' entire reference lists. */
  getBoundAssets (elementId: string): readonly Readonly<AssetEntry>[] {
    const result: AssetEntry[] = [];

    for (const id of this.elementBindings.get(elementId) ?? []) {
      const asset = this.assets.get(id);

      if (asset) { result.push(asset); }
    }

    return result;
  }

  /** Read all resources bound to the specified element. */
  getAssetsByElementId (elementId: string): readonly Readonly<AssetEntry>[] {
    return this.getBoundAssets(elementId).map(entry => this.snapshot(entry));
  }

  /** @internal Animation frames and source changes read references only within this synchronous operation. */
  getAssetUsers (assetId: string): ReadonlySet<string> | undefined {
    return this.users.get(assetId);
  }

  private finishPurge (id: string): void {
    if (this.pendingPurge.delete(id) && this.users.get(id)?.size === 0) { this.unloadAsset(id); }
  }

  private unloadMany (ids: Iterable<string>, onlyUnbound = false): void {
    const errors: unknown[] = [];

    for (const id of ids) {
      if (onlyUnbound) {
        if (this.users.get(id)?.size !== 0) { continue; }
        if (this.assets.get(id)?.state === AssetLoadState.LOADING) {
          this.pendingPurge.add(id);
          continue;
        }
      }
      try { this.unloadAsset(id); } catch (error) { errors.push(error); }
    }
    if (errors.length) { throw new AggregateError(errors, '[AssetManager] dispose failed'); }
  }

  private isUnused (entry: AssetEntry): boolean {
    return entry.state !== AssetLoadState.LOADING && this.users.get(entry.id)?.size === 0;
  }

  /** Return entries with no references and not in the loading state. */
  getUnusedAssets (): readonly Readonly<AssetEntry>[] {
    return [...this.assets.values()].filter(asset => this.isUnused(asset)).map(asset => this.snapshot(asset));
  }

  /** Clean up unused cached resources. External resources are removed only to unregister them, not to release their underlying objects. */
  purgeUnused (type?: AssetKind): void {
    this.unloadMany([...this.assets.values()].filter(asset =>
      (type === undefined || asset.type === type) && this.isUnused(asset),
    ).map(asset => asset.id));
  }

  /**
   * @internal
   * Update the GPU Texture for resources (Player needs to re-bind after scene reconstruction).
   *
   * @param assetId Resource ID
   * @param texture "New Texture"
   * @returns Replace the texture of the previous image so that it can be updated synchronously by the Sprite that shares this image.
   */
  updateTexture (assetId: string, texture: Texture): Texture | null | undefined {
    const asset = this.assets.get(assetId);

    if (!asset) {
      return;
    }

    if (asset.type === AssetType.IMAGE) {
      const previous = asset.texture;

      asset.texture = texture;

      return previous;
    } else if (asset.type === AssetType.VIDEO) {
      asset.gpuAsset = texture;
    }
  }

  /** @internal Before the async plugin exits, synchronizely close the write entry, preserving the existing resources for them to clean up. */
  beginDispose (): void {
    if (this.closing) { return; }
    this.closing = true;
    for (const record of this.customAssets.values()) { record.controller?.abort(); }
    for (const controller of this.effectLoadControllers.values()) { controller.abort(); }
  }

  /** @internal Wait for SDK resources to be released even after cancellation. Report errors upon timeout, and recover results from the loading task upon lateness. */
  async waitForCleanup (): Promise<void> {
    if (this.pendingCleanup.size) {
      let timer: ReturnType<typeof setTimeout> | undefined;

      try {
        await Promise.race([
          Promise.allSettled(this.pendingCleanup),
          new Promise<void>((_resolve, reject) => {
            timer = setTimeout(() => reject(new Error('[AssetManager] Adapter cleanup timed out after 5s')), 5000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
    if (this.cleanupErrors.length) { throw new AggregateError(this.cleanupErrors, '[AssetManager] adapter cleanup failed'); }
  }

  /**
   * @internal
   * Destroy the resource manager, cancel the in-progress animation request, and release all textures, GIF frames, and binding relationships.
   * Repeating calls without side effects.
   */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.beginDispose();
    try {
      this.unloadMany(this.assets.keys());
    } finally {
      this.adapters.clear();
      this.effectLoadControllers.clear();
      this.effectLoadTasks.clear();
      this.elementBindings.clear();
    }
  }

  /**
   * @internal
   * Release the texture held by the image or video and clear the runtime references in the resource list.
   * GIF stops listening to its own handle and releases all texture frames to avoid releasing the current frame individually again.
   *
   * @param asset Item resource
   */
  private releaseGpuResource (asset: AssetEntry): void {
    if (asset.type === AssetType.IMAGE) {
      if (asset.animation) {
        asset.animation.dispose();
        asset.animation = undefined;
      } else {
        asset.texture?.dispose();
      }
      asset.texture = null;
    } else if (asset.type === AssetType.VIDEO && asset.gpuAsset) {
      asset.gpuAsset.dispose();
      asset.gpuAsset = null;
    }
  }

  /**
   * @internal
   * Generate a unique resource ID.
   *
   * @returns The ID string follows the format `asset_<timestamp>_<rand>`.
   */
  private generateId (): string {
    return `asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  /**
   * @internal
   * Infer resource type from the URL suffix; fall back to EFFECT when unrecognized.
   *
   * @param url Resource URL
   * @returns Inferred resource type
   */
  private inferType (url: string): AssetType {
    const extension = resourceExtension(url);

    if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'avif'].includes(extension)) {
      return AssetType.IMAGE;
    }
    if (['mp4', 'webm', 'mov', 'avi'].includes(extension)) {
      return AssetType.VIDEO;
    }
    if (['mp3', 'wav', 'ogg', 'aac', 'flac'].includes(extension)) {
      return AssetType.AUDIO;
    }
    if (['ttf', 'otf', 'woff', 'woff2'].includes(extension)) {
      return AssetType.FONT;
    }

    return AssetType.EFFECT;
  }
}
