import { spec } from '../../../shared';
import { isEqual, deepClone } from '../../../utils/common-utils';
import {
  findItemComposition, getCompositionBinding, getCompositionTimeline, getSceneComposition, registerSceneItemDataPaths,
} from './composition-bindings';
import { deleteItemInfoFromScene, updateItemTransform, writeSceneItemParent } from './item-operations';
import { normalizeSceneJSON } from './migrations';
import { SCENE_OBJECT_POOLS, visitDataPaths } from './references';
import { getSceneTexturePath } from './resources';
import type { TextureComponentData } from './resources';
import { SCENE_JSON_VERSION } from './types';
import type { MoveItemTransformOptions, SceneItemData } from './types';

const subScenePools = [...SCENE_OBJECT_POOLS, 'fonts', 'plugins'] as const;

type PoolEntry = NonNullable<spec.JSONScene[typeof subScenePools[number]]>[number];

/**
 * Merge the child scene, then compare IDs and write the result into the main scene object pool.
 * @param main Main scene
 * @param input Child scene
 */
export function mergeSubScene (main: spec.JSONScene, input: spec.JSONScene): spec.CompositionData {
  const child = normalizeSceneJSON(input);

  for (const texture of child.textures ?? []) {
    if ('source' in texture && typeof texture.source === 'number') {
      const usesVideo = child.components.some(component => component.dataType === spec.DataType.VideoComponent
        && getSceneTexturePath(child, component as TextureComponentData)?.id === texture.id);
      const media = usesVideo ? child.videos : child.images;
      const id = media?.[texture.source]?.id;

      if (id == null || id === '') {
        throw new Error(`[Scene IO] Invalid media index ${texture.source} for texture ${String(texture.id)}.`);
      }
      texture.source = { id };
    }
  }
  const additions = new Map<string, PoolEntry[]>();
  const target = main as unknown as Record<string, PoolEntry[] | undefined>;

  /** @param value Entry in the object pool */
  const entryId = (value: PoolEntry): string | undefined => {
    if (typeof value === 'string') {
      return value;
    }

    return 'fontFamily' in value ? value.fontFamily : 'id' in value ? value.id : undefined;
  };

  for (const key of subScenePools) {
    const existing = new Map((target[key] ?? []).map(value => [entryId(value), value]));
    const added = (child[key] ?? []).filter(value => {
      const id = entryId(value);
      const previous = id === undefined ? undefined : existing.get(id);

      if (previous === undefined) {
        existing.set(id, value);

        return true;
      }
      if (key !== 'fonts' && !isEqual(previous, value)) {
        throw new Error(`[Scene IO] Conflicting ${key} entry in subcomposition: ${id}.`);
      }

      return false;
    });

    if (added.length) {
      additions.set(key, added);
    }
  }
  for (const [key, values] of additions) {
    (target[key] ??= []).push(...values);
  }

  return getSceneComposition(child)!;
}

/**
 * @param composition The referenced synthesis
 * @param id Item ID
 */
export function createSubCompositionItem (composition: spec.CompositionData, id: string): SceneItemData {
  return {
    id,
    refId: composition.id,
    name: 'ref_' + composition.name,
    type: spec.ItemType.composition,
    dataType: spec.DataType.VFXItemData,
    duration: composition.duration ?? 5,
    delay: 0,
    endBehavior: spec.EndBehavior.restart,
    renderLevel: spec.RenderLevel.BPlus,
    visible: true,
    components: [],
    content: { options: { startColor: [1, 1, 1, 1] } },
    transform: {
      position: { x: 0, y: 0, z: 0 },
      eulerHint: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    },
  };
}

/**
 * @param main Main scene
 * @param inputChild Child scene
 * @param itemId Pre-combine element IDs
 * @param parentId The ID of the parent element.
 */
export function addCompositionItemByComposition (
  main: spec.JSONScene, inputChild: spec.JSONScene, itemId: string, parentId?: string,
): spec.JSONScene {
  const item = createSubCompositionItem(mergeSubScene(main, inputChild), itemId);

  item.parentId = parentId;
  main.items.push(item);
  registerSceneItemDataPaths(main, item);

  return main;
}

/**
 * Remove synthesized elements and their exclusive synthetic.
 * @param scene scene
 * @param itemIds Pre-combine element IDs
 */
export function deleteCompositionItemFromScene (scene: spec.JSONScene, itemIds: string[]): spec.JSONScene {
  const refs = new Set<string>();

  for (const item of scene.items as SceneItemData[]) {
    if (itemIds.includes(item.id)) {
      if (item.refId !== undefined) {
        refs.add(item.refId);
      }
      deleteItemInfoFromScene(scene, item.id);
    }
  }
  for (const id of refs) {
    if (scene.compositionId !== id && !scene.items.some((item: SceneItemData) => item.refId === id)) {
      deleteCompositionFromScene(scene, id);
    }
  }

  return scene;
}

/**
 * @param scene scene
 * @param compositionId Create a synthetic ID.
 */
export function deleteCompositionFromScene (scene: spec.JSONScene, compositionId: string): void {
  const binding = getCompositionBinding(scene, compositionId);

  if (binding) {
    const { composition, component } = binding;

    for (const item of scene.items.filter(item => findItemComposition(scene, item.id) === composition)) {
      deleteItemInfoFromScene(scene, item.id);
    }
    scene.miscs = scene.miscs.filter(asset => asset.id !== component.timelineAsset?.id);
    scene.compositions = scene.compositions.filter(candidate => candidate !== composition);
    scene.components = scene.components.filter(candidate => candidate.id !== component.id);
  }
}

/**
 * @param scene scene
 * @param idMap Mapping from the original ID to the new ID.
 */
export function resetSubCompositionItemId (scene: spec.JSONScene, idMap: Map<string, string>): void {
  /** @param id The ID of the original element. */
  const replace = (id: string): string => {
    const replacement = idMap.get(id);

    return replacement == null || replacement === '' ? id : replacement;
  };

  for (const node of [...scene.compositions, ...scene.items]) {
    for (const child of node.children ?? []) {
      child.id = replace(child.id);
    }
  }
  for (const item of scene.items) {
    item.id = replace(item.id);
    if (item.parentId !== undefined) {
      item.parentId = replace(item.parentId);
    }
  }
  for (const component of scene.components) {
    if (component.dataType === spec.DataType.CompositionComponent) {
      for (const link of (component as spec.CompositionComponentData).sceneBindings ?? []) {
        link.value.id = replace(link.value.id);
      }
    } else if (component.item != null) {
      component.item.id = replace(component.item.id);
    }
  }
}

/**
 * Move elements and their sub-trees, reusing the original path and animation.
 * @param scene scene
 * @param itemId Element ID
 * @param targetCompositionId Target synthesis, null represents the main synthesis.
 * @param options Local transformation
 */
export function moveItemBetweenCompositions (
  scene: spec.JSONScene, itemId: string, targetCompositionId: string | null, options?: MoveItemTransformOptions,
): boolean {
  const item = scene.items.find(candidate => candidate.id === itemId);
  const source = item && findItemComposition(scene, itemId);
  const target = getCompositionBinding(scene, targetCompositionId === '' ? undefined : targetCompositionId ?? undefined);

  if (!item || !source || !target) {
    return false;
  }
  if (source === target.composition) {
    return true;
  }
  const origin = getCompositionBinding(scene, source.id);
  const from = origin && getCompositionTimeline(scene, origin);
  const to = getCompositionTimeline(scene, target);

  if (!origin || !from || !to) {
    return false;
  }
  const ids = new Set([itemId]);

  for (const id of ids) {
    const children = scene.items.find(node => node.id === id)?.children ?? [];

    children.forEach(child => ids.add(child.id));
  }
  const sourceLinks = origin.component.sceneBindings ?? [];
  const links = sourceLinks.filter(link => ids.has(link.value.id));

  if (!links.length || target.component.sceneBindings?.some(link => ids.has(link.value.id)) === true) {
    return false;
  }
  const trackIds = new Set(links.map(link => link.key.id));

  writeSceneItemParent(scene, item, undefined, target.composition);
  origin.component.sceneBindings = sourceLinks.filter(link => !ids.has(link.value.id));
  (target.component.sceneBindings ??= []).push(...links);
  to.tracks.push(...from.tracks.filter(ref => trackIds.has(ref.id)));
  from.tracks = from.tracks.filter(ref => !trackIds.has(ref.id));
  if (options) {
    updateItemTransform(item, options);
  }

  return true;
}

/**
 * Find the reference ID of an element by its pre-processed ID.
 * @param scene scene
 * @param itemId Pre-combine element IDs
 */
export function getCompositionIdByRefCompositionItemId (scene: spec.JSONScene, itemId: string): string | undefined {
  const item: SceneItemData | undefined = scene.items?.find(candidate => candidate.id === itemId);

  if (!item) {
    console.warn(`Target composition item ${itemId} is not existed.`);
  }
  const content = item?.content as { options?: { refId?: string } } | undefined;

  return item?.refId ?? content?.options?.refId;
}

/**
 * Find the synthesized data that is referenced by a given synthesis element ID.
 * @param scene scene
 * @param itemId Pre-combine element IDs
 */
export function getCompositionDataByRefCompositionItemId (scene: spec.JSONScene, itemId: string): spec.CompositionData | undefined {
  const id = getCompositionIdByRefCompositionItemId(scene, itemId);

  return id === undefined ? undefined : getSceneComposition(scene, id);
}

/**
 * Extract the synthesized object and its references.
 * @param input scene
 * @param itemId Pre-combine element IDs
 */
export function extractSubCompositionToScene (input: spec.JSONScene, itemId: string): spec.JSONScene | undefined {
  const scene = input.version === SCENE_JSON_VERSION ? input : normalizeSceneJSON(input);
  const { id } = getCompositionDataByRefCompositionItemId(scene, itemId) ?? {};

  if (id === undefined) {
    return undefined;
  }
  const byId = new Map<string, object>();

  for (const pool of SCENE_OBJECT_POOLS) {
    for (const entry of scene[pool] ?? []) {
      if (entry.id !== undefined) {
        byId.set(entry.id, entry);
      }
    }
  }
  const reachable = new Set<string>([id]);
  let keepIndexedMedia = false;

  for (const ref of reachable) {
    const entry = byId.get(ref);

    visitDataPaths(entry, target => reachable.add(target));
    if (entry && 'refId' in entry && typeof entry.refId === 'string') {
      reachable.add(entry.refId);
    }
    if (entry && 'source' in entry && typeof entry.source === 'number') {
      keepIndexedMedia = true;
    }
  }

  const result = { ...scene, compositionId: id } as unknown as Record<string, unknown>;

  for (const pool of SCENE_OBJECT_POOLS) {
    if (pool !== 'bins' && !(keepIndexedMedia && ['images', 'videos', 'audios'].includes(pool))) {
      result[pool] = scene[pool]?.filter(entry => entry.id !== undefined && reachable.has(entry.id));
    }
  }

  return deepClone(result) as unknown as spec.JSONScene;
}
