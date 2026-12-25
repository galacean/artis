import type { LoadingTips, LoadingTipsOptions } from '../../types/item-property';
import type { LoadingTipSession } from '../../gizmo/loading-tip-controller';
import { AssetType } from '../../asset';
import type { AssetManager } from '../../asset';
import { isVideoItem, isSpriteItem, isEffectsItem } from '../../item';
import type { ArtisItem, VideoItem, EffectsItem } from '../../item';
import { PerfPhase } from '../../quality/perf-monitor';
import { syncSceneRenderOrder } from '../../renderer/player/sync-scene-render-order';
import { DEFAULT_ITEM_ERROR_TEXT, normalizeSpriteColorAdjustment } from '../../types';
import type { AssetLoadResult, ItemErrorCreateEventInfo, SpriteColorAdjustment } from '../../types';
import { createResourceError, getResourceErrorDetails, normalizeResourceError } from '../../asset/resource-error';
import { Vector2, VideoComponent, getPlayerItemById } from '../../../shared';
import type { VFXItem, spec } from '../../../shared';
import type {
  EffectsAssetLoadOptions,
  FrameAssetLoadOptions,
  ItemAssetLoadOptions,
  ItemAssetRequestOptions,
  ItemResourceMutationOptions,
  ItemResourceReplacementOptions,
  ItemVideoContentPatch,
  ItemResourceServiceOptions,
  ItemOperationFailureSink,
  SpriteSourceOptions,
} from './types';

/**
 * @internal
 * Coordinate loading, source switching, runtime state, and data submission.
 */
export class ItemResourceService {
  private readonly options: ItemResourceServiceOptions;
  private requestSequence = 0;
  private readonly requestByItem = new Map<string, number>();
  private readonly loadingSessions = new Map<string, LoadingTipSession>();
  private readonly observedLoadingRequests = new WeakSet<Promise<void>>();
  /** Already published creation failures; prevent repeated notifications when an import command writes back the same error again. */
  private readonly reportedCreationErrors = new WeakMap<ArtisItem, Error>();

  /**
   * Create a resource author.
   * @param options Run-time dependencies
   */
  constructor (options: ItemResourceServiceOptions) {
    this.options = options;
  }

  /**
   * Disable the ability to submit all asynchronous source requests on the element.
   * @param id Item ID
   */
  cancelPendingRequests (id: string): void {
    this.requestByItem.delete(id);
    this.loadingSessions.delete(id);
  }

  /** Start the scenario replacement process by revoking the submit rights of the old task and releasing all notifications. */
  resetLoadingFeedback (): void {
    this.requestByItem.clear();
    this.loadingSessions.clear();
    this.options.loadingTips.clear();
  }

  /** Restore the application to its new state and rebuild the pending or error state persistently. */
  restoreLoadingFeedback (): void {
    for (const item of this.options.store.items) {
      if (item.pendingResource === true || item.errorState) {
        this.syncLoadingFeedback(item);
      }
    }
  }

  /** Read the state of the element; return `undefined` when the element does not exist. @param id The ID of the element. */
  getItemErrorState (id: string): boolean | undefined {
    const item = this.getItem(id);

    return item ? item.errorState : undefined;
  }

  /** Set the runtime error state and immediately synchronize the overlay; do not generate creation failure events or history. @param id Element ID @param state Whether to enter the error state */
  setItemErrorState (id: string, state: boolean): boolean {
    const item = this.getItem(id);

    if (!item) {
      return false;
    }
    item.errorState = state;
    if (!state) {
      item.loadError = null;
      this.reportedCreationErrors.delete(item);
    }
    this.syncLoadingFeedback(item);

    return true;
  }

  /** Read the error message for when the element is no longer valid; return `undefined` when the element does not exist. @param id The ID of the element. */
  getItemErrorText (id: string): string | undefined {
    const item = this.getItem(id);

    return item ? item.property.errorText ?? DEFAULT_ITEM_ERROR_TEXT : undefined;
  }

  /** Update persistent error text and refresh the error overlay; undefined restores the default. @param id Item ID @param text Error text */
  setItemErrorText (id: string, text?: string): boolean {
    const item = this.getItem(id);

    if (!item) {
      return false;
    }
    const snapshots = this.options.mutationPort.snapshot([id]);

    if (text === undefined) {
      delete item.property.errorText;
    } else {
      item.property.errorText = text;
    }
    this.options.mutationPort.recordDiff(snapshots);
    if (item.errorState) {
      this.syncLoadingFeedback(item);
    }

    return true;
  }

  /** Set the loading to the current runtime state, with error messages prioritizing over normal loading messages. @param item The current element. */
  private syncLoadingFeedback (item: ArtisItem): void {
    const session = this.loadingSessions.get(item.id);

    if (session && !session.active) { return; }

    if (!item.errorState && item.pendingResource !== true && !this.requestByItem.has(item.id)) {
      this.options.loadingTips.close(item.id);
      if (this.loadingSessions.get(item.id) === session) { this.loadingSessions.delete(item.id); }

      return;
    }
    if (session) {
      this.observeLoadingRequest(session.update(this.getLoadingOptions(item)));
    } else {
      this.beginLoading(item.id);
    }
  }

  /** The failure of an image affects the prompt; the error text for business resource errors is still displayed. */
  private getLoadingOptions (item?: ArtisItem): LoadingTipsOptions {
    if (item?.errorState === true) { return { text: item.property.errorText ?? DEFAULT_ITEM_ERROR_TEXT }; }

    return item?.property.loadingTips ?? { text: '' };
  }

  /** Subscribe to the error channel only once when reusing the same image request. */
  private observeLoadingRequest (ready: Promise<void>): void {
    if (this.observedLoadingRequests.has(ready)) { return; }
    this.observedLoadingRequests.add(ready);
    void ready.catch(error => this.options.emitResourceError(error instanceof Error ? error : new Error(String(error)), 'loadingTips'));
  }

  /** When obtaining new business tasks, do not wait for the prompt image when loading business resources. */
  private beginLoading (id: string): LoadingTipSession {
    const session = this.options.loadingTips.begin(id, this.getLoadingOptions(this.getItem(id)));

    if (session.active) { this.loadingSessions.set(id, session); }
    this.observeLoadingRequest(session.ready);

    return session;
  }

  /** The creation of a convergence failed and notifies the host after the overlay is updated. @param item The current element @param error The original exception @param source The source of the failure @param commandId The associated command @param resourceUrl The failure resource address @param reportResourceError Whether to report general resource errors simultaneously */
  private failCreation (item: ArtisItem, error: unknown, source: ItemErrorCreateEventInfo['source'], commandId: string, resourceUrl?: string, reportResourceError = true, failureSink?: ItemOperationFailureSink): void {
    const normalized = normalizeResourceError(error);
    const resourceDetails = getResourceErrorDetails(normalized);
    const alreadyReported = this.reportedCreationErrors.get(item) === normalized;

    item.pendingResource = false;
    item.loadError = normalized;
    item.errorState = true;
    this.syncLoadingFeedback(item);
    if (alreadyReported) {
      return;
    }
    this.reportedCreationErrors.set(item, normalized);
    const info: ItemErrorCreateEventInfo = {
      id: item.id,
      type: item.type,
      error: normalized,
      errorText: item.property.errorText ?? DEFAULT_ITEM_ERROR_TEXT,
      source,
      ...resourceDetails,
      ...(resourceUrl === undefined ? {} : { resourceUrl }),
      commandId,
    };

    const reported = reportResourceError ? this.options.emitResourceError(normalized, commandId) ?? true : undefined;

    failureSink?.({ error: normalized, reason: error, itemId: item.id, resource: { ...resourceDetails, resourceUrl }, reported });
    this.options.emitItemErrorCreate?.(info);
  }

  /**
   * Update the loading prompt configuration and refresh the pending resource overlay.
   * @param id Item ID
   * @param tips Clear undefined configuration; display prompt content.
   */
  updateItemLoadingTips (id: string, tips?: LoadingTips): void {
    const item = this.getItem(id);

    if (!item) { return; }
    const snapshots = this.options.mutationPort.snapshot([id]);

    item.property.loadingTips = tips;
    this.options.mutationPort.recordDiff(snapshots);
    this.syncLoadingFeedback(item);
  }

  /**
   * Execute resource tasks within the loading feedback and performance timing ranges.
   * @param id Item ID
   * @param task Resource task
   * @param shouldClear Does the current task still have the permission to clean up loading?
   */
  async withLoading<T> (
    id: string,
    task: () => Promise<T>,
    shouldClear: () => boolean = () => true,
  ): Promise<T> {
    const session = this.beginLoading(id);

    this.options.getPerfMonitor()?.mark(`asset:${id}`);
    try {
      return await task();
    } finally {
      this.options.getPerfMonitor()?.measure(`asset:${id}`, PerfPhase.RESOURCE_LOAD, { itemId: id });
      if (shouldClear() && session.active) {
        const item = this.getItem(id);

        if (item?.errorState === true || item?.pendingResource === true) {
          this.syncLoadingFeedback(item);
        } else {
          session.close();
        }
      }
      if (!session.active && this.loadingSessions.get(id) === session) { this.loadingSessions.delete(id); }
    }
  }

  /**
   * Load the first image or video and transition to the resource loading state.
   * @param id Item ID
   * @param url Get the resource address.
   * @param options Resource type and color options
   */
  async loadInitialItemAsset (id: string, url: string, options: ItemAssetLoadOptions = {}): Promise<void> {
    const failureSink = this.options.captureFailureSink?.();
    const item = this.getItem(id);

    if (!item) {
      return;
    }
    const requestId = ++this.requestSequence;

    this.requestByItem.set(id, requestId);
    this.reportedCreationErrors.delete(item);
    /** Allow commits only from the current creation generation and its original data item. */
    const isCurrent = (): boolean =>
      this.requestByItem.get(id) === requestId && this.getItem(id) === item;

    try {
      await this.withLoading(id, /** Load and submit the result before clearing the loading. */ async () => {
        try {
          const result = await this.options.assetPort.loadItemAsset(id, url, { ...options, shouldApply: isCurrent });

          if (!isCurrent()) {
            return;
          }
          if (!result.success) {
            const resourceError = createResourceError(result.error ?? new Error(`Failed to load resource: ${url}`), {
              requestUrl: result.requestUrl,
              resourceUrl: result.resourceUrl ?? url,
              status: result.status,
              statusText: result.statusText,
            });

            this.failCreation(item, resourceError, 'resource-load', `resource-load:${id}`, url, true, failureSink);

            return;
          }
          item.errorState = false;
          item.loadError = null;
          item.pendingResource = false;
          this.reportedCreationErrors.delete(item);
          if (isVideoItem(item)) {
            this.applyVideoInitProps(id, item);
          }
          this.options.applyAutoSizeByElementAsset(id);
        } catch (error) {
          if (!isCurrent()) {
            return;
          }
          this.failCreation(item, error, 'resource-load', `resource-load:${id}`, url, true, failureSink);
          throw error;
        }
      }, isCurrent);
    } finally {
      if (isCurrent()) {
        this.requestByItem.delete(id);
      }
    }
  }

  /**
   * Load the initial animation and store the failure result in the element's state.
   * @param id Item ID
   * @param effects "Animate address or scene"
   * @param options Load animation options
   */
  async loadInitialEffectsAsset (
    id: string,
    effects: string | spec.JSONScene,
    options: Omit<EffectsAssetLoadOptions, 'shouldApply'>,
  ): Promise<void> {
    const failureSink = this.options.captureFailureSink?.();
    const item = this.getItem(id);

    if (!item) {
      return;
    }
    const requestId = ++this.requestSequence;

    this.requestByItem.set(id, requestId);
    this.reportedCreationErrors.delete(item);
    /** Allow commits only from the current creation generation and its original data item. */
    const isCurrent = (): boolean =>
      this.requestByItem.get(id) === requestId && this.getItem(id) === item;

    try {
      await this.withLoading(id, /** Complete the animation creation and handle failures during the layer's lifecycle. */ async () => {
        try {
          await this.options.assetPort.loadEffectsAsset(id, effects, { ...options, shouldApply: isCurrent });
          if (isCurrent()) {
            // Effects sub-composite is delayed until the placeholder node is mounted. The priority is to complete drawing at the current playback position.
            syncSceneRenderOrder(this.options.renderer.player.getCompositions()[0], this.options.store.items);
            item.errorState = false;
            item.loadError = null;
            item.pendingResource = false;
            this.reportedCreationErrors.delete(item);
          }
        } catch (error) {
          if (isCurrent()) {
            this.failCreation(item, error, 'resource-load', `effects-load:${id}`, typeof effects === 'string' ? effects : undefined, true, failureSink);
          }
        }
      }, isCurrent);
    } finally {
      if (isCurrent()) {
        this.requestByItem.delete(id);
      }
    }
  }

  /**
   * Mark the empty source element as waiting for further source.
   * @param id Item ID
   */
  markResourcePending (id: string): void {
    const item = this.getItem(id);

    if (!item || !(isSpriteItem(item) || isVideoItem(item) || isEffectsItem(item))) {
      return;
    }
    item.pendingResource = true;
    item.errorState = false;
    this.reportedCreationErrors.delete(item);
    this.syncLoadingFeedback(item);
  }

  /**
   * Load the Frame sub-scene within the unified loading lifecycle.
   * @param id "Frame element ID"
   * @param scene Frame subscene
   * @param options Load options for sub-synthesis
   */
  async loadFrameAsset (
    id: string,
    scene: spec.JSONScene,
    options: Omit<FrameAssetLoadOptions, 'shouldApply'>,
  ): Promise<VFXItem | undefined> {
    const failureSink = this.options.captureFailureSink?.();
    const item = this.getItem(id);

    if (!item) {
      return undefined;
    }
    const requestId = ++this.requestSequence;

    this.requestByItem.set(id, requestId);
    this.reportedCreationErrors.delete(item);
    /** Allow commits only from the current creation generation and its original data item. */
    const isCurrent = (): boolean =>
      this.requestByItem.get(id) === requestId && this.getItem(id) === item;

    try {
      return await this.withLoading(id, /** Submit the Frame resource result. On failure, retain the error overlay and maintain the rejection contract. */ async () => {
        try {
          const result = await this.options.assetPort.loadFrameAsset(id, scene, { ...options, shouldApply: isCurrent });

          if (isCurrent()) {
            item.errorState = false;
            item.loadError = null;
            this.reportedCreationErrors.delete(item);
          }

          return result;
        } catch (error) {
          if (!isCurrent()) {
            return undefined;
          }
          this.failCreation(item, error, 'resource-load', `frame-load:${id}`, undefined, true, failureSink);
          throw error;
        }
      }, isCurrent);
    } finally {
      if (isCurrent()) {
        this.requestByItem.delete(id);
      }
    }
  }

  /**
   * Load image or video resources.
   * @param id Item ID
   * @param url Get the resource address.
   * @param options Load and submit options.
   */
  async loadItemAsset (
    id: string,
    url: string,
    options: ItemAssetLoadOptions & ItemAssetRequestOptions = {},
  ): Promise<AssetLoadResult> {
    return this.withLoading(
      id,
      () => this.options.assetPort.loadItemAsset(id, url, options),
      options.shouldApply,
    );
  }

  /**
   * Converge auto images or videos to native resource dimensions.
   * @param id Item ID
   */
  applyAutoSizeByElementAsset (id: string): void {
    const item = this.getItem(id);

    if (!item || (!isSpriteItem(item) && !isVideoItem(item)) || item.sizeMode !== 'auto') {
      return;
    }
    const assetType = isSpriteItem(item) ? AssetType.IMAGE : AssetType.VIDEO;
    const entry = this.assetManager.getBoundAssets(id).find(asset => asset.type === assetType) as
      | { width: number; height: number }
      | undefined;

    if (!entry) {
      return;
    }
    const { width, height } = entry;

    if (width <= 0 || height <= 0) {
      console.warn(`[ItemService] auto 收敛：资源 ${assetType} 原生尺寸为 0（id=${id}），维持占位尺寸。`);

      return;
    }
    if (item.property.width === width && item.property.height === height) {
      return;
    }
    const playerItem = this.options.findPlayerItemById(id);

    if (!playerItem) {
      return;
    }
    const snapshots = this.options.mutationPort.snapshot([id]);
    const worldSize = this.options.interactionService.getWorldSizeByPixelSize(new Vector2(width, height));

    item.property.width = width;
    item.property.height = height;
    playerItem.transform.setSize(worldSize.x, worldSize.y);
    playerItem.transform.updateLocalMatrix();
    this.options.animationRefresher.refreshByItem(this.options.renderer.player, playerItem);
    this.options.renderer.gotoEdit();
    this.options.mutationPort.recordDiff(snapshots);
  }

  /**
   * Set auto-generated images or videos to a fixed size.
   * @param id Item ID
   */
  markFixedSizeIfAuto (id: string): void {
    const item = this.getItem(id);

    if (!item || (!isSpriteItem(item) && !isVideoItem(item))) {
      return;
    }
    const snapshots = this.options.mutationPort.snapshot([id]);

    if (item.sizeMode === 'auto') {
      item.property.sizeMode = 'fixed';
    }
    this.options.mutationPort.recordDiff(snapshots);
  }

  /**
   * Query the last resource load error for an element.
   * @param id Item ID
   */
  getLoadError (id: string): Error | string | null | undefined {
    const item = this.getItem(id);

    return item ? item.loadError ?? null : undefined;
  }

  /**
   * log resource import failures and retain the error placeholder loading.
   * @param id Item ID
   * @param error Import failed reason
   * @param commandId ID of the command that triggered the failure.
   * @param resourceUrl The failure resource address; local file imports are not required.
   */
  markResourceImportFailed (id: string, error: unknown, commandId: string, resourceUrl?: string): void {
    const item = this.getItem(id);

    if (!item) {
      return;
    }
    this.failCreation(item, error, 'asset-import', commandId, resourceUrl);
  }

  /**
   * Cancel resource import and close the placeholder loading.
   * @param id Item ID
   */
  cancelResourceImport (id: string): void {
    const item = this.getItem(id);

    if (!item) {
      return;
    }
    this.cancelPendingRequests(id);
    item.pendingResource = false;
    item.loadError = null;
    item.errorState = false;
    this.reportedCreationErrors.delete(item);
    this.options.loadingTips.close(id);
  }

  /**
   * Update the image resources.
   * @param id Item ID
   * @param imageUrl The image address.
   * @param options Clear the color options
   */
  async updateSpriteImage (id: string, imageUrl: string, options: Pick<SpriteSourceOptions, 'clearColorAdjustment'> = {}): Promise<void> {
    if (options.clearColorAdjustment === true) {
      await this.replaceSpriteSource(id, imageUrl, options);

      return;
    }
    await this.replaceResource(id, imageUrl);
  }

  /**
   * Strictly replace the image source, preserving the tinting; fail with an error to roll back.
   * @param id Image element ID
   * @param imageUrl New image address
   * @param options Handle color adjustments options
   */
  async replaceSpriteSource (id: string, imageUrl: string, options: SpriteSourceOptions = {}): Promise<void> {
    const { clearColorAdjustment = false, colorAdjustment } = options;
    const item = this.getItem(id);
    const adjustment = clearColorAdjustment
      ? normalizeSpriteColorAdjustment()
      : colorAdjustment
        ? normalizeSpriteColorAdjustment({ ...(isSpriteItem(item) ? item.property.colorAdjustment : undefined), ...colorAdjustment })
        : (isSpriteItem(item) ? item.property.colorAdjustment : undefined);

    await this.replaceResource(id, imageUrl, {
      colorAdjustment: adjustment,
      throwOnError: true,
      commitColorAdjustment: clearColorAdjustment || colorAdjustment !== undefined,
    });
  }

  /** Strictly adjust the image tint; keep the old texture until the new texture is ready, without opening the loading. @param id Image element ID @param adjustment Incremental value to be combined with the current tint adjustment. */
  async updateSpriteColorAdjustment (id: string, adjustment: Partial<SpriteColorAdjustment>): Promise<void> {
    const item = this.getItem(id);

    if (!isSpriteItem(item)) {
      return;
    }
    await this.replaceResource(id, item.property.image, {
      feedback: 'none',
      colorAdjustment: normalizeSpriteColorAdjustment({ ...item.property.colorAdjustment, ...adjustment }),
      throwOnError: true,
      commitColorAdjustment: true,
    });
  }

  /**
   * Update video properties and optional resource addresses.
   * @param id Item ID
   * @param content Incremental video attribute changes
   */
  updateVideoContent (id: string, content: ItemVideoContentPatch): Promise<void> {
    const item = this.getItem(id);

    if (!isVideoItem(item)) {
      return Promise.resolve();
    }
    const playerItem = this.options.findPlayerItemById(id);

    if (!playerItem) {
      return Promise.resolve();
    }
    const snapshots = this.options.mutationPort.snapshot([id]);
    const videoComponent = playerItem.getComponent(VideoComponent);
    let completion = Promise.resolve();

    if (content.muted !== undefined) {
      item.property.muted = content.muted;
      videoComponent?.setMuted(content.muted);
    }
    if (content.volume !== undefined) {
      item.property.volume = content.volume;
      videoComponent?.setVolume(content.volume);
    }
    if (content.playbackRate !== undefined) {
      item.property.playbackRate = content.playbackRate;
      videoComponent?.setPlaybackRate(content.playbackRate);
    }
    if (content.transparent !== undefined) {
      item.property.transparent = content.transparent;
      try {
        ; (videoComponent as unknown as { setTransparent?: (value: boolean) => void })?.setTransparent?.(content.transparent);
      } catch {
        // The optional multimedia implementation may not support transparent videos.
      }
    }
    if (content.videoUrl !== undefined) {
      completion = this.replaceResource(id, content.videoUrl).then(() => undefined);
    }
    this.options.renderer.gotoEdit();
    this.options.mutationPort.recordDiff(snapshots);

    return completion;
  }

  /**
   * Update animation resources.
   * @param id Item ID
   * @param effectsUrl "Animate the effect address"
   */
  async updateEffectsSource (id: string, effectsUrl: string): Promise<void> {
    await this.replaceResource(id, effectsUrl);
  }

  /**
   * Silently replace online resources by element type.
   * @param id Item ID
   * @param newUrl New resource address
   * @param options Command record options
   */
  async replaceSourceSilent (
    id: string,
    newUrl: string,
    options: ItemResourceMutationOptions = {},
  ): Promise<boolean> {
    return this.replaceResource(id, newUrl, { ...options, feedback: 'pending-only' });
  }

  /**
   * Loop the source of images, videos, and animations.
   * @param id Item ID
   * @param rawUrl New resource address
   * @param options loading, tinting, failure handling, and command logging options
   */
  private async replaceResource (
    id: string,
    rawUrl: string | null | undefined,
    options: ItemResourceReplacementOptions = {},
  ): Promise<boolean> {
    const { feedback = 'always', colorAdjustment, throwOnError = false, commitColorAdjustment = false } = options;
    const failureSink = this.options.captureFailureSink?.();
    const mutationSink = options.mutationSink ?? this.options.mutationPort.captureSink();
    const item = this.getItem(id);

    if (!item || !(isSpriteItem(item) || isVideoItem(item) || isEffectsItem(item))) {
      return false;
    }
    const snapshots = this.options.mutationPort.snapshot([id]);
    const url = rawUrl?.trim() ?? '';
    const previousColorAdjustment = isSpriteItem(item) ? normalizeSpriteColorAdjustment(item.property.colorAdjustment) : undefined;
    const nextColorAdjustment = isSpriteItem(item) && colorAdjustment ? normalizeSpriteColorAdjustment(colorAdjustment) : previousColorAdjustment;
    const requestId = ++this.requestSequence;

    this.requestByItem.set(id, requestId);
    /** Check whether the current request still owns commit rights. */
    const isCurrent = (): boolean =>
      this.requestByItem.get(id) === requestId && this.getItem(id) === item;

    if (!url) {
      if (isSpriteItem(item)) {
        item.property.image = '';
        if (commitColorAdjustment && nextColorAdjustment) {
          item.property.colorAdjustment = nextColorAdjustment;
        }
      } else if (isVideoItem(item)) {
        item.property.video = '';
      } else {
        item.property.effects = '';
      }
      item.pendingResource = true;
      item.loadError = null;
      item.errorState = false;
      this.reportedCreationErrors.delete(item);
      this.beginLoading(id);

      if (isCurrent()) { this.requestByItem.delete(id); }
      this.options.mutationPort.recordDiff(snapshots, mutationSink);

      return true;
    }

    const wasPending = item.pendingResource === true || item.loadError != null || item.errorState;

    // Silent tasks may replace existing automatic hints but cannot take over hints explicitly opened by the caller.
    const showLoading = feedback === 'always' || (feedback === 'pending-only' && wasPending) || this.loadingSessions.get(id)?.active === true;
    const session = showLoading ? this.beginLoading(id) : undefined;

    try {
      if (isSpriteItem(item)) {
        const applied = await this.options.assetPort.updateSpriteImage(id, url, {
          shouldApply: isCurrent,
          colorAdjustment: nextColorAdjustment,
        });

        if (!applied) {
          if (!isCurrent()) {
            return false;
          }
          throw new Error(`Sprite 换源失败（资源层未能应用贴图）。url=${url}`);
        }
      } else if (isVideoItem(item)) {
        const applied = await this.options.assetPort.switchVideoAsset(id, url, { shouldApply: isCurrent });

        if (!applied) {
          if (!isCurrent()) {
            return false;
          }
          throw new Error(`Video 换源失败（资源层未能应用贴图）。url=${url}`);
        }
      } else if (!await this.replaceEffectsResource(item, url, { shouldApply: isCurrent })) {
        return false;
      }

      if (!isCurrent()) {
        return false;
      }
      if (isSpriteItem(item)) {
        item.property.image = url;
        if (commitColorAdjustment && nextColorAdjustment) {
          item.property.colorAdjustment = nextColorAdjustment;
        }
        this.options.applyAutoSizeByElementAsset(id);
      } else if (isVideoItem(item)) {
        item.property.video = url;
        this.options.applyAutoSizeByElementAsset(id);
      } else if (item.property.autoFit === true) {
        this.options.syncAllItemsFromPlayer();
      }
      if (wasPending || item.pendingResource !== undefined) {
        item.pendingResource = false;
      }
      item.loadError = null;
      item.errorState = false;
      this.reportedCreationErrors.delete(item);
      this.options.renderer.gotoEdit(undefined, isEffectsItem(item) ? this.options.store.items : undefined);
      this.options.mutationPort.recordDiff(snapshots, mutationSink);

      return true;
    } catch (error) {
      if (!isCurrent()) {
        return false;
      }
      const loadError = normalizeResourceError(error);

      if (wasPending || item.pendingResource !== undefined) {
        item.pendingResource = false;
      }
      item.loadError = loadError;
      console.error(`[ItemService] 资源换源失败(id=${id}, url=${url}):`, error);
      const reported = this.options.emitResourceError(loadError, `resource-replace:${id}`) ?? true;

      failureSink?.({ error: loadError, itemId: id, resource: { ...getResourceErrorDetails(loadError), resourceUrl: url }, reported });
      if (throwOnError) {
        item.errorState = false;
        item.pendingResource = false;
        if (isSpriteItem(item) && previousColorAdjustment) {
          item.property.colorAdjustment = previousColorAdjustment;
        }
        throw loadError;
      }

      return false;
    } finally {
      if (isCurrent()) {
        this.requestByItem.delete(id);
        if (session?.active === true) {
          this.syncLoadingFeedback(item);
        }
      }
      if (session && !session.active && this.loadingSessions.get(id) === session) {
        this.loadingSessions.delete(id);
      }
    }
  }

  /**
   * Submit candidate animation sub-composites for processing, and restore the old state on failure.
   * @param item Data element for animation effects.
   * @param url New animation address
   * @param options Submit options for the request.
   */
  private async replaceEffectsResource (
    item: EffectsItem,
    url: string,
    options: Required<ItemAssetRequestOptions>,
  ): Promise<boolean> {
    const { shouldApply: isCurrent } = options;
    const id = item.id;
    const oldSubCompositionItemId = item.subCompositionItemId;
    const oldEffectsScene = item.effectsScene;
    const oldWidth = item.property.width;
    const oldHeight = item.property.height;
    const oldEffectAssets = this.assetManager.getBoundAssets(id).filter(asset => asset.type === AssetType.EFFECT);
    const oldEffectAssetIds = new Set(oldEffectAssets.map(asset => asset.id));
    const autoFit = item.property.autoFit ?? false;
    const { width, height } = item.property;
    const worldSizeVector = this.options.interactionService.getWorldSizeByPixelSize(new Vector2(width, height));
    const worldSize: [number, number] = [worldSizeVector.x, worldSizeVector.y];

    try {
      await this.options.assetPort.loadEffectsAsset(id, url, {
        name: '动效',
        worldSize,
        autoFit,
        shouldApply: isCurrent,
      });
      if (!isCurrent()) {
        return false;
      }
      const composition = this.options.renderer.player.getCompositions()[0];
      const newSubCompositionItemId = item.subCompositionItemId;

      if (composition != null && oldSubCompositionItemId && oldSubCompositionItemId !== newSubCompositionItemId) {
        getPlayerItemById(composition, oldSubCompositionItemId)?.dispose();
      }
      const retainedIds = new Set(
        this.assetManager
          .getBoundAssets(id)
          .filter(asset => asset.type === AssetType.EFFECT && asset.url === url)
          .map(asset => asset.id),
      );

      for (const oldAsset of oldEffectAssets) {
        if (!retainedIds.has(oldAsset.id)) {
          this.assetManager.unbindAssetFromElement(oldAsset.id, id);
        }
      }
      this.assetManager.purgeUnused(AssetType.EFFECT);
      item.property.effects = url;

      return true;
    } catch (error) {
      if (isCurrent()) {
        const composition = this.options.renderer.player.getCompositions()[0];

        if (composition != null && item.subCompositionItemId && item.subCompositionItemId !== oldSubCompositionItemId) {
          getPlayerItemById(composition, item.subCompositionItemId)?.dispose();
        }
        item.subCompositionItemId = oldSubCompositionItemId;
        item.effectsScene = oldEffectsScene;
        item.property.width = oldWidth;
        item.property.height = oldHeight;
        const oldWorldSize = this.options.interactionService.getWorldSizeByPixelSize(new Vector2(oldWidth, oldHeight));

        this.options.findPlayerItemById(id)?.transform.setSize(oldWorldSize.x, oldWorldSize.y);
        for (const asset of this.assetManager.getBoundAssets(id)) {
          if (asset.type === AssetType.EFFECT && !oldEffectAssetIds.has(asset.id)) {
            this.assetManager.unbindAssetFromElement(asset.id, id);
          }
        }
        this.assetManager.purgeUnused(AssetType.EFFECT);
      }
      throw error;
    }
  }

  /**
   * Write the initial video parameters of the created Schema into the runtime component.
   * @param id Item ID
   * @param item Video data element
   */
  private applyVideoInitProps (id: string, item: VideoItem): void {
    const videoComponent = this.options.findPlayerItemById(id)?.getComponent(VideoComponent);

    if (!videoComponent) {
      return;
    }
    const { muted, transparent, playbackRate, volume } = item.property;

    videoComponent.setMuted(muted ?? true);
    try {
      ; (videoComponent as unknown as { setTransparent?: (value: boolean) => void }).setTransparent?.(transparent ?? false);
    } catch {
      // The optional multimedia implementation may not support transparent videos.
    }
    try {
      videoComponent.setVolume(volume ?? 0);
      videoComponent.setPlaybackRate(playbackRate ?? 1);
    } catch {
      // The optional multimedia implementation may not support playback rate or volume adjustments.
    }
  }

  /** Get the current resource manager, allowing the facade to be replaced at runtime by the test or runtime ports. */
  private get assetManager (): AssetManager {
    return this.options.getAssetManager();
  }

  /**
   * Query data elements.
   * @param id Item ID
   */
  private getItem (id: string): ArtisItem | undefined {
    return this.options.store.items.find(item => item.id === id);
  }
}
