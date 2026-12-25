/**
 * UNIT TESTS FOR SCENE-IO PROTOCOL UTILITY FUNCTIONS
 */
import { it, expect, describe } from 'vitest';
import { addCompositionItemByComposition, addItemInfoToScene, createExportableScene, createNullItemJSON, setJSONItemName, getCompositionIdByRefCompositionItemId, getCompositionDataByRefCompositionItemId } from '../../../../src/core/scene-io/protocol';
import { createMaskScene } from '../../../../src/features/scene-runtime/scene-mask';
import { spec, Vector3 } from '../../../../src/shared';

/** Create a scene that contains a main synthesis, a sub-synthesis, and a reference to the complete timeline using a real builder. */
function createMockScene (): spec.JSONScene {
  const camera: spec.CameraOptions = { fov: 60, far: 40, near: 0.1, clipMode: 1, position: [0, 0, 8], rotation: [0, 0, 0] };
  const scene = createExportableScene('main', 'Main', [320, 240], camera);
  const sub = createExportableScene('sub', 'Sub', [160, 120], camera);

  addItemInfoToScene(scene, createNullItemJSON('item-1', 'Item 1', new Vector3()));
  addItemInfoToScene(sub, createNullItemJSON('item-2', 'Item 2', new Vector3()));
  addCompositionItemByComposition(scene, sub, 'comp-item');

  return scene;
}

describe('setJSONItemName', () => {
  it('应设置元素名称', () => {
    const scene = createMockScene();

    setJSONItemName(scene, 'item-1', 'New Name');
    expect(scene.items.find(i => i.id === 'item-1')?.name).toBe('New Name');
  });
});

describe('预合成查询', () => {
  it('通过预合成元素定位子合成 ID 和数据', () => {
    const scene = createMockScene();
    const result = getCompositionDataByRefCompositionItemId(scene, 'comp-item');

    expect(getCompositionIdByRefCompositionItemId(scene, 'comp-item')).toBe('sub');
    expect(result).toBe(scene.compositions[1]);
  });
});

describe('createMaskScene', () => {
  it('遮罩遵循合成的 FOV 和裁剪方向，并保留 Player 内部标记', () => {
    const scene = createMockScene();

    scene.compositions[0].previewSize = [200, 100];
    scene.compositions[0].camera = { fov: 30, near: 0.5, far: 100, clipMode: 0, position: [0, 0, 8], rotation: [0, 0, 0] };
    const maskScene = createMaskScene(scene);
    const internalItems = maskScene.items.filter(item => (item as { content?: { options?: { __isSceneMaskFrame?: boolean } } }).content?.options?.__isSceneMaskFrame === true);

    expect(internalItems).toHaveLength(2);
    expect(internalItems.map(item => item.type)).toEqual(expect.arrayContaining([
      spec.ItemType.null,
      spec.ItemType.composition,
    ]));
    const frame = internalItems.find(item => item.type === spec.ItemType.null)!;
    const height = 2 * 8 * Math.tan(Math.PI / 12);

    expect(frame.transform?.size?.x).toBeCloseTo(height * 2);
    expect(frame.transform?.size?.y).toBeCloseTo(height);
  });
});
