import { generateGUID, spec } from '../../../shared';
import { deepClone, isEqual } from '../../../utils/common-utils';
import { ArtisItemType } from '../../item';
import type { ArtisItem } from '../../item';
import type { ItemSchema } from '../../types';
import type { SceneResourceComponent } from '../types';
import { createSceneSprite, getSceneSprite, getSceneTexturePath } from '../protocol/resources';

const GL_LINEAR = 0x2601;
const GL_LINEAR_MIPMAP_LINEAR = 0x2703;

/**
 * Reuse same-URL resources; create new resources on source changes to avoid mutating images/videos shared by other items.
 * @param pool Image or video pool for scenarios
 * @param url The resource address of the submitted data to the edit model.
 */
function ensureMediaSource (pool: spec.AssetBase[], url: string): string {
  const existing = pool.find(asset => asset.url === url);

  if (existing) {
    return existing.id;
  }
  const id = generateGUID();

  pool.push({ id, url, renderLevel: spec.RenderLevel.BPlus });

  return id;
}

/**
 * Copy the sampling configuration of the current texture and replace the resource reference. Undo/redo reusable texture.
 * @param textures Scene texture pool
 * @param current Current element uses the texture.
 * @param sourceId New image or video ID
 * @param video Create textures using the non-mipmap default values of the video.
 */
function ensureMediaTexture (
  textures: spec.SerializedTextureSource[],
  current: spec.SerializedTextureSource | undefined,
  sourceId: string,
  video: boolean,
): string {
  const desired: spec.SerializedTexture2DImageSource = {
    ...(current && 'source' in current ? deepClone(current) : {
      dataType: spec.DataType.Texture,
      flipY: true,
      magFilter: GL_LINEAR,
      minFilter: video ? GL_LINEAR : GL_LINEAR_MIPMAP_LINEAR,
      generateMipmap: !video,
    }),
    source: { id: sourceId },
  };
  const existing = textures.find(texture => texture.id != null && texture.id !== '' && isEqual(
    { ...texture, id: undefined },
    { ...desired, id: undefined },
  ));

  if (existing?.id != null && existing?.id !== '') {
    return existing.id;
  }
  const id = generateGUID();

  textures.push({ ...desired, id });

  return id;
}

/**
 * Sync the submitted media address to the component reference; delete the original resource if no address is read from the old scene.
 * @param item Current element being edited.
 * @param component The element already has a Sprite/Video component.
 * @param scene Receive resources and textures for the scene.
 * @param previous The previous persisted element Schema is used to identify explicitly cleared resources.
 */
function syncMediaResource (
  item: ArtisItem,
  component: SceneResourceComponent,
  scene: spec.JSONScene,
  previous?: ItemSchema,
): boolean {
  if (item.type !== ArtisItemType.SPRITE && item.type !== ArtisItemType.VIDEO) {
    return false;
  }
  const video = item.type === ArtisItemType.VIDEO;
  const url = item.type === ArtisItemType.VIDEO ? item.property.video : item.property.image;

  if (!url) {
    const previousUrl = previous?.type === ArtisItemType.SPRITE ? previous.property.image
      : previous?.type === ArtisItemType.VIDEO ? previous.property.video : undefined;

    if (previousUrl == null || previousUrl === '') {
      return false;
    }
    const changed = component.sprite !== undefined
      || component.renderer?.texture !== undefined
      || (video && component.options?.video !== undefined);

    delete component.sprite;
    if (component.renderer) {
      delete component.renderer.texture;
    }
    if (video && component.options) {
      delete component.options.video;
    }

    return changed;
  }

  const textures = scene.textures ??= [];
  const texturePath = getSceneTexturePath(scene, component);
  const current = textures.find(texture => texture.id === texturePath?.id);
  const pool = video ? (scene.videos ??= []) : (scene.images ??= []);
  const source = current && 'source' in current ? current.source : undefined;
  const currentSource = typeof source === 'number' ? pool[source]
    : source ? pool.find(asset => asset.id === source.id) : undefined;
  const currentVideo = video ? scene.videos?.find(asset => asset.id === component.options?.video?.id) : undefined;

  if (currentSource?.url === url && (!video || currentVideo?.url === url)) {
    return false;
  }

  const sourceId = ensureMediaSource(pool, url);
  const textureId = ensureMediaTexture(textures, current, sourceId, video);
  const changedTexture = texturePath?.id !== textureId;
  let changed = changedTexture;

  if (changedTexture) {
    // Read video and legacy multipart textures still supported by Player through renderer.
    if (video || (!component.sprite && (component.splits?.length ?? 0) > 1)) {
      (component.renderer ??= {}).texture = { id: textureId };
    } else {
      const currentSprite = getSceneSprite(scene, component);
      const miscs = scene.miscs ??= [];
      const desired = currentSprite ? { ...currentSprite, texture: { id: textureId } } : createSceneSprite({ id: textureId });
      const sprite = miscs.find(candidate => candidate.dataType === spec.DataType.Sprite
        && isEqual({ ...candidate, id: undefined }, { ...desired, id: undefined }));

      if (!sprite) {
        desired.id = generateGUID();
        miscs.push(desired);
      }
      component.sprite = { id: sprite?.id ?? desired.id };
      if (component.renderer) { delete component.renderer.texture; }
    }
  }
  if (video) {
    const options = component.options ??= {};

    changed = options.video?.id !== sourceId || changed;
    options.video = { id: sourceId };
  }

  return changed;
}

/**
 * @internal
 * Synchronize existing item media/font resources without rebuilding components or changing animation settings.
 * @param item Current element being edited.
 * @param components The parsed element component
 * @param scene Scenes Resource Pool
 * @param previous Persisted elements Schema
 */
export function syncItemResources (
  item: ArtisItem,
  components: readonly SceneResourceComponent[],
  scene: spec.JSONScene,
  previous?: ItemSchema,
): boolean {
  if (item.type === ArtisItemType.TEXT || item.type === ArtisItemType.RICH_TEXT) {
    const { fontFamily, fontUrl } = item.property;

    if (!fontFamily || fontUrl == null || fontUrl === '') {
      return false;
    }
    const fonts = scene.fonts ??= [];
    const index = fonts.findIndex(font => 'fontFamily' in font && font.fontFamily === fontFamily);

    if (index >= 0 && 'fontURL' in fonts[index] && fonts[index].fontURL === fontUrl) {
      return false;
    }
    // In one writeback batch, Text items still holding an old value must not overwrite a new font just committed by a preceding item.
    // previous metadata from the element's last persisted state, distinguishing between "this element is updated from a source" and "the shared pool has been updated by other elements."
    const previousUrl = previous?.type === item.type ? previous.property.fontUrl : undefined;

    if (index >= 0 && previousUrl === fontUrl) {
      return false;
    }
    const font = { ...(index >= 0 ? fonts[index] : {}), fontFamily, fontURL: fontUrl };

    if (index >= 0) {
      fonts[index] = font;
    } else {
      fonts.push(font);
    }

    return true;
  }
  const type = item.type === ArtisItemType.VIDEO ? spec.DataType.VideoComponent : spec.DataType.SpriteComponent;
  const component = components.find(value => value.dataType === type);

  return component ? syncMediaResource(item, component, scene, previous) : false;
}
