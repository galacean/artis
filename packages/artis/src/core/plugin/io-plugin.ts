import { snapshotGeometryComponent, geometryComponentData, geometryExportFit } from '../item/geometry-projection';
import {
  getItemViewTransform,
  ShapeComponent,
  Box2,
  spec,
  DEG2RAD,
  Matrix4,
  Vector2,
  Vector3,
  Quaternion,
  generateGUID,
  getPlayerItemById,
} from '../../shared';
import type { VFXItem } from '../../shared';
import type { BaseStore } from '../store';
import type { Renderer } from '../renderer';
import { getItemTransformUnderParent } from '../renderer/player';
import { GeneratorType } from '../types';
import type { ItemSchema } from '../types';
import { AssetType } from '../asset';
import type { AssetManager } from '../asset';
import type { InteractionService, ItemService, ViewService } from '../service';
import type { ArtisPlugin } from './plugin-system';
import { FrameItem, EffectsItem, ArtisItemType } from '../item';
import type { ArtisItem } from '../item';
import { createRichTextComponentData, RICH_TEXT_WORLD_UNIT } from '../item/rich-text-item';
import { getPixelBoxBySchema, getPixelBoxBySchemas } from '../predict';
import { assertSceneDataPaths, writeArtisItemMetadata } from '../scene-io';
import { writeSceneItemParent } from '../scene-io/protocol/item-operations';
import type { SceneClipData } from '../scene-io/protocol/types';
import { registerSceneItemDataPaths } from '../scene-io/protocol/composition-bindings';
import { createSubCompositionItem, mergeSubScene } from '../scene-io/protocol/composition-operations';
import { SCENE_OBJECT_POOLS } from '../scene-io/protocol/references';
import {
  getBasicScene,
  addItemInfoToScene,
  createNullItemJSON,
  createShapeItemJSON,
  createTextItemJSON,
  createVideoItemJSON,
  createSpriteItemJSON,
  createExportableScene,
  createFrameCompositionScene,
  createVideoGeneratorItemJSON,
} from '../scene-io/protocol';
import type { ItemJSONInfo } from '../scene-io/protocol';
import { getNormalizeColorByColor } from '../../utils';

const GL_LINEAR = 0x2601;
const GL_LINEAR_MIPMAP_LINEAR = 0x2703;

/** Element serialization snapshot: preserve parent local transform in the full scene; export selection to the new canvas using world transform. */
type SerializeItemTransform = {
  geometry?: spec.ShapeComponentData;
  /** Serializing the position; moving the selected zone to the origin of unionBox. */
  worldPosition: Vector3;
  /** Serializing Euler angles according to the Player's rotation convention. */
  worldRotation: Vector3;
  /** World dimensions (for SPRITE/VIDEO/CARD, not including scale) */
  worldSize: Vector2;
  /** Serialize scale; SPRITE/VIDEO/CARD/GROUP write transform.scale. */
  worldScale: Vector3;
  /** The text is scaled by the Player's projection using the current protocol. */
  textRuntimeScale?: Vector3;
}

/**
 * @internal
 * Provide JSON export and local scene assembly capabilities.
 */
export class IOPlugin implements ArtisPlugin {
  /** The constant for the plugin ID (for non-instance reference, such as SceneArtis using pluginSystem.getPlugin to obtain the instance). */
  static readonly pluginId = 'io-plugin';
  readonly id = IOPlugin.pluginId;
  readonly name = 'IO Plugin';
  readonly version = '1.0.0';
  readonly description = 'Handles JSON scene serialization/deserialization';

  private serializeCustomItem?: ItemService['serializeCustomItem'];
  private store: BaseStore | null = null;
  private assetManager: AssetManager | null = null;
  private renderer: Renderer | null = null;
  private viewService: ViewService | null = null;
  private interaction?: Pick<InteractionService, 'getPixelPositionByViewPoint'>;

  /**
   * Activate the plugin, injecting Store / AssetManager / Renderer / ViewService dependencies.
   *
   * @param host The set of dependencies provided by the host.
   */
  activate (host: { serializeCustomItem?: ItemService['serializeCustomItem']; store: BaseStore; assetManager: AssetManager; renderer: Renderer; viewService: ViewService; interactionService?: Pick<InteractionService, 'getPixelPositionByViewPoint'> }): void {
    this.serializeCustomItem = host.serializeCustomItem;
    this.store = host.store;
    this.assetManager = host.assetManager;
    this.renderer = host.renderer;
    this.viewService = host.viewService;
    this.interaction = host.interactionService;
  }

  /** Disable the plugin and clear all dependencies. */
  deactivate (): void {
    this.serializeCustomItem = undefined;
    this.store = null;
    this.assetManager = null;
    this.renderer = null;
    this.viewService = null;
    this.interaction = undefined;
  }

  /**
   * Export the current scene and its resources.
   * @returns Complete scene data
   */
  exportScene (): spec.JSONScene {
    const store = this.store;
    const assetManager = this.assetManager;
    const player = this.renderer?.player;
    const renderer = this.renderer;

    if (!store || !assetManager || !player || !renderer) {
      throw new Error('IOPlugin not activated.');
    }

    // 1. Read business synthesis, preview dimensions, and camera parameters.
    const composition = player.getCompositions()[0];

    if (composition == null) {
      throw new Error('No composition available.');
    }

    const viewSize = this.viewService!.size;
    const previewSize: spec.vec2 = viewSize.x > 0 && viewSize.y > 0
      ? viewSize.toArray()
      : [player.container!.offsetWidth, player.container!.offsetHeight];

    // 2. Use the current camera to establish a scene skeleton and a shared resource collection.
    const cam = composition.camera;
    /**
     * Convert the optional camera vector to a scene `vec3`.
     * @param v Camera vector
     * @param fallback Use the default value when a vector is missing.
     * @returns Three-dimensional vector scenario
     */
    const vec3Of = (v: { x: number; y: number; z: number } | undefined, fallback: spec.vec3): spec.vec3 =>
      v ? [v.x, v.y, v.z] as spec.vec3 : fallback;
    const scene = createExportableScene(
      composition.id,
      composition.name ?? 'composition',
      previewSize,
      {
        fov: cam?.fov ?? 60,
        far: cam?.far ?? 40,
        near: cam?.near ?? 0.1,
        clipMode: cam?.clipMode ?? 1,
        position: vec3Of(cam?.position, [0, 0, 8]),
        rotation: vec3Of(cam?.rotation, [0, 0, 0]),
      },
    );

    const images = scene.images;
    const videos = scene.videos!;
    const textures = scene.textures!;
    const fonts: (spec.FontBase | spec.FontDefine)[] = scene.fonts ??= [];

    // 3. Serialize elements that can be parsed by the Player into the scene.
    for (const artisItem of this.orderItemsForSerialization(store.items)) {
      if (scene.items.some(item => item.id === artisItem.id)) {
        continue;
      }
      const playerItem = getPlayerItemById(player.getCompositions()[0], artisItem.vfxItemId);

      if (!playerItem) {
        continue;
      }

      const parentId = store.items.find(item => item.id === artisItem.parentId)?.vfxItemId;
      const parent = parentId === undefined ? composition.sceneRoot : getPlayerItemById(composition, parentId);
      const transform = this.playerItemTransformToSerialize(playerItem, parent);

      if (this.addEmbeddedCompositionToScene(scene, artisItem, transform)) {
        continue;
      }
      const itemJson = this.serializeItemToJSON(artisItem, transform, assetManager, images, videos, textures, fonts);

      if (!itemJson) {
        continue;
      }

      addItemInfoToScene(scene, itemJson);
    }

    if (!fonts.length) {
      delete scene.fonts;
    }

    // 4. Write hierarchy relations only when both parent and child are exported to avoid dangling parentId references.
    for (const artisItem of store.items) {
      const item = scene.items.find(candidate => candidate.id === artisItem.id);

      if (item && artisItem.parentId !== undefined) {
        writeSceneItemParent(scene, item, artisItem.parentId);
      }
    }

    this.deduplicateIdenticalPoolEntries(scene);
    assertSceneDataPaths(scene);

    return scene;
  }

  /**
   * Serialize a single item to JSON data (for copy-paste).
   *
   * @param id Target element ID
   * @returns Return undefined when the element JSON is not available, the component data is not available, or the element is not activated.
   */
  serializeItem (id: string): { item: spec.VFXItemData; components: spec.ComponentData[] } | undefined {
    const store = this.store;
    const assetManager = this.assetManager;
    const player = this.renderer?.player;

    if (!store || !assetManager || !player) {
      return undefined;
    }

    const composition = player.getCompositions()[0];

    if (composition == null) {
      return undefined;
    }

    const artisItem = store.items.find(item => item.id === id);

    if (!artisItem) {
      return undefined;
    }

    const playerItem = getPlayerItemById(player.getCompositions()[0], artisItem.vfxItemId);

    if (!playerItem) {
      return undefined;
    }

    const images: spec.ImageSource[] = [];
    const videos: spec.VideoInfo[] = [];
    const textures: spec.SerializedTextureSource[] = [];
    const fonts: spec.FontDefine[] = [];
    const result = this.serializeItemToJSON(artisItem, this.playerItemTransformToSerialize(playerItem), assetManager, images, videos, textures, fonts);

    if (!result) {
      return undefined;
    }

    return { item: result.item, components: result.components };
  }

  /**
   * Serialize elements, their components, and resources.
   * @param id Target element ID
   * @returns Serializes the element data; returns undefined on failure.
   */
  serializeItemWithAssets (id: string): (ItemJSONInfo & {
    images: spec.ImageSource[];
    videos: spec.VideoInfo[];
    textures: spec.SerializedTextureSource[];
    fonts: spec.FontDefine[];
  }) | undefined {
    const store = this.store;
    const assetManager = this.assetManager;
    const player = this.renderer?.player;

    if (!store || !assetManager || !player) {
      return undefined;
    }

    const composition = player.getCompositions()[0];

    if (composition == null) {
      return undefined;
    }

    const artisItem = store.items.find(item => item.id === id);

    if (!artisItem) {
      return undefined;
    }

    const playerItem = getPlayerItemById(player.getCompositions()[0], artisItem.vfxItemId);

    if (!playerItem) {
      return undefined;
    }

    const images: spec.ImageSource[] = [];
    const videos: spec.VideoInfo[] = [];
    const textures: spec.SerializedTextureSource[] = [];
    const fonts: spec.FontDefine[] = [];
    const result = this.serializeItemToJSON(artisItem, this.playerItemTransformToSerialize(playerItem), assetManager, images, videos, textures, fonts);

    if (!result) {
      return undefined;
    }

    return {
      ...result,
      images,
      videos,
      textures,
      fonts,
    };
  }

  /**
   * Serialize the elements and their resources into scene data.
   * @param artisItem Business layer element
   * @param transform Transform snapshot
   * @param assetManager Resource manager
   * @param images Output: List of image resources
   * @param videos Output: List of video resources
   * @param textures Output: List of texture resources
   * @param fonts Output: List of font resources
   * @param itemSnapshotUrls Maps the ID of a card element to its corresponding URL of a gridized image.
   * @returns Item JSON information; undefined for unsupported types
   */
  private serializeItemToJSON (
    artisItem: ArtisItem,
    transform: SerializeItemTransform,
    assetManager: AssetManager,
    images: spec.ImageSource[],
    videos: spec.VideoInfo[],
    textures: spec.SerializedTextureSource[],
    fonts: (spec.FontBase | spec.FontDefine)[],
    itemSnapshotUrls?: ReadonlyMap<string, string>,
  ): ItemJSONInfo | undefined {
    const { worldPosition: position, worldRotation: rotation, worldSize: size, worldScale: scale, textRuntimeScale } = transform;

    switch (artisItem.type) {
      case ArtisItemType.SHAPE:
      case ArtisItemType.PEN: {
        const runtimeItem = this.renderer && getPlayerItemById(this.renderer.player.getCompositions()[0], artisItem.vfxItemId);
        const fit = !transform.geometry && runtimeItem ? geometryExportFit(artisItem, runtimeItem) : [1, 1];
        const geometry = transform.geometry ?? geometryComponentData(artisItem, size.x / Math.max(artisItem.property.width, 0.001));
        const jsonInfo = createShapeItemJSON(
          artisItem.id, position, rotation, new Vector3(scale.x * fit[0], scale.y * fit[1], scale.z), artisItem.name, geometry,
        );

        return this.finalizeSerializedItem(jsonInfo, artisItem);
      }
      case ArtisItemType.SPRITE: {
        const assetEntries = assetManager.getBoundAssets(artisItem.id);
        const imageAsset = assetEntries.find(a => a.type === AssetType.IMAGE);
        const imageUrl = [imageAsset?.previewUrl, imageAsset?.url, artisItem.property.image]
          .find(url => url != null && url !== '');
        const textureId = this.ensureImageTexture(imageUrl, images, textures);

        const jsonInfo = createSpriteItemJSON(artisItem.id, position, rotation, size, scale, artisItem.name, textureId, artisItem.property.frameAnimation);

        return this.finalizeSerializedItem(jsonInfo, artisItem);
      }
      // The HTML Card is asynchronously rasterized by ScreenshotService, and then written to independent scenes.
      case ArtisItemType.CARD: {
        const snapshotUrl = itemSnapshotUrls?.get(artisItem.id);
        const textureId = snapshotUrl != null && snapshotUrl !== ''
          ? this.ensureImageTexture(snapshotUrl, images, textures)
          : undefined;

        return this.finalizeSerializedItem(createSpriteItemJSON(
          artisItem.id,
          position,
          rotation,
          size,
          scale,
          artisItem.name,
          textureId,
        ), artisItem);
      }
      case ArtisItemType.RICH_TEXT: {
        const { property } = artisItem;

        if (property.fontUrl != null && property.fontUrl !== '' && property.fontFamily && !fonts.some(font => 'fontFamily' in font && font.fontFamily === property.fontFamily)) {
          fonts.push({ fontFamily: property.fontFamily, fontURL: assetManager.resolveResource(property.fontUrl) });
        }
        const info = createNullItemJSON(artisItem.id, artisItem.name, position, new Vector2(scale.x, scale.y), rotation, size);
        const component = createRichTextComponentData(generateGUID(), artisItem.id, property);

        info.item.type = spec.ItemType.richtext;
        info.item.components = [{ id: component.id }];
        info.components.push(component);

        return this.finalizeSerializedItem(info, artisItem);
      }
      case ArtisItemType.TEXT: {
        const property = artisItem.property;
        const {
          lineHeight,
          width: textWidth,
          height: textHeight,
          fontFamily,
          fontSize,
          fontWeight,
          fontStyle,
          textAlign,
          text,
          color: textColor,
          fontUrl: url,
          outlineColor,
          outlineWidth,
          outlineEnabled,
          letterSpacing = 0,
        } = property;

        if (url != null && url !== '' && fontFamily && !fonts.some(font => 'fontFamily' in font && font.fontFamily === fontFamily)) {
          fonts.push({
            fontFamily,
            fontURL: assetManager.resolveResource(url),
          });
        }
        const normalizedOutlineColor = outlineColor ? getNormalizeColorByColor(outlineColor) : undefined;
        const normalizedTextColor = textColor != null ? getNormalizeColorByColor(textColor) : undefined;

        const outline = outlineEnabled === true ? {
          outlineColor: normalizedOutlineColor,
          outlineWidth,
        } : undefined;
        const fontInfo: spec.TextContentOptions = {
          text,
          fontFamily,
          fontSize,
          textColor: normalizedTextColor,
          fontWeight,
          letterSpace: letterSpacing,
          textAlign,
          fontStyle,
          textWidth,
          textHeight: textHeight ?? lineHeight,
          lineHeight,
          textBaseline: spec.TextBaseline.top,
          textOverflow: spec.TextOverflow.visible,
          outline,
        };

        const jsonInfo = createTextItemJSON(artisItem.id, artisItem.name, position, rotation, size, fontInfo);

        if (textRuntimeScale && jsonInfo.item.transform) {
          const { x, y, z } = textRuntimeScale;

          jsonInfo.item.transform.scale = { x, y, z };
        }

        return this.finalizeSerializedItem(jsonInfo, artisItem);
      }
      case ArtisItemType.VIDEO: {
        const assetEntries = assetManager.getBoundAssets(artisItem.id);
        const videoAsset = assetEntries.find(a => a.type === AssetType.VIDEO);
        const videoProperty = artisItem.property;
        const videoUrl = videoAsset?.url != null && videoAsset.url !== ''
          ? videoAsset.url
          : videoProperty.video;

        if (!videoUrl) {
          return this.finalizeSerializedItem(createNullItemJSON(
            artisItem.id,
            artisItem.name,
            position,
            new Vector2(scale.x, scale.y),
            rotation,
            size,
          ), artisItem);
        }
        const { textureId, videoId } = this.ensureVideoTexture(videoUrl, videos, textures);

        const jsonInfo = createVideoItemJSON(
          artisItem.id, position, rotation, size, scale, artisItem.name,
          videoProperty.muted ?? true,
          videoProperty.transparent ?? false,
          videoProperty.volume ?? 0,
          videoProperty.playbackRate ?? 1,
          textureId,
          videoId,
        );

        return this.finalizeSerializedItem(jsonInfo, artisItem);
      }
      // GROUP should output null items to preserve parent-child relationships in the export scenario.
      case ArtisItemType.GROUP: {
        return this.finalizeSerializedItem(createNullItemJSON(
          artisItem.id,
          artisItem.name,
          position,
          new Vector2(scale.x, scale.y),
          rotation,
          size,
        ), artisItem);
      }
      // GENERATOR projects to Sprite in GE; video generators retain transparent placeholder components.
      case ArtisItemType.GENERATOR: {
        const jsonInfo = artisItem.property.generatorType === GeneratorType.VIDEO
          ? createVideoGeneratorItemJSON(artisItem.id, position, rotation, size, scale, artisItem.name)
          : createSpriteItemJSON(artisItem.id, position, rotation, size, scale, artisItem.name);

        return this.finalizeSerializedItem(jsonInfo, artisItem);
      }
      // When not carrying an embedded sub-scene, use the null projection for loading. The complete Artis class type is restored from metadata.
      case ArtisItemType.EFFECTS:
      case ArtisItemType.FRAME: {
        return this.finalizeSerializedItem(createNullItemJSON(
          artisItem.id,
          artisItem.name,
          position,
          new Vector2(scale.x, scale.y),
          rotation,
          size,
        ), artisItem);
      }
      default: {
        const projection = this.serializeCustomItem?.(artisItem);

        if (!projection) { return undefined; }
        const jsonInfo = createNullItemJSON(projection.item.id, projection.item.name, position, new Vector2(scale.x, scale.y), rotation, size);

        jsonInfo.item = { ...jsonInfo.item, ...projection.item };
        jsonInfo.components = projection.components;

        return this.finalizeSerializedItem(jsonInfo, artisItem);
      }
    }
  }

  /**
   * Write the public lifecycle and versioning of the Artis schema, maintaining the Player and Store semantic consistency.
   * @param jsonInfo Complete the elements, components, and timeline data.
   * @param artisItem Store contains authoritative elements.
   */
  private finalizeSerializedItem (jsonInfo: ItemJSONInfo, artisItem: ArtisItem): ItemJSONInfo {
    this.finalizeVFXItem(jsonInfo.item, artisItem);
    for (const asset of jsonInfo.playableAssets) {
      const clip = asset as SceneClipData;

      clip.start = jsonInfo.item.delay ?? 0;
      clip.duration = jsonInfo.item.duration;
      clip.endBehavior = jsonInfo.item.endBehavior;
    }

    return jsonInfo;
  }

  /**
   * Write the public lifecycle into an Artis schema with GE item.
   * @param item receive the field GE item
   * @param artisItem Store contains authoritative elements.
   */
  private finalizeVFXItem (item: spec.VFXItemData, artisItem: ArtisItem): void {
    item.name = artisItem.name;
    item.duration = artisItem.duration;

    item.delay = artisItem.delay;
    item.endBehavior = artisItem.endBehavior;
    // Write the `visible` flag read from the runtime into the scene data.
    Object.assign(item, { visible: artisItem.visible });
    writeArtisItemMetadata(artisItem, item);
  }

  /**
   * Set the real sub-scene of Effects/Frame as an embedded export scene.
   * Return false when a child scene is missing, driven by the null placeholder for metadata output by the ordinary serializer.
   * @param scene Receive the synthesized and resource main scene.
   * @param artisItem The exported Effects or Frames element.
   * @param transform This exports a snapshot of the current coordinate system transformation.
   */
  private addEmbeddedCompositionToScene (
    scene: spec.JSONScene,
    artisItem: ArtisItem,
    transform: SerializeItemTransform,
  ): boolean {
    let childScene: spec.JSONScene | undefined;

    if (artisItem instanceof EffectsItem) {
      childScene = artisItem.effectsScene;
    } else if (artisItem instanceof FrameItem) {
      const compositionId = artisItem.subCompositionItemId || generateGUID();

      childScene = createFrameCompositionScene(
        [artisItem.property.width, artisItem.property.height],
        artisItem.name,
        compositionId,
      );
    }
    if (!childScene?.compositions || childScene.compositions.length === 0) {
      return false;
    }
    const item = createSubCompositionItem(mergeSubScene(scene, childScene), artisItem.id);

    item.transform = {
      position: {
        x: transform.worldPosition.x,
        y: transform.worldPosition.y,
        z: transform.worldPosition.z,
      },
      eulerHint: {
        x: transform.worldRotation.x,
        y: transform.worldRotation.y,
        z: transform.worldRotation.z,
      },
      size: { x: transform.worldSize.x, y: transform.worldSize.y },
      scale: {
        x: transform.worldScale.x,
        y: transform.worldScale.y,
        z: transform.worldScale.z,
      },
      anchor: { x: 0, y: 0 },
    };
    this.finalizeVFXItem(item, artisItem);
    scene.items.push(item);
    registerSceneItemDataPaths(scene, item);

    return true;
  }

  /**
   * Move items containing real subscenes earlier so their descendants are not also written as main-composition items.
   * @param items elements to serialize
   */
  private orderItemsForSerialization (items: readonly ArtisItem[]): ArtisItem[] {
    const embedded = items.filter(item => this.hasEmbeddedComposition(item));
    const standalone = items.filter(item => !this.hasEmbeddedComposition(item));

    return [...embedded, ...standalone];
  }

  /**
   * Check if an element is capable of producing a real sub-pixel synthesis.
   * @param item Check the target element.
   */
  private hasEmbeddedComposition (item: ArtisItem): boolean {
    return item instanceof FrameItem
      || (item instanceof EffectsItem && (item.effectsScene?.compositions?.length ?? 0) > 0);
  }

  /**
   * Remove duplicate IDs from each object pool, preserving integrity assertions for conflicting IDs.
   * @param scene Convergence scenario for object pool
   */
  private deduplicateIdenticalPoolEntries (scene: spec.JSONScene): void {
    const data = scene as unknown as Record<string, unknown[] | undefined>;

    for (const key of SCENE_OBJECT_POOLS) {
      const values = data[key];

      if (!Array.isArray(values)) {
        continue;
      }
      const seen = new Map<string, string>();

      data[key] = values.filter((value: unknown) => {
        const id = (value as { id?: unknown } | null | undefined)?.id;

        if (typeof id !== 'string') {
          return true;
        }
        const serialized = JSON.stringify(value);
        const previous = seen.get(id);

        if (previous === undefined) {
          seen.set(id, serialized);

          return true;
        }

        return previous !== serialized;
      });
    }
  }

  /**
   * Reuse or create image resources and their mipmap textures.
   * @param url The image address.
   * @param images Image resource pool for scenes
   * @param textures Scene texture resource pool
   * @returns Texture ID; undefined for an empty URL
   */
  private ensureImageTexture (
    url: string | undefined,
    images: spec.ImageSource[],
    textures: spec.SerializedTextureSource[],
  ): string | undefined {
    if (url == null || url === '') {
      return undefined;
    }
    url = this.assetManager?.resolveResource(url) ?? url;

    let imageInfo = images.find(image => image.url === url);

    if (!imageInfo) {
      imageInfo = {
        id: generateGUID(),
        url,
        renderLevel: spec.RenderLevel.BPlus,
      };
      images.push(imageInfo);
    }

    const existingTextureId = this.findTextureIdBySourceId(textures, imageInfo.id);

    if (existingTextureId != null && existingTextureId !== '') {
      return existingTextureId;
    }

    const textureId = generateGUID();

    textures.push({
      id: textureId,
      source: { id: imageInfo.id },
      flipY: true,
      dataType: spec.DataType.Texture,
      magFilter: GL_LINEAR,
      minFilter: GL_LINEAR_MIPMAP_LINEAR,
      generateMipmap: true,
    });

    return textureId;
  }

  /**
   * Reuse or create video resources and non-mipmap textures.
   * @param url The video address.
   * @param videos Scenarios for video resource pool
   * @param textures Scene texture resource pool
   * @returns The texture ID used by the video component is different from the video resource ID.
   */
  private ensureVideoTexture (
    url: string | undefined,
    videos: spec.VideoInfo[],
    textures: spec.SerializedTextureSource[],
  ): { textureId?: string; videoId: string } {
    if (url == null || url === '') {
      return { videoId: '' };
    }
    url = this.assetManager?.resolveResource(url) ?? url;

    let videoInfo = videos.find(video => video.url === url);

    if (!videoInfo) {
      videoInfo = {
        id: generateGUID(),
        url,
        renderLevel: spec.RenderLevel.BPlus,
      };
      videos.push(videoInfo);
    }

    const existingTextureId = this.findTextureIdBySourceId(textures, videoInfo.id);

    if (existingTextureId != null && existingTextureId !== '') {
      return { textureId: existingTextureId, videoId: videoInfo.id };
    }

    const textureId = generateGUID();

    textures.push({
      id: textureId,
      source: { id: videoInfo.id },
      flipY: true,
      dataType: spec.DataType.Texture,
      magFilter: GL_LINEAR,
      minFilter: GL_LINEAR,
      generateMipmap: false,
    });

    return { textureId, videoId: videoInfo.id };
  }

  /**
   * Returns the existing texture ID for the specified image/video resource.
   * @param textures A list of serialized texture sequences has been collected in the current scene.
   * @param sourceId The ID of the image or video resource to match.
   */
  private findTextureIdBySourceId (textures: spec.SerializedTextureSource[], sourceId: string): string | undefined {
    return textures.find(texture => {
      const source = 'source' in texture ? texture.source : undefined;

      return typeof source === 'object' && source !== null && (source as { id?: string }).id === sourceId;
    })?.id;
  }

  /**
   * Copy the local transform of the Player element for serialization.
   * @param playerItem Read the local transform of the Player element.
   * @param parent The parent node of the exported result; retain the current local transform when omitted, and merge the controller and internal pre-combined Frame during export.
   * @returns Copy of the serialization-friendly transformation.
   */
  private playerItemTransformToSerialize (playerItem: VFXItem, parent?: VFXItem): SerializeItemTransform {
    const t = playerItem.transform;
    const local = parent && parent !== playerItem.parent ? getItemTransformUnderParent(playerItem, parent) : undefined;
    const scale = local?.scale ?? t.scale;

    return {
      geometry: snapshotGeometryComponent(playerItem.getComponent(ShapeComponent)),
      worldPosition: new Vector3().copyFrom(local?.position ?? t.position),
      worldRotation: new Vector3().copyFrom(local?.rotation ?? t.getRotation()),
      worldSize: new Vector2(...t.size.toArray()),
      worldScale: new Vector3().copyFrom(scale),
      textRuntimeScale: new Vector3().copyFrom(scale),
    };
  }

  /**
   * Create an independent scene based on the element ID.
   * @param ids Export the ArtisItem ID (single or multiple).
   * @param options Configure scene dimensions, names, and snapshot element configurations.
   * @returns Independent scenario data
   */
  createSceneByItemIds (
    ids: string | string[],
    options?: {
      sceneSize?: [number, number];
      name?: string;
      itemSnapshotUrls?: ReadonlyMap<string, string>;
    },
  ): spec.JSONScene {
    const store = this.store;
    const assetManager = this.assetManager;

    if (!store || !assetManager) {
      throw new Error('IOPlugin not activated.');
    }

    const requestedIds = Array.isArray(ids) ? ids : [ids];
    const itemIds = this.expandItemIdsWithChildren(requestedIds);

    // 1. Calculate the bounding box of the selection, preview dimensions, and the pixel-to-world coordinate ratio for the new scene.
    // Artboard exports must clip to the artboard itself; otherwise overflowing children enlarge the export canvas.
    // The entry point for taking a screenshot of the board uses the board ID, allowing for a stable use of the board's pixel grid.
    const frameExportTarget = this.resolveFrameExportTarget(requestedIds);
    const boxes = this.exportPixelBoxes(itemIds);
    const unionBox = frameExportTarget
      ? getPixelBoxBySchema(frameExportTarget.toSchema(false))
      : new Box2();

    if (!frameExportTarget) {
      for (const box of boxes.values()) {
        if (!box.isEmpty()) { unionBox.union(box); }
      }
    }
    let previewSize: spec.vec2;

    if (options?.sceneSize) {
      previewSize = options.sceneSize;
    } else if (unionBox.isEmpty()) {
      previewSize = [1080, 1920];
    } else {
      const size = unionBox.getSize();

      // Preview dimensions must be at least 1px to avoid degenerate projection scaling.
      previewSize = [Math.max(1, Math.ceil(Math.abs(size.x))), Math.max(1, Math.ceil(Math.abs(size.y)))];
    }

    // Camera and previewSize must come from the same new scene to keep projection aspect ratio and conversion denominators consistent.
    const camera = getBasicScene(previewSize, options?.name ?? 'exported-composition').compositions[0].camera;
    const { xRatio, yRatio } = this.computeWorldPixelRatios(camera, new Vector2(...previewSize));
    const compositionId = generateGUID();

    // 2. Create a scene skeleton, write the world transformation, component, and resource for each valid element into the scene.
    const scene = createExportableScene(compositionId, options?.name ?? 'exported-composition', previewSize, camera);
    const images = scene.images;
    const videos = scene.videos!;
    const textures = scene.textures!;
    const fonts: (spec.FontBase | spec.FontDefine)[] = scene.fonts ??= [];

    const selectedItems = itemIds
      .map(itemId => store.items.find(item => item.id === itemId))
      .filter((item): item is ArtisItem => item !== undefined);
    const exportDuration = this.resolveExportDuration(selectedItems);

    if (exportDuration !== undefined && scene.compositions[0] != null) {
      scene.compositions[0].duration = exportDuration;
    }
    for (const artisItem of this.orderItemsForSerialization(selectedItems)) {
      if (scene.items.some(item => item.id === artisItem.id)) {
        continue;
      }

      const transform = this.computeExportTransform(artisItem, boxes.get(artisItem.id), unionBox, xRatio, yRatio);

      if (!transform) {
        continue;
      }

      if (this.addEmbeddedCompositionToScene(scene, artisItem, transform)) {
        continue;
      }

      const itemJson = this.serializeItemToJSON(
        artisItem,
        transform,
        assetManager,
        images,
        videos,
        textures,
        fonts,
        options?.itemSnapshotUrls,
      );

      if (!itemJson) {
        continue;
      }

      addItemInfoToScene(scene, itemJson);
    }

    if (!fonts.length) {
      delete scene.fonts;
    }

    this.deduplicateIdenticalPoolEntries(scene);
    assertSceneDataPaths(scene);

    return scene;
  }

  /**
   * Expand the subtree of an element that is selected.
   * @param itemIds Initial element IDs list
   * @returns List of unique ID elements from the depth-first traversal after duplicates are removed.
   */
  private expandItemIdsWithChildren (itemIds: string[]): string[] {
    const store = this.store;

    if (!store) {
      return [];
    }

    const itemsById = new Map(store.items.map(item => [item.id, item]));
    const expanded: string[] = [];
    const visited = new Set<string>();

    /**
     * Add the element and its direct child elements to the depth-first traversal.
     * @param id The ID of the element to be accessed.
     */
    const visit = (id: string): void => {
      if (visited.has(id)) {
        return;
      }
      visited.add(id);

      const item = itemsById.get(id);

      if (!item) {
        return;
      }
      expanded.push(id);

      const children = (item.property as { children?: unknown }).children;

      if (!Array.isArray(children)) {
        return;
      }
      for (const childId of children) {
        if (typeof childId === 'string') {
          visit(childId);
        }
      }
    };

    for (const id of itemIds) {
      visit(id);
    }

    return expanded;
  }

  /**
   * Calculate the world size corresponding to each pixel in the new scene camera.
   * @param camera Create camera configuration (spec.CameraOptions, containing fov, near, far, clipMode, position).
   * @param previewSize Synthesize preview dimensions (pixels), with aspect ratio aspect.
   * @returns The ratio of world units per pixel along the X and Y axes.
   */
  private computeWorldPixelRatios (camera: spec.CameraOptions, previewSize: Vector2): { xRatio: number; yRatio: number } {
    const viewMatrix = new Matrix4().compose(
      new Vector3(...(camera.position ?? [0, 0, 8])),
      new Quaternion(),
      new Vector3(1, 1, 1),
    ).invert();
    const projectMatrix = new Matrix4().perspective(
      (camera.fov ?? 60) * DEG2RAD,
      previewSize.x / previewSize.y,
      camera.near ?? 0.1,
      camera.far ?? 40,
      (camera.clipMode ?? spec.CameraClipMode.portrait) === spec.CameraClipMode.portrait,
    );
    const vpMatrix = new Matrix4().multiplyMatrices(projectMatrix, viewMatrix);
    const inverseVPMatrix = vpMatrix.clone().invert();
    const z = vpMatrix.projectPoint(new Vector3()).z;
    const start = new Vector3(0, 0, z).applyProjectionMatrix(inverseVPMatrix);
    const end = new Vector3(2, 2, z).applyProjectionMatrix(inverseVPMatrix);

    return {
      xRatio: Math.abs(end.x - start.x) / previewSize.x,
      yRatio: Math.abs(end.y - start.y) / previewSize.y,
    };
  }

  /**
   * Calculate the effective duration of the local export scenario.
   *
   * Export the default scene skeleton with a static element's lifecycle of 999 seconds. When exporting videos frame by frame,
   * This default value is mistakenly interpreted as the actual duration of the media, so it needs to be retrieved from the runtime VideoComponent.
   * Read the duration of the media and take the minimum with the explicit lifecycle of the element.
   * @param items The elements participating in the local export.
   */
  private resolveExportDuration (items: ArtisItem[]): number | undefined {
    const durations: number[] = [];

    for (const item of items) {
      const itemDuration = this.resolveItemDuration(item);

      if (item.type === ArtisItemType.VIDEO) {
        const mediaDuration = this.getPlayerMediaDuration(item);
        const duration = mediaDuration !== undefined && itemDuration !== undefined
          ? Math.min(mediaDuration, itemDuration)
          : mediaDuration ?? itemDuration;

        if (duration !== undefined) {
          durations.push(duration);
        }
      } else if (item.type === ArtisItemType.EFFECTS && itemDuration !== undefined) {
        durations.push(itemDuration);
      }
    }

    return durations.length > 0 ? Math.max(...durations) : undefined;
  }

  /** Read the explicit lifecycle and generation information of media duration for the element. @param item The element for which the duration is being queried. */
  private resolveItemDuration (item: ArtisItem): number | undefined {
    const durations: number[] = [];

    if (Number.isFinite(item.duration) && item.duration > 0 && item.duration < 999) {
      durations.push(item.duration);
    }
    const extension = item.toSchema(false).extension as {
      creative?: { extInfo?: { customOutput?: { duration?: number } } };
    } | undefined;
    const metadataDuration = extension?.creative?.extInfo?.customOutput?.duration;

    if (Number.isFinite(metadataDuration) && metadataDuration !== undefined && metadataDuration > 0) {
      durations.push(metadataDuration);
    }

    return durations.length > 0 ? Math.min(...durations) : undefined;
  }

  /** Read the media duration from the current Player's video component when the media is not ready; return undefined when the resource is not ready. @param item The element corresponding to the current Player's video node. */
  private getPlayerMediaDuration (item: ArtisItem): number | undefined {
    try {
      const composition = this.renderer?.player.getCompositions()[0];
      const playerItem = composition ? getPlayerItemById(composition, item.vfxItemId) : undefined;
      const components = (playerItem as unknown as {
        components?: {
          getDuration?: () => number;
          video?: { duration?: number };
        }[];
      } | undefined)?.components;

      for (const component of components ?? []) {
        const componentDuration = component.getDuration?.();
        const elementDuration = component.video?.duration;
        const duration = Number.isFinite(componentDuration) && componentDuration !== undefined && componentDuration > 0
          ? componentDuration
          : elementDuration;

        if (Number.isFinite(duration) && duration !== undefined && duration > 0) {
          return duration;
        }
      }
    } catch {
      // When resources are not ready at runtime, the caller should roll back to the element duration.
    }

    return undefined;
  }

  /**
   * Convert the element's pixel attributes to world transformation for the export scene.
   * @param artisItem Business layer element
   * @param itemBox Pixel bounds from this selection snapshot.
   * @param unionBox Select the union of the selected elements.
   * @param xRatio X axis represents world units per pixel.
   * @param yRatio Y axis represents world units per pixel.
   * @returns Return `undefined` for a null or missing dimension.
   */
  private computeExportTransform (
    artisItem: ArtisItem,
    itemBox: Box2 | undefined,
    unionBox: Box2,
    xRatio: number,
    yRatio: number,
  ): SerializeItemTransform | undefined {
    const property = artisItem.property as {
      position: [number, number];
      rotation: number | [number, number, number];
      scale?: [number, number];
      width?: number;
      height?: number;
      lineHeight?: number;
    };

    // GROUP does not inherently participate in unionBox, but its nodes must still enter the scene.
    if (artisItem.type === ArtisItemType.GROUP) {
      const position = property.position ?? [0, 0];
      const unionCenter = unionBox.isEmpty() ? new Vector2() : unionBox.getCenter();
      const worldPosition = new Vector3(
        (position[0] - unionCenter.x) * xRatio,
        (position[1] - unionCenter.y) * -yRatio,
        0,
      );
      const worldSize = new Vector2(
        Math.max(property.width ?? 1, 1) * xRatio,
        Math.max(property.height ?? 1, 1) * yRatio,
      );
      const rotation = Array.isArray(property.rotation) ? property.rotation[2] : property.rotation ?? 0;
      const worldScale = new Vector3(property.scale?.[0] ?? 1, property.scale?.[1] ?? 1, 1);

      return {
        worldPosition,
        worldRotation: new Vector3(0, 0, -rotation),
        worldSize,
        worldScale,
      };
    }

    if (property.width === undefined) {
      return undefined;
    }
    // TEXT height defaults to lineHeight; all other types require height.
    const pixelHeight = property.height ?? (artisItem.type === ArtisItemType.TEXT ? property.lineHeight : undefined);

    if (pixelHeight === undefined) {
      return undefined;
    }

    // Use the same snapshot for placement and cropping.
    if (!itemBox || itemBox.isEmpty()) { return; }
    const center = itemBox.getCenter();
    const unionCenter = unionBox.getCenter();
    const worldPosition = new Vector3(
      (center.x - unionCenter.x) * xRatio,
      (center.y - unionCenter.y) * -yRatio,
      0,
    );
    const worldSize = new Vector2(property.width, pixelHeight).multiply(new Vector2(xRatio, yRatio)).abs();

    const rotZ = Array.isArray(property.rotation) ? property.rotation[2] : property.rotation ?? 0;
    const worldRotation = new Vector3(0, 0, -rotZ);
    const worldScale = new Vector3(property.scale?.[0] ?? 1, property.scale?.[1] ?? 1, 1);

    if (artisItem.type === ArtisItemType.RICH_TEXT) {
      worldScale.x *= xRatio / RICH_TEXT_WORLD_UNIT;
      worldScale.y *= yRatio / RICH_TEXT_WORLD_UNIT;
    }

    return {
      worldPosition,
      worldRotation,
      worldSize,
      worldScale,
    };
  }

  /**
   * Snapshot live positions so grouped children include the group offset even before
   * their stored positions are updated. This does not mutate the canvas.
   * @param ids Element IDs after expanding container subtrees.
   */
  private exportPixelBoxes (ids: string[]): Map<string, Box2> {
    const items = new Map(this.store?.items.map(item => [item.id, item]));
    const schemas: ItemSchema[] = [];

    for (const id of ids) {
      const item = items.get(id);

      if (!item) { continue; }
      const schema = item.toSchema(false);

      if (item.parentId != null && items.get(item.parentId)?.type === ArtisItemType.GROUP &&
        this.interaction && this.viewService && this.renderer) {
        const playerItem = getPlayerItemById(this.renderer.player.getCompositions()[0], item.vfxItemId);
        const view = playerItem && getItemViewTransform(playerItem, this.viewService.size, false);
        const p = view?.transformPoint(new Vector3(0.5, 0.5, 1));

        if (p && p.z !== 0) {
          const center = this.interaction.getPixelPositionByViewPoint(new Vector2(p.x / p.z, p.y / p.z));

          if (Number.isFinite(center.x) && Number.isFinite(center.y)) {
            schema.property.position = [center.x, center.y];
          }
        }
      }
      schemas.push(schema);
    }

    return getPixelBoxBySchemas(schemas);
  }

  /**
   * Check if the current screenshot is cropped by a canvas.
   * @param requestedIds The caller passes an array of element IDs.
   * @returns Target canvas; export ordinary elements/sets return undefined
   */
  private resolveFrameExportTarget (requestedIds: string[]): ArtisItem | undefined {
    const store = this.store;

    if (!store || requestedIds.length === 0) {
      return undefined;
    }

    if (requestedIds.length !== 1) {
      return undefined;
    }
    const directTarget = store.items.find(item => item.id === requestedIds[0]);

    return directTarget?.type === ArtisItemType.FRAME ? directTarget : undefined;
  }
}
