import type { AssetEntry } from '../../asset/asset-manager';
import type { EffectsItem, FrameItem } from '../../item';
import type { VFXItem} from '../../../shared';
import { spec, Texture, Vector2, VideoComponent, DefaultVFXItems, SpriteComponent } from '../../../shared';
import type { BaseStore } from '../../store';
import { AssetType } from '../../asset';
import type { AssetManager } from '../../asset';
import { loadSpriteTexture } from '../../asset/load-sprite-texture';
import type { SpriteTextureResource } from '../../asset/load-sprite-texture';
import type { AssetLoadResult, SpriteColorAdjustment } from '../../types';
import { isDefaultSpriteColorAdjustment, normalizeSpriteColorAdjustment } from '../../types';
import { deepClone } from '../../../utils';
import { enrichResourceError, getResourceErrorDetails, normalizeResourceError } from '../../asset/resource-error';
import type { Renderer } from '../../renderer';
import type { InteractionService } from '../interaction';
import type { EffectsAssetLoadOptions, FrameAssetLoadOptions, ItemAssetLoadOptions, ItemAssetRequestOptions } from './types';

/**
 * @internal
 * The pending image or video source change transaction, which will be submitted by the component after texture application or rolled back in case of failure.
 */
type PreparedItemAssetSwitch = {
  /** The new texture to be applied to the target component should use the current frame when preparing the GIF. */
  texture: Texture;
  /** The texture is used to restore display when the component fails to apply; it is empty when the original resource is not ready. */
  previousTexture?: Texture;
  /**
   * @internal
   * Release unbound candidate resources and rebind them to unused old resources; call the transaction again after the transaction ends.
   */
  commit: () => void;
  /**
   * @internal
   * Unbind the candidate resource and unload the newly registered resource; restore the original resource by the caller.
   */
  rollback: () => void;
}

/**
 * @internal
 * Manages the loading, switching, binding, and release of element resources.
 */
export class ItemAssetService {
  private store: BaseStore;
  private renderer: Renderer;
  private assetManager: AssetManager;
  private interactionService: InteractionService;
  /** Image converter for converting real addresses to preview addresses. */
  private previewResourceResolver?: (url: string) => string | Promise<string>;

  /** Look up Player items; injected to avoid circular dependencies. */
  private findPlayerItemById: (id: string) => VFXItem | undefined;

  /**
   * @internal
   * Inject dependencies and perform cross-service lookup callbacks.
   * @param options Construct the options.
   */
  constructor (options: {
    store: BaseStore;
    renderer: Renderer;
    assetManager: AssetManager;
    interactionService: InteractionService;
    findPlayerItemById: (id: string) => VFXItem | undefined;
    registerMapping: (elementId: string, vfxItemId: string) => void;
    previewResourceResolver?: (url: string) => string | Promise<string>;
  }) {
    this.store = options.store;
    this.renderer = options.renderer;
    this.assetManager = options.assetManager;
    this.interactionService = options.interactionService;
    this.findPlayerItemById = options.findPlayerItemById;
    this.previewResourceResolver = options.previewResourceResolver;
  }

  /**
   * @internal
   * Returns the currently active synthesis (undefined when the scene is not loaded).
   */
  private get composition () {
    return this.renderer.player.getCompositions()[0];
  }

  // First load

  /**
   * @internal
   * Load element resources (asynchronous)
   *
   * Call createItem after the element enters the loading state during the load process.
   * After loading, bind the resource to the Component of VFXItem and record the mapping in the AssetManager.
   * Load images and GIFs uniformly; release the texture or GIF frame cache when the request fails.
   * @param id Element instance ID
   * @param url Get the resource address.
   * @param options Load and submit options.
   * @returns Load the result; return an error result on failure.
   */
  async loadItemAsset (
    id: string,
    url: string,
    options: ItemAssetLoadOptions & ItemAssetRequestOptions = {},
  ): Promise<AssetLoadResult> {
    const { assetType = AssetType.IMAGE, shouldApply = () => true, colorAdjustment } = options;

    try {
      const playerItem = this.findPlayerItemById(id);

      if (!playerItem) {
        throw new Error(`Player item '${id}' not found.`);
      }
      /**
       * @internal
       * Only allow submission when the current request and the Player element created at the time are not revoked or replaced.
       */
      const canApply = (): boolean => !this.assetManager.isDisposed && shouldApply() && this.findPlayerItemById(id) === playerItem;

      if (assetType === AssetType.IMAGE) {
        const adjustment = normalizeSpriteColorAdjustment(colorAdjustment);
        const reused = isDefaultSpriteColorAdjustment(colorAdjustment)
          ? this.assetManager.findLoadedAssetByUrl(url, AssetType.IMAGE)
          : this.assetManager.findLoadedAssetByUrl(url, AssetType.IMAGE, adjustment);
        const cached = reused?.type === AssetType.IMAGE && reused.texture ? reused : undefined;
        const image = cached ? undefined : await this.loadImageTexture(url, adjustment);
        const texture = cached?.texture ?? image?.texture;

        if (texture == null) {
          throw new Error(`Image texture unavailable. id=${id}`);
        }
        if (!canApply()) {
          if (image) {
            this.tryAssetCleanup(() => {
              if (image.animation) {
                image.animation.dispose();
              } else {
                texture.dispose();
              }
            });
          }

          return { success: false, error: new Error(`Image resource request was canceled. id=${id}`) };
        }
        const spriteComponent = playerItem.getComponent(SpriteComponent);

        if (spriteComponent != null) {
          spriteComponent.setTexture(texture);
        }
        const assetId = image ? this.registerImageAsset(url, image, adjustment) : cached!.id;

        this.assetManager.bindAssetToElement(assetId, id);

        return { success: true, assetId };
      }

      if (assetType === AssetType.VIDEO) {
        let texture: Texture;
        const requestUrl = this.assetManager.resolveResource(url);

        try {
          texture = await Texture.fromVideo(requestUrl, this.renderer.player.renderer.engine);
        } catch (error) {
          throw await enrichResourceError(error, requestUrl, { resourceUrl: url });
        }

        if (!canApply()) {
          this.tryAssetCleanup(() => {
            texture.dispose();
          });

          return { success: false, error: new Error(`Video resource request was canceled. id=${id}`) };
        }

        if (texture.width <= 0 || texture.height <= 0) {
          throw new Error(`Video intrinsic size unavailable (videoWidth=${texture.width}, videoHeight=${texture.height}). 可能是跨域被 CORS 拒绝或视频损坏。url=${url}`);
        }

        // Prevent version conflicts that cause `playerItem.getComponent(VideoComponent)` to be `undefined`.
        const videoComp = playerItem.getComponent(VideoComponent) ?? playerItem.components[0];

        if (videoComp != null) {
          videoComp.setTexture(texture);
          videoComp.setLoop(true);
          videoComp.setMuted(true);
          videoComp.pauseVideo();
        }

        const assetId = this.assetManager.registerAsset(url, {
          type: AssetType.VIDEO,
          texture,
          width: texture.width,
          height: texture.height,
        });

        this.assetManager.bindAssetToElement(assetId, id);

        return { success: true, assetId };
      }

      throw new Error('Unsupported asset type.');
    } catch (error) {
      const normalized = normalizeResourceError(error);

      return { success: false, error: normalized, ...getResourceErrorDetails(normalized) };
    }
  }

  // Resource switching (with reference counting)

  /**
   * @internal
   * Switch the element's bound resource (with reference counting release/reuse)
   *
   * The process is: prepare new Texture, bind the candidate asset, and return the explicit commit or rollback transaction.
   * Commit only after Component is fully updated; on failure, restore the old texture and roll back the candidate binding.
   * @param id Element instance ID
   * @param newUrl New resource address
   * @param options Resource type, color, and submission options.
   * @returns The candidate Texture, the old Texture, and the commit/rollback functions; returns undefined on failure to prepare.
   */
  private async switchItemAsset (
    id: string,
    newUrl: string,
    options: ItemAssetLoadOptions & ItemAssetRequestOptions & Required<Pick<ItemAssetLoadOptions, 'assetType'>>,
  ): Promise<PreparedItemAssetSwitch | undefined> {
    const { assetType, shouldApply = () => true, colorAdjustment } = options;

    // 1. Preserve the old snapshot of the bound texture and prepare for reusable or newly loaded textures without modifying the current Component.
    const oldAssets = this.assetManager
      .getBoundAssets(id)
      .filter(asset => asset.type === assetType);

    let texture: Texture | undefined;
    let assetId: string;
    let registeredNewAsset = false;

    if (assetType === AssetType.IMAGE) {
      const adjustment = normalizeSpriteColorAdjustment(colorAdjustment);
      const reused = isDefaultSpriteColorAdjustment(colorAdjustment)
        ? this.assetManager.findLoadedAssetByUrl(newUrl, AssetType.IMAGE)
        : this.assetManager.findLoadedAssetByUrl(newUrl, AssetType.IMAGE, adjustment);

      if (reused?.type === AssetType.IMAGE && reused.texture) {
        texture = reused.texture;
        assetId = reused.id;
      } else {
        const image = await this.loadImageTexture(newUrl, adjustment);

        texture = image.texture;
        if (texture == null) {
          return undefined;
        }
        if (this.assetManager.isDisposed) {
          (image.animation ?? texture).dispose();

          return undefined;
        }
        assetId = this.registerImageAsset(newUrl, image, adjustment);
        registeredNewAsset = true;
      }
    } else {
      const reused = this.assetManager.findLoadedAssetByUrl(newUrl, AssetType.VIDEO);

      if (reused?.type === AssetType.VIDEO && reused.gpuAsset != null) {
        texture = reused.gpuAsset;
        assetId = reused.id;
      } else {
        const requestUrl = this.assetManager.resolveResource(newUrl);

        try {
          texture = await Texture.fromVideo(requestUrl, this.renderer.player.renderer.engine);
        } catch (error) {
          throw await enrichResourceError(error, requestUrl, { resourceUrl: newUrl });
        }
        if (texture == null) {
          return undefined;
        }
        if (this.assetManager.isDisposed) {
          texture.dispose();

          return undefined;
        }
        assetId = this.assetManager.registerAsset(newUrl, { type: AssetType.VIDEO, texture, width: texture.width, height: texture.height });
        registeredNewAsset = true;
      }
    }

    if (texture == null) {
      return undefined;
    }

    // 2. Validate the request generation and bind the new resource before commit so late old requests cannot overwrite current state.
    // Prevent late old requests from overwriting new resources; newly registered resources not yet bound by this operation may be reclaimed directly.
    if (this.assetManager.isDisposed || !shouldApply()) {
      if (registeredNewAsset) {
        this.tryAssetCleanup(() => {
          this.assetManager.unloadAsset(assetId);
        });
      }

      return undefined;
    }

    const candidateWasBound = oldAssets.some(asset => asset.id === assetId);

    try {
      this.assetManager.bindAssetToElement(assetId, id);
    } catch (error) {
      if (registeredNewAsset) {
        this.tryAssetCleanup(() => {
          this.assetManager.unloadAsset(assetId);
        });
      }
      throw error;
    }

    let state: 'prepared' | 'committed' | 'rolled-back' = 'prepared';
    const previousTexture = this.getAssetTexture(oldAssets[0]);
    /**
     * @internal
     * Commit candidate resources and release obsolete bindings; unload old resources with no remaining references.
     * Process only unfinished transactions; repeated commits and commits after rollback have no effect.
     */
    const commit = (): void => {
      if (state !== 'prepared') {
        return;
      }
      state = 'committed';
      for (const oldAsset of oldAssets) {
        if (oldAsset.id === assetId) {
          continue;
        }
        const unbound = this.tryAssetCleanup(() => {
          this.assetManager.unbindAssetFromElement(oldAsset.id, id);
        });

        if (unbound && this.assetManager.getAssetUsers(oldAsset.id)?.size === 0) {
          this.tryAssetCleanup(() => {
            this.assetManager.unloadAsset(oldAsset.id);
          });
        }
      }
    };
    /**
     * @internal
     * Rollback uncommitted candidate resources and their bindings, preserving reusable resources.
     * The new resource is immediately unloaded; the old component is restored by the caller before the rollback.
     */
    const rollback = (): void => {
      if (state !== 'prepared') {
        return;
      }
      state = 'rolled-back';
      if (!candidateWasBound) {
        this.tryAssetCleanup(() => {
          this.assetManager.unbindAssetFromElement(assetId, id);
        });
      }
      if (registeredNewAsset) {
        this.tryAssetCleanup(() => {
          this.assetManager.unloadAsset(assetId);
        });
      }
    };

    return { texture, previousTexture, commit, rollback };
  }

  /**
   * @internal
   * Calculate the preview URL, preserving Data URLs and Blob URLs.
   * @param url The real image resource address.
   * @returns Return the non-empty address; return the original address if no converter is configured or the conversion result is invalid.
   */
  private async resolvePreviewUrl (url: string): Promise<string> {
    url = this.assetManager.resolveResource(url);
    if (/^(data|blob):/i.test(url)) {
      return url;
    }
    if (!this.previewResourceResolver) {
      return url;
    }
    const resolved = await this.previewResourceResolver(url);

    return typeof resolved === 'string' && resolved.length > 0 ? resolved : url;
  }

  /**
   * @internal
   * Switch the texture of the image element to a new resource (with reference counting for release/reuse).
   *
   * Resource operation layer: responsible for preparing new Texture, binding, applying to SpriteComponent, and releasing old resources.
   * Do not write `ArtisItem.property.image` or `gotoEdit`. —— The unified source coordination coordinator in ItemService will submit `property` and rendering.
   * @param id Element instance ID
   * @param imageUrl New image address
   * @param options Coloring and submission options
   * @returns true indicates that the new texture has successfully applied to the Component; false indicates failure (missing playerItem or texture not ready).
   */
  async updateSpriteImage (id: string, imageUrl: string, options: Pick<ItemAssetLoadOptions, 'colorAdjustment'> & ItemAssetRequestOptions = {}): Promise<boolean> {
    const { shouldApply, colorAdjustment } = options;
    const playerItem = this.findPlayerItemById(id);

    if (!playerItem) {
      return false;
    }
    const spriteComponent = playerItem.getComponent(SpriteComponent);

    if (spriteComponent == null) {
      return false;
    }
    /**
     * @internal
     * Confirm that the outer request is still valid and that the target is the current runtime element when transitioning.
     */
    const canApply = (): boolean =>
      (shouldApply?.() ?? true) && this.findPlayerItemById(id) === playerItem;

    const switchResult = await this.switchItemAsset(id, imageUrl, {
      assetType: AssetType.IMAGE,
      shouldApply: canApply,
      colorAdjustment,
    });

    if (!switchResult) {
      return false;
    }
    const { texture, previousTexture, commit, rollback } = switchResult;

    try {
      spriteComponent.setTexture(texture);
    } catch (error) {
      if (previousTexture) {
        this.tryAssetCleanup(() => {
          spriteComponent.setTexture(previousTexture);
        });
      }
      rollback();
      throw error;
    }
    commit();

    return true;
  }

  /**
   * @internal
   * Firstly, parse the image preview address, then uniformly load static images or GIF, and apply the color adjustment.
   * @param url The real image resource address.
   * @param adjustment The fully normalized complete color correction parameter
   * @returns Image texture, preview URL, and optional handle for an unstarted GIF playback.
   * @throws Rejects a Promise on failure to resolve the preview URL, load resources, decode, or colorize.
   */
  private async loadImageTexture (url: string, adjustment: SpriteColorAdjustment) {
    const previewUrl = await this.resolvePreviewUrl(url);

    return loadSpriteTexture(url, previewUrl, this.renderer.player.renderer.engine, adjustment);
  }

  /**
   * @internal
   * Register the image resource and start the GIF playback. Ensure that subsequent frame changes synchronize to the texture used in the previous Sprite.
   * Update only items currently bound to this resource so textures already switched by the component are not overwritten.
   * @param url The URL of the actual resource, used for subsequent resource lookup and reuse.
   * @param image Load the completed image texture, preview address, and optional GIF handle.
   * @param adjustment The normalized complete tint parameter, used to distinguish derived resources.
   * @returns Newly registered image resource ID
   */
  private registerImageAsset (url: string, image: SpriteTextureResource, adjustment: SpriteColorAdjustment): string {
    const { texture, previewUrl, animation } = image;
    const assetId = this.assetManager.registerAsset(url, {
      type: AssetType.IMAGE,
      previewUrl,
      animation,
      colorAdjustment: adjustment,
      texture,
      width: texture.width,
      height: texture.height,
    });

    if (animation) {
      animation.start(frameTexture => {
        const previousTexture = this.assetManager.updateTexture(assetId, frameTexture);

        if (!previousTexture) { return; }
        for (const id of this.assetManager.getAssetUsers(assetId) ?? []) {
          const sprite = this.findPlayerItemById(id)?.getComponent(SpriteComponent);

          if (sprite && sprite.renderer.texture === previousTexture) { sprite.setTexture(frameTexture); }
        }
      });
    }

    return assetId;
  }

  /**
   * @internal
   * Switch the video element resource and apply it to the VideoComponent (with reference counting).
   *
   * @param id Element instance ID
   * @param videoUrl New video address
   * @param options Commit options
   * @returns true when the new texture is applied; false if item/component is absent, resources are unready, or the request is invalid
   */
  async switchVideoAsset (id: string, videoUrl: string, options: ItemAssetRequestOptions = {}): Promise<boolean> {
    const { shouldApply } = options;
    const playerItem = this.findPlayerItemById(id);
    const videoComp = playerItem?.getComponent(VideoComponent) ?? (playerItem?.components?.[0] as VideoComponent | undefined);

    if (!playerItem || !videoComp) {
      return false;
    }
    /**
     * @internal
     * Confirm that the outer request is still valid and that the target is the current runtime element when transitioning.
     */
    const canApply = (): boolean =>
      (shouldApply?.() ?? true) && this.findPlayerItemById(id) === playerItem;

    const switchResult = await this.switchItemAsset(id, videoUrl, { assetType: AssetType.VIDEO, shouldApply: canApply });

    if (!switchResult) {
      return false;
    }
    const { texture, previousTexture, commit, rollback } = switchResult;

    try {
      videoComp.setTexture(texture);
      videoComp.setLoop(true);
      videoComp.setMuted(true);
      videoComp.pauseVideo();
    } catch (error) {
      if (previousTexture) {
        this.tryAssetCleanup(() => {
          videoComp.setTexture(previousTexture);
        });
      }
      rollback();
      throw error;
    }
    commit();

    return true;
  }

  /**
   * @internal
   * Read the current GPU Texture from an image or video resource entry.
   * @param asset Current bound resource entry
   * @returns Corresponding GPU Texture; undefined when no texture exists
   */
  private getAssetTexture (asset: AssetEntry | undefined): Texture | undefined {
    if (asset?.type === AssetType.IMAGE) {
      return asset.texture ?? undefined;
    }
    if (asset?.type === AssetType.VIDEO) {
      return asset.gpuAsset ?? undefined;
    }

    return undefined;
  }

  /**
   * @internal
   * Perform best-effort resource release during the final phase, ensuring that failed attempts do not reverse-destruct newly committed resources.
   * @param cleanup Perform the cleanup operation.
   * @returns Whether cleanup completed successfully
   */
  private tryAssetCleanup (cleanup: () => void): boolean {
    try {
      cleanup();

      return true;
    } catch {
      return false;
    }
  }

  // Add animation with pre-combined canvas.

  /**
   * @internal
   * Load the animation composition and adapt element sizes as needed.
   * @param id Element instance ID
   * @param effects Animate resource (URL or JSONScene; old path for JSONScene, not through AssetManager)
   * @param options Load animations and submit options.
   */
  async loadEffectsAsset (
    id: string,
    effects: string | spec.JSONScene,
    options: EffectsAssetLoadOptions,
  ): Promise<void> {
    const { name, worldSize, autoFit = false, shouldApply = () => true } = options;

    // 1. Prepare the patched scene. This stage does not bind elements, does not resize, and ensures that the old state is preserved upon loading failure.
    let effectsScene: spec.JSONScene;
    let effectAssetId: string | undefined;
    let autoFitPixelSize: [number, number] | undefined;

    if (typeof effects === 'string') {
      const entry = await this.assetManager.loadEffectAsset(effects);

      // AssetManager intentionally caches one parsed scene per URL. Galacean's
      // precomposition loader mutates the scene while creating an instance, so
      // sharing the cached object makes a later paste fail or inherit old state.
      effectsScene = deepClone(entry.effectData as spec.JSONScene);
      effectAssetId = entry.id;
      if (autoFit) {
        autoFitPixelSize = entry.mainCompositionSize;
      }
    } else {
      effectsScene = this.assetManager.resolveSceneResources(deepClone(effects));
      if (autoFit) {
        autoFitPixelSize = this.assetManager.getMainCompositionSize(effectsScene);
      }
    }

    if (!shouldApply()) {
      this.assetManager.purgeUnused(AssetType.EFFECT);

      return;
    }

    // autoFit uses new resource dimensions to calculate cover, but it delays the write of element state until the new sub-composite is prepared.
    let effectiveWorldSize: [number, number] = worldSize;

    if (autoFitPixelSize) {
      const v = this.interactionService.getWorldSizeByPixelSize(
        new Vector2(...autoFitPixelSize),
      );

      effectiveWorldSize = [v.x, v.y];
    }

    // 2. Create a child effect using patched scene.
    const vfxItem = await DefaultVFXItems.createEffects(this.composition, effectsScene, null, name);

    let effectAssetBound = false;

    try {
      if (!shouldApply()) {
        vfxItem.dispose();
        this.assetManager.purgeUnused(AssetType.EFFECT);

        return;
      }

      // 3. The new child synthesis is prepared and attached immediately; the old child synthesis is released by the ItemService after a successful return.
      const cameraViewSize = this.composition.camera.getInverseVPRatio(0).multiply(2);
      const coverScale = effectiveWorldSize[0] / cameraViewSize.x;

      vfxItem.transform.setScale(coverScale, coverScale, 1);

      const placeholderItem = this.findPlayerItemById(id);
      const artisItem = this.store.items.find(item => item.id === id) as EffectsItem | undefined;

      if (!placeholderItem || !artisItem || !shouldApply()) {
        throw new Error(`Effects 占位元素已不存在，取消资源提交。id=${id}`);
      }

      if (artisItem.visible === false) {
        vfxItem.setVisible(false);
      }
      vfxItem.parentId = placeholderItem.getInstanceId();
      vfxItem.setParent(placeholderItem);
      if (effectAssetId != null && effectAssetId !== '') {
        this.assetManager.bindAssetToElement(effectAssetId, id);
        effectAssetBound = true;
      }
      if (autoFitPixelSize) {
        this.applyAutoFitSize(id, ...autoFitPixelSize);
        placeholderItem.transform.setSize(...effectiveWorldSize);
      }

      // 4. Finally, the reference to the last submitted runtime is obtained, and the caller identifies and releases the old synthetic.
      artisItem.subCompositionItemId = vfxItem.getInstanceId();
      artisItem.effectsScene = effectsScene;
    } catch (error) {
      vfxItem.dispose();
      if (effectAssetBound && effectAssetId != null && effectAssetId !== '') {
        this.assetManager.unbindAssetFromElement(effectAssetId, id);
        this.assetManager.purgeUnused(AssetType.EFFECT);
      }
      throw error;
    }
  }

  /**
   * @internal
   * autoFit size writeback: write pixel previewSize to ArtisItem.property.width/height.
   * The size unit of the property is pixels.
   * Write only property; callers perform world-coordinate conversion and placeholder setSize as needed.
   * @param id The ID of the element to be rewritten.
   * @param width Resource preview width (pixels)
   * @param height Set the height of the resource preview in pixels.
   */
  private applyAutoFitSize (id: string, width: number, height: number): void {
    const artisItem = this.store.items.find(item => item.id === id) as EffectsItem | undefined;

    if (artisItem) {
      artisItem.property.width = width;
      artisItem.property.height = height;
    }
  }

  /**
   * @internal
   * Load the underlying pre-combined resources of the canvas asynchronously.
   * @param id Element instance ID
   * @param scene Preprocess the scene data before synthesis.
   * @param options Load and submit options for sub-synthesis.
   * @returns undefined if the item or placeholder is absent; otherwise no return value
   */
  async loadFrameAsset (
    id: string,
    scene: spec.JSONScene,
    options: FrameAssetLoadOptions,
  ): Promise<VFXItem | undefined> {
    scene = this.assetManager.resolveSceneResources(deepClone(scene));
    const { compositionItemId, worldSize, shouldApply = () => true } = options;
    const frameItem = this.store.items.find(item => item.id === id) as FrameItem | undefined;

    if (frameItem == null) {
      return undefined;
    }

    const placeholderItem = this.findPlayerItemById(id);

    if (!placeholderItem) {
      return undefined;
    }

    const compositionItem = await DefaultVFXItems.createEffects(this.composition, scene, null, compositionItemId);

    if (!shouldApply() || this.store.items.find(item => item.id === id) !== frameItem ||
        this.findPlayerItemById(id) !== placeholderItem) {
      compositionItem.dispose();

      return undefined;
    }
    compositionItem.duration = 999;
    compositionItem.endBehavior = spec.EndBehavior.restart;

    const cameraViewSize = this.composition.camera.getInverseVPRatio(0).multiply(2);
    const cameraScale = worldSize[0] / cameraViewSize.x;

    compositionItem.transform.setScale(cameraScale, cameraScale, 1);

    compositionItem.parentId = placeholderItem.getInstanceId();
    compositionItem.setParent(placeholderItem);

    frameItem.subCompositionItemId = compositionItem.getInstanceId();
  }
}
