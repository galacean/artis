import { Vector2, Vector3, assertExist, generateGUID, getPlayerItemById, roundNumber } from '../../../shared';
import { createFrameCompositionScene } from '../../scene-io/protocol';
import { ArtisItemType } from '../../item';
import type { ArtisItem } from '../../item';
import { resolveGeneratorMediaName } from '../../item/generator-item';
import { syncItemVisibilityToPlayer } from '../../item/item-visibility';
import { GeneratorType } from '../../types';
import type { ItemSchema } from '../../types';
import type { ItemCreationCoordinatorHost, ItemCreationOptions } from './types';
const POSITION_PRECISION = 4;

/**
 * Create a geometry field view for pipeline consumption: Group with no size type defaults to the bottom size when width/height is not specified.
 */
type CreatableGeometryView = {
  width?: number;
  height?: number;
};

/** Validate the creation parameters, assign element identities, coordinate model, resources, and initial transformations. @internal */
export class ItemCreationCoordinator {

  /** Inject the required models and runtime capabilities.
   * @param host Host port
   */
  constructor (private readonly host: ItemCreationCoordinatorHost) {}
  /**
   * Create data synchronously and associate it with a Player element, returning an asynchronous resource task.
   * @param info Element Schema description
   * @param options Create behavior options; goto=false causes the batch caller to refresh the render at the end of the batch.
   * @returns The real ID and an optional Promise.
   */
  createItemCore (info: ItemSchema, options?: { goto?: boolean }): { id: string; resourcePromise?: Promise<void> } {
    const mutationSink = this.host.captureMutationSink();

    assertExist(this.host.composition, 'Scene not loaded. Call run() first.');

    // 1. Finalize Schema ID. Throw on conflicts and let the caller decide whether to accept the suggested ID; never rename silently within the service.
    const id = info.id ?? generateGUID();

    this.host.identityStrategy.assertUnique(id);
    const prop = info.property;
    const position = prop.position ?? [0, 0];
    const rawRotation = prop.rotation ?? 0;
    const rotation: number = typeof rawRotation === 'number' ? rawRotation : rawRotation[2] ?? 0;
    const scale: [number, number] = prop.scale ?? [1, 1];
    const geometry = info.type === ArtisItemType.RICH_TEXT
      ? { width: info.property.width ?? 300, height: info.property.height ?? 48 }
      : prop as CreatableGeometryView;

    // 2. Normalize the placeholder dimensions for each resource type and adapt to the mode.
    // Effects default dimensions are placeholders only; autoFit resolves to previewSize once resources are ready.
    const isEffects = info.type === ArtisItemType.EFFECTS;
    // The default height of the Text is derived from layout data, not using a generic fallback.
    const isText = info.type === ArtisItemType.TEXT;
    // Sprite and Video default to auto dimensions, while explicit dimensions are used for fixed dimensions.
    const isSpriteOrVideo = info.type === ArtisItemType.SPRITE || info.type === ArtisItemType.VIDEO;
    const sizeMode: 'auto' | 'fixed' = isSpriteOrVideo
      ? (info.property.sizeMode ?? (((info.property.width === undefined) || (info.property.height === undefined)) ? 'auto' : 'fixed'))
      : 'fixed';
    const autoPlaceholderWidth = sizeMode === 'auto'
      ? (info.type === ArtisItemType.VIDEO ? 400 : 300)
      : 0;
    const autoPlaceholderHeight = isSpriteOrVideo && sizeMode === 'auto' ? 300 : 0;
    let width: number = geometry.width ?? (isEffects ? 750 : autoPlaceholderWidth);
    let height: number = geometry.height ?? (isEffects ? 1624 : autoPlaceholderHeight);
    // Use fallback and trigger an alert for non-positive dimensions; default dimensions adapt based on type.
    const needFallback = isText ? width <= 0 : (width <= 0 || height <= 0);

    if (needFallback) {
      const origWidth = width;
      const origHeight = height;
      const [fw, fh] = this.host.fallbackSize;

      if (width <= 0) {
        width = fw;
      }
      if (!isText && height <= 0) {
        height = fh;
      }
      ; (info.property as CreatableGeometryView).width = width;
      if (!isText) {
        ; (info.property as CreatableGeometryView).height = height;
      }
      this.host.emitWarning({
        code: 'zero-size-fallback',
        itemId: id,
        message: `元素初始尺寸无效(${origWidth}×${origHeight})，已兜底为 ${width}×${isText ? origHeight : height}`,
        params: { width: origWidth, height: origHeight },
        result: { width, height: isText ? origHeight : height },
      });
    }
    // EFFECTS initial auto-size flag: true if either dimension is unspecified; lock during create, then use it to decide resizing on load/source changes.
    const autoFit: boolean = isEffects
      ? (info.property.autoFit ?? ((info.property.width === undefined) || (info.property.height === undefined)))
      : false;
    const pixelPosition = position.map(v => roundNumber(v, POSITION_PRECISION)) as [number, number];

    // 3. Convert Player world transformation; report viewport anomalies and use safe default values.
    let worldSizeVec: Vector3;
    let worldPosition: Vector3;

    try {
      worldSizeVec = this.host.interactionService.getWorldSizeByPixelSize(new Vector2(width, height));
      const viewPosition = this.host.interactionService.getViewPositionByPixelPoint(new Vector2(...pixelPosition));

      worldPosition = this.host.interactionService.getWorldPositionByViewPosition(viewPosition) ?? new Vector3();
    } catch (e) {
      this.host.emitError(e, 'item-create', { commandId: `item.create:${id}` });
      worldSizeVec = new Vector3(this.host.fallbackSize[0], this.host.fallbackSize[1], 0);
      worldPosition = new Vector3();
    }
    const worldSize: [number, number] = [worldSizeVec.x, worldSizeVec.y];
    const worldRotation = new Vector3(0, 0, -rotation);
    const worldScale = new Vector3(scale[0], scale[1], 1);
    const creationOptions: Omit<ItemCreationOptions, 'name'> = {
      pixelPosition,
      rotation,
      scale,
      width,
      height,
      worldSize,
      worldPosition,
      worldRotation,
      worldScale,
      loadingTips: prop.loadingTips,
      errorText: prop.errorText,
    };

    // 4. Create data elements and Player elements according to the Schema type, and pass the asynchronous resource preparation to the caller.
    let artisItem: ArtisItem | undefined;
    let resourcePromise: Promise<void> | undefined;

    switch (info.type) {
      case ArtisItemType.SHAPE:
      case ArtisItemType.PEN:
        artisItem = this.host.creatorService.createGeometryItem(id, { ...creationOptions, name: info.name ?? (info.type === ArtisItemType.SHAPE ? '图形' : '钢笔路径') }, info);

        break;
      case ArtisItemType.SPRITE: {
        const r = this.host.creatorService.createSpriteItem(id, {
          ...creationOptions,
          name: info.name ?? '图片',
          resourceUrl: info.property.image,
          sizeMode,
          colorAdjustment: info.property.colorAdjustment,
          frameAnimation: info.property.frameAnimation,
        });

        artisItem = r.artisItem;
        resourcePromise = r.resourcePromise;

        break;
      }
      case ArtisItemType.TEXT: {
        artisItem = this.host.creatorService.createTextItem(id, {
          ...creationOptions,
          name: info.name ?? '文本',
          property: info.property,
        });
        const { fontFamily, fontUrl } = info.property;

        if (fontFamily != null && fontFamily !== '' && fontUrl != null && fontUrl !== '') {
          // The text is not canceled upon failure to load the font; the `updateTextFontFamily` method has emitted `font.loadfailed`, and the host can proceed with Command restoration after the pull.
          resourcePromise = this.host.updateTextContent(artisItem.id, { fontFamily, fontUrl }).catch(() => undefined);
        }

        break;
      }
      case ArtisItemType.RICH_TEXT: {
        artisItem = this.host.creatorService.createRichTextItem(
          {
            ...info,
            id,
            name: info.name ?? '富文本',
            property: { ...info.property, position: pixelPosition, rotation: [0, 0, rotation], width, height, scale },
          },
          worldPosition,
          worldRotation,
          [worldSize[0] / width, worldSize[1] / height],
        );
        if (artisItem.property.fontUrl != null && artisItem.property.fontUrl !== '') {
          resourcePromise = this.host.prepareRichTextFont(artisItem).catch(() => undefined);
        }

        break;
      }
      case ArtisItemType.VIDEO: {
        const r = this.host.creatorService.createVideoItem(id, {
          ...creationOptions,
          name: info.name ?? '视频',
          videoUrl: info.property.video ?? '',
          poster: info.property.poster,
          sizeMode,
          muted: info.property.muted,
          transparent: info.property.transparent,
        });

        artisItem = r.artisItem;
        resourcePromise = r.resourcePromise;

        break;
      }
      case ArtisItemType.GROUP:
        artisItem = this.host.creatorService.createGroupItem(id, {
          ...creationOptions,
          name: info.name ?? '组',
          children: info.property.children,
        });

        break;
      case ArtisItemType.GENERATOR: {
        // Create the target media element directly from the generator with resources.
        const resourceUrl = info.property.resourceUrl;

        if (resourceUrl != null && resourceUrl !== '') {
          const convertedName = resolveGeneratorMediaName(info.name ?? '生成器');

          if (info.property.generatorType === GeneratorType.VIDEO) {
            const r = this.host.creatorService.createVideoItem(id, {
              ...creationOptions,
              name: convertedName,
              videoUrl: resourceUrl,
              sizeMode,
            });

            artisItem = r.artisItem;
            resourcePromise = r.resourcePromise;
          } else {
            const r = this.host.creatorService.createSpriteItem(id, {
              ...creationOptions,
              name: convertedName,
              resourceUrl,
              sizeMode,
            });

            artisItem = r.artisItem;
            resourcePromise = r.resourcePromise;
          }

          break;
        }
        artisItem = this.host.creatorService.createGeneratorItem(id, {
          ...creationOptions,
          generatorType: info.property.generatorType,
        });

        break;
      }
      case ArtisItemType.EFFECTS: {
        const r = this.host.creatorService.createEffectsItem(id, {
          ...creationOptions,
          name: info.name ?? '动效',
          effectsUrl: info.property.effects,
          autoFit,
          backgroundColor: info.property.backgroundColor,
        });

        artisItem = r.artisItem;
        resourcePromise = r.resourcePromise;

        break;
      }
      case ArtisItemType.FRAME: {
        const frameItem = this.host.creatorService.createFrameItemSync(id, {
          ...creationOptions,
          name: info.name ?? '画板',
          layoutMode: info.property.layoutMode,
          children: info.property.children,
          autoLayoutConfig: info.property.autoLayoutConfig,
          layoutInfos: info.property.layoutInfos,
        });

        artisItem = frameItem;
        const scene = createFrameCompositionScene([width, height], info.name ?? '画板');

        resourcePromise = this.host.creatorService.loadFrameAssetFor(frameItem, scene, { worldSize, children: info.property.children });

        break;
      }
      case ArtisItemType.CARD:
        artisItem = this.host.creatorService.createCardItem(id, {
          ...creationOptions,
          name: info.name ?? '卡片',
          cardType: info.property.cardType,
          autoHeight: info.property.autoHeight,
        });

        break;
      default: {
        const result = this.host.createCustomItem?.(info, id, creationOptions);

        artisItem = result?.artisItem;
        resourcePromise = result?.resourcePromise;
      }
    }

    // 5. Restore schema base metadata, extend properties, and render submission. Batch seed scenarios can defer goto.
    assertExist(artisItem, `Unsupported item type: ${info.type}`);
    artisItem.duration = info.duration ?? artisItem.duration;
    artisItem.delay = info.delay ?? artisItem.delay;
    artisItem.endBehavior = info.endBehavior ?? artisItem.endBehavior;
    if (info.visible !== undefined) {
      artisItem.visible = info.visible;
      syncItemVisibilityToPlayer(artisItem, getPlayerItemById(this.host.composition, artisItem.vfxItemId));
    }
    artisItem.isLocked = info.isLocked ?? artisItem.isLocked;
    artisItem.isCoreEditable = info.type === ArtisItemType.EFFECTS ? false : info.isCoreEditable ?? artisItem.isCoreEditable;
    if (info.extension) {
      artisItem.setExtensions(info.extension);
    }
    if (options?.goto ?? true) {
      this.host.refreshLayers();
    }

    this.host.recordMutation({ type: 'item.create', itemIds: [artisItem.id] }, mutationSink);
    if (resourcePromise) {
      const snapshots = this.host.snapshotItemMutations([artisItem.id]);
      /** End attribute changes and scene refreshes when the asynchronous resource task completes. */
      const settleResourceMutation = (): void => {
        this.host.recordItemMutationDiff(snapshots, mutationSink);
        mutationSink?.({ type: 'scene.refresh' });
      };

      resourcePromise = resourcePromise.then(
        () => {
          settleResourceMutation();
        },
        (error: unknown) => {
          settleResourceMutation();
          throw error;
        },
      );
    }

    return { id: artisItem.id, resourcePromise };
  }

  /**
   * Create elements and wait for frame, effects, etc., to be ready asynchronously.
   * @param info Element Schema description
   * @returns Get the real ID of a newly created element.
   */
  async createItem (info: ItemSchema): Promise<string> {
    const { id, resourcePromise } = this.createItemCore(info);

    await resourcePromise;

    return id;
  }
}
