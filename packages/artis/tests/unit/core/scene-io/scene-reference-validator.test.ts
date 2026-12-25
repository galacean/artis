import { it, expect, describe } from 'vitest';
import { createArtisItemVFXData, validateSceneDataPaths, registerSceneItemDataPaths } from '../../../../src/core/scene-io';
import { GroupItem } from '../../../../src/core/item';
import { spec, Vector2, Vector3 } from '../../../../src/shared';
import { addItemInfoToScene, createSpriteItemJSON, createExportableScene } from '../../../../src/core/scene-io/protocol';

/** Assert the minimum shape required by the `TimelineAsset` for the `misc` JSON (reading from `tracks`). */
interface TimelineAssetJsonStub extends spec.EffectsObjectData {
  tracks: spec.DataPath[];
}

/** Construct a minimal, valid scene with a complete component, texture, timeline, and scene binding. */
function createValidScene (): spec.JSONScene {
  const scene = createExportableScene('main', 'main', [100, 100], {
    fov: 60,
    far: 40,
    near: 0.1,
    clipMode: spec.CameraClipMode.portrait,
    position: [0, 0, 8],
    rotation: [0, 0, 0],
  });

  scene.images.push({ id: 'image-1', url: 'image.png', renderLevel: spec.RenderLevel.BPlus });
  scene.textures?.push({
    id: 'texture-1',
    source: { id: 'image-1' },
    dataType: spec.DataType.Texture,
  });
  addItemInfoToScene(scene, createSpriteItemJSON(
    'sprite-1', new Vector3(), new Vector3(), new Vector2(10, 10), new Vector3(1, 1, 1),
    'sprite', 'texture-1',
  ));

  return scene;
}

describe('Scene IO - DataPath 与资源池完整性', () => {
  it('合法场景的 items/components/timeline/texture 引用全部可解析', () => {
    expect(validateSceneDataPaths(createValidScene())).toEqual([]);
  });

  it('同时报告组件池、纹理源和时间线中的悬空 DataPath', () => {
    const scene = createValidScene();

    scene.items[0].components.push({ id: 'missing-component' })
    ;(scene.textures![0] as spec.SerializedTexture2DImageSource).source = { id: 'missing-image' };
    const timeline = scene.miscs.find(misc => misc.dataType === spec.DataType.TimelineAsset) as TimelineAssetJsonStub;

    timeline.tracks.push({ id: 'missing-track' });

    expect(validateSceneDataPaths(scene)).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: 'items[sprite-1].components[1]', targetId: 'missing-component' }),
      expect.objectContaining({ path: 'textures[texture-1].source', targetId: 'missing-image' }),
      expect.objectContaining({ path: expect.stringContaining('.tracks'), targetId: 'missing-track' }),
    ]));
  });

  it('会话内新元素登记后形成 CompositionComponent -> TimelineAsset 闭环', () => {
    const scene = createValidScene();
    const group = new GroupItem({
      id: 'group-new',
      name: 'group-new',
      children: [],
      property: { position: [0, 0], rotation: [0, 0, 0], scale: [1, 1] },
    });
    const jsonItem = createArtisItemVFXData(group)!;

    scene.items.push(jsonItem);

    expect(registerSceneItemDataPaths(scene, jsonItem)).toBe(true);
    expect(registerSceneItemDataPaths(scene, jsonItem)).toBe(false);
    expect(validateSceneDataPaths(scene)).toEqual([]);

    expect(scene.compositions[0].children).toContainEqual({ id: 'group-new' });
  });

  it('按 GE 通用 DataPath 规则校验插件扩展字段', () => {
    const scene = createValidScene();
    const spriteComponent = scene.components.find(component =>
      component.dataType === spec.DataType.SpriteComponent) as unknown as spec.SpriteComponentData & { renderer: spec.RendererOptions & { material: spec.DataPath } };

    spriteComponent.renderer.material = { id: 'material-1' };

    expect(validateSceneDataPaths(scene)).toContainEqual(expect.objectContaining({
      targetId: 'material-1',
      expectedPool: 'JSONScene object pools',
    }));

    scene.materials = [{ id: 'material-1' } as unknown as spec.MaterialData];
    expect(validateSceneDataPaths(scene)).toEqual([]);
  });

  it('缺少 miscs 对象池时跳过新元素绑定，保留现有合成引用', () => {
    const scene = createValidScene();
    const group = new GroupItem({ id: 'group-new', name: 'group-new', children: [] });
    const jsonItem = createArtisItemVFXData(group)!;
    const previousItems = [...scene.compositions[0].children!];

    delete (scene as Partial<spec.JSONScene>).miscs;

    expect(registerSceneItemDataPaths(scene, jsonItem)).toBe(false);
    expect(scene.compositions[0].children).toEqual(previousItems);
  });
});
