import { spec, generateGUID } from '../../../shared';
import type { SceneClipData, SceneCompositionComponentData, SceneTrackData } from './types';

type CompositionBinding = {
  composition: spec.CompositionData;
  component: SceneCompositionComponentData;
};

/**
 * Find the specified synthesis, or resolve the main synthesis given the compositionId.
 * @param scene scene
 * @param id The specified synthesis ID
 */
export function getSceneComposition (scene: spec.JSONScene, id?: string): spec.CompositionData | undefined {
  if (id !== undefined) {
    return scene.compositions?.find(comp => comp.id === id);
  }

  return scene.compositions?.find(comp => comp.id === scene.compositionId) ?? scene.compositions?.[0];
}

/**
 * Bind the synthesis layer to its time axis.
 * @param scene scene
 * @param id The specified synthesis ID
 */
export function getCompositionBinding (scene: spec.JSONScene, id?: string): CompositionBinding | undefined {
  const composition = getSceneComposition(scene, id);

  if (!composition) {
    return undefined;
  }
  const component = scene.components?.find(candidate => candidate.dataType === spec.DataType.CompositionComponent
    && (composition.components?.some(ref => ref.id === candidate.id) || candidate.item?.id === composition.id)) as SceneCompositionComponentData | undefined;

  return component ? { composition, component } : undefined;
}

/**
 * Find the parent synthesis that the element belongs to, prioritizing the root element along the current hierarchy.
 * @param scene scene
 * @param itemId Element ID
 */
export function findItemComposition (scene: spec.JSONScene, itemId: string): spec.CompositionData | undefined {
  const visited = new Set<string>();
  let rootId = itemId;
  let parent = scene.items.find(item => item.children?.some(ref => ref.id === rootId) === true);

  while (parent && !visited.has(parent.id)) {
    visited.add(rootId);
    rootId = parent.id;
    parent = scene.items.find(item => item.children?.some(ref => ref.id === rootId) === true);
  }

  const root = scene.compositions?.find(composition => composition.children?.some(ref => ref.id === rootId) === true);

  if (root) {
    return root;
  }

  return scene.compositions?.find(composition =>
    getCompositionBinding(scene, composition.id)?.component.sceneBindings?.some(binding => binding.value.id === itemId) === true);
}

/**
 * Parse the timeline for synthesis.
 * @param scene scene
 * @param binding Synthesize binding
 */
export function getCompositionTimeline (scene: spec.JSONScene, binding: CompositionBinding): spec.TimelineAssetData | undefined {
  const timeline = scene.miscs?.find(misc => misc.id === binding.component.timelineAsset?.id
    && misc.dataType === spec.DataType.TimelineAsset) as spec.TimelineAssetData | undefined;

  return timeline && Array.isArray(timeline.tracks) ? timeline : undefined;
}

/**
 * Bind elements and objects to the same track, allowing reuse across synthesized movements.
 * @param scene scene
 * @param binding Target synthesis binding
 * @param item Element
 * @param tracks The orbit of an element.
 */
export function addItemBindingToComposition (
  scene: spec.JSONScene,
  binding: CompositionBinding,
  item: spec.VFXItemData,
  tracks: readonly SceneTrackData[],
): boolean {
  const timeline = getCompositionTimeline(scene, binding);

  if (!timeline || binding.component.sceneBindings?.some(link => link.value.id === item.id) === true) {
    return false;
  }
  const existing = tracks.find(track => track.dataType === spec.DataType.ObjectBindingTrack);
  const track: SceneTrackData = existing ?? {
    id: generateGUID(),
    dataType: spec.DataType.ObjectBindingTrack,
    children: tracks.map(({ id }) => ({ id })),
    clips: [],
  };

  const parent = scene.items.find(candidate => candidate.id === item.parentId);
  const owner = parent ?? binding.composition;
  const children = owner.children ??= [];

  if (!children.some(ref => ref.id === item.id)) {
    children.push({ id: item.id });
  }
  (binding.component.sceneBindings ??= []).push({ key: { id: track.id }, value: { id: item.id } });
  timeline.tracks.push({ id: track.id });
  scene.miscs.push(...tracks);
  if (!existing) {
    scene.miscs.push(track);
  }

  return true;
}

/**
 * Remove element references and time axis references.
 * @param scene scene
 * @param binding Source synthesis binding
 * @param itemId Element ID
 */
export function removeItemBindingFromComposition (
  scene: spec.JSONScene,
  binding: CompositionBinding,
  itemId: string,
): SceneTrackData | undefined {
  const links = binding.component.sceneBindings ?? [];
  const trackId = links.find(link => link.value.id === itemId)?.key.id;

  if (trackId !== undefined) {
    const timeline = getCompositionTimeline(scene, binding);

    binding.component.sceneBindings = links.filter(link => link.value.id !== itemId);
    if (timeline) {
      timeline.tracks = timeline.tracks.filter(ref => ref.id !== trackId);
    }
  }

  return scene.miscs.find(misc => misc.id === trackId) as SceneTrackData | undefined;
}

/**
 * Generate a GE orbit referencing an independent fragment object.
 * @param trackType "Track type"
 * @param clipType Playable clip type
 * @param timing Temporal field
 * @param fields Other data of the fragment
 */
export function createSceneTrack (
  trackType: spec.DataType,
  clipType: spec.DataType,
  { start = 0, duration = 999, endBehavior = spec.EndBehavior.restart }: Partial<SceneClipData> = {},
  fields?: Record<string, unknown>,
): { track: SceneTrackData; clip: SceneClipData } {
  const clip: SceneClipData = { ...fields, id: generateGUID(), dataType: clipType, start, duration, endBehavior };

  return { track: { id: generateGUID(), dataType: trackType, children: [], clips: [{ id: clip.id }] }, clip };
}

/**
 * @internal
 * Complete the activation and pre-composition tracks for elements written to the scene.
 * @param scene scene
 * @param item Elements that have been written to
 */
export function registerSceneItemDataPaths (scene: spec.JSONScene, item: spec.VFXItemData): boolean {
  const composition = item.parentId !== undefined ? findItemComposition(scene, item.parentId) : undefined;
  const binding = getCompositionBinding(scene, composition?.id);

  if (!binding) {
    return false;
  }
  const { duration, endBehavior } = item;
  const entries = [createSceneTrack(spec.DataType.ActivationTrack, spec.DataType.ActivationPlayableAsset, {
    start: item.delay, duration, endBehavior,
  })];

  if (item.type === spec.ItemType.composition) {
    entries.push(createSceneTrack(spec.DataType.SubCompositionTrack, spec.DataType.SubCompositionPlayableAsset, {
      duration, endBehavior,
    }));
  }
  if (!addItemBindingToComposition(scene, binding, item, entries.map(entry => entry.track))) {
    return false;
  }
  for (const { clip } of entries) {
    scene.miscs.push(clip);
  }

  return true;
}
