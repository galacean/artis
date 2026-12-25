import { spec } from '../../../shared';
import {
  ShapeItem,
  PenItem,
  GEOMETRY_KEYS,
  geometryComponentData,
  isGeometryItem,
  CardItem,
  TextItem,
  RichTextItem,
  FrameItem,
  GroupItem,
  VideoItem,
  SpriteItem,
  EffectsItem,
  ArtisItemType,
  GeneratorItem,
} from '../../item';
import type { ArtisItem, ArtisItemOptions } from '../../item';
import type {
  ItemSchema,
  SpriteItemProperty,
  TextItemProperty,
  VideoItemProperty,
} from '../../types';
import { createRichTextComponentData, getRichTextOptions } from '../../item/rich-text-item';
import { ITEM_SCHEMA_VERSION } from '../../types/item-schema';
import type { ArtisItemMetadataV1, ArtisItemRuntimeProjection, CreateArtisItemFromSchemaOptions } from '../types';
import { syncItemResources } from './resource-writer';
import { writeSceneItemParent } from '../protocol/item-operations';
import type { SceneItemData } from '../protocol/types';

/** Write the Artis metadata key to VFXItemData.content.options. */
export const ARTIS_ITEM_METADATA_KEY = '__artisItem';

/** The current version of Artis Scene IO metadata. */
export const ARTIS_ITEM_METADATA_VERSION = 1 as const;

const artisItemTypes = new Set<string>(Object.values(ArtisItemType));

/**
 * Copy JSON-safe data into a snapshot that is isolated from the input reference.
 * @param value The value to be copied.
 */
function cloneJSON<T> (value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Check if the unknown value is a regular record.
 * @param value The pending value
 */
function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Check if an unknown value possesses the minimum effective structure defined by ItemSchema.
 * @param value The pending value
 */
function isItemSchema (value: unknown, customTypes?: ReadonlySet<string>): value is ItemSchema {
  return isRecord(value)
    && typeof value.type === 'string'
    && (artisItemTypes.has(value.type) || customTypes?.has(value.type) === true)
    && isRecord(value.property)
    && (value.schemaVersion === undefined || value.schemaVersion === ITEM_SCHEMA_VERSION);
}

/**
 * Read the original Artis metadata from the JSON item or Player definition.
 * @param source JSON item or Player VFXItem
 */
function readRawMetadata (source: unknown): unknown {
  if (!isRecord(source)) {
    return undefined;
  }

  const definitions: unknown[] = [source.definition, source];

  for (const definition of definitions) {
    if (!isRecord(definition)) {
      continue;
    }

    const content = definition.content;

    if (!isRecord(content)) {
      continue;
    }

    const options = content.options;

    if (!isRecord(options)) {
      continue;
    }

    const metadata = options[ARTIS_ITEM_METADATA_KEY];

    if (metadata !== undefined) {
      return metadata;
    }
  }

  try {
    const getter = source.getContent;

    if (typeof getter !== 'function') {
      return undefined;
    }

    const content: unknown = getter.call(source);

    if (!isRecord(content)) {
      return undefined;
    }

    const options = content.options;

    if (!isRecord(options)) {
      return undefined;
    }

    return options[ARTIS_ITEM_METADATA_KEY];
  } catch {
    return undefined;
  }
}

/**
 * Compare two JSON-safe values to check if they have the same structure.
 * @param left Left value
 * @param right Right value
 */
function isJSONEqual (left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * Ensure that the `content.options` record exists on the `GE` item and return its writable reference.
 * The spec declares BaseContent as a union with any; narrow it to a record-shaped view here.
 * @param jsonItem The GE element with the pending metadata attachment point.
 * @returns "View the record view of content.options"
 */
function ensureContentOptions (jsonItem: spec.VFXItemData): Record<string, unknown> {
  const rawContent: unknown = jsonItem.content;

  if (!isRecord(rawContent)) {
    jsonItem.content = {};
  }

  const content: unknown = jsonItem.content;

  if (isRecord(content)) {
    const rawOptions: unknown = content.options;

    if (!isRecord(rawOptions)) {
      content.options = {};
    }

    const options: unknown = content.options;

    if (isRecord(options)) {
      return options;
    }
  }

  // Normal data cannot reach this after initial backfill; defensively return an isolated record so upper layers cannot write an empty reference.
  return {};
}

/**
 * @internal
 * Write the complete schema of the current ArtisItem to the GE item metadata.
 * @param artisItem Store contains authoritative elements.
 * @param jsonItem The GE element receives metadata.
 * @returns Is the metadata actually changed?
 */
export function writeArtisItemMetadata (artisItem: ArtisItem, jsonItem: spec.VFXItemData): boolean {
  const metadata: ArtisItemMetadataV1 = {
    version: ARTIS_ITEM_METADATA_VERSION,
    schema: JSON.stringify(artisItem.toSchema(true)),
  };
  const options = ensureContentOptions(jsonItem);

  if (isJSONEqual(options[ARTIS_ITEM_METADATA_KEY], metadata)) {
    return false;
  }
  options[ARTIS_ITEM_METADATA_KEY] = metadata;

  return true;
}

/**
 * Read from the definition of an ItemSchema that is preserved in JSON item or Player VFXItem.
 * Read the JSON schema string from the current version envelope.
 * @param source JSON item or Player VFXItem
 * @returns returns undefined when no valid metadata is available after isolation.
 */
export function readArtisItemSchema (source: unknown, customTypes?: ReadonlySet<string>): ItemSchema | undefined {
  const raw = readRawMetadata(source);

  if (!isRecord(raw) || raw.version !== ARTIS_ITEM_METADATA_VERSION || typeof raw.schema !== 'string') {
    return undefined;
  }
  try {
    const schema: unknown = JSON.parse(raw.schema);

    return isItemSchema(schema, customTypes) ? schema : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Prepare the element constructor to snapshot properties: normalize the scalar rotation to a triple and declare a readable children field.
 * @param property The schema attribute in the isolated JSON schema.
 * @returns Same reference; tighten the type of rotation and expose the optional children field.
 */
function toConstructorProperty<T extends { rotation?: number | [number, number, number]; children?: string[] }> (
  property: T,
): T & { rotation?: [number, number, number]; children?: string[] } {
  if (typeof property.rotation === 'number') {
    property.rotation = [0, 0, property.rotation];
  }

  return property as T & { rotation?: [number, number, number]; children?: string[] };
}

/**
 * @internal
 * Reconstruct an ArtisItem of the corresponding type based on the persisted schema and the current runtime identity.
 * @param schema persist elements schema
 * @param options Current runtime identity and resource information
 */
export function createArtisItemFromSchema (
  schema: ItemSchema,
  options: CreateArtisItemFromSchemaOptions = {},
): ArtisItem | undefined {
  if (!isItemSchema(schema)) {
    return undefined;
  }
  const id = options.id ?? schema.id;

  if (id == null || id === '') {
    return undefined;
  }

  const common: ArtisItemOptions = {
    id,
    vfxItemId: options.vfxItemId ?? id,
    name: schema.name ?? id,
    parentId: options.parentId === null ? undefined : options.parentId ?? schema.parentId,
    duration: schema.duration,
    delay: schema.delay,
    endBehavior: schema.endBehavior,
    visible: schema.visible,
    isLocked: schema.isLocked,
    isCoreEditable: schema.isCoreEditable,
    extension: schema.extension ? cloneJSON(schema.extension) : undefined,
  };

  switch (schema.type) {
    case ArtisItemType.SHAPE:
      return new ShapeItem({ ...common, property: toConstructorProperty(cloneJSON(schema.property)) });
    case ArtisItemType.PEN:
      return new PenItem({ ...common, property: toConstructorProperty(cloneJSON(schema.property)) });
    case ArtisItemType.SPRITE:
      // The `colorAdjustment` function can include some channels, and the `SpriteItem` constructor completes the default values.
      return new SpriteItem({
        ...common,
        property: toConstructorProperty(cloneJSON(schema.property)) as Partial<SpriteItemProperty>,
      });
    case ArtisItemType.TEXT:
      return new TextItem({
        ...common,
        property: toConstructorProperty(cloneJSON(schema.property)),
      });
    case ArtisItemType.RICH_TEXT:
      return new RichTextItem({
        ...common,
        property: toConstructorProperty(cloneJSON(schema.property)),
      });
    case ArtisItemType.VIDEO:
      return new VideoItem({
        ...common,
        property: toConstructorProperty(cloneJSON(schema.property)),
      });
    case ArtisItemType.GROUP: {
      const property = toConstructorProperty(cloneJSON(schema.property));

      return new GroupItem({
        ...common,
        children: options.children ?? property.children ?? [],
        property,
      });
    }
    case ArtisItemType.GENERATOR:
      return new GeneratorItem({
        ...common,
        property: toConstructorProperty(cloneJSON(schema.property)),
      });
    case ArtisItemType.EFFECTS: {
      const property = toConstructorProperty(cloneJSON(schema.property));
      const item = new EffectsItem({
        ...common,
        property: {
          ...property,
          children: options.children ?? property.children ?? [],
        },
      });

      item.subCompositionItemId = options.subCompositionItemId ?? '';
      item.effectsScene = options.effectsScene;

      return item;
    }
    case ArtisItemType.FRAME: {
      const property = toConstructorProperty(cloneJSON(schema.property));
      const item = new FrameItem({
        ...common,
        children: options.children ?? property.children ?? [],
        property,
      });

      item.subCompositionItemId = options.subCompositionItemId ?? '';
      if (options.frameManager) {
        item.bindFrameManager(options.frameManager);
      }

      return item;
    }
    case ArtisItemType.CARD:
      return new CardItem({
        ...common,
        property: toConstructorProperty(cloneJSON(schema.property)),
      });
    default:
      return undefined;
  }
}

/**
 * Write fields by value, modifying the target only when the structure actually changes.
 * @param target receive an object with fields
 * @param key Field name
 * @param value Set the new value.
 */
function assignJSONValue (target: object, key: string, value: unknown): boolean {
  const record = target as Record<string, unknown>;

  if (isJSONEqual(record[key], value)) {
    return false;
  }
  record[key] = cloneJSON(value);

  return true;
}

/**
 * Write optional fields; undefined clears the old value.
 * @param target receive an object with fields
 * @param key Field name
 * @param value Set the new value.
 */
function assignOptionalJSONValue (target: object, key: string, value: unknown): boolean {
  if (value === undefined) {
    if (!(key in target)) {
      return false;
    }
    Reflect.deleteProperty(target, key);

    return true;
  }

  return assignJSONValue(target, key, value);
}

/**
 * Convert the SDK color channels to the 0..1 range used by GE.
 * @param color Use the SDK RGBA color.
 */
function normalizeColor (color: unknown): unknown {
  if (!Array.isArray(color)) {
    return color;
  }

  return color.map((channel, index) => {
    const value: unknown = channel;

    if (typeof value !== 'number' || index === 3) {
      return value;
    }

    return value / 255;
  });
}

/**
 * Check if an item in the `item.components` array contains a complete component data.
 * @param value DataPath should either import or inline components.
 */
function isInlineComponentData (value: unknown): value is spec.ComponentData {
  return isRecord(value) && typeof value.dataType === 'string';
}

/**
 * Resolve scene-level ComponentData from item.components DataPath, also accepting inline components.
 * @param jsonItem Hold a reference to the GE item.
 * @param scene Provide a component pool scenario.
 */
function resolveItemComponents (jsonItem: spec.VFXItemData, scene: spec.JSONScene): spec.ComponentData[] {
  const pool = scene.components ?? [];

  return (jsonItem.components ?? []).flatMap(component => {
    if (!isRecord(component)) {
      return [];
    }
    if (isInlineComponentData(component)) {
      return [component];
    }
    const resolved = pool.find(candidate => candidate.id === component.id);

    return resolved ? [resolved] : [];
  });
}

/**
 * Check if the component is a GE Text component data.
 * @param component Check the pending component.
 */
function isTextComponentData (component: spec.ComponentData): component is spec.TextComponentData {
  return component.dataType === spec.DataType.TextComponent;
}

/**
 * Check if the component is a GE video component data.
 * @param component Check the pending component.
 */
function isVideoComponentData (component: spec.ComponentData): component is spec.VideoComponentData {
  return component.dataType === spec.DataType.VideoComponent;
}

/**
 * Map the layout properties of the edit model to the GE text option.
 * @param property text property
 */
function textOptions (property: Omit<Partial<TextItemProperty>, 'rotation'>): Record<string, unknown> {
  return {
    text: property.text,
    fontSize: property.fontSize,
    fontFamily: property.fontFamily,
    lineHeight: property.lineHeight,
    fontWeight: property.fontWeight,
    fontStyle: property.fontStyle,
    textAlign: property.textAlign,
    textWidth: property.width,
    textHeight: property.height ?? property.lineHeight,
    letterSpace: property.letterSpacing,
    textColor: normalizeColor(property.color),
    outline: property.outlineEnabled === true
      ? { outlineColor: normalizeColor(property.outlineColor), outlineWidth: property.outlineWidth }
      : undefined,
  };
}

/**
 * Map the playback properties of the edit model to the GE video options.
 * @param property Set video properties.
 */
function videoOptions (property: Pick<Partial<VideoItemProperty>, 'muted' | 'transparent' | 'volume' | 'playbackRate'>): Record<string, unknown> {
  const { muted, transparent, volume, playbackRate } = property;

  return { muted, transparent, volume, playbackRate };
}

/**
 * Update the component options with the changes, preserving the other options in the input scenario.
 * @param component Hold the GE option component.
 * @param current Edit the model to expose options.
 * @param previous Lastly, the model mapping option is generated.
 */
function syncComponentOptions (
  component: { options?: unknown },
  current: Record<string, unknown>,
  previous?: Record<string, unknown>,
): boolean {
  const options = isRecord(component.options) ? component.options : {};
  let changed = false;

  for (const [key, value] of Object.entries(current)) {
    if (!previous || !isJSONEqual(previous[key], value)) {
      changed = assignOptionalJSONValue(options, key, value) || changed;
    }
  }
  if (changed) {
    component.options = options;
  }

  return changed;
}

/**
 * @internal
 * Synchronize authoritative Store data to an existing GE item, returning true only when it actually changes.
 * @param artisItem Store contains authoritative elements.
 * @param jsonItem Target GE element
 * @param scene The component and resource object pool.
 * @param runtimeProjection optional Player local transform and definition parent ID
 * @param previous Previously saved editing state; write back only changed properties
 * @returns Does the code actually modify JSON?
 */
export function syncArtisItemToVFXItemData (
  artisItem: ArtisItem,
  jsonItem: spec.VFXItemData,
  scene: spec.JSONScene,
  runtimeProjection?: ArtisItemRuntimeProjection,
  previous?: ItemSchema,
): boolean {
  const property = artisItem.property;
  const previousProperty = previous?.property as Record<string, unknown> | undefined;
  const propertyChanged = (key: string): boolean => !previousProperty || !isJSONEqual(previousProperty[key], Reflect.get(property, key));
  const parentChanged = !previous || previous.parentId !== artisItem.parentId;
  let changed = false;
  const positionChanged = parentChanged || propertyChanged('position');
  const rotationChanged = parentChanged || propertyChanged('rotation');
  const sizeChanged = propertyChanged('width') || propertyChanged('height');
  const scaleChanged = parentChanged || propertyChanged('scale')
    || (artisItem.type === ArtisItemType.SHAPE && (sizeChanged || propertyChanged('shape')));

  if (positionChanged || rotationChanged || scaleChanged || sizeChanged) {
    const transform = jsonItem.transform ??= {
      position: { x: 0, y: 0, z: 0 },
      eulerHint: { x: 0, y: 0, z: 0 },
      size: { x: 0, y: 0 },
      scale: { x: 1, y: 1, z: 1 },
      anchor: { x: 0, y: 0 },
    };
    const projected = runtimeProjection?.transform;

    if (positionChanged && (projected || Array.isArray(property.position))) {
      changed = assignJSONValue(transform, 'position', projected?.position ?? {
        x: property.position[0], y: property.position[1], z: transform.position?.z ?? 0,
      }) || changed;
    }
    if (rotationChanged && (projected || Array.isArray(property.rotation))) {
      changed = assignJSONValue(transform, 'eulerHint', projected?.eulerHint ?? {
        x: property.rotation[0], y: property.rotation[1], z: property.rotation[2],
      }) || changed;
    }
    if (scaleChanged && (projected || Array.isArray(property.scale))) {
      changed = assignJSONValue(transform, 'scale', projected?.scale ?? {
        x: property.scale[0], y: property.scale[1], z: transform.scale?.z ?? 1,
      }) || changed;
    }
    if (sizeChanged && (projected || (property.width !== undefined && property.height !== undefined))) {
      changed = assignJSONValue(transform, 'size', projected?.size ?? { x: property.width, y: property.height }) || changed;
    }
  }

  for (const key of ['name', 'visible', 'duration', 'delay', 'endBehavior'] as const) {
    if (!previous || previous[key] !== artisItem[key]) {
      changed = assignJSONValue(jsonItem, key, artisItem[key]) || changed;
    }
  }
  if (parentChanged) {
    const parentId = runtimeProjection ? runtimeProjection.parentId : artisItem.parentId;

    changed = writeSceneItemParent(scene, jsonItem, parentId) || changed;
  }

  const media = artisItem.type === ArtisItemType.SPRITE || artisItem.type === ArtisItemType.VIDEO;

  if ((media && propertyChanged('sizeMode')) || (artisItem.type === ArtisItemType.EFFECTS && propertyChanged('autoFit'))) {
    const options = ensureContentOptions(jsonItem);

    if (artisItem.type === ArtisItemType.SPRITE || artisItem.type === ArtisItemType.VIDEO) {
      changed = assignOptionalJSONValue(options, 'sizeMode', artisItem.property.sizeMode) || changed;
    } else if (artisItem.type === ArtisItemType.EFFECTS) {
      changed = assignOptionalJSONValue(options, 'autoFit', artisItem.property.autoFit) || changed;
    }
  }

  const components = resolveItemComponents(jsonItem, scene);

  if (artisItem.type === ArtisItemType.SPRITE && propertyChanged('frameAnimation')) {
    const component = components.find(data => data.dataType === spec.DataType.SpriteComponent) as spec.SpriteComponentData | undefined;
    const animation = artisItem.property.frameAnimation;

    if (component && animation) {
      const { duration = 1, ...sheet } = animation;

      changed = assignJSONValue(component, 'textureSheetAnimation', sheet) || changed;
      changed = assignJSONValue(component, 'duration', duration) || changed;
    } else if (component?.textureSheetAnimation) {
      delete component.textureSheetAnimation;
      delete component.duration;
      changed = true;
    }
  }

  if ((artisItem.type === ArtisItemType.SPRITE && propertyChanged('image'))
    || (artisItem.type === ArtisItemType.VIDEO && propertyChanged('video'))
    || ((artisItem.type === ArtisItemType.TEXT || artisItem.type === ArtisItemType.RICH_TEXT)
      && (propertyChanged('fontUrl') || propertyChanged('fontFamily')))) {
    changed = syncItemResources(artisItem, components, scene, previous ?? readArtisItemSchema(jsonItem)) || changed;
  }

  if (isGeometryItem(artisItem) && ['width', 'height', ...GEOMETRY_KEYS].some(propertyChanged)) {
    const component = components.find(data => data.dataType === spec.DataType.ShapeComponent);
    const geometry = runtimeProjection?.geometry;

    if (component && geometry) {
      for (const [key, value] of Object.entries(geometry)) {
        if (['id', 'item', 'dataType'].includes(key)) { continue; }
        changed = assignJSONValue(component, key, value) || changed;
      }
    }
  }

  if (artisItem.type === ArtisItemType.TEXT) {
    const component = components.find(isTextComponentData);

    if (component) {
      changed = syncComponentOptions(component, textOptions(artisItem.property),
        previous?.type === ArtisItemType.TEXT ? textOptions(previous.property) : undefined) || changed;
    }
  } else if (artisItem.type === ArtisItemType.RICH_TEXT) {
    const component = components.find(value => value.dataType === spec.DataType.RichTextComponent) as spec.RichTextComponentData | undefined;

    if (component) {
      const previousOptions = previous?.type === ArtisItemType.RICH_TEXT
        ? getRichTextOptions(previous.property)
        : undefined;

      changed = syncComponentOptions(component, { ...getRichTextOptions(artisItem.property) }, previousOptions && { ...previousOptions }) || changed;
    }
  } else if (artisItem.type === ArtisItemType.VIDEO) {
    const component = components.find(isVideoComponentData);

    if (component) {
      changed = syncComponentOptions(component, videoOptions(artisItem.property),
        previous?.type === ArtisItemType.VIDEO ? videoOptions(previous.property) : undefined) || changed;
    }
  }

  return writeArtisItemMetadata(artisItem, jsonItem) || changed;
}

/**
 * @internal
 * Create an independent GE item skeleton that is not dependent on the resource manager and is designed for SceneArtis to insert a downgrade path.
 * The component is returned in an internal form and normalized into the `scene.components` object pool by `JsonSceneSyncService`.
 * @param artisItem elements to serialize
 */
export function createArtisItemVFXData (artisItem: ArtisItem): SceneItemData | undefined {
  const property = artisItem.property;
  const item: SceneItemData = {
    type: spec.ItemType.null,
    content: undefined,
    id: artisItem.id,
    name: artisItem.name,
    dataType: spec.DataType.VFXItemData,
    components: [],
    delay: artisItem.delay,
    duration: artisItem.duration,
    endBehavior: artisItem.endBehavior,
    renderLevel: spec.RenderLevel.BPlus,
    visible: artisItem.visible,
    transform: {
      position: { x: property.position?.[0] ?? 0, y: property.position?.[1] ?? 0, z: 0 },
      eulerHint: {
        x: property.rotation?.[0] ?? 0,
        y: property.rotation?.[1] ?? 0,
        z: property.rotation?.[2] ?? 0,
      },
      size: { x: property.width ?? 0, y: property.height ?? 0 },
      scale: { x: property.scale?.[0] ?? 1, y: property.scale?.[1] ?? 1, z: 1 },
      anchor: { x: 0, y: 0 },
    },
  };

  switch (artisItem.type) {
    case ArtisItemType.SHAPE:
    case ArtisItemType.PEN: {
      const shape: spec.ShapeComponentData = {
        ...geometryComponentData(artisItem, 1),
        id: artisItem.id + '-shape',
        dataType: spec.DataType.ShapeComponent,
        item: { id: artisItem.id },
      };

      item.type = spec.ItemType.shape;
      item.transform!.size = { x: 1, y: 1 };
      item.components = [shape];

      break;
    }
    case ArtisItemType.TEXT: {
      const textProperty = artisItem.property;

      const component: spec.TextComponentData = {
        id: `${artisItem.id}_text`,
        item: { id: artisItem.id },
        dataType: spec.DataType.TextComponent,
        options: {
          text: textProperty.text ?? '',
          fontSize: textProperty.fontSize ?? 40,
          fontFamily: textProperty.fontFamily ?? '',
          lineHeight: textProperty.lineHeight,
          textColor: normalizeColor(textProperty.color) as spec.RGBAColorValue,
        },
        renderer: { renderMode: spec.RenderMode.MESH },
      };

      item.type = spec.ItemType.text;
      item.components = [component];

      break;
    }
    case ArtisItemType.RICH_TEXT:
      item.type = spec.ItemType.richtext;
      item.components = [createRichTextComponentData(`${artisItem.id}_richtext`, artisItem.id, artisItem.property)];

      break;
    // When video resources are unavailable, leave the nodes empty. The business type is restored from the element metadata.
    case ArtisItemType.VIDEO:
    case ArtisItemType.GROUP:
      break;
    case ArtisItemType.SPRITE:
    case ArtisItemType.GENERATOR:
    case ArtisItemType.CARD:
      item.type = spec.ItemType.sprite;

      break;
    case ArtisItemType.EFFECTS:
    case ArtisItemType.FRAME: {
      const refId = artisItem.subCompositionItemId
        || (artisItem instanceof EffectsItem ? artisItem.effectsScene?.compositionId : undefined);

      if (refId != null && refId !== '') {
        item.type = spec.ItemType.composition;
        item.refId = refId;
      }
      item.content = { options: { autoFit: artisItem instanceof EffectsItem && (artisItem.property.autoFit ?? false) } };

      break;
    }
    default:
      return undefined;
  }

  if (artisItem.parentId != null && artisItem.parentId !== '') {
    item.parentId = artisItem.parentId;
  }
  writeArtisItemMetadata(artisItem, item);

  return item;
}
