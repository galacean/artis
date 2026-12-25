import { Matrix4, Transform } from '../../../shared';
import type { spec } from '../../../shared';
import { deepClone } from '../../../utils/common-utils';
import {
  addItemBindingToComposition, findItemComposition, getCompositionBinding, getSceneComposition,
  removeItemBindingFromComposition,
} from './composition-bindings';
import { getSceneTexturePath } from './resources';
import type { TextureComponentData } from './resources';
import { SCENE_OBJECT_POOLS, visitDataPaths } from './references';
import type { ItemJSONInfo, MoveItemTransformOptions, SceneTrackData } from './types';

/**
 * @param scene scene
 * @param itemInfo Element and its dependencies
 */
export function addItemInfoToScene (scene: spec.JSONScene, itemInfo: ItemJSONInfo): void {
  const { item, components, tracks, playableAssets, assets = [] } = itemInfo;
  const parent = item.parentId !== undefined ? findItemComposition(scene, item.parentId) : undefined;
  const binding = getCompositionBinding(scene, parent?.id);

  scene.items.push(item);
  scene.components.push(...components);
  scene.miscs.push(...playableAssets, ...assets);
  if (!binding || !addItemBindingToComposition(scene, binding, item, tracks)) {
    scene.miscs.push(...tracks);
  }
}

/**
 * Set the parent node, and convert world transformations to local transformations.
 * @param scene scene
 * @param itemId Element ID
 * @param parentId Parent node ID
 */
export function setItemJSONParentId (scene: spec.JSONScene, itemId: string, parentId: string): void {
  const item = scene.items.find(item => item.id === itemId);
  const parent = scene.items.find(item => item.id === parentId);

  if (item && parent?.transform && canSetParent(scene, item.id, parent.id)) {
    clearItemParentInfo(scene, itemId);
    writeSceneItemParent(scene, item, parentId);
    applyParentTransform(scene, item, parent, false);
  }
}

/**
 * Remove parent-child relationship and preserve world transformation.
 * @param scene scene
 * @param itemId Element ID
 */
export function clearItemParentInfo (scene: spec.JSONScene, itemId: string): void {
  const item = scene.items.find(item => item.id === itemId);

  if (item?.parentId != null && item.parentId !== '') {
    const parent = scene.items.find(candidate => candidate.id === item.parentId);

    if (parent?.transform) {
      applyParentTransform(scene, item, parent, true);
    }
    writeSceneItemParent(scene, item, undefined);
  }
}

/**
 * @param scene scene
 * @param itemId Element ID
 * @param parentId Target parent node ID
 */
function canSetParent (scene: spec.JSONScene, itemId: string, parentId: string): boolean {
  const ancestors = new Set([itemId]);
  let id: string | undefined = parentId;

  while (id != null && id !== '') {
    if (ancestors.has(id)) {
      return false;
    }
    ancestors.add(id);
    id = scene.items.find(candidate => candidate.id === id)?.parentId;
  }

  return true;
}

/**
 * Update the element hierarchy that is already prepared for local coordinates.
 * @param scene scene
 * @param item Element
 * @param parentId Parent node ID
 * @param composition Explicitly specify the parent synthesis.
 */
export function writeSceneItemParent (
  scene: spec.JSONScene, item: spec.VFXItemData, parentId: string | undefined, composition?: spec.CompositionData,
): boolean {
  const parent = scene.items.find(candidate => candidate.id === parentId);

  if (parent && !canSetParent(scene, item.id, parent.id)) {
    return false;
  }
  const owner = parent ?? composition ?? findItemComposition(scene, item.id) ?? getSceneComposition(scene);

  if (item.parentId === parent?.id && (!owner || owner.children?.some(ref => ref.id === item.id) === true)) {
    return false;
  }
  for (const candidate of [...scene.items, ...(scene.compositions ?? [])]) {
    if (candidate !== owner) {
      detachChild(candidate, item.id);
    }
  }
  if (owner) {
    const children = owner.children ??= [];

    if (!children.some(ref => ref.id === item.id)) {
      children.push({ id: item.id });
    }
  }
  if (parent) {
    item.parentId = parent.id;
  } else {
    delete item.parentId;
  }

  return true;
}

/**
 * @param scene scene
 * @param itemId Element ID
 * @returns Return the original scene if the target does not exist. Otherwise, return undefined.
 */
export function deleteItemInfoFromScene (scene: spec.JSONScene, itemId: string): spec.JSONScene | undefined {
  if (detachItem(scene, itemId)) {
    return scene;
  }
  console.warn(`item ${itemId} is not existed.`);

  return undefined;
}

/**
 * Remove elements and return a snapshot that can be rewritten.
 * @param scene scene
 * @param itemId Element ID
 */
export function removeItemInfoFromScene (scene: spec.JSONScene, itemId: string): ItemJSONInfo | undefined {
  const removed = detachItem(scene, itemId);

  return removed && deepClone(removed);
}

/**
 * @param scene scene
 * @param itemId Remove the ID of the element to be removed.
 */
function detachItem (scene: spec.JSONScene, itemId: string): ItemJSONInfo | undefined {
  const item = scene.items.find(candidate => candidate.id === itemId);

  if (!item) {
    return undefined;
  }
  const composition = findItemComposition(scene, item.id);
  const binding = composition && getCompositionBinding(scene, composition.id);
  const rootTrack = binding && removeItemBindingFromComposition(scene, binding, itemId);
  const components = scene.components.filter(component => component.item?.id === itemId);
  const spriteIds = new Set(components.map(component => (component as TextureComponentData).sprite?.id));
  const assets = scene.miscs.filter(asset => spriteIds.has(asset.id));
  const { tracks, playableAssets } = collectItemTracks(scene, rootTrack);

  for (const child of scene.items) {
    if (child.parentId === itemId || item.children?.some(ref => ref.id === child.id) === true) {
      if (item.transform) {
        applyParentTransform(scene, child, item, true);
      }
      writeSceneItemParent(scene, child, undefined, composition);
    }
  }
  for (const owner of [...scene.items, ...scene.compositions]) {
    detachChild(owner, itemId);
  }
  scene.items = scene.items.filter(candidate => candidate !== item);
  scene.components = scene.components.filter(component => !components.includes(component));

  const removed = { item, components, tracks, playableAssets, assets };

  deleteUnusedItemAssets(scene, removed);

  return removed;
}

/**
 * @param scene scene
 * @param root Element object binding track
 */
function collectItemTracks (scene: spec.JSONScene, root?: SceneTrackData): Pick<ItemJSONInfo, 'tracks' | 'playableAssets'> {
  const tracks = root ? [root] : [];
  const seen = new Set(tracks.map(track => track.id));
  const clipIds = new Set<string>();

  for (const track of tracks) {
    for (const ref of track.children ?? []) {
      if (!seen.has(ref.id)) {
        const child = scene.miscs.find(asset => asset.id === ref.id);

        if (child) {
          seen.add(child.id);
          tracks.push(child as SceneTrackData);
        }
      }
    }
    for (const clip of track.clips ?? []) {
      clipIds.add(clip.id);
    }
  }

  return { tracks, playableAssets: scene.miscs.filter(asset => clipIds.has(asset.id)) };
}

/**
 * Recycle the exclusive track of elements and the media, preserving shared objects along the remaining references.
 * @param scene Remove the element after the scene.
 * @param removed Associate components with assets
 */
function deleteUnusedItemAssets (scene: spec.JSONScene, removed: ItemJSONInfo): void {
  const candidates = new Map(
    [...removed.tracks, ...removed.playableAssets, ...(removed.assets ?? [])].map(asset => [asset.id, asset as object]),
  );
  const textureIds = new Set(removed.components.map(component => getSceneTexturePath(scene, component as TextureComponentData)?.id));
  const sourceIds = new Set<string>();

  for (const texture of scene.textures ?? []) {
    if (texture.id !== undefined && textureIds.has(texture.id)) {
      candidates.set(texture.id, texture);
      if ('source' in texture && typeof texture.source === 'object' && texture.source != null) {
        sourceIds.add(texture.source.id);
      }
    }
  }
  // The digital index depends on the media pool order.
  if (scene.textures?.some(texture => 'source' in texture && typeof texture.source === 'number') !== true) {
    for (const source of [...scene.images, ...(scene.videos ?? [])]) {
      if (sourceIds.has(source.id)) {
        candidates.set(source.id, source);
      }
    }
  }

  /** @param id Live reference */
  const retain = (id: string): void => {
    const asset = candidates.get(id);

    if (asset) {
      candidates.delete(id);
      visitDataPaths(asset, retain);
    }
  };

  for (const pool of SCENE_OBJECT_POOLS) {
    for (const data of scene[pool] ?? []) {
      if (data.id === undefined || !candidates.has(data.id)) {
        visitDataPaths(data, retain);
      }
    }
  }
  scene.miscs = scene.miscs.filter(asset => !candidates.has(asset.id));
  scene.textures = scene.textures?.filter(texture => texture.id === undefined || !candidates.has(texture.id));
  scene.images = scene.images.filter(image => !candidates.has(image.id));
  if (scene.videos) {
    scene.videos = scene.videos.filter(video => !candidates.has(video.id));
  }
}

/**
 * @param owner Synthesize or parent element
 * @param id The ID of the child element.
 */
function detachChild (owner: Pick<spec.VFXItemData, 'children'>, id: string): void {
  const index = owner.children?.findIndex(ref => ref.id === id) ?? -1;

  if (index >= 0) {
    owner.children?.splice(index, 1);
  }
}

/**
 * @param scene For scenarios involving parsing a complete parent chain.
 * @param item Element
 * @param parent Parent node
 * @param toWorld is converting to world coordinates
 */
function applyParentTransform (scene: spec.JSONScene, item: spec.VFXItemData, parent: spec.VFXItemData, toWorld: boolean): void {
  const transform = item.transform ??= identityTransform();
  const matrix = new Matrix4();
  let ancestor: spec.VFXItemData | undefined = parent;

  while (ancestor) {
    const local = new Transform();

    local.fromData(ancestor.transform ?? identityTransform());
    matrix.multiplyMatrices(local.getMatrix(), matrix);
    const parentId: string | undefined = ancestor.parentId;

    ancestor = parentId !== undefined && parentId !== '' ? scene.items.find(candidate => candidate.id === parentId) : undefined;
  }
  if (!toWorld) { matrix.invert(); }
  const local = new Transform();

  local.fromData(transform);
  matrix.multiply(local.getMatrix());
  local.cloneFromMatrix(matrix);
  // The matrix decomposition results in a shifted translation with a pivot offset, restoring the original anchor position.
  const projected = local.getMatrix().elements;
  const target = matrix.elements;

  local.setPosition(local.position.x + target[12] - projected[12],
    local.position.y + target[13] - projected[13], local.position.z + target[14] - projected[14]);
  Object.assign(transform, local.toData());
  delete transform.quat;
}

/**
 * Change the name of a specific element in the scene.
 * @param scene scene
 * @param itemId Element ID
 * @param name New name
 */
export function setJSONItemName (scene: spec.JSONScene, itemId: string, name: string): void {
  const item = scene.items.find(item => item.id === itemId);

  if (item) {
    item.name = name;
  } else {
    console.warn(`item ${itemId} is not existed.`);
  }
}

/**
 * @param item Element
 * @param options The field to be covered by the transformation.
 */
export function updateItemTransform (item: spec.VFXItemData, options: MoveItemTransformOptions): void {
  const { position, size, scale, rotation } = options;
  const transform = item.transform ??= identityTransform();

  if (position) { transform.position = { ...position }; }
  if (size) { transform.size = { ...size }; }
  if (scale) { transform.scale = { ...scale }; }
  if (rotation) { transform.eulerHint = { ...rotation }; }
}

function identityTransform (): NonNullable<spec.VFXItemData['transform']> {
  return {
    position: { x: 0, y: 0, z: 0 },
    eulerHint: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    size: { x: 1, y: 1 },
  };
}
