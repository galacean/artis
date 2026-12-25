import { spec, generateGUID } from '../../../shared';

export type TextureComponentData = {
  sprite?: spec.DataPath;
  splits?: unknown[];
  renderer?: { texture?: spec.DataPath };
};

/**
 * Construct a Sprite pool resource. The component is referenced by DataPath.
 * @param texture Texture reference
 */
export function createSceneSprite (texture: spec.DataPath): spec.SpriteData {
  return {
    id: generateGUID(),
    dataType: spec.DataType.Sprite,
    texture,
    rect: [0, 0, 1, 1],
    rotation: spec.SpriteRotation.None,
  };
}

/**
 * Parse the Sprite object of the component.
 * @param scene scene
 * @param component The component holds a reference to a Sprite.
 */
export function getSceneSprite (scene: spec.JSONScene, component: TextureComponentData): spec.SpriteData | undefined {
  return scene.miscs?.find(asset => asset.id === component.sprite?.id && asset.dataType === spec.DataType.Sprite);
}

/**
 * Read the texture used by the component. Video and Effects use the renderer.texture for multi-shot Sprites.
 * @param scene scene
 * @param component Component
 */
export function getSceneTexturePath (scene: spec.JSONScene, component: TextureComponentData): spec.DataPath | undefined {
  return component.sprite ? getSceneSprite(scene, component)?.texture : component.renderer?.texture;
}

/**
 * Load an image or video URL by referencing components or textures.
 * @param scene scene
 * @param itemId Element ID
 */
export function getTextureUrlById (scene: spec.JSONScene, itemId: string): string | undefined {
  for (const data of scene.components) {
    if (data.item?.id !== itemId
      || (data.dataType !== spec.DataType.SpriteComponent && data.dataType !== spec.DataType.VideoComponent)) {
      continue;
    }
    const texturePath = getSceneTexturePath(scene, data as spec.ComponentData & TextureComponentData);
    const texture = scene.textures?.find(candidate => candidate.id === texturePath?.id);
    const media = data.dataType === spec.DataType.VideoComponent ? scene.videos : scene.images;
    const source = texture && 'source' in texture ? texture.source : undefined;
    const asset = typeof source === 'number' ? media?.[source] : media?.find(candidate => candidate.id === source?.id);

    if (asset?.url !== undefined) {
      return asset.url;
    }
  }

  return undefined;
}
