import { describe, expect, it } from 'vitest';
import { getStandardJSON } from '@galacean/effects';
import {
  addCompositionItemByComposition,
  addItemInfoToScene,
  createExportableScene,
  createNullItemJSON,
  createSpriteItemJSON,
  extractSubCompositionToScene,
  moveItemBetweenCompositions,
  removeItemInfoFromScene,
} from '../../../../src/public/utils';
import { registerSceneItemDataPaths, validateSceneDataPaths, SCENE_JSON_VERSION, normalizeSceneJSON } from '../../../../src/core/scene-io/protocol';
import type { SceneCompositionComponentData, SceneTrackData } from '../../../../src/core/scene-io/protocol/types';
import { spec, Vector2, Vector3 } from '../../../../src/shared';

/** Construct the scenario for the current protocol and retain the time axis object. Check the actual write path. */
function makeScene (id: string) {
  const scene = createExportableScene(id, id, [100, 100], {
    fov: 60, far: 40, near: 0.1, clipMode: 1, position: [0, 0, 8], rotation: [0, 0, 0],
  });

  return {
    scene, composition: scene.compositions[0],
    owner: scene.components[0] as SceneCompositionComponentData,
    timeline: scene.miscs[0] as spec.TimelineAssetData,
  };
}

/** The primary synthesis is placed second, and all entry points must follow the compositionId. */
function makeTwoCompositions () {
  const first = makeScene('first');
  const main = makeScene('main');

  first.scene.compositions.push(...main.scene.compositions);
  first.scene.components.push(...main.scene.components);
  first.scene.miscs.push(...main.scene.miscs);
  first.scene.compositionId = 'main';

  return { scene: first.scene, first, main };
}

/** Create an element containing components, color tracks, and activated fragments, covering the entire write path. */
function sprite (id: string) {
  return createSpriteItemJSON(id, new Vector3(), new Vector3(), new Vector2(20, 10), new Vector3(1, 1, 1), id);
}

describe('Scene IO composition bindings', () => {
  it('完整写入与增量回写绑定到同一主合成，且标准化后保留全部成员', () => {
    const { scene, first, main } = makeTwoCompositions();

    addItemInfoToScene(scene, sprite('sprite'));
    const item = createNullItemJSON('group', 'group', new Vector3()).item;

    scene.items.push(item);
    expect(registerSceneItemDataPaths(scene, item)).toBe(true);
    expect(first.composition.children).toEqual([]);
    expect(first.timeline.tracks).toEqual([]);
    expect(main.composition.children).toEqual([{ id: 'sprite' }, { id: 'group' }]);
    expect(main.owner.sceneBindings).toHaveLength(2);
    expect(main.timeline.tracks).toHaveLength(2);
    expect(validateSceneDataPaths(scene)).toEqual([]);

    const normalized = getStandardJSON(structuredClone(scene));

    expect(normalized.compositions.find(composition => composition.id === normalized.compositionId)?.children)
      .toEqual([{ id: 'sprite' }, { id: 'group' }]);
  });

  it('跨合成移动保留原轨道、片段和扩展字段，移除时清理对应引用', () => {
    const { scene, first, main } = makeTwoCompositions();

    addItemInfoToScene(scene, sprite('sprite'));
    const bindingId = main.owner.sceneBindings![0].key.id;
    const binding = scene.miscs.find(misc => misc.id === bindingId) as SceneTrackData;

    Object.assign(binding, { editorTag: 'preserve-me' });
    const before = structuredClone(scene.miscs);

    expect(moveItemBetweenCompositions(scene, 'sprite', 'first', { position: { x: 1, y: 2, z: 3 } })).toBe(true);
    expect(main.composition.children).toEqual([]);
    expect(main.owner.sceneBindings).toEqual([]);
    expect(main.timeline.tracks).toEqual([]);
    expect(first.composition.children).toEqual([{ id: 'sprite' }]);
    expect(first.owner.sceneBindings).toEqual([{ key: { id: bindingId }, value: { id: 'sprite' } }]);
    expect(first.timeline.tracks).toEqual([{ id: bindingId }]);
    for (const misc of before) {
      if (misc.dataType !== spec.DataType.TimelineAsset) {
        expect(scene.miscs.find(candidate => candidate.id === misc.id)).toEqual(misc);
      }
    }
    expect(scene.miscs).toHaveLength(before.length);
    expect(scene.items[0].transform?.position).toEqual({ x: 1, y: 2, z: 3 });
    expect(validateSceneDataPaths(scene)).toEqual([]);

    const removed = removeItemInfoFromScene(scene, 'sprite');

    expect(removed?.tracks).toHaveLength(3);
    expect(removed?.playableAssets).toHaveLength(2);
    expect(first.composition.children).toEqual([]);
    expect(first.owner.sceneBindings).toEqual([]);
    expect(first.timeline.tracks).toEqual([]);
    expect(scene.miscs.every(misc => misc.dataType === spec.DataType.TimelineAsset)).toBe(true);
    expect(validateSceneDataPaths(scene)).toEqual([]);
  });

  it('子合成嵌入与提取使用相同协议，并保留当前版本和可播放成员', () => {
    const { scene, first, main } = makeTwoCompositions();
    const child = makeScene('child');

    addItemInfoToScene(child.scene, sprite('child-sprite'));
    const original = structuredClone(child.scene);

    addCompositionItemByComposition(scene, child.scene, 'child-wrapper');
    expect(child.scene).toEqual(original);
    expect(first.composition.children).toEqual([]);
    expect(main.composition.children).toEqual([{ id: 'child-wrapper' }]);
    const wrapperBinding = scene.miscs.find(misc => misc.id === main.owner.sceneBindings![0].key.id) as SceneTrackData;

    expect(wrapperBinding.children.map(ref => scene.miscs.find(misc => misc.id === ref.id)?.dataType))
      .toEqual([spec.DataType.ActivationTrack, spec.DataType.SubCompositionTrack]);
    expect(validateSceneDataPaths(scene)).toEqual([]);

    const extracted = extractSubCompositionToScene(scene, 'child-wrapper')!;

    expect(extracted.version).toBe(SCENE_JSON_VERSION);
    expect(extracted.compositionId).toBe('child');
    expect(extracted.items.map(item => item.id)).toEqual(['child-sprite']);
    expect(validateSceneDataPaths(extracted)).toEqual([]);
    expect(getStandardJSON(structuredClone(extracted)).compositions[0].children).toEqual([{ id: 'child-sprite' }]);
  });
});

describe('legacy scene imports', () => {
  it.each([spec.JSONSceneVersion['3_3'], spec.JSONSceneVersion['3_6']])(
    'JSON %s 只在输入时迁移，保留 Sprite、旧片段时序与业务扩展',
    version => {
      const { scene, composition, owner, timeline } = makeScene('legacy');
      const element = sprite('legacy-sprite');

      scene.version = version;
      scene.items.push(element.item);
      scene.components.push({
        ...element.components[0],
        renderer: { texture: { id: 'texture' } },
        pluginOptions: { keep: 'custom' },
        sprite: undefined,
      } as spec.ComponentData);
      const legacyMiscs = [
        { id: 'binding', dataType: spec.DataType.ObjectBindingTrack, children: [{ id: 'activation' }], clips: [] },
        { id: 'activation', dataType: spec.DataType.ActivationTrack, children: [], clips: [{ asset: { id: 'clip' }, start: 1, duration: 3 }] },
        { id: 'clip', dataType: spec.DataType.ActivationPlayableAsset },
      ];

      scene.miscs.push(...legacyMiscs);
      scene.images.push({ id: 'image', url: 'legacy.png' });
      scene.textures!.push({ id: 'texture', dataType: spec.DataType.Texture, source: { id: 'image' } });
      const fields = {
        items: [{ id: element.item.id }], sceneBindings: [{ key: { id: 'binding' }, value: { id: element.item.id } }],
        timelineAsset: { id: timeline.id },
      };

      timeline.tracks.push({ id: 'binding' });
      delete composition.children;
      if (version === spec.JSONSceneVersion['3_3']) {
        composition.components = [];
        Object.assign(composition, fields);
        scene.components = scene.components.filter(data => data !== owner);
      } else {
        Object.assign(composition, { items: fields.items });
        Object.assign(owner, { sceneBindings: fields.sceneBindings, timelineAsset: fields.timelineAsset });
      }

      const original = structuredClone(scene);
      const normalized = normalizeSceneJSON(scene);

      expect(scene).toEqual(original);
      expect(normalized.version).toBe(SCENE_JSON_VERSION);
      expect(normalized.compositions[0].children).toEqual([{ id: element.item.id }]);
      expect(normalized.miscs.find(data => data.id === 'activation')).toMatchObject({ clips: [{ id: 'clip' }] });
      expect(normalized.miscs.find(data => data.id === 'clip')).toMatchObject({ start: 1, duration: 3 });
      expect(normalized.components.find(data => data.id === element.components[0].id))
        .toMatchObject({ pluginOptions: { keep: 'custom' }, sprite: { id: expect.any(String) } });
      expect(validateSceneDataPaths(normalized)).toEqual([]);
      expect(normalizeSceneJSON(normalized)).toEqual(normalized);

      const main = makeScene('parent').scene;

      addCompositionItemByComposition(main, scene, 'legacy-wrapper');
      expect(main.version).toBe(SCENE_JSON_VERSION);
      expect(validateSceneDataPaths(main)).toEqual([]);
      expect(extractSubCompositionToScene(main, 'legacy-wrapper')?.items.map(data => data.id)).toEqual([element.item.id]);
    },
  );
});
