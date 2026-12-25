import { describe, expect, it } from 'vitest';
import { addItemInfoToScene, createShapeItemJSON, validateSceneDataPaths, clearItemParentInfo, createCompositionItemJSON, createExportableScene, createFrameCompositionScene, createNullItemJSON, createSpriteItemJSON, createTextItemJSON, createVideoGeneratorItemJSON, createVideoItemJSON, deleteItemInfoFromScene, getBasicScene, getTextureUrlById, resetSubCompositionItemId, setItemJSONParentId } from '../../../../src/core/scene-io/protocol';
import type { SceneCompositionComponentData } from '../../../../src/core/scene-io/protocol/types';
import { Vector2, Vector3, Transform, spec } from '../../../../src/shared';

const position = new Vector3(10, 20, 3);
const rotation = new Vector3(0, 0, 15);
const size = new Vector2(100, 60);
const scale = new Vector3(1.5, 0.75, 1);

describe('scene-io protocol scene builders', () => {
  it('创建基础、Frame 内部和可导出场景时建立完整合成依赖', () => {
    const basic = getBasicScene([400, 300], 'Custom');

    expect(basic.compositions[0]).toMatchObject({ name: 'Custom', previewSize: [400, 300] });
    expect(basic.components[0]).toMatchObject({
      dataType: spec.DataType.CompositionComponent,
      item: { id: basic.compositionId },
    });
    expect(basic.miscs[0]?.dataType).toBe(spec.DataType.TimelineAsset);

    const frame = createFrameCompositionScene([200, 100], 'Frame', 'frame-comp');

    expect(frame.compositionId).toBe('frame-comp');
    expect(frame.compositions[0]).toMatchObject({ name: 'Frame_inner', previewSize: [200, 100] });
    expect(frame.components[0]?.item.id).toBe('frame-comp');

    const exportable = createExportableScene('export-comp', 'Export', [320, 240], {
      fov: 60,
      far: 40,
      near: 0.1,
      clipMode: 1,
      position: [0, 0, 8],
      rotation: [0, 0, 0],
    } as never);

    expect(exportable.compositionId).toBe('export-comp');
    expect(exportable.compositions[0]?.components).toHaveLength(1);
  });

  it('为图片、视频、文本、空节点和预合成创建正确的运行时数据', () => {
    const sprite = createSpriteItemJSON('sprite', position, rotation, size, scale, 'Sprite', 'texture');

    expect(sprite.item.type).toBe(spec.ItemType.sprite);
    expect(sprite.components[0]).toMatchObject({ sprite: { id: sprite.assets?.[0].id } });
    expect(sprite.assets?.[0]).toMatchObject({ texture: { id: 'texture' } });
    expect(sprite.tracks).toHaveLength(2);

    const noTexture = createSpriteItemJSON('plain', position, rotation, size, scale, 'Plain');

    expect((noTexture.components[0] as unknown as { renderer?: { texture?: { id?: string } } }).renderer?.texture).toBeUndefined();

    const generator = createVideoGeneratorItemJSON('generator', position, rotation, size, scale, 'Generator');

    expect((generator.item as unknown as { content?: { isVideoGenerator?: boolean } }).content).toEqual({ isVideoGenerator: true });
    expect((generator.components[0] as unknown as { options?: { startColor?: number[] } }).options!.startColor![3]).toBe(0);

    const text = createTextItemJSON('text', 'Text', position, rotation, size, {
      text: 'hello',
      fontSize: 24,
    });

    expect(text.item.type).toBe(spec.ItemType.text);
    expect((text.components[0] as unknown as { options?: { text?: string } }).options!.text).toBe('hello');

    const video = createVideoItemJSON('video', position, rotation, size, scale, 'Video', true, true, 0.5, 1.5, 'texture', 'video');

    expect(video.item.type).toBe(spec.ItemType.video);
    expect((video.components[0] as unknown as { options?: { muted?: boolean; transparent?: boolean; volume?: number; playbackRate?: number } }).options).toMatchObject({ muted: true, transparent: true, volume: 0.5, playbackRate: 1.5 });
    expect((video.components[0] as unknown as { options?: { video?: { id?: string } } }).options!.video!.id).toBe('video');

    const nullItem = createNullItemJSON('null', 'Null', position, new Vector2(2, 3), rotation, size);

    expect(nullItem.item.type).toBe(spec.ItemType.null);
    expect(nullItem.item.transform?.size).toEqual({ x: 100, y: 60 });

    const composition = createCompositionItemJSON('comp', position, rotation, scale, 'Composition');

    expect(composition.item.type).toBe(spec.ItemType.null);
    expect(composition.item.id).toBe('comp');
    expect(composition.tracks[0]?.clips[0]?.id).toBe(composition.playableAssets[0]?.id);
  });
});

describe('scene-io protocol scene mutations', () => {

  it('设置和清除嵌套父节点时保持元素世界变换', () => {
    const scene = {
      items: [
        { id: 'root', transform: { position: { x: 3, y: 4, z: 0 }, eulerHint: { x: 0, y: 0, z: 45 }, scale: { x: 2, y: 2, z: 1 }, size: { x: 1, y: 1 } } },
        { id: 'parent', parentId: 'root', transform: { position: { x: 10, y: 20, z: 2 }, eulerHint: { x: 0, y: 0, z: 15 }, scale: { x: 2, y: 4, z: 1 }, size: { x: 1, y: 1 } } },
        { id: 'child', transform: { position: { x: 30, y: 50, z: 4 }, eulerHint: { x: 0, y: 0, z: 60 }, scale: { x: 6, y: 8, z: 1 }, size: { x: 1, y: 1 }, anchor: { x: 0.5, y: 0.5 } } },
      ],
    } as unknown as spec.JSONScene;
    const root = new Transform();
    const parent = new Transform({}, root);
    const child = new Transform();

    root.fromData(scene.items[0].transform!);
    parent.fromData(scene.items[1].transform!);
    child.fromData(scene.items[2].transform!);
    const before = child.getWorldMatrix().clone();

    setItemJSONParentId(scene, 'child', 'parent');
    child.fromData(scene.items[2].transform!);
    child.parentTransform = parent;
    expect(scene.items[2].parentId).toBe('parent');
    child.getWorldMatrix().elements.forEach((value, index) => expect(value).toBeCloseTo(before.elements[index], 5));

    clearItemParentInfo(scene, 'child');
    const restored = new Transform();

    restored.fromData(scene.items[2].transform!);
    expect(scene.items[2].parentId).toBeUndefined();
    restored.getWorldMatrix().elements.forEach((value, index) => expect(value).toBeCloseTo(before.elements[index], 5));
  });

  it('删除元素时回收独占纹理，保留仍被其他组件引用的纹理', () => {
    const scene = createExportableScene('main', 'Main', [320, 240], {} as never);
    const itemInfo = createSpriteItemJSON('sprite', position, rotation, size, scale, 'Sprite', 'shared-texture');

    addItemInfoToScene(scene, itemInfo);
    scene.textures ??= [];
    scene.textures.push({ id: 'shared-texture', source: { id: 'image-1' }, sourceType: 0 } as never);
    scene.images.push({ id: 'image-1', url: 'one.png' });
    const second = createSpriteItemJSON('second', position, rotation, size, scale, 'Second', 'shared-texture');

    addItemInfoToScene(scene, second);

    deleteItemInfoFromScene(scene, 'sprite');
    expect(scene.items.some(item => item.id === 'sprite')).toBe(false);
    expect(scene.textures).toHaveLength(1);
    expect(scene.images).toHaveLength(1);

    deleteItemInfoFromScene(scene, 'second');
    expect(scene.textures).toHaveLength(0);
    expect(scene.images).toHaveLength(0);
  });

  it('重置子合成元素 ID 时同步组件、成员与时间线绑定', () => {
    const resetScene = createExportableScene('main', 'Main', [320, 240], {} as never);
    const resetInfo = createSpriteItemJSON('old', position, rotation, size, scale, 'Old');

    addItemInfoToScene(resetScene, resetInfo);
    resetSubCompositionItemId(resetScene, new Map([['old', 'new']]));
    const resetComponent = resetScene.components.find(component => component.item.id === 'new');

    expect(resetScene.items[0]?.id).toBe('new');
    expect(resetComponent?.item.id).toBe('new');
    expect(resetScene.compositions[0].children).toEqual([{ id: 'new' }]);
    const main = resetScene.components[0] as SceneCompositionComponentData;

    expect(main.sceneBindings?.[0].value.id).toBe('new');
  });

  it('从元素组件和纹理引用解析资源 URL', () => {
    const scene = createExportableScene('main', 'Main', [320, 240], {} as never);
    const itemInfo = createSpriteItemJSON('sprite', position, rotation, size, scale, 'Sprite', 'texture');

    addItemInfoToScene(scene, itemInfo);
    scene.textures ??= [];
    scene.textures.push({ id: 'texture', source: { id: 'image' }, sourceType: 0 } as never);
    scene.images.push({ id: 'image', url: 'https://example.com/image.png' });

    expect(getTextureUrlById(scene, 'sprite')).toBe('https://example.com/image.png');
  });
});

describe('createShapeItemJSON', () => {
  it.each([
    ['rectangle', { type: spec.ShapePrimitiveType.Rectangle, width: 4, height: 2, roundness: 0.2 }],
    ['pen', {
      type: spec.ShapePrimitiveType.Custom,
      points: [{ x: 0, y: 0 }, { x: 2, y: 1 }],
      easingIns: [{ x: -0.5, y: 0 }],
      easingOuts: [{ x: 0.5, y: 0 }],
      shapes: [{ close: false, indexes: [{ point: 0, easingIn: 0, easingOut: 0 }, { point: 1, easingIn: 0, easingOut: 0 }] }],
    }],
  ] as const)('将 %s 写入场景时保持几何尺寸并建立可解析的组件和时间线引用', (name, geometry) => {
    const info = createShapeItemJSON(name, position, rotation, scale, name, { ...geometry, fills: [], strokes: [] });
    const component = info.components[0];

    expect(info.item).toMatchObject({
      id: name,
      name,
      type: spec.ItemType.shape,
      components: [{ id: component.id }],
      transform: {
        position: { x: 10, y: 20, z: 3 },
        eulerHint: { x: 0, y: 0, z: 15 },
        scale: { x: 1.5, y: 0.75, z: 1 },
        size: { x: 1, y: 1 },
      },
    });
    expect(component).toMatchObject({ ...geometry, item: { id: name }, dataType: spec.DataType.ShapeComponent });
    expect(info.tracks).toHaveLength(1);
    expect(info.tracks[0]).toMatchObject({
      dataType: spec.DataType.ActivationTrack,
      clips: [{ id: info.playableAssets[0].id }],
    });

    expect(info.playableAssets[0]).toMatchObject({ start: 0, duration: info.item.duration });

    const scene = getBasicScene([320, 240]);

    addItemInfoToScene(scene, info);
    const restored: spec.JSONScene = JSON.parse(JSON.stringify(scene));

    expect(restored.components.find(data => data.id === component.id)).toEqual(component);
    expect(validateSceneDataPaths(restored)).toEqual([]);
    const copy = createShapeItemJSON('copy', position, rotation, scale, name, component as spec.ShapeComponentData);

    expect(copy.components[0].id).not.toBe(component.id);
    if (geometry.type === spec.ShapePrimitiveType.Custom) {
      (copy.components[0] as spec.CustomShapeData).points[0].x = 99;
      expect((component as spec.CustomShapeData).points[0].x).toBe(0);
    }
  });

});
