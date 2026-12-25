import {
  ShapeComponent,
  FrameComponent,
  FrameLayoutMode,
  SpriteComponent,
  TextComponent,
  RichTextComponent,
  Vector2,
  Vector3,
  VideoComponent,
  decomposeItemTransform,
  getItemViewBox,
  roundNumber,
  spec,
} from '../../shared';
import type { Composition, FrameManager, VFXItem } from '../../shared';
import {
  ShapeItem,
  PenItem,
  ArtisItemType,
  CardItem,
  EffectsItem,
  FrameItem,
  GeneratorItem,
  GroupItem,
  SpriteItem,
  TextItem,
  RichTextItem,
  VideoItem,
} from '../item';
import type { ArtisItem } from '../item';
import { readGeometryProperty } from '../item/geometry-projection';
import { RICH_TEXT_WORLD_UNIT, readRichTextLayout } from '../item/rich-text-item';
import type { Renderer } from '../renderer';
import { createArtisItemFromSchema, readArtisItemSchema } from '../scene-io';
import { readSpriteFrameAnimation } from '../item/sprite-item';
import { GeneratorType } from '../types';
import type { InteractionService } from './interaction';
const POSITION_PRECISION = 4;
const SIZE_PRECISION = 2;

/** The business fields on the `content.options` are persisted to the `JsonSceneSyncService` during assembly, and they are read back as needed. */
interface SceneItemContentOptions {
  /** SceneArtis overlay mask / pre-combined packaging marker injected. */
  __isSceneMaskFrame?: boolean;
  /** The reference ID to the synthesized scene that the placeholder element points to. */
  refId?: string;
  /** "EffectsItem adapts to size." */
  autoFit?: boolean;
  /** sprite/video dimensions mode. */
  sizeMode?: 'auto' | 'fixed';
  /** Explicit generator type (validated by the GeneratorType enum during read). */
  generatorType?: unknown;
  /** Explicit card type (validated as non-empty string on read). */
  cardType?: unknown;
  /** Explicit FrameLayout mode (verified against the FrameLayoutMode enum during read). */
  frameLayoutMode?: unknown;
}

/**
 * The Player runs on the VFXItem base to extend access to the runtime elements on demand.
 * The `getContent` method is an entry point for definition data in the VFXItem type, not exposed by GE.
 * Other fields are explicitly defined business fields mounted on the element by SceneArtis.
 */
type PlayerItem = VFXItem & {
  /** Inject the mask drawing board mark into the element instance from SceneArtis. */
  __isSceneMaskFrame?: boolean;
  /** The runtime content getter (GE) is not exposed in the VFXItem type. */
  getContent?: () => { options?: SceneItemContentOptions } | undefined;
  /** The runtime-mounted rendering content data (GE is not exposed in the VFXItem type). */
  content?: { options?: SceneItemContentOptions } | undefined;
  /** Element loading definition for JSON (GE not exposed in VFXItem type). */
  definition?: { content?: { options?: SceneItemContentOptions } | undefined; visible?: boolean } | undefined;
  /** Explicit generator type. */
  generatorType?: unknown;
  /** Explicit card type. */
  cardType?: unknown;
  /** Explicit Frame Layout Mode. */
  frameLayoutMode?: unknown;
};

/** The `SpriteComponent` allows runtime access to the texture (GE does not expose `texture` type, `url` is typically associated with the texture `url/name`). */
type ReadableSpriteComponent = SpriteComponent & {
  texture?: { url?: string; name?: string } | undefined;
};

/** Style fields directly readable at TextComponent runtime; GE public APIs primarily expose setters. */
type ReadableTextComponent = TextComponent & {
  fontSize?: number;
  fontFamily?: string;
  color?: [number, number, number, number];
  lineHeight?: number;
};

/** The `VideoComponent` has a runtime field that can be read directly. This field is exposed via the `setter` API for GE public access. */
type ReadableVideoComponent = VideoComponent & {
  texture?: { url?: string } | undefined;
  muted?: boolean;
  transparent?: boolean;
  volume?: number;
  playbackRate?: number;
};

/** Explicit mapping from element ID to ArtisItem type. */
export type ArtisItemTypeTable = Record<string, ArtisItemType>

/**
 * @internal
 * The SceneDataAssembler depends on.
 */
export type SceneDataAssemblerDeps = {
  readCustomItem?: (item: VFXItem) => ArtisItem | undefined;
  /** Completed the interaction service for `refreshViewport` and `refreshCamera`, used for VFXItem to pixel conversion. */
  interactionService: InteractionService;
  /** Render pipeline, for accessing Player/Composition (traverseItems) */
  renderer: Renderer;
  frameManager: FrameManager;
  /** Notify when the editable semantic cannot be confirmed; remain silent when not provided. @param info Event payload */
  onUnsupported?: (info: { id: string; reason: string }) => void;
}

/**
 * @internal
 * Assemble the ArtisItem editing model from JSON scenarios and runtime elements.
 */
export class SceneDataAssembler {
  private interactionService: InteractionService;
  private renderer: Renderer;
  private frameManager: FrameManager;
  private readonly readCustomItem?: SceneDataAssemblerDeps['readCustomItem'];
  private onUnsupported?: SceneDataAssemblerDeps['onUnsupported'];

  /**
   * Inject the interaction service and the rendering pipeline.
   * @param deps "dependencies"
   */
  constructor (deps: SceneDataAssemblerDeps) {
    this.interactionService = deps.interactionService;
    this.renderer = deps.renderer;
    this.frameManager = deps.frameManager;
    this.onUnsupported = deps.onUnsupported;
    this.readCustomItem = deps.readCustomItem;
  }

  /**
   * Assemble all editable ArtisItem instances on a composition after loadScene and gotoAndStop.
   * composition.items already contains the flattened full descendant list, so only traverse once to deduce the hierarchy from runtime parent-child relationships.
   *
   * @param composition The composition has been loaded in freeze mode (defaulting to Player's first).
   * @param typeTable optional type table to eliminate ambiguity of GENERATOR/cARD/EFFECTS
   * @param fonts Font resource table for the source scene
   * @returns Return an empty array when the composition does not exist; otherwise, return the editable ArtisItem list in bulk.
   */
  assemble (composition?: Composition, typeTable?: ArtisItemTypeTable, fonts?: spec.JSONScene['fonts']): ArtisItem[] {
    const comp = composition ?? this.renderer.player.getCompositions()?.[0];

    if (comp?.items == null) {
      return [];
    }
    const result: ArtisItem[] = [];

    this.traverse(comp.items, typeTable, result, fonts);

    return result;
  }

  /**
   * Single-element assembly (incremental/partial refresh). Returns undefined if no element is assembled.
   * @param item VFX element
   * @param typeTable optional type table
   * @returns returns undefined if ArtisItem is not assembled.
   */
  assembleItem (item: VFXItem, typeTable?: ArtisItemTypeTable): ArtisItem | undefined {
    return this.assembleOne(item, typeTable);
  }

  // Internal assembly

  /**
   * Assemble the model from the flat runtime element list.
   * @param items List of VFXItems (flat descendants of composition.items)
   * @param typeTable optional type table
   * @param result Output the list of ArtisItem after summing them up.
   * @param fonts Font resource table for the source scene
   */
  private traverse (items: PlayerItem[], typeTable: ArtisItemTypeTable | undefined, result: ArtisItem[], fonts?: spec.JSONScene['fonts']): void {
    for (const item of items) {
      const id = item.getInstanceId?.();

      if (!id) {
        continue;
      }
      // Skip SceneArtis' overlay mask and pre-composed wrapper; content.options can pass through Player definition.
      if (item.__isSceneMaskFrame === true
        || this.readContentOptions(item)?.__isSceneMaskFrame === true) {
        continue;
      }
      const artisItem = this.assembleOne(item, typeTable, fonts);

      if (artisItem) {
        result.push(artisItem);
      }
    }
  }

  /**
   * Create a single VFXItem as an ArtisItem.
   * @param item VFX element
   * @param typeTable optional type table
   * @param fonts Font resource table for the source scene
   * @returns The assembled ArtisItem cannot be identified; undefined is returned on type mismatch.
   */
  private assembleOne (item: PlayerItem, typeTable?: ArtisItemTypeTable, fonts?: spec.JSONScene['fonts']): ArtisItem | undefined {
    const id = item.getInstanceId();
    const customItem = this.readCustomItem?.(item);

    if (customItem) {
      customItem.parentId = this.resolveParentId(item);

      return customItem;
    }
    const visible = item.definition?.visible ?? item.isVisible ?? true;
    const persistedSchema = readArtisItemSchema(item);

    if (persistedSchema) {
      const restored = createArtisItemFromSchema({ ...persistedSchema, visible: persistedSchema.visible ?? visible }, {
        id,
        vfxItemId: id,
        parentId: this.resolveParentId(item) ?? null,
        children: this.readChildrenIds(item),
        subCompositionItemId: item.type === spec.ItemType.composition
          ? id
          : this.readContentOptions(item)?.refId,
        frameManager: this.frameManager,
      });

      if (restored) {
        if (restored.type === ArtisItemType.SPRITE) {
          restored.property.frameAnimation = readSpriteFrameAnimation(item.getComponent(SpriteComponent));
        }

        return restored;
      }
    }
    const name = item.name ?? id;
    const artisType = this.resolveArtisType(item, id, typeTable);

    if (artisType == null) {
      return undefined;
    }

    // General transform inverse (pixel coordinate system)
    const transform = this.resolveTransform(item);
    const baseProperty = {
      position: transform.position,
      rotation: transform.rotation,
      width: transform.width,
      height: transform.height,
      scale: transform.scale,
    };

    const options = {
      id,
      name,
      parentId: this.resolveParentId(item),
      visible,
      isCoreEditable: true,
      property: { ...baseProperty },
    };

    switch (artisType) {
      case ArtisItemType.SHAPE:
      case ArtisItemType.PEN: {
        const geometry = readGeometryProperty(item.getComponent(ShapeComponent), this.interactionService.getWorldSizeByPixelSize(new Vector2(1, 1)).x);
        const property = { ...baseProperty, width: geometry.width, height: geometry.height, ...geometry.style };

        return geometry.path ? new PenItem({ ...options, property: { ...property, path: geometry.path } })
          : new ShapeItem({ ...options, property: { ...property, shape: geometry.shape! } });
      }
      case ArtisItemType.SPRITE:
        return new SpriteItem({
          ...options,
          property: {
            ...baseProperty,
            image: this.readSpriteImage(item),
            sizeMode: this.readSizeMode(item),
            frameAnimation: readSpriteFrameAnimation(item.getComponent(SpriteComponent)),
          },
        });
      case ArtisItemType.TEXT:
        return new TextItem({ ...options, property: { ...baseProperty, ...this.readTextProps(item) } });
      case ArtisItemType.RICH_TEXT: {
        const component = item.getComponent(RichTextComponent);

        if (component == null) {
          return this.unsupported(id, 'RichTextComponent missing');
        }
        const { textStyle, textLayout } = component;
        const font = fonts?.find((entry): entry is spec.FontDefine => 'fontURL' in entry && entry.fontFamily === textStyle.fontFamily);
        const nativeOptions = (component.definition as Partial<spec.RichTextComponentData>).options;
        const unit = this.interactionService.getPixelSizeByWorldSize(new Vector3(RICH_TEXT_WORLD_UNIT, RICH_TEXT_WORLD_UNIT, 0));

        return new RichTextItem({
          ...options,
          duration: item.duration,
          delay: (item.definition as spec.VFXItemData | undefined)?.delay,
          endBehavior: item.endBehavior,
          property: {
            ...baseProperty,
            ...readRichTextLayout(component),
            scale: [baseProperty.scale[0] * unit.x, baseProperty.scale[1] * unit.y],
            text: component.text,
            fontFamily: textStyle.fontFamily,
            fontUrl: font?.fontURL,
            fontStyle: textStyle.fontStyle,
            fontWeight: textStyle.textWeight,
            color: textStyle.textColor,
            textAlign: textLayout.textAlign,
            textVerticalAlign: textLayout.textVerticalAlign,
            textOverflow: textLayout.overflow,
            useLegacyRichText: textLayout.useLegacyRichText,
            underline: nativeOptions?.underline,
            underlineStyle: nativeOptions?.underlineStyle,
          },
        });
      }
      case ArtisItemType.VIDEO:
        return new VideoItem({ ...options, property: { ...baseProperty, ...this.readVideoProps(item), sizeMode: this.readSizeMode(item) } });
      case ArtisItemType.GROUP:
        return new GroupItem({
          ...options,
          children: this.readChildrenIds(item),
          property: { ...baseProperty, children: this.readChildrenIds(item) },
        });
      case ArtisItemType.GENERATOR: {
        const generatorType = this.readGeneratorType(item, id, typeTable);

        if (generatorType == null) {
          this.unsupported(id, 'generatorType');

 return;
        }

        return new GeneratorItem({
          ...options,
          property: { ...baseProperty, generatorType },
        });
      }
      case ArtisItemType.CARD:{
        const cardType = this.readCardType(item, id, typeTable);

        if (cardType == null || cardType === '') {
          this.unsupported(id, 'cardType');

 return;
        }

        return new CardItem({ ...options, property: { ...baseProperty, cardType } });
      }
      case ArtisItemType.EFFECTS:
        return new EffectsItem({
          ...options,
          children: this.readChildrenIds(item),
          property: { ...baseProperty, effects: '', children: this.readChildrenIds(item), autoFit: this.readAutoFit(item) },
        });
      case ArtisItemType.FRAME: {
        const layoutMode = this.readFrameLayoutMode(item);

        if (layoutMode == null) {
          this.unsupported(id, 'frameLayoutMode');

 return;
        }
        const frameItem = new FrameItem({
          ...options,
          children: this.readChildrenIds(item),
          property: { ...baseProperty, layoutMode, children: this.readChildrenIds(item) },
        });

        frameItem.bindFrameManager(this.frameManager);

        return frameItem;
      }
      default:
        return undefined;
    }
  }

  /**
   * Infer ArtisItemType, preferring the type table and falling back to VFXItem.
   * Treat top-level composition as FRAME fallback; it may instead be EFFECTS, distinguished by the type table. Skip non-top-level compositions.
   * @param item VFX element
   * @param id Element instance ID
   * @param typeTable optional type table
   * @returns infer ArtisItemType; undefined on failure
   */
  private resolveArtisType (item: PlayerItem, id: string, typeTable?: ArtisItemTypeTable): ArtisItemType | undefined {
    if (typeTable?.[id] != null) {
      return typeTable[id];
    }
    const hasFrameComponent = item.getComponent?.(FrameComponent) != null;

    switch (item.type) {
      case spec.ItemType.shape:
        return item.getComponent(ShapeComponent)?.shape.type === spec.ShapePrimitiveType.Custom ? ArtisItemType.PEN : ArtisItemType.SHAPE;
      case spec.ItemType.text:
        return ArtisItemType.TEXT;
      case spec.ItemType.richtext:
        return ArtisItemType.RICH_TEXT;
      case spec.ItemType.video:
        return ArtisItemType.VIDEO;
      case spec.ItemType.sprite:
        // The SPRITE / GENERATOR / CARD cannot distinguish, the bottom SPRITE
        return ArtisItemType.SPRITE;
      case spec.ItemType.null:
        return hasFrameComponent ? ArtisItemType.FRAME : ArtisItemType.GROUP;
      case spec.ItemType.composition:
        // composition bottom FRAME (for multi-composition scenarios)
        return ArtisItemType.FRAME;
      default:
        return undefined;
    }
  }

  /**
   * The VFXItem.transform property represents pixel coordinates for position, rotation, scale, width, and height.
   * The algorithm is a reverse transformation of the `syncItemTransform` method from the `ItemSyncService` class, converting VFX items into pixel data.
   * @param item VFX element
   * @returns In the pixel-coordinate system, position/rotation/scale/width/height.
   */
  private resolveTransform (item: PlayerItem): {
    position: [number, number];
    rotation: [number, number, number];
    scale: [number, number];
    width: number;
    height: number;
  } {
    const {
      position: originPosition,
      rotation: eulerRotation,
      scale: originScale,
    } = decomposeItemTransform(item);
    const rotationArr = eulerRotation.toArray().map(v => roundNumber(v, SIZE_PRECISION)) as [number, number, number];
    const scaleArr = originScale.toArray();

    this.interactionService.initInteractionPlane(originPosition, eulerRotation);
    const viewPosition = this.interactionService.projectPoint(originPosition);
    const pixelPosition = this.interactionService.getPixelPositionByViewPoint(viewPosition)
      .toArray().map(v => roundNumber(v, POSITION_PRECISION)) as [number, number];

    // Empty node (Group / null without FrameComponent): the node matrix supplies position, while child bounds supply derived size only.
    const hasFrameComponent = item.getComponent?.(FrameComponent) != null;

    if (item.type === spec.ItemType.null && !hasFrameComponent) {
      const containerSize = new Vector2(
        this.interactionService.viewportParam.width,
        this.interactionService.viewportParam.height,
      );
      const viewBoxSize = getItemViewBox(item, containerSize).getSize();
      const pixelSize = this.interactionService.getPixelSizeByViewSize(viewBoxSize)
        .toArray().map(v => roundNumber(v, SIZE_PRECISION)) as [number, number];

      return {
        position: pixelPosition,
        rotation: rotationArr,
        scale: [scaleArr[0], scaleArr[1]],
        width: pixelSize[0],
        height: pixelSize[1],
      };
    }

    // Regular elements: through self-world matrix decomposition
    const startSize = item.transform.size.toArray();
    const pixelSize = this.interactionService.getPixelSizeByWorldSize(
      new Vector3(startSize[0], startSize[1], 0),
    ).toArray().map(v => roundNumber(v, SIZE_PRECISION)) as [number, number];

    return {
      position: pixelPosition,
      rotation: rotationArr,
      scale: [scaleArr[0], scaleArr[1]],
      width: pixelSize[0],
      height: pixelSize[1],
    };
  }

  /**
   * Infer parentId consistently with ItemSyncService, using the grandparent when compositions are nested.
   * @param item VFX element
   * @returns Parent item ID; undefined when no parent exists
   */
  private resolveParentId (item: PlayerItem): string | undefined {
    if (item.parentId == null || item.parentId === '') {
      return undefined;
    }
    const parent: PlayerItem | undefined = item.parent;

    if (parent?.__isSceneMaskFrame === true || (parent && this.readContentOptions(parent)?.__isSceneMaskFrame === true)) {
      return undefined;
    }
    if (parent?.type === spec.ItemType.composition && parent.parent?.type === spec.ItemType.null
      && !readArtisItemSchema(parent)) {
      return parent.parent.getInstanceId();
    }

    return parent?.getInstanceId() ?? item.parentId;
  }

  /**
   * Read the ID list of VFXItem child elements.
   * @param item VFX element
   * @returns List of instance IDs of child elements.
   */
  private readChildrenIds (item: PlayerItem): string[] {
    return (item.children ?? []).map(child => child.getInstanceId?.()).filter(Boolean);
  }

  /**
   * Read the Sprite image address. On runtime, the URL is generally stored in the texture, and GE has no unified getter to read it. Returns an empty string on failure.
   * @param item VFX element
   * @returns Return an empty string on failure.
   */
  private readSpriteImage (item: PlayerItem): string {
    try {
      const comp = item.getComponent?.(SpriteComponent) as ReadableSpriteComponent | undefined;
      const url = comp?.texture?.url ?? comp?.texture?.name ?? '';

      return url;
    } catch {
      return '';
    }
  }

  /**
   * Read the adaptive size flag of EffectsItem.
   * autoFit is a semantic boolean (not a geometric quantity), not stored in VFXItem.transform, but written into JsonSceneSyncService.
   * The `content.options.autoFit` property is persistent by default; its value is `false`.
   * @param item VFX element
   * @returns autoFit flag
   */
  private readAutoFit (item: PlayerItem): boolean {
    return this.readContentOptions(item)?.autoFit === true;
  }

  /**
   * Read the sprite/video dimensions mode. sizeMode is either 'auto' or 'fixed', not stored in VFXItem.transform.
   * Persist the `content.options.sizeMode` into `JsonSceneSyncService` for item, so that it can be read back.
   * Use 'fixed' when the field is not provided.
   * @param item VFX element
   * @returns sizeMode, default 'fixed'
   */
  private readSizeMode (item: PlayerItem): 'auto' | 'fixed' {
    return this.readContentOptions(item)?.sizeMode === 'auto' ? 'auto' : 'fixed';
  }

  /**
   * Read Player content.options, falling back to definition if a runtime getter throws.
   * @param item Player's VFX elements
   */
  private readContentOptions (item: PlayerItem): SceneItemContentOptions | undefined {
    try {
      return item.getContent?.()?.options
        ?? item.content?.options
        ?? item.definition?.content?.options;
    } catch {
      return item.definition?.content?.options;
    }
  }

  /**
   * Read the Text attribute from Text text component (GE TextComponent exposes text/fontSize/fontFamily etc. attributes).
   * @param item VFX element
   * @returns Text-related properties; return a fallback value on failure.
   */
  private readTextProps (item: PlayerItem): Partial<{
    text: string; fontSize: number; fontFamily: string; color: [number, number, number, number];
    lineHeight: number;
  }> {
    try {
      const comp = item.getComponent?.(TextComponent) as ReadableTextComponent | undefined;

      return {
        text: comp?.text ?? '',
        fontSize: comp?.fontSize ?? 40,
        fontFamily: comp?.fontFamily ?? '',
        color: comp?.color ?? [0, 0, 0, 1],
        lineHeight: comp?.lineHeight ?? 1.2,
      };
    } catch {
      return { text: '', fontSize: 40, fontFamily: '' };
    }
  }

  /**
   * Read the `url` property. It is an empty string.
   * @param item VFX element
   * @returns Video-related properties; return a fallback default value on failure.
   */
  private readVideoProps (item: PlayerItem): Partial<{ video: string; muted: boolean; transparent: boolean; volume: number; playbackRate: number }> {
    try {
      const comp = item.getComponent?.(VideoComponent) as ReadableVideoComponent | undefined;
      const url = comp?.texture?.url ?? '';

      return {
        video: url,
        muted: comp?.muted ?? false,
        transparent: comp?.transparent ?? false,
        volume: comp?.volume ?? 1,
        playbackRate: comp?.playbackRate ?? 1,
      };
    } catch {
      return { video: '' };
    }
  }

  /** Read the explicit `generatorType`; if missing or unsupported, return `undefined`. Report the missing or unsupported type table and skip the entry. @param item The original runtime element @param id The element ID (reserved for entry parameters) @param _typeTable Optional type table (not inferred to a specific generator type) */
  private readGeneratorType (item: PlayerItem, id: string, _typeTable?: ArtisItemTypeTable): GeneratorType | undefined {
    const value = item.generatorType ?? item.content?.options?.generatorType;
    const supported = Object.values(GeneratorType);

    return supported.includes(value as GeneratorType) ? value as GeneratorType : undefined;
  }

  /** Read explicit cardType; return undefined for empty values to avoid cards without business meaning. @param item Original runtime item @param _id Item ID retained for entry-point compatibility @param _typeTable Optional type table, without inferring a specific card type */
  private readCardType (item: PlayerItem, _id: string, _typeTable?: ArtisItemTypeTable): string | undefined {
    const value = item.cardType ?? item.content?.options?.cardType;

    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }

  /** Read the explicit `Frame` layout mode; return `undefined` if not supported or missing. @param item The original runtime element. */
  private readFrameLayoutMode (item: PlayerItem): FrameLayoutMode | undefined {
    const value = item.frameLayoutMode ?? item.content?.options?.frameLayoutMode;
    const supported = Object.values(FrameLayoutMode);

    return supported.includes(value as FrameLayoutMode) ? value as FrameLayoutMode : undefined;
  }

  /** Report the business semantics that cannot be recovered from the input. @param id Element ID @param reason The specific reason for the irrecoverable situation. */
  private unsupported (id: string, reason: string): undefined {
    this.onUnsupported?.({ id, reason });

    return undefined;
  }
}
