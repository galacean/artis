import { LoadingTextTipType, Vector2 } from '../../shared';
import type { LoadingManager, LoadingItemOptions, Texture } from '../../shared';
import type { LoadingImageLoader, LoadingImageResource } from '../asset/load-sprite-texture';
import type { LoadingImageType, LoadingTipsOptions, LoadingTipsUpdate, LoadingTipLayout, LoadingTips } from '../types';

type ImageRequest = {
  url: string;
  imageType?: LoadingImageType;
  abort: AbortController;
  ready: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
  state: 'pending' | 'ready' | 'failed';
  resource?: LoadingImageResource;
  texture?: Texture;
};

type TipEntry = {
  runtimeId: string;
  owner: symbol;
  options: LoadingTips & LoadingTipLayout;
  image?: ImageRequest;
};

/** @internal Tasks may operate only on hints they still own. */
export interface LoadingTipSession {
  readonly ready: Promise<void>;
  readonly active: boolean;
  update (options: LoadingTipsUpdate): Promise<void>;
  close (): void;
}

/** @internal The business service uses `elementId` to operate on the prompt without relying on runtime resource management extensions. */
export type LoadingTipPort = Pick<LoadingTipController, 'open' | 'begin' | 'update' | 'has' | 'close' | 'clear'>;

/** @internal Hold onto the request for hints, animations, and task associations. Project text or loaded textures onto the runtime. */
export class LoadingTipController {
  private readonly entries = new Map<string, TipEntry>();
  private disposed = false;
  private clearing = false;

  /** @param manager The display collection is shown at runtime. @param loadImage Artis image loader @param toRuntimeId elementId to instance ID mapping */
  constructor (
    private readonly manager: LoadingManager,
    private readonly loadImage: LoadingImageLoader,
    private readonly toRuntimeId: (id: string) => string,
  ) { }

  /** New prompt for the source; requests from the same origin or animations can continue to be reused. @param id Element ID @param options Prompt content */
  open (id: string, options: LoadingTipsOptions = {}): Promise<void> {
    return this.begin(id, options).ready;
  }

  /** Create a session that prevents old prompts from covering new ones. @param id Element ID @param options Prompt content */
  begin (id: string, options: LoadingTipsOptions = {}): LoadingTipSession {
    const owner = Symbol(id);
    let entry = this.entries.get(id);

    if (!this.disposed && !this.clearing) {
      const runtimeId = this.toRuntimeId(id);

      if (entry && entry.runtimeId !== runtimeId) {
        this.close(id);
        entry = undefined;
      }
      entry ??= { runtimeId, owner, options: { type: 'text', text: '' } };
      entry.owner = owner;
      this.entries.set(id, entry);
    }
    const current = entry;
    const active = () => current !== undefined && !this.disposed && this.entries.get(id) === current && current.owner === owner;
    const ready = active() ? this.write(id, current!, options, false) : Promise.resolve();

    return {
      ready,
      get active () { return active(); },
      update: next => active() ? this.write(id, current!, next, true) : Promise.resolve(),
      close: () => { if (active()) { this.close(id); } },
    };
  }

  /** Update contents/layout while preserving task ownership; do not reopen closed hints. @param id Item ID @param options Contents or layout */
  update (id: string, options: LoadingTipsUpdate): Promise<void> {
    const entry = this.entries.get(id);

    return entry && !this.disposed ? this.write(id, entry, options, true) : Promise.resolve();
  }

  /** Does Artis manage any notifications? @param id Element ID */
  has (id: string): boolean {
    return this.entries.has(id);
  }

  /** First, revoke the commit rights, then remove the projection, and finally release the resources. @param id Element ID */
  close (id: string): void {
    if (this.disposed || this.clearing) { return; }
    const entry = this.entries.get(id);

    this.entries.delete(id);
    try {
      this.manager.delete(entry?.runtimeId ?? this.toRuntimeId(id));
    } finally {
      this.release(entry?.image);
    }
  }

  /** Clear the prompt when switching scenarios; any old session, image, and animation callbacks are immediately invalidated. */
  clear (): void {
    if (this.clearing) { return; }
    this.clearing = true;
    const entries = [...this.entries.values()];
    const ids = this.manager.ids;
    const errors: unknown[] = [];
    const run = (action: () => void) => {
      try { action(); } catch (error) { errors.push(error); }
    };

    this.entries.clear();
    try {
      for (const id of ids) { run(() => this.manager.delete(id)); }
      for (const entry of entries) { run(() => this.release(entry.image)); }
    } finally {
      this.clearing = false;
    }
    if (errors.length) { throw new AggregateError(errors, 'Loading tips cleanup failed'); }
  }

  /** Synchronize to prohibit new prompts and release all own resources; repeat calls are safe. */
  dispose (): void {
    if (this.disposed) { return; }
    this.disposed = true;
    this.clear();
  }

  /** Merge layout, replace content, and invalidate old image requests. */
  private write (id: string, entry: TipEntry, options: LoadingTipsUpdate, preserveContent: boolean): Promise<void> {
    const previous = entry.options;
    const keepContent = preserveContent && options.type === undefined && !Object.hasOwn(options, 'text');
    // Fixed size and adaptive icons both allow explicit `position: undefined` to restore centering.
    const resetPosition = (options.type === 'image' || previous.type === 'image')
      && Object.hasOwn(options, 'position') && options.position === undefined;
    const layout: LoadingTipLayout = {
      position: resetPosition ? undefined : options.position?.clone() ?? previous.position,
      loadingBox: options.loadingBox?.clone() ?? previous.loadingBox,
      clearSelected: options.clearSelected ?? previous.clearSelected,
    };

    const content: LoadingTips = keepContent ? previous
      : options.type === 'image' ? options : { type: 'text', text: options.text ?? '' };

    if (content.type === 'image') {
      const size = keepContent && !Object.hasOwn(options, 'iconSize') ? content.iconSize : options.iconSize;
      const iconSize = size && Number.isFinite(size.width) && size.width > 0 && Number.isFinite(size.height) && size.height > 0
        ? { width: size.width, height: size.height } : undefined;

      entry.options = { ...content, ...layout, iconSize };
    } else {
      entry.options = { ...content, ...layout };
    }
    const next = entry.options;
    const previousImage = entry.image;
    const reuse = next.type === 'image' && previousImage?.url === next.url && previousImage.imageType === next.imageType
      && (previousImage.state !== 'failed' || keepContent);

    if (!reuse) {
      entry.image = undefined;
      // Separate cancellation of waiting from resource disposal; do not release displayed textures before replacing the projection.
      previousImage?.resolve();
      previousImage?.abort.abort();
      if (next.type === 'image') {
        let resolve!: () => void;
        let reject!: (error: unknown) => void;
        const ready = new Promise<void>((_resolve, _reject) => { resolve = _resolve; reject = _reject; });

        // The caller of `begin` can later subscribe to `ready`; the Promise retains the failure result.
        void ready.catch(() => { });
        entry.image = { url: next.url, imageType: next.imageType, abort: new AbortController(), ready, resolve, reject, state: 'pending' };
      }
    }
    const request = entry.image;

    try {
      this.project(entry);
    } finally {
      if (!reuse) { this.release(previousImage); }
    }
    if (!reuse && request && this.isCurrent(id, entry, request)) {
      void this.load(id, entry, request);
    }

    return request && (!reuse || request.state !== 'failed') ? request.ready : Promise.resolve();
  }

  /** Pass the current frame and display dimensions to the LoadingGizmo, and do not re-load the texture on layout changes. */
  private project (entry: TipEntry): void {
    const { runtimeId, options } = entry;
    const { position, loadingBox, clearSelected } = options;
    const iconSize = options.type === 'image' ? options.iconSize : undefined;
    const layout = { position, loadingBox, clearSelected };
    const texture = entry.image?.texture;
    const projected: LoadingItemOptions = texture
      ? { type: LoadingTextTipType.TEXTURE, texture, size: iconSize && new Vector2(iconSize.width, iconSize.height), ...layout }
      : { type: LoadingTextTipType.TEXT, text: options.type === 'text' ? options.text : options.fallbackText ?? '', ...layout };
    const current = this.manager.get(runtimeId);

    if (!current) {
      this.manager.add(runtimeId, projected);

      return;
    }
    // update inherits the old layout. Clear reset values so toggling hints cannot trigger extra loading.change events.
    if (current.position && !position) { current.position = undefined; }
    if (current.type === LoadingTextTipType.TEXTURE && current.size && !iconSize) { current.size = undefined; }
    this.manager.update(runtimeId, projected);
  }

  /** Separate image-request identity from task ownership so a new task with the same URL and format can reuse the old request. */
  private isCurrent (id: string, entry: TipEntry, request: ImageRequest): boolean {
    return !this.disposed && this.entries.get(id) === entry && entry.image === request;
  }

  /** Receive the first frame and play; release late results even when cancellation is impossible. */
  private async load (id: string, entry: TipEntry, request: ImageRequest): Promise<void> {
    try {
      const resource = await this.loadImage(request.url, { imageType: request.imageType, signal: request.abort.signal });

      if (!this.isCurrent(id, entry, request)) {
        resource.dispose();

        return;
      }
      request.resource = resource;
      request.texture = resource.texture;
      request.state = 'ready';
      this.project(entry);
      // A change event may synchronously close or replace the hint; do not start animation afterward in that case.
      if (this.isCurrent(id, entry, request)) {
        resource.start?.(texture => {
          if (!this.isCurrent(id, entry, request) || texture === request.texture) { return; }
          request.texture = texture;
          this.project(entry);
        });
      }
      request.resolve();
    } catch (error) {
      if (!this.isCurrent(id, entry, request)) { return; }
      request.state = 'failed';
      request.texture = undefined;
      const resource = request.resource;
      const errors = [error];

      request.resource = undefined;
      try { this.project(entry); } catch (projectionError) { errors.push(projectionError); }
      try { resource?.dispose(); } catch (cleanupError) { errors.push(cleanupError); }
      request.reject(errors.length === 1 ? error : new AggregateError(errors, 'Loading image failed'));
    }
  }

  /** End the wait, stop the animation, and release the texture held by the prompt. */
  private release (request?: ImageRequest): void {
    if (!request) { return; }
    request.resolve();
    request.abort.abort();
    const resource = request.resource;

    request.resource = undefined;
    request.texture = undefined;
    resource?.dispose();
  }
}
