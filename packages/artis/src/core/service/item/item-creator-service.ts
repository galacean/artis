import { applySpriteFrameAnimation } from '../../item/sprite-item';
import { ArtisItemType } from '../../item/types';
import { applyGeometry } from '../../item/geometry-projection';
import {
  ShapeItem,
  PenItem,
  CardItem,
  TextItem,
  RichTextItem,
  FrameItem,
  GroupItem,
  VideoItem,
  SpriteItem,
  EffectsItem,
  isFrameItem,
  GeneratorItem,
} from '../../item';
import type { ArtisItem, RichTextItemOptions } from '../../item';
import { createRichTextComponentData, readRichTextLayout, RICH_TEXT_WORLD_UNIT } from '../../item/rich-text-item';
import { AssetType } from '../../asset';
import type { BaseStore } from '../../store';
import type {
  ItemAdapter,
  ItemCreationOptions,
  CardItemCreateOptions,
  EffectsAssetLoadOptions,
  EffectsItemCreateOptions,
  FrameAssetLoadOptions,
  FrameItemCreateOptions,
  GeneratorItemCreateOptions,
  GroupItemCreateOptions,
  ItemAssetLoadOptions,
  SpriteItemCreateOptions,
  TextItemCreateOptions,
  VideoItemCreateOptions,
} from './types';
import type { Renderer } from '../../renderer';
import { GeneratorType, normalizeSpriteColorAdjustment } from '../../types';
import type { ShapeItemSchema, PenItemSchema, ItemSchema } from '../../types';
import type { UserPreferencesManager } from '../../preferences';
import { moveItemToFrame, getItemTransformUnderParent } from '../../renderer/player';
import { getNormalizeColorByColor } from '../../../utils';
import {
  spec,
  Color,
  generateGUID,
  TextComponent,
  RichTextComponent,
  FrameComponent,
  DefaultVFXItems,
  FrameLayoutMode,
  SpriteComponent,
  getPlayerItemById,
} from '../../../shared';
import type { VFXItem, Vector3, FrameManager } from '../../../shared';

/**
 * @internal
 * Create instances of ArtisItem and its Player placeholders.
 */
export class ItemCreatorService {
  private store: BaseStore;
  private renderer: Renderer;
  private userPreferences: UserPreferencesManager;
  private frameManager: FrameManager;

  /** Asynchronous resource loading callback injected by ItemService to avoid circular dependencies. */
  private loadItemAsset: (id: string, url: string, options?: ItemAssetLoadOptions) => Promise<void>;
  private loadEffectsAsset: (
    id: string,
    effects: string | spec.JSONScene,
    options: Omit<EffectsAssetLoadOptions, 'shouldApply'>,
  ) => Promise<void>;
  /** URL placeholder callback for pending resource: pendingResource + loading (inject from ItemService) */
  private markResourcePending: (id: string) => void;
  private loadFrameAsset: (
    id: string,
    scene: spec.JSONScene,
    options: Omit<FrameAssetLoadOptions, 'shouldApply'>,
  ) => Promise<VFXItem | undefined>;

  /** Frame child-management callbacks, avoiding a circular dependency on FrameService. */
  private moveItemsToFrame: (itemIds: string[], frameId: string) => void;
  private syncAllItemsFromPlayer: () => void;

  /** register the mapping between elementId and vfxItemId (inject from ItemService and create VFXItem after the callback) */
  private registerMapping: (elementId: string, vfxItemId: string) => void;
  /** Element ID → vfxItemId (Inject from ItemService, Group reparent uses to find child elements) */
  private vfxItemIdOf: (elementId: string) => string | undefined;
  private elementIdOf: (vfxItemId: string) => string | undefined;
  /** Determine the `artisItem.id` (injecting the `ItemService` policy): `Artis` returns `schemaId`, `SceneArtis` returns `instanceId`. */
  private resolveItemId: (schemaId: string, vfxItem: VFXItem) => string;

  /**
   * Inject dependencies and handle asynchronous resources loading, Frame management callbacks.
   * @param options Construct the options.
   */
  constructor (options: {
    store: BaseStore;
    renderer: Renderer;
    userPreferences: UserPreferencesManager;
    frameManager: FrameManager;
    loadItemAsset: (id: string, url: string, options?: ItemAssetLoadOptions) => Promise<void>;
    loadEffectsAsset: (
      id: string,
      effects: string | spec.JSONScene,
      options: Omit<EffectsAssetLoadOptions, 'shouldApply'>,
    ) => Promise<void>;
    markResourcePending: (id: string) => void;
    loadFrameAsset: (
      id: string,
      scene: spec.JSONScene,
      options: Omit<FrameAssetLoadOptions, 'shouldApply'>,
    ) => Promise<VFXItem | undefined>;
    moveItemsToFrame: (itemIds: string[], frameId: string) => void;
    syncAllItemsFromPlayer: () => void;
    registerMapping: (elementId: string, vfxItemId: string) => void;
    vfxItemIdOf: (elementId: string) => string | undefined;
    elementIdOf: (vfxItemId: string) => string | undefined;
    resolveItemId: (schemaId: string, vfxItem: VFXItem) => string;
  }) {
    this.store = options.store;
    this.renderer = options.renderer;
    this.userPreferences = options.userPreferences;
    this.frameManager = options.frameManager;
    this.loadItemAsset = options.loadItemAsset;
    this.loadEffectsAsset = options.loadEffectsAsset;
    this.markResourcePending = options.markResourcePending;
    this.loadFrameAsset = options.loadFrameAsset;
    this.moveItemsToFrame = options.moveItemsToFrame;
    this.syncAllItemsFromPlayer = options.syncAllItemsFromPlayer;
    this.registerMapping = options.registerMapping;
    this.vfxItemIdOf = options.vfxItemIdOf;
    this.elementIdOf = options.elementIdOf;
    this.resolveItemId = options.resolveItemId;
  }

  /** Create nodes using an external adapter, reusing existing identities, transformations, and repository affiliations. */
  createCustomItem (adapter: ItemAdapter | undefined, schema: ItemSchema, id: string, options: Omit<ItemCreationOptions, 'name'>) {
    if (!adapter) { return undefined; }
    const result = adapter.create({ ...schema, id }, this.composition);
    const { item, playerItem } = result;

    playerItem.duration = schema.duration ?? item.duration;
    playerItem.endBehavior = schema.endBehavior ?? item.endBehavior;
    item.id = this.resolveItemId(id, playerItem);
    item.vfxItemId = playerItem.getInstanceId();
    Object.assign(item.property, { position: options.pixelPosition, rotation: [0, 0, options.rotation],
      scale: options.scale, width: options.width, height: options.height });
    playerItem.transform.setPosition(...options.worldPosition.toArray());
    playerItem.transform.setRotation(...options.worldRotation.toArray());
    playerItem.transform.setScale(...options.worldScale.toArray());
    playerItem.transform.setSize(...options.worldSize);
    this.store.items.push(item as ArtisItem);
    this.registerMapping(item.id, item.vfxItemId);

    return { artisItem: item as ArtisItem, resourcePromise: result.resourcePromise };
  }

  /** Create vector graphics and their corresponding ShapeComponent. */
  createGeometryItem (id: string, options: ItemCreationOptions, schema: ShapeItemSchema | PenItemSchema): ShapeItem | PenItem {
    const common = { id, name: options.name };
    const transform = {
      position: options.pixelPosition, rotation: [0, 0, options.rotation] as [number, number, number],
      scale: options.scale, width: options.width, height: options.height,
    };
    const item = schema.type === ArtisItemType.SHAPE
      ? new ShapeItem({ ...common, property: { ...schema.property, ...transform } })
      : new PenItem({ ...common, property: { ...schema.property, ...transform } });
    const playerItem = DefaultVFXItems.createShapeItem(this.composition, null, options.name);

    item.vfxItemId = playerItem.getInstanceId();
    item.id = this.resolveItemId(id, playerItem);
    this.store.items.push(item);
    this.registerMapping(item.id, item.vfxItemId);
    playerItem.duration = 999;
    playerItem.endBehavior = spec.EndBehavior.restart;
    playerItem.transform.setPosition(...options.worldPosition.toArray());
    playerItem.transform.setRotation(...options.worldRotation.toArray());
    playerItem.transform.setScale(...options.worldScale.toArray());
    applyGeometry(item, playerItem, options.worldSize[0] / Math.max(options.width, 0.001), true);

    return item;
  }

  /** Returns the currently active synthesis (undefined when the scene is not loaded). */
  private get composition () {
    return this.renderer.player.getCompositions()[0];
  }

  /**
   * Retrieve the default name corresponding to the generator type, falling back to "Generator" for unknown types.
   * @param generatorType "Generator type"
   * @returns "Generator default name"
   */
  private getGeneratorName (generatorType: GeneratorType): string {
    switch (generatorType) {
      case GeneratorType.IMAGE:
        return '图片生成器';
      case GeneratorType.VIDEO:
        return '视频生成器';
      default:
        return '生成器';
    }
  }

  // Creation methods for each type

  /**
   * Create an image element (ArtisItem + Player placeholder VFXItem, resource asynchronous loading)
   * @param id Item ID
   * @param options Initial transformations and type-specific configurations for elements
   */
  createSpriteItem (id: string, options: SpriteItemCreateOptions): { artisItem: SpriteItem; resourcePromise?: Promise<void> } {
    const {
      name, pixelPosition, rotation, scale, width, height,
      worldSize, worldPosition, worldRotation, worldScale,
      resourceUrl, sizeMode = 'fixed', loadingTips, errorText, colorAdjustment, frameAnimation,
    } = options;

    // 1. Create and register a persistent layer for an image element.
    const normalizedResourceUrl = resourceUrl?.trim() ?? '';
    const artisItem = new SpriteItem({
      id,
      name,
      children: [],
      duration: 999,
      delay: 0,
      endBehavior: spec.EndBehavior.restart,
      isLocked: false,
      visible: true,
      isCoreEditable: true,
      property: {
        position: [...pixelPosition],
        rotation: [0, 0, rotation],
        width,
        height,
        scale: [...scale],
        loadingTips,
        errorText,
        image: normalizedResourceUrl,
        frameAnimation,
        colorAdjustment: normalizeSpriteColorAdjustment(colorAdjustment),
        sizeMode,
      },
    });

    this.store.items.push(artisItem);

    // 2. Create a placeholder element and establish an ID-to-runtime ID mapping.
    const spriteItem = DefaultVFXItems.createSprite(this.composition, null, name);

    // setInstanceId: Use the Player's automatically assigned instanceId for vfxItemId (artis read-only + write).
    artisItem.vfxItemId = spriteItem.getInstanceId();
    artisItem.id = this.resolveItemId(id, spriteItem);
    this.registerMapping(artisItem.id, artisItem.vfxItemId);
    spriteItem.duration = 999;
    spriteItem.endBehavior = spec.EndBehavior.restart;
    spriteItem.transform.setSize(...worldSize);
    spriteItem.transform.setPosition(...worldPosition.toArray());
    spriteItem.transform.setRotation(...worldRotation.toArray());
    spriteItem.transform.setScale(...worldScale.toArray());

    if (artisItem.property.frameAnimation) {
      applySpriteFrameAnimation(spriteItem.getComponent(SpriteComponent), artisItem.property.frameAnimation);
    }

    // 3. Return the resource task; reserve the empty address for the source replacement placeholder.
    let resourcePromise: Promise<void> | undefined;

    if (normalizedResourceUrl) {
      resourcePromise = this.loadItemAsset(artisItem.id, normalizedResourceUrl, {
        assetType: AssetType.IMAGE,
        colorAdjustment: artisItem.property.colorAdjustment,
      });
    } else {
      this.markResourcePending(artisItem.id);
    }

    return { artisItem, resourcePromise };
  }

  /**
   * Create a text element.
   * @param id Item ID
   * @param options Initial transformations and type-specific configurations for elements
   */
  createTextItem (id: string, options: TextItemCreateOptions): TextItem {
    const {
      name, pixelPosition, rotation, scale, width, height,
      worldSize, worldPosition, worldRotation,
      property,
    } = options;

    // 1. Normalize and create persistent layer text elements.
    const {
      text,
      fontSize,
      fontFamily,
      color,
      fontWeight,
      textAlign,
      fontStyle,
      lineHeight,
      outlineEnabled,
      outlineColor,
      outlineWidth,
      letterSpacing,
    } = property;
    const resolvedFontSize = fontSize ?? 40;
    const textColor = color ?? [255, 255, 255, 1];
    const textHeight = height > 0 ? height : lineHeight;

    const artisItem = new TextItem({
      id,
      name,
      children: [],
      duration: 999,
      delay: 0,
      endBehavior: spec.EndBehavior.restart,
      isLocked: false,
      visible: true,
      isCoreEditable: true,
      property: {
        ...property,
        position: [...pixelPosition],
        rotation: [0, 0, rotation],
        width,
        height: textHeight,
        scale: [...scale],
        color: textColor,
      },
    });

    this.store.items.push(artisItem);

    // 2. Create a `Player` text element and establish an identity mapping.
    const textItem = DefaultVFXItems.createText(this.composition, null, name);

    // Do not call setInstanceId; use the Player-assigned instanceId directly as vfxItemId.
    artisItem.vfxItemId = textItem.getInstanceId();
    artisItem.id = this.resolveItemId(id, textItem);
    this.registerMapping(artisItem.id, artisItem.vfxItemId);
    textItem.duration = 999;
    textItem.endBehavior = spec.EndBehavior.restart;

    // 3. Apply layout, stroke, and world transformation to runtime components.
    const reusltTextColor = getNormalizeColorByColor(textColor);
    const resultOutlineColor = outlineColor ? getNormalizeColorByColor(outlineColor) : undefined;
    const fontInfo: spec.TextContentOptions = {
      text: text ?? '',
      fontFamily,
      fontSize: resolvedFontSize,
      textColor: reusltTextColor,
      fontWeight,
      textAlign,
      fontStyle,
      textWidth: width,
      textHeight,
      lineHeight,
      textBaseline: spec.TextBaseline.top,
      textOverflow: spec.TextOverflow.visible,
      outline: outlineEnabled === true
        ? {
          outlineColor: resultOutlineColor,
          outlineWidth,
        }
        : undefined,
      letterSpace: letterSpacing,
    };

    const component = textItem.getComponent(TextComponent);
    const componentData: spec.TextComponentData = {
      options: fontInfo,
      renderer: {
        renderMode: 1,
      },
      dataType: spec.DataType.TextComponent,
      item: { id: textItem.getInstanceId() },
      id: component.getInstanceId(),
    };

    component.fromData(componentData);

    const textScale = worldSize[0] / textItem.transform.size.x;

    textItem.transform.setPosition(...worldPosition.toArray());
    textItem.transform.setRotation(...worldRotation.toArray());
    textItem.transform.setScale(textScale, textScale, 1);

    const textComponent = textItem.getComponent(TextComponent);

    textComponent.setText(text);
    if (fontFamily) {
      textComponent.setFontFamily(fontFamily);
    }
    const textLineHeight = textComponent.textLayout.lineHeight;
    const measuredTextHeight = Math.ceil(textLineHeight * textComponent.getLineCount(textComponent.text));

    textComponent.setTextHeight(measuredTextHeight);
    artisItem.property.height = measuredTextHeight;
    artisItem.property.lineHeight = textLineHeight;

    return artisItem;
  }

  /** Create a rich text model and a GE component independently, preserving layout dimensions and object scaling. */
  createRichTextItem (
    options: RichTextItemOptions,
    worldPosition: Vector3,
    worldRotation: Vector3,
    worldUnitsPerPixel: readonly [number, number],
  ): RichTextItem {
    const item = new RichTextItem(options);
    const playerItem = DefaultVFXItems.createRichText(this.composition, null, options.name);

    try {
      const component = playerItem.getComponent(RichTextComponent);

      component.fromData(createRichTextComponentData(component.getInstanceId(), playerItem.getInstanceId(), item.property));
      playerItem.transform.setPosition(...worldPosition.toArray());
      playerItem.transform.setRotation(...worldRotation.toArray());
      playerItem.transform.setScale(
        worldUnitsPerPixel[0] * item.property.scale[0] / RICH_TEXT_WORLD_UNIT,
        worldUnitsPerPixel[1] * item.property.scale[1] / RICH_TEXT_WORLD_UNIT,
        1,
      );
      playerItem.duration = item.duration;
      playerItem.endBehavior = item.endBehavior;
      playerItem.setVisible(item.visible);
      Object.assign(item.property, readRichTextLayout(component));
      item.vfxItemId = playerItem.getInstanceId();
      item.id = this.resolveItemId(item.id, playerItem);
      this.registerMapping(item.id, item.vfxItemId);
      this.store.items.push(item);

      return item;
    } catch (error) {
      playerItem.dispose();
      throw error;
    }
  }

  /**
   * Create a video element (resource asynchronous loading)
   * @param id Item ID
   * @param options Initial transformations and type-specific configurations for elements
   */
  createVideoItem (id: string, options: VideoItemCreateOptions): { artisItem: VideoItem; resourcePromise?: Promise<void> } {
    const {
      name, pixelPosition, rotation, scale, width, height,
      worldSize, worldPosition, worldRotation, worldScale,
      videoUrl, sizeMode = 'fixed', muted, transparent, poster, loadingTips, errorText,
    } = options;

    // 1. Create and register a persistent layer for a video element.
    const normalizedVideoUrl = videoUrl?.trim() ?? '';
    const artisItem = new VideoItem({
      id,
      name,
      children: [],
      duration: 999,
      delay: 0,
      endBehavior: spec.EndBehavior.restart,
      isLocked: false,
      visible: true,
      isCoreEditable: true,
      property: {
        position: [...pixelPosition],
        rotation: [0, 0, rotation],
        width,
        height,
        scale: [...scale],
        loadingTips,
        errorText,
        video: normalizedVideoUrl,
        poster,
        muted: muted ?? true,
        transparent: transparent ?? false,
        sizeMode,
      },
    });

    this.store.items.push(artisItem);

    // 2. Create a Player placeholder element and establish an identity mapping.
    const videoItem = DefaultVFXItems.createVideo(this.composition, null, name);

    // Do not call setInstanceId; use the Player-assigned instanceId directly as vfxItemId.
    artisItem.vfxItemId = videoItem.getInstanceId();
    artisItem.id = this.resolveItemId(id, videoItem);
    this.registerMapping(artisItem.id, artisItem.vfxItemId);
    videoItem.duration = 999;
    videoItem.endBehavior = spec.EndBehavior.restart;
    videoItem.transform.setSize(...worldSize);
    videoItem.transform.setPosition(...worldPosition.toArray());
    videoItem.transform.setRotation(...worldRotation.toArray());
    videoItem.transform.setScale(...worldScale.toArray());

    // 3. Delegate resource loading tasks to the creation command and facade, waiting for the next source.
    // When `item.replaceSource` hits `pendingResource`, the code goes into the loading loop to re-verify the resource.
    let resourcePromise: Promise<void> | undefined;

    if (normalizedVideoUrl) {
      resourcePromise = this.loadItemAsset(artisItem.id, normalizedVideoUrl, { assetType: AssetType.VIDEO });
    } else {
      this.markResourcePending(artisItem.id);
    }

    return { artisItem, resourcePromise };
  }

  /**
   * Create a group element, and attach the specified child element to it.
   * @param id Item ID
   * @param options Initial transformations and type-specific configurations for elements
   */
  createGroupItem (id: string, options: GroupItemCreateOptions): GroupItem {
    const {
      name, pixelPosition, rotation, scale, width, height,
      worldSize, worldPosition, worldRotation, worldScale,
      children, loadingTips, errorText,
    } = options;

    // 1. Create and register persistent layer group elements.
    const artisItem = new GroupItem({
      id,
      name,
      children: children ?? [],
      duration: 999,
      delay: 0,
      endBehavior: spec.EndBehavior.restart,
      isLocked: false,
      visible: true,
      isCoreEditable: true,
      property: {
        position: [...pixelPosition],
        rotation: [0, 0, rotation],
        width,
        height,
        scale: [...scale],
        loadingTips,
        errorText,
        children: children ?? [],
      },
    });

    this.store.items.push(artisItem);

    // 2. Create a runtime node and establish an identity mapping.
    const vfxItem = DefaultVFXItems.createEmpty(this.composition, null, name);

    // Do not call setInstanceId; use the Player-assigned instanceId directly as vfxItemId.
    artisItem.vfxItemId = vfxItem.getInstanceId();
    artisItem.id = this.resolveItemId(id, vfxItem);
    this.registerMapping(artisItem.id, artisItem.vfxItemId);
    vfxItem.duration = 999;
    vfxItem.endBehavior = spec.EndBehavior.restart;
    vfxItem.transform.setSize(...worldSize);
    vfxItem.transform.setPosition(...worldPosition.toArray());
    vfxItem.transform.setRotation(...worldRotation.toArray());
    vfxItem.transform.setScale(...worldScale.toArray());

    // 3. If the participating child elements are in the same canvas, move the group node into the canvas.
    //    Then, move the empty node (group) into the canvas (keeping the world position), and reparent the child elements into the group within the canvas.
    let frameId: string | undefined;
    const childArtisItems = (children ?? [])
      .map(id => this.store.items.find(i => i.id === id))
      .filter((i): i is NonNullable<typeof i> => Boolean(i));

    if (childArtisItems.length > 0) {
      const parentIds = new Set(childArtisItems.map(i => i.parentId).filter((id): id is string => Boolean(id)));

      if (parentIds.size === 1) {
        const onlyParentId = [...parentIds][0];
        const parentItem = this.store.items.find(i => i.id === onlyParentId);

        if (parentItem && isFrameItem(parentItem)) {
          frameId = onlyParentId;
        }
      }
    }
    if (frameId != null && frameId !== '') {
      this.moveItemsToFrame([artisItem.id], frameId);
    }

    // Bake world transforms when reparenting so Frame camera scaling cannot change item appearance.
    children?.forEach(childId => {
      // Use ID-translating lookup, with children already registered in topological order, fixing the earlier creator direct lookup's no-op for editor children.
      const childVfxId = this.vfxItemIdOf(childId) ?? childId;
      const childPlayerItem = getPlayerItemById(this.renderer.player.getCompositions()[0], childVfxId);

      if (!childPlayerItem) {
        return;
      }
      const childArtisItem = this.store.items.find(i => i.id === childId);
      // Remove the child from its old parent artboard/group children to avoid stale membership, including grouping within artboards and nested groups.
      const oldParentId = childArtisItem?.parentId;

      if (oldParentId != null && oldParentId !== '' && oldParentId !== artisItem.id) {
        const oldParent = this.store.items.find(i => i.id === oldParentId);

        if (oldParent && isFrameItem(oldParent)) {
          oldParent.removeChild(childId);
        } else if (oldParent) {
          const oldParentChildren = (oldParent.property as { children?: string[] }).children;

          if (oldParentChildren) {
            const idx = oldParentChildren.indexOf(childId);

            if (idx !== -1) {
              oldParentChildren.splice(idx, 1);
            }
          }
        }
      }
      const transformInfo = getItemTransformUnderParent(childPlayerItem, vfxItem);

      if (transformInfo) {
        moveItemToFrame(childPlayerItem, vfxItem, transformInfo);
      } else {
        childPlayerItem.setParent(vfxItem);
        childPlayerItem.parentId = artisItem.vfxItemId;
      }
      if (childArtisItem) {
        childArtisItem.parentId = artisItem.id;
      }
    });

    return artisItem;
  }

  /**
   * Create a generator element (without resource placeholder)
   * @param id Item ID
   * @param options Initial transformations and type-specific configurations for elements
   */
  createGeneratorItem (id: string, options: GeneratorItemCreateOptions): GeneratorItem {
    const {
      pixelPosition, rotation, scale, width, height,
      worldSize, worldPosition, worldRotation, worldScale,
      generatorType = GeneratorType.IMAGE, loadingTips, errorText,
    } = options;

    // 1. Normalize the generator type name and create a persistent layer element.
    const normalizedName = this.getGeneratorName(generatorType);
    const artisItem = new GeneratorItem({
      id,
      name: normalizedName,
      children: [],
      duration: 999,
      delay: 0,
      endBehavior: spec.EndBehavior.restart,
      isLocked: false,
      visible: true,
      isCoreEditable: true,
      property: {
        position: [...pixelPosition],
        rotation: [0, 0, rotation],
        width,
        height,
        scale: [...scale],
        loadingTips,
        errorText,
        generatorType,
      },
    });

    this.store.items.push(artisItem);

    // 2. Create a Player Sprite with a Generator and establish identity mapping and initial world transformation.
    const spriteItem = DefaultVFXItems.createSprite(this.composition, null, normalizedName);
    // The `VFXItem.definition` is of type `Record<string, any>`, where the specific shape is read from the Sprite and then written back.
    const definitionContent = spriteItem.definition.content as spec.SpriteContent & {
      generatorType?: GeneratorType;
      isVideoGenerator?: boolean;
    };

    spriteItem.definition.content = {
      ...definitionContent,
      generatorType,
      isVideoGenerator: generatorType === GeneratorType.VIDEO,
    };
    // Do not call setInstanceId; use the Player-assigned instanceId directly as vfxItemId.
    artisItem.vfxItemId = spriteItem.getInstanceId();
    artisItem.id = this.resolveItemId(id, spriteItem);
    this.registerMapping(artisItem.id, artisItem.vfxItemId);
    spriteItem.duration = 999;
    spriteItem.endBehavior = spec.EndBehavior.restart;
    spriteItem.transform.setSize(...worldSize);
    spriteItem.transform.setPosition(...worldPosition.toArray());
    spriteItem.transform.setRotation(...worldRotation.toArray());
    spriteItem.transform.setScale(...worldScale.toArray());

    return artisItem;
  }

  /**
   * Create an animation element (asynchronous loading of synthesized resources)
   * @param id Item ID
   * @param options Initial transformations and type-specific configurations for elements
   */
  createEffectsItem (id: string, options: EffectsItemCreateOptions): { artisItem: EffectsItem; resourcePromise?: Promise<void> } {
    const {
      name, pixelPosition, rotation, scale, width, height,
      worldSize, worldPosition, worldRotation, worldScale,
      effectsUrl, autoFit = false, loadingTips, errorText, backgroundColor = [1, 1, 1, 1],
    } = options;

    // 1. Create and register persistence layer animation elements.
    const normalizedEffectsUrl = effectsUrl?.trim() ?? '';
    // Create a placeholder for an empty address without initiating a network request.
    const artisItem = new EffectsItem({
      id,
      name,
      children: [],
      duration: 999,
      delay: 0,
      endBehavior: spec.EndBehavior.restart,
      isLocked: false,
      visible: true,
      isCoreEditable: false,
      property: {
        position: [...pixelPosition],
        rotation: [0, 0, rotation],
        width,
        height,
        scale: [...scale],
        loadingTips,
        errorText,
        effects: normalizedEffectsUrl,
        backgroundColor: [...backgroundColor],
        // Adaptive initial value locking (read-only after creation)
        autoFit,
      },
    });

    this.store.items.push(artisItem);

    // 2. Create a Player placeholder synchronously, immediately determining the element ID and runtime ID.
    const placeholderItem = DefaultVFXItems.createEmpty(this.composition, null, name);

    artisItem.vfxItemId = placeholderItem.getInstanceId();
    artisItem.id = this.resolveItemId(id, placeholderItem);
    this.registerMapping(artisItem.id, artisItem.vfxItemId);
    placeholderItem.duration = 999;
    placeholderItem.endBehavior = spec.EndBehavior.restart;
    placeholderItem.transform.setSize(...worldSize);
    placeholderItem.transform.setPosition(...worldPosition.toArray());
    placeholderItem.transform.setRotation(...worldRotation.toArray());
    placeholderItem.transform.setScale(...worldScale.toArray());
    const frameComponent = placeholderItem.addComponent(FrameComponent);

    frameComponent.fills = [{ type: spec.FillType.Solid, color: new Color(...backgroundColor) }];

    // 3. Return the synthesized loading task; reserve the empty address for the source replacement placeholder.
    let resourcePromise: Promise<void> | undefined;

    if (normalizedEffectsUrl) {
      resourcePromise = this.loadEffectsAsset(artisItem.id, normalizedEffectsUrl, { name, worldSize, autoFit });
    } else {
      this.markResourcePending(artisItem.id);
    }

    return { artisItem, resourcePromise };
  }

  /**
   * Create a synchronous Frame model and Player controller.
   * @param id Item ID
   * @param options Initial transformations and type-specific configurations for elements
   * @returns A new Frame ArtisItem (vfxItemId is ready)
   */
  createFrameItemSync (id: string, options: FrameItemCreateOptions): FrameItem {
    const {
      name, pixelPosition, rotation, scale, width, height,
      worldSize, worldPosition, worldRotation, worldScale,
      layoutMode, children, autoLayoutConfig, layoutInfos, loadingTips, errorText,
    } = options;

    // 1. Create and register persistent layer elements and their corresponding sub-pre-composed IDs.
    const compositionItemId = generateGUID();
    const artisItem = new FrameItem({
      id,
      name,
      children: children ?? [],
      duration: 999,
      delay: 0,
      endBehavior: spec.EndBehavior.restart,
      isLocked: false,
      visible: true,
      isCoreEditable: true,
      property: {
        position: [...pixelPosition],
        rotation: [0, 0, rotation],
        width,
        height,
        scale: [...scale],
        loadingTips,
        errorText,
        layoutMode: layoutMode === FrameLayoutMode.AUTO ? FrameLayoutMode.AUTO : FrameLayoutMode.FREE,
        children: children ?? [],
        autoLayoutConfig,
        layoutInfos,
      },
    });

    artisItem.subCompositionItemId = compositionItemId;
    this.store.items.push(artisItem);

    // 2. Create runtime canvas control nodes and establish identity mapping.
    const vfxItem = DefaultVFXItems.createEmpty(this.composition, null, name);

    artisItem.vfxItemId = vfxItem.getInstanceId();
    artisItem.id = this.resolveItemId(id, vfxItem);
    this.registerMapping(artisItem.id, artisItem.vfxItemId);
    // 3. Inject Frame identity translation, apply initial world transformation, and background configuration.
    artisItem.bindFrameManager(this.frameManager, {
      /**
       * Convert the element ID to the runtime ID used by the FrameManager.
       * @param id Item ID
       */
      toRuntimeId: id => this.vfxItemIdOf(id),
      /**
       * Convert the runtime ID returned by FrameManager to an element ID.
       * @param id Run-time ID
       */
      toElementId: id => this.elementIdOf(id) ?? id,
    });
    vfxItem.duration = 999;
    vfxItem.endBehavior = spec.EndBehavior.restart;
    vfxItem.transform.setSize(...worldSize);
    vfxItem.transform.setPosition(...worldPosition.toArray());
    vfxItem.transform.setRotation(...worldRotation.toArray());
    vfxItem.transform.setScale(...worldScale.toArray());
    const frameComponent = vfxItem.addComponent(FrameComponent);
    const { freeLayoutBackgroundColor, autoLayoutBackgroundColor } = this.userPreferences.item.frame;
    const color: spec.vec4 =
      layoutMode === FrameLayoutMode.FREE ? freeLayoutBackgroundColor : autoLayoutBackgroundColor;

    frameComponent.fills = [{ type: spec.FillType.Solid, color: new Color(...color) }];

    return artisItem;
  }

  /**
   * Loading of board resources and mounting of child elements (async segment, paired with `{@link createFrameItemSync}`).
   * Load the underlying pre-combined data → Move child elements into the canvas → Perform full-scale transform.
   * @param artisItem returns the canvas element (with id/subCompositionItemId settled) created by createFrameItemSync
   * @param scene Preprocess the scene data before synthesis.
   * @param options World dimensions and initial element configuration.
   */
  async loadFrameAssetFor (
    artisItem: FrameItem,
    scene: spec.JSONScene,
    options: Pick<FrameItemCreateOptions, 'worldSize' | 'children'>,
  ): Promise<void> {
    const { worldSize, children } = options;

    await this.loadFrameAsset(artisItem.id, scene, {
      compositionItemId: artisItem.subCompositionItemId,
      worldSize,
    });
    // A frame can be deleted while its async subcomposition is loading. The
    // stale continuation must not move children or sync against a destroyed
    // Player tree.
    if (!this.store.items.includes(artisItem)) {
      return;
    }
    this.moveItemsToFrame(children ?? [], artisItem.id);
    this.syncAllItemsFromPlayer();
  }

  /**
   * Create a card element.
   * @param id Item ID
   * @param options Initial transformations and type-specific configurations for elements
   */
  createCardItem (id: string, options: CardItemCreateOptions): CardItem {
    const {
      name, pixelPosition, rotation, scale, width, height,
      worldSize, worldPosition, worldRotation, worldScale,
      cardType, autoHeight, loadingTips, errorText,
    } = options;

    const artisItem = new CardItem({
      id,
      name,
      children: [],
      duration: 999,
      delay: 0,
      endBehavior: spec.EndBehavior.restart,
      isLocked: false,
      visible: true,
      isCoreEditable: true,
      property: {
        position: [...pixelPosition],
        rotation: [0, 0, rotation],
        width,
        height,
        scale: [...scale],
        loadingTips,
        errorText,
        cardType: cardType ?? '',
        autoHeight,
      },
    });

    this.store.items.push(artisItem);

    const spriteItem = DefaultVFXItems.createSprite(this.composition, null, name);
    // The placeholder Sprite for the card, forcing transparency to ensure it does not affect the rendering of the card HTML.
    const spriteComponent = spriteItem.getComponent(SpriteComponent);

    spriteComponent.setColor(new Color(0, 0, 0, 0));
    // Do not call setInstanceId; use the Player-assigned instanceId directly as vfxItemId.
    artisItem.vfxItemId = spriteItem.getInstanceId();
    artisItem.id = this.resolveItemId(id, spriteItem);
    this.registerMapping(artisItem.id, artisItem.vfxItemId);
    spriteItem.duration = 999;
    spriteItem.endBehavior = spec.EndBehavior.restart;
    spriteItem.transform.setSize(...worldSize);
    spriteItem.transform.setPosition(...worldPosition.toArray());
    spriteItem.transform.setRotation(...worldRotation.toArray());
    spriteItem.transform.setScale(...worldScale.toArray());

    return artisItem;
  }
}
