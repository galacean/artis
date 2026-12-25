import { spec, Vector2, Vector3, generateGUID } from '../../../shared';
import { deepClone } from '../../../utils/common-utils';
import { createSceneSprite } from './resources';
import { createSceneTrack } from './composition-bindings';
import type { ItemJSONInfo, SceneItemData } from './types';

type SpriteAnimationData = spec.TextureSheetAnimation & Pick<spec.SpriteComponentData, 'duration'>;

/**
 * Build sprite element data with dimensions, transformations, and image resources.
 * @param id Item ID
 * @param position Three-dimensional position
 * @param rotation Euler angles rotation
 * @param size Get the original width and height of an element.
 * @param scale Three-dimensional scaling
 * @param name Element name
 * @param texture optional texture ID
 * @param frameAnimation Optional frame animation parameters
 */
export function createSpriteItemJSON (id: string, position: Vector3, rotation: Vector3, size: Vector2, scale: Vector3, name: string, texture?: string, frameAnimation?: SpriteAnimationData | null): ItemJSONInfo {
  const item = createItem(id, name, spec.ItemType.sprite, position, rotation, scale, size);

  return buildSprite(item, [1, 1, 1, 1], texture, frameAnimation);
}

/**
 * Create a Sprite for the video generator that is transparent.
 * @param id Item ID
 * @param position Three-dimensional position
 * @param rotation Euler angles rotation
 * @param size Get the original width and height of an element.
 * @param scale Three-dimensional scaling
 * @param name Element name
 */
export function createVideoGeneratorItemJSON (id: string, position: Vector3, rotation: Vector3, size: Vector2, scale: Vector3, name: string): ItemJSONInfo {
  const item = createItem(id, name, spec.ItemType.sprite, position, rotation, scale, size);

  item.content = { isVideoGenerator: true };

  return buildSprite(item, [1, 1, 1, 0]);
}

/**
 * @param item Sprite element
 * @param color Initial color
 * @param texture optional texture ID
 * @param frameAnimation Optional frame animation parameters
 */
function buildSprite (item: SceneItemData, color: spec.vec4, texture?: string, frameAnimation?: SpriteAnimationData | null): ItemJSONInfo {
  const component: spec.SpriteComponentData = {
    id: generateGUID(),
    item: { id: item.id },
    dataType: spec.DataType.SpriteComponent,
    options: { startColor: [...color] },
    renderer: { renderMode: spec.RenderMode.MESH },
  };

  if (frameAnimation) {
    const { duration = 1, ...sheet } = frameAnimation;

    component.duration = duration;
    component.textureSheetAnimation = sheet;
  }

  const sprite = texture != null && texture !== '' ? createSceneSprite({ id: texture }) : undefined;

  if (sprite) {
    component.sprite = { id: sprite.id };
  }

  return { ...withItemTracks(item, [component], color), assets: sprite ? [sprite] : [] };
}

/**
 * Create an empty element that can be used as a parent node.
 * @param id Item ID
 * @param name Element name
 * @param position Three-dimensional position
 * @param scale Two-dimensional scaling
 * @param rotation Euler angles rotation
 * @param worldSize Get the dimensions of the world space.
 */
export function createNullItemJSON (
  id: string, name: string, position: Vector3, scale = new Vector2(1, 1),
  rotation = new Vector3(), worldSize = new Vector2(1, 1),
): ItemJSONInfo {
  const item = createItem(id, name, spec.ItemType.null, position, rotation, { x: scale.x, y: scale.y, z: 1 }, worldSize);

  return withItemTracks(item, []);
}

/**
 * Create a base graphic or a custom pen path. The size is held by the component, and the geometric length is measured in local world units.
 * @param id Item ID
 * @param position Three-dimensional position
 * @param rotation Euler angles rotation
 * @param scale Three-dimensional scaling
 * @param name Element name
 * @param geometry Shape component data
 */
export function createShapeItemJSON<T extends Omit<spec.ShapeComponentData, 'id' | 'item' | 'dataType'>> (
  id: string, position: Vector3, rotation: Vector3, scale: Vector3, name: string, geometry: T,
): ItemJSONInfo {
  const item = createItem(id, name, spec.ItemType.shape, position, rotation, scale, { x: 1, y: 1 });
  const component: spec.ShapeComponentData = {
    ...deepClone(geometry),
    id: generateGUID(),
    dataType: spec.DataType.ShapeComponent,
    item: { id },
  };

  return withItemTracks(item, [component]);
}

/**
 * Build a text element data with layout and font settings.
 * @param id Item ID
 * @param name Element name
 * @param position Three-dimensional position
 * @param rotation Euler angles rotation
 * @param size The dimensions of the text area in world space.
 * @param fontInfo Set the text content and font options.
 */
export function createTextItemJSON (id: string, name: string, position: Vector3, rotation: Vector3, size: Vector2, fontInfo: spec.TextContentOptions): ItemJSONInfo {
  // Effects use 0.0123 to convert the layout width of the text to world width.
  const textWidth = fontInfo.textWidth ?? 0;
  const scale = size.x / (textWidth || 1) / 0.0123;
  const item = createItem(id, name, spec.ItemType.text, position, rotation, { x: scale, y: scale, z: scale });
  const component: spec.TextComponentData = {
    id: generateGUID(),
    item: { id },
    dataType: spec.DataType.TextComponent,
    options: fontInfo,
    renderer: { renderMode: spec.RenderMode.MESH },
  };

  return withItemTracks(item, [component]);
}

/**
 * Create a video element data with dimensions, transformations, and video resources.
 * @param id Item ID
 * @param position Three-dimensional position
 * @param rotation Euler angles rotation
 * @param size Get the original width and height of an element.
 * @param scale Three-dimensional scaling
 * @param name Element name
 * @param isMuted Is silent
 * @param transparent Enable transparency for video.
 * @param volume Adjust the volume.
 * @param playbackRate Play at faster speed
 * @param texture optional texture ID
 * @param video optional video resource ID
 */
export function createVideoItemJSON (
  id: string, position: Vector3, rotation: Vector3, size: Vector2, scale: Vector3, name: string,
  isMuted = false, transparent = false, volume = 1, playbackRate = 1, texture?: string, video?: string,
): ItemJSONInfo {
  const item = createItem(id, name, spec.ItemType.video, position, rotation, scale, size);
  const component: spec.VideoComponentData = {
    id: generateGUID(),
    item: { id },
    dataType: spec.DataType.VideoComponent,
    options: { startColor: [1, 1, 1, 1], muted: isMuted, video: { id: video! }, volume, playbackRate, transparent },
    renderer: {
      renderMode: spec.RenderMode.MESH,
      ...(texture != null && texture !== '' && { texture: { id: texture } }),
    },
  };

  return withItemTracks(item, [component], [1, 1, 1, 1]);
}

/**
 * Create a placeholder element with a specified transform and name, type `null`, and without a synthesized reference.
 * @param id Pre-render placeholder element ID
 * @param position Three-dimensional position
 * @param rotation Euler angles rotation
 * @param scale Two-dimensional scaling
 * @param name Element name
 */
export function createCompositionItemJSON (id: string, position: Vector3, rotation: Vector3, scale: Vector3, name: string): ItemJSONInfo {
  return createNullItemJSON(id, name, position, new Vector2(scale.x, scale.y), rotation);
}

/**
 * @param id Item ID
 * @param name Element name
 * @param type Element type
 * @param position Three-dimensional position
 * @param rotation Euler angles rotation
 * @param scale Three-dimensional scaling
 * @param size optional original width and height
 */
function createItem (
  id: string, name: string, type: spec.ItemType, position: spec.Vector3Data, rotation: spec.Vector3Data,
  scale: spec.Vector3Data, size?: spec.Vector2Data,
): SceneItemData {
  const nullTransform = type === spec.ItemType.null || type === spec.ItemType.shape;

  return {
    id,
    name,
    type,
    dataType: spec.DataType.VFXItemData,
    delay: 0,
    duration: 999,
    endBehavior: spec.EndBehavior.restart,
    renderLevel: spec.RenderLevel.BPlus,
    visible: true,
    components: [],
    content: nullTransform ? { options: { startColor: [1, 1, 1, 1] } } : undefined,
    transform: {
      position: { x: position.x, y: position.y, z: position.z },
      eulerHint: { x: rotation.x, y: rotation.y, z: rotation.z },
      scale: { x: scale.x, y: scale.y, z: scale.z },
      ...(size && { size: { x: size.x, y: size.y } }),
      ...(!nullTransform && { anchor: { x: 0, y: 0 } }),
    },
  };
}

/**
 * @param item Element
 * @param components Component
 * @param color Optional initial color track
 */
function withItemTracks (item: SceneItemData, components: spec.ComponentData[], color?: spec.vec4): ItemJSONInfo {
  const timing = { start: item.delay, duration: item.duration, endBehavior: item.endBehavior };
  const entries = [createSceneTrack(spec.DataType.ActivationTrack, spec.DataType.ActivationPlayableAsset, timing)];

  item.components = components.map(({ id }) => ({ id }));
  if (color) {
    entries.push(createSceneTrack(spec.DataType.SpriteColorTrack, spec.DataType.SpriteColorPlayableAsset, timing, { startColor: color }));
  }

  return {
    item,
    components,
    tracks: entries.map(entry => entry.track),
    playableAssets: entries.map(entry => entry.clip),
  };
}
