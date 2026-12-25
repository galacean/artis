/**
 * "Perform unit tests for the IOPlugin."
 *
 * Focus on createSceneByItemIds coordinate, size, and timeline-serialization conventions:
 * - The position and size of the element are calculated using the VP matrix of the new scene camera and the element's pixel properties (without relying on InteractionService or playerItem).
 * - The position formula is: position = (itemBox.center - unionBox.center) × (xRatio, -yRatio).
 * - size = pixel size × (xRatio, yRatio) (TEXT height defaults to lineHeight), excluding scale
 * - The new scene camera is the basic camera of the getBasicScene(previewSize) function, with a field of view of 60 degrees and a position of [0,0,8].
 * - TEXT transform.scale converts the world dimensions to the scene's new dimensions.
 * - The `previewSize` covers the `sceneSize`.
 */
import { it, vi, expect, describe } from 'vitest';
import { Box2, DEG2RAD, Matrix4, Vector2, Vector3, Quaternion } from '../../../../src/shared/gizmo';
import { spec } from '../../../../src/shared';
import { IOPlugin } from '../../../../src/core/plugin/io-plugin';
import { FrameItem, EffectsItem, ShapeItem, PenItem, ArtisItemType } from '../../../../src/core/item';
import { getBasicScene } from '../../../../src/core/scene-io/protocol';
import { getPixelBoxBySchemas } from '../../../../src/core/predict';
import { readArtisItemSchema, validateSceneDataPaths } from '../../../../src/core/scene-io';
import { ArtisStore } from '../../../../src/core/store';
import { normalizeRulerData } from '../../../../src/core/types/page';
import type { Renderer } from '../../../../src/core/renderer';
import type { AssetManager } from '../../../../src/core/asset';
import type { ViewService } from '../../../../src/core/service';
import type { ItemSchema } from '../../../../src/core/types';

/**
 * The smallest element shape that participates in the export and the expected re-calculation.
 * createMockArtisItem produces mocks that match the shape of ArtisItem instances (FrameItem/EffectsItem, etc.).
 */
interface ExportableArtisItem {
  id: string;
  toSchema: () => ItemSchema;
}

/** Minimal component JSON shape for assertions; besides dataType, read only options and renderer.texture. */
interface ComponentJsonStub extends spec.ComponentData {
  options?: Record<string, unknown>;
  renderer?: { texture: { id: string } };
}

/** Asserting the minimum shape required by the CompositionComponent JSON schema: read sceneBindings for key/value references. */
interface CompositionComponentJsonStub extends spec.ComponentData {
  sceneBindings: Array<{ key: { id: string }; value: { id: string } }>;
}

/** Minimal shape of ObjectBindingTrack misc JSON. */
interface ObjectBindingTrackJsonStub extends spec.EffectsObjectData {
  children: Array<{ id: string }>;
}

/** The minimum shape of the `TimelineAsset` `misc` JSON. */
interface TimelineAssetJsonStub extends spec.EffectsObjectData {
  tracks: Array<{ id: string }>;
}

/** Assert the minimum shape of the JSON representing the elements needed for positioning, sizing, or rotation, with the transform property of the exported scene having a value. */
interface ItemTransformJsonStub extends spec.VFXItemData {
  transform: spec.TransformData;
}

/**
 * Build an ArtisItem stub supporting serialization.
 *
 * @param id Element ID.
 * @param type - Artis element type.
 * @param property - Attributes for coordinate conversion and size calculation.
 */
function createMockArtisItem (id: string, type: ArtisItemType, property: Record<string, unknown>) {
  return {
    id,
    type,
    name: id,
    property,
    vfxItemId: id,
    toSchema: vi.fn((): ItemSchema => ({ id, type, name: id, property: { ...property } } as unknown as ItemSchema)),
  };
}

/** Build an AssetManager stub returning an empty resource collection. */
function createMockAssetManager () {
  return { getBoundAssets: vi.fn(() => []), resolveResource: (url: string) => url };
}

/** Build a ViewService stub with fixed export viewport dimensions. */
function createMockViewService () {
  return { size: new Vector2(800, 600) };
}

/**
 * Construct an IOPlugin that is connected to a specified element.
 *
 * @param store - Exported ArtisItem collection.
 * @param assetManager - Optional resource manager stub.
 */
function createPlugin (store: { items: ExportableArtisItem[] }, assetManager = createMockAssetManager()) {
  const plugin = new IOPlugin();

  plugin.activate({
    store: store as unknown as ArtisStore,
    assetManager: assetManager as unknown as AssetManager,
    renderer: { player: { getCompositions: () => [] } } as unknown as Renderer,
    viewService: createMockViewService() as unknown as ViewService,
  });

  return plugin;
}

/**
 * Calculate independently and assert using:
 * - Use real getPixelBoxBySchemas to calculate unionBox, including actual display size with scale → previewSize.
 * - Use `getBasicScene(previewSize).camera` to calculate `xRatio` and `yRatio` for VP matrix.
 *
 * @param artisItems - Participates in the exported elements.
 */
function computeExpected (artisItems: ExportableArtisItem[]) {
  const schemas = artisItems.map(a => a.toSchema());
  const unionBox = new Box2();

  for (const box of getPixelBoxBySchemas(schemas).values()) {
    if (!box.isEmpty()) {
      unionBox.union(box);
    }
  }
  const previewSize: [number, number] = unionBox.isEmpty()
    ? [1080, 1920]
    : [Math.max(1, Math.ceil(Math.abs(unionBox.getSize().x))), Math.max(1, Math.ceil(Math.abs(unionBox.getSize().y)))];
  const camera = getBasicScene(previewSize).compositions[0].camera;
  const viewMatrix = new Matrix4().compose(
    new Vector3(...(camera.position ?? [0, 0, 8])),
    new Quaternion(),
    new Vector3(1, 1, 1),
  ).invert();
  const projectMatrix = new Matrix4().perspective(
    camera.fov * DEG2RAD,
    previewSize[0] / previewSize[1],
    camera.near,
    camera.far,
    true,
  );
  const vpMatrix = new Matrix4().multiplyMatrices(projectMatrix, viewMatrix);
  const inverseVPMatrix = vpMatrix.clone().invert();
  const z = vpMatrix.projectPoint(new Vector3()).z;
  const start = new Vector3(0, 0, z).applyProjectionMatrix(inverseVPMatrix);
  const end = new Vector3(2, 2, z).applyProjectionMatrix(inverseVPMatrix);

  return {
    unionBox,
    previewSize,
    xRatio: Math.abs(end.x - start.x) / previewSize[0],
    yRatio: Math.abs(end.y - start.y) / previewSize[1],
  };
}

/**
 * Normalize negative zero to zero so numerically equivalent results do not create assertion noise.
 *
 * @param n - The unstandardized values.
 */
function norm (n: number): number {
  return n === 0 ? 0 : n;
}

describe('IOPlugin.exportScene', () => {
  it('播放导出不携带 Artis 的编辑标尺', () => {
    const store = new ArtisStore();
    const plugin = new IOPlugin();

    store.ruler = normalizeRulerData({ origin: { x: 10, y: 20 }, guides: { horizontal: [30], vertical: [40] } });
    plugin.activate({
      store,
      assetManager: createMockAssetManager() as unknown as AssetManager,
      renderer: { player: { getCompositions: () => [{ id: 'composition', name: 'test' }] } } as unknown as Renderer,
      viewService: createMockViewService() as unknown as ViewService,
    });
    const scene = plugin.exportScene();

    expect(scene.compositionId).toBe('composition');
    expect(scene).not.toHaveProperty('ruler');
    expect(scene).not.toHaveProperty('originScene');
    expect(store.ruler.guides.horizontal).toEqual([30]);
  });
});

describe('IOPlugin.createSceneByItemIds', () => {
  it('Shape 和 Pen 共用矢量导出，保持世界单位、用户缩放与可恢复的编辑属性', () => {
    const shape = new ShapeItem({
      id: 'shape', name: 'Rectangle', duration: 12, delay: 2, endBehavior: spec.EndBehavior.freeze,
      property: {
        position: [20, 30], width: 100, height: 60, scale: [2, 0.5], rotation: [0, 0, 30],
        shape: { type: 'rect', roundness: 8 }, fill: [255, 0, 0, 0.5], stroke: null,
      },
    });
    const pen = new PenItem({
      id: 'pen', name: 'Path',
      property: {
        position: [200, 30], width: 80, height: 40, scale: [1, 2], fill: null, strokeWidth: 3,
        path: {
          points: [{ x: 0, y: 0 }, { x: 80, y: 40 }],
          easingIns: [{ x: -10, y: 0 }], easingOuts: [{ x: 10, y: 0 }],
          shapes: [{ close: false, indexes: [{ point: 0, easingIn: 0, easingOut: 0 }, { point: 1, easingIn: 0, easingOut: 0 }] }],
        },
      },
    });
    const items = [shape, pen];
    const scene = createPlugin({ items }).createSceneByItemIds(items.map(item => item.id));
    const { xRatio } = computeExpected(items);
    const rectangle = scene.components.find(component => component.item.id === shape.id) as spec.RectangleData;
    const path = scene.components.find(component => component.item.id === pen.id) as spec.CustomShapeData;

    expect(rectangle.type).toBe(spec.ShapePrimitiveType.Rectangle);
    expect(rectangle.width).toBeCloseTo(100 * xRatio);
    expect(rectangle.height).toBeCloseTo(60 * xRatio);
    expect(rectangle.roundness).toBeCloseTo(8 / 30 * 100);
    expect(rectangle.fills).toEqual([{ type: spec.FillType.Solid, color: { r: 1, g: 0, b: 0, a: 0.5 } }]);
    expect(rectangle.strokes).toEqual([]);
    expect(path.type).toBe(spec.ShapePrimitiveType.Custom);
    expect(path.points[1].x).toBeCloseTo(80 * xRatio);
    expect(path.points[1].y).toBeCloseTo(40 * xRatio);
    expect(path.easingIns[0].x).toBeCloseTo(-10 * xRatio);
    expect(path.easingOuts[0].x).toBeCloseTo(10 * xRatio);
    expect(path.shapes).toEqual(pen.property.path.shapes);
    expect(path.fills).toEqual([]);
    expect(path.strokeWidth).toBeCloseTo(3 * xRatio);
    for (const artisItem of items) {
      const exported = scene.items.find(item => item.id === artisItem.id)!;
      const component = scene.components.find(data => data.item.id === artisItem.id)!;

      expect(exported.type).toBe(spec.ItemType.shape);
      expect(exported.components).toEqual([{ id: component.id }]);
      expect(exported.transform!.size).toEqual({ x: 1, y: 1 });
      expect(exported.transform!.scale).toEqual({ x: artisItem.property.scale[0], y: artisItem.property.scale[1], z: 1 });
      expect(exported.transform!.eulerHint.z).toBe(-artisItem.property.rotation[2]);
      expect(exported.duration).toBe(artisItem.duration);
      expect(exported.delay).toBe(artisItem.delay);
      expect(readArtisItemSchema(exported)).toEqual(artisItem.toSchema(true));
    }
    expect(validateSceneDataPaths(scene)).toEqual([]);
  });

  it('sprite 的 position/size 由 VP 矩阵换算（不读 playerItem）', () => {
    const sprite = createMockArtisItem('s1', ArtisItemType.SPRITE, {
      position: [100, 200], rotation: [0, 0, 0], scale: [1, 1], width: 50, height: 50, image: undefined,
    });
    const plugin = createPlugin({ items: [sprite] });
    const scene = plugin.createSceneByItemIds(['s1']);
    const item = scene.items[0] as ItemTransformJsonStub;

    const { xRatio, yRatio } = computeExpected([sprite]);

    const { position } = item.transform;

    expect(norm(position.x)).toBe(0);
    expect(norm(position.y)).toBe(0);
    expect(position.z).toBe(0);
    expect(Math.abs(item.transform.size!.x - 50 * xRatio)).toBeLessThan(1e-6);
    expect(Math.abs(item.transform.size!.y - 50 * yRatio)).toBeLessThan(1e-6);
  });

  it('多元素 position 相对 unionBox 中心（Y 翻转）', () => {
    const s1 = createMockArtisItem('s1', ArtisItemType.SPRITE, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100, image: undefined,
    });
    const s2 = createMockArtisItem('s2', ArtisItemType.SPRITE, {
      position: [300, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100, image: undefined,
    });
    const plugin = createPlugin({ items: [s1, s2] });
    const scene = plugin.createSceneByItemIds(['s1', 's2']);
    const item1 = scene.items.find(i => i.id === 's1')! as ItemTransformJsonStub;
    const item2 = scene.items.find(i => i.id === 's2')! as ItemTransformJsonStub;

    const { xRatio, unionBox } = computeExpected([s1, s2]);
    const s1Box = Array.from(getPixelBoxBySchemas([s1.toSchema()]).values())[0];
    const s2Box = Array.from(getPixelBoxBySchemas([s2.toSchema()]).values())[0];
    const unionCenter = unionBox.getCenter();

    expect(item1.transform.position.x).toBeCloseTo(norm((s1Box.getCenter().x - unionCenter.x) * xRatio), 6);
    expect(item2.transform.position.x).toBeCloseTo(norm((s2Box.getCenter().x - unionCenter.x) * xRatio), 6);
  });

  it('相机为 getBasicScene 基础相机（fov:60 / position:[0,0,8]）', () => {
    const sprite = createMockArtisItem('s1', ArtisItemType.SPRITE, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 50, height: 50, image: undefined,
    });
    const plugin = createPlugin({ items: [sprite] });
    const scene = plugin.createSceneByItemIds(['s1']);
    const camera = scene.compositions[0].camera as spec.CameraOptions & { aspect?: number };

    expect(camera.fov).toBe(60);
    expect(camera.position).toEqual([0, 0, 8]);
    expect(camera.aspect).toBe(1);
  });

  it('TEXT scale 按当前协议换算世界尺寸，不写 size', () => {
    const text = createMockArtisItem('t1', ArtisItemType.TEXT, {
      position: [0, 0], rotation: [0, 0, 0], scale: [2, 3], width: 100, height: 20,
      text: 'x', fontSize: 20, fontFamily: 'sans', lineHeight: 30, color: [0, 0, 0, 1],
    });
    const plugin = createPlugin({ items: [text] });
    const scene = plugin.createSceneByItemIds(['t1']);
    const item = scene.items[0] as ItemTransformJsonStub;
    const { xRatio } = computeExpected([text]);

    expect(item.transform.scale.x * 0.0123 * 100).toBeCloseTo(100 * xRatio, 6);
    expect(item.transform.scale.y).toBe(item.transform.scale.x);
    expect(item.transform.scale.z).toBe(item.transform.scale.x);
    expect(item.transform.size).toBeUndefined();
  });

  it('TEXT 序列化完整排版属性与字体资源', () => {
    const text = createMockArtisItem('t1', ArtisItemType.TEXT, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 240, height: 80,
      text: 'Artis text',
      fontSize: 32,
      fontFamily: 'Artis Font',
      fontUrl: 'https://example.com/artis-font.woff2',
      color: [128, 64, 32, 0.5],
      fontWeight: 'bold',
      fontStyle: 'italic',
      textAlign: 2,
      lineHeight: 48,
      letterSpacing: 3,
      outlineEnabled: true,
      outlineColor: [255, 128, 0, 0.75],
      outlineWidth: 2,
    });
    const plugin = createPlugin({ items: [text] });
    const scene = plugin.createSceneByItemIds(['t1']);
    const component = scene.components.find(c => c.dataType === spec.DataType.TextComponent) as ComponentJsonStub;

    expect(component.options).toEqual({
      text: 'Artis text',
      fontSize: 32,
      fontFamily: 'Artis Font',
      textColor: [128 / 255, 64 / 255, 32 / 255, 0.5],
      fontWeight: 'bold',
      fontStyle: 'italic',
      textAlign: 2,
      letterSpace: 3,
      textWidth: 240,
      textHeight: 80,
      lineHeight: 48,
      textBaseline: 0,
      textOverflow: 0,
      outline: {
        outlineColor: [1, 128 / 255, 0, 0.75],
        outlineWidth: 2,
      },
    });
    expect(scene.fonts).toEqual([{
      fontFamily: 'Artis Font',
      fontURL: 'https://example.com/artis-font.woff2',
    }]);
  });

  it('TEXT 关闭描边时不输出 outline，且相同字体族只注册一次', () => {
    const baseProperty = {
      rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 40,
      text: 'x', fontSize: 20, fontFamily: 'Shared Font', fontUrl: 'shared.woff2',
      lineHeight: 24, color: [0, 0, 0, 1], outlineEnabled: false,
    };
    const first = createMockArtisItem('t1', ArtisItemType.TEXT, { ...baseProperty, position: [0, 0] });
    const second = createMockArtisItem('t2', ArtisItemType.TEXT, { ...baseProperty, position: [120, 0] });
    const plugin = createPlugin({ items: [first, second] });
    const scene = plugin.createSceneByItemIds(['t1', 't2']);
    const textComponents = scene.components.filter(c => c.dataType === spec.DataType.TextComponent) as ComponentJsonStub[];

    expect(textComponents).toHaveLength(2);
    expect(textComponents.every(component => component.options!.outline === undefined)).toBe(true);
    expect(scene.fonts).toEqual([{ fontFamily: 'Shared Font', fontURL: 'shared.woff2' }]);
  });

  it('TEXT 高度缺省取 lineHeight 不退化', () => {
    const text = createMockArtisItem('t1', ArtisItemType.TEXT, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: undefined,
      text: 'x', fontSize: 20, fontFamily: 'sans', lineHeight: 40, color: [0, 0, 0, 1],
    });
    const plugin = createPlugin({ items: [text] });
    const scene = plugin.createSceneByItemIds(['t1']);
    const item = scene.items[0] as ItemTransformJsonStub;
    const { xRatio } = computeExpected([text]);

    expect(item).toBeDefined();
    expect(norm(item.transform.position.x)).toBe(0);
    expect(norm(item.transform.position.y)).toBe(0);
    expect(item.transform.position.z).toBe(0);
    expect(item.transform.scale.x * 0.0123 * 100).toBeCloseTo(100 * xRatio, 6);
    expect(item.transform.scale.y).toBe(item.transform.scale.x);
    expect(item.transform.scale.z).toBe(item.transform.scale.x);
  });

  it('SPRITE 与 CARD 快照按 URL 复用图片和 mipmap 纹理', () => {
    const sharedImageUrl = 'https://example.com/shared.png';
    const sprite = createMockArtisItem('s1', ArtisItemType.SPRITE, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 80, image: sharedImageUrl,
    });
    const card = createMockArtisItem('c1', ArtisItemType.CARD, {
      position: [120, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 80,
    });
    const plugin = createPlugin({ items: [sprite, card] });
    const scene = plugin.createSceneByItemIds(['s1', 'c1'], {
      itemSnapshotUrls: new Map([['c1', sharedImageUrl]]),
    });

    expect(scene.images).toHaveLength(1);
    expect(scene.images[0].url).toBe(sharedImageUrl);
    expect(scene.textures).toHaveLength(1);
    expect(scene.textures![0]).toMatchObject({
      source: { id: scene.images[0].id },
      flipY: true,
      magFilter: 0x2601,
      minFilter: 0x2703,
      generateMipmap: true,
    });

    const spriteComponents = scene.components.filter(component => component.dataType === spec.DataType.SpriteComponent) as ComponentJsonStub[];

    expect(spriteComponents).toHaveLength(2);
    for (const component of spriteComponents) {
      const sprite = scene.miscs.find(data => data.id === (component as { sprite?: spec.DataPath }).sprite?.id);

      expect(sprite).toMatchObject({ texture: { id: scene.textures![0].id } });
    }
  });

  it('CARD 缺少栅格化快照时仍生成带版本化语义的可加载占位元素', () => {
    const card = createMockArtisItem('c1', ArtisItemType.CARD, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 80,
    });
    const plugin = createPlugin({ items: [card] });
    const scene = plugin.createSceneByItemIds(['c1']);

    expect(scene.items).toHaveLength(1);
    expect(readArtisItemSchema(scene.items[0])?.type).toBe(ArtisItemType.CARD);
    expect(scene.images).toHaveLength(0);
    expect(scene.textures).toHaveLength(0);
  });

  it('GROUP/GENERATOR/EFFECTS/FRAME 均写入可由 Player 保留的类型 metadata', () => {
    const items = [
      createMockArtisItem('g1', ArtisItemType.GROUP, {
        position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 0, height: 0, children: [],
      }),
      createMockArtisItem('gen1', ArtisItemType.GENERATOR, {
        position: [10, 0], rotation: [0, 0, 0], scale: [1, 1], width: 40, height: 40, generatorType: 'video',
      }),
      createMockArtisItem('fx1', ArtisItemType.EFFECTS, {
        position: [60, 0], rotation: [0, 0, 0], scale: [1, 1], width: 40, height: 40, effects: 'fx.json',
      }),
      createMockArtisItem('f1', ArtisItemType.FRAME, {
        position: [110, 0], rotation: [0, 0, 0], scale: [1, 1], width: 40, height: 40, children: [],
      }),
    ];
    const scene = createPlugin({ items }).createSceneByItemIds(items.map(item => item.id));

    expect(scene.items.map(item => item.id)).toEqual(['g1', 'gen1', 'fx1', 'f1']);
    expect(scene.items.map(item => readArtisItemSchema(item)?.type)).toEqual([
      ArtisItemType.GROUP,
      ArtisItemType.GENERATOR,
      ArtisItemType.EFFECTS,
      ArtisItemType.FRAME,
    ]);
    expect(validateSceneDataPaths(scene)).toEqual([]);
  });

  it('Effects/Frame 携带子场景时输出 composition 投影并保持资源引用闭合', () => {
    const effectsScene = getBasicScene([40, 40], 'effects-child');
    const effects = new EffectsItem({
      id: 'effects-embedded', name: 'effects',
      property: {
        position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 40, height: 40,
        effects: 'effects.json',
      },
    });

    effects.effectsScene = effectsScene;
    const frame = new FrameItem({
      id: 'frame-embedded', name: 'frame', children: [],
      property: {
        position: [60, 0], rotation: [0, 0, 0], scale: [1, 1], width: 40, height: 40,
        children: [],
      },
    });

    frame.subCompositionItemId = 'frame-child';

    const scene = createPlugin({ items: [effects, frame] })
      .createSceneByItemIds([effects.id, frame.id]);
    const effectsJSON = scene.items.find(item => item.id === effects.id)!;
    const frameJSON = scene.items.find(item => item.id === frame.id)!;

    expect(effectsJSON.type).toBe(spec.ItemType.composition);
    expect(frameJSON.type).toBe(spec.ItemType.composition);
    expect(effectsJSON).toMatchObject({ refId: effectsScene.compositionId });
    expect(frameJSON).toMatchObject({ refId: 'frame-child' });
    expect(scene.compositions.some(composition => composition.id === effectsScene.compositionId)).toBe(true);
    expect(scene.compositions.some(composition => composition.id === 'frame-child')).toBe(true);
    expect(validateSceneDataPaths(scene)).toEqual([]);
  });

  it('选中 Frame 或 Effects 时递归序列化其子元素', () => {
    const frame = new FrameItem({
      id: 'frame-with-child', name: 'frame', children: ['frame-child'],
      property: {
        position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 200, height: 120,
        children: ['frame-child'],
      },
    });
    const effects = new EffectsItem({
      id: 'effects-with-child', name: 'effects',
      property: {
        position: [300, 0], rotation: [0, 0, 0], scale: [1, 1], width: 200, height: 120,
        effects: 'effects.json', children: ['effects-child'],
      },
    });
    const frameChild = createMockArtisItem('frame-child', ArtisItemType.SPRITE, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 40, height: 40, image: undefined,
    });
    const effectsChild = createMockArtisItem('effects-child', ArtisItemType.TEXT, {
      position: [300, 0], rotation: [0, 0, 0], scale: [1, 1], width: 80, height: 30,
      lineHeight: 30, text: 'child', fontSize: 20, fontFamily: 'sans', color: [0, 0, 0, 1],
    });

    const scene = createPlugin({ items: [frame, frameChild, effects, effectsChild] })
      .createSceneByItemIds(['frame-with-child', 'effects-with-child']);

    expect(scene.items.map(item => item.id)).toEqual([
      'frame-with-child', 'frame-child', 'effects-with-child', 'effects-child',
    ]);
    expect(scene.items.find(item => item.id === 'frame-child')?.type).toBe(spec.ItemType.sprite);
    expect(scene.items.find(item => item.id === 'effects-child')?.type).toBe(spec.ItemType.text);
    expect(validateSceneDataPaths(scene)).toEqual([]);
  });

  it('导出画板时以画板尺寸作为裁切边界，不被溢出子元素撑大', () => {
    const frame = createMockArtisItem('frame-clip', ArtisItemType.FRAME, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 200, height: 120,
      children: ['frame-clip-child'],
    });
    const child = createMockArtisItem('frame-clip-child', ArtisItemType.SPRITE, {
      // The child element should be cropped from the canvas if it exceeds the drawing board boundary during export.
      position: [150, 0], rotation: [0, 0, 0], scale: [1, 1], width: 120, height: 40, image: undefined,
    });

    const plugin = createPlugin({ items: [frame, child] });
    const scene = plugin.createSceneByItemIds(frame.id);

    expect(scene.compositions[0].previewSize).toEqual([200, 120]);
  });

  it('VIDEO 按 URL 复用资源和非 mipmap 纹理，并保留播放属性', () => {
    const sharedVideoUrl = 'https://example.com/shared.mp4';
    const baseProperty = {
      rotation: [0, 0, 0], scale: [1, 1], width: 160, height: 90,
      video: sharedVideoUrl, muted: false, transparent: true, volume: 0.75, playbackRate: 1.5,
    };
    const first = createMockArtisItem('v1', ArtisItemType.VIDEO, { ...baseProperty, position: [0, 0] });
    const second = createMockArtisItem('v2', ArtisItemType.VIDEO, { ...baseProperty, position: [180, 0] });
    const plugin = createPlugin({ items: [first, second] });
    const scene = plugin.createSceneByItemIds(['v1', 'v2']);

    expect(scene.videos).toHaveLength(1);
    expect(scene.videos![0].url).toBe(sharedVideoUrl);
    expect(scene.textures).toHaveLength(1);
    expect(scene.textures![0]).toMatchObject({
      source: { id: scene.videos![0].id },
      flipY: true,
      magFilter: 0x2601,
      minFilter: 0x2601,
      generateMipmap: false,
    });

    const videoComponents = scene.components.filter(component => component.dataType === spec.DataType.VideoComponent) as ComponentJsonStub[];

    expect(videoComponents).toHaveLength(2);
    for (const component of videoComponents) {
      expect(component.renderer!.texture.id).toBe(scene.textures![0].id);
      expect(component.options).toMatchObject({
        muted: false,
        transparent: true,
        volume: 0.75,
        playbackRate: 1.5,
        video: { id: scene.videos![0].id },
      });
    }
  });

  it('VIDEO 缺省播放属性与 VideoItem 默认值一致', () => {
    const video = createMockArtisItem('v1', ArtisItemType.VIDEO, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 160, height: 90,
      video: 'https://example.com/defaults.mp4',
    });
    const plugin = createPlugin({ items: [video] });
    const scene = plugin.createSceneByItemIds(['v1']);
    const component = scene.components.find(item => item.dataType === spec.DataType.VideoComponent) as ComponentJsonStub;

    expect(component.options).toMatchObject({
      muted: true,
      transparent: false,
      volume: 0,
      playbackRate: 1,
    });
  });

  it('VIDEO 使用元素显式生命周期收敛导出场景时长', () => {
    const video = {
      ...createMockArtisItem('v1', ArtisItemType.VIDEO, {
        position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 160, height: 90,
        video: 'https://example.com/duration.mp4',
      }),
      duration: 7,
    };
    const plugin = createPlugin({ items: [video] });
    const scene = plugin.createSceneByItemIds(['v1']);

    expect(scene.compositions[0].duration).toBe(7);
  });

  it('sprite size 不预乘 scale（scale 独立通道，previewSize 含 scale）', () => {
    const sprite = createMockArtisItem('s1', ArtisItemType.SPRITE, {
      position: [0, 0], rotation: [0, 0, 0], scale: [2, 2], width: 100, height: 50, image: undefined,
    });
    const plugin = createPlugin({ items: [sprite] });
    const scene = plugin.createSceneByItemIds(['s1']);
    const item = scene.items[0] as ItemTransformJsonStub;

    const { xRatio, yRatio } = computeExpected([sprite]);

    expect(Math.abs(item.transform.size!.x - 100 * xRatio)).toBeLessThan(1e-6);
    expect(Math.abs(item.transform.size!.y - 50 * yRatio)).toBeLessThan(1e-6);
    expect(item.transform.scale).toEqual({ x: 2, y: 2, z: 1 });
  });

  it('previewSize：全 GROUP（空盒）兜底 [1080,1920]', () => {
    const group = createMockArtisItem('g1', ArtisItemType.GROUP, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], children: [],
    });
    const plugin = createPlugin({ items: [group] });
    const scene = plugin.createSceneByItemIds(['g1']);

    expect(scene.compositions[0].previewSize).toEqual([1080, 1920]);
  });

  it('previewSize：options.sceneSize 覆盖 unionBox', () => {
    const sprite = createMockArtisItem('s1', ArtisItemType.SPRITE, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 50, height: 50, image: undefined,
    });
    const plugin = createPlugin({ items: [sprite] });
    const scene = plugin.createSceneByItemIds(['s1'], { sceneSize: [200, 300] });

    expect(scene.compositions[0].previewSize).toEqual([200, 300]);
  });

  it('rotation Z 轴取负写入 eulerHint', () => {
    const sprite = createMockArtisItem('s1', ArtisItemType.SPRITE, {
      position: [0, 0], rotation: [0, 0, 45], scale: [1, 1], width: 50, height: 50, image: undefined,
    });
    const plugin = createPlugin({ items: [sprite] });
    const scene = plugin.createSceneByItemIds(['s1']);
    const item = scene.items[0] as ItemTransformJsonStub;

    expect(item.transform.eulerHint.z).toBe(-45);
  });

  /**
   * Track binding contract (for scene-io.addItemInfoToScene):
   * Each element is bound to an `ObjectBindingTrack` (miscs), with `sceneBindings.key` pointing to it and `value` pointing to `item.id`.
   * timelineAsset.tracks references ObjectBindingTrack.id rather than leaf tracks, ensuring bindings are cleaned up when items are deleted.
   */
  it('sceneBindings/timelineAsset 走 ObjectBindingTrack 契约', () => {
    const s1 = createMockArtisItem('s1', ArtisItemType.SPRITE, {
      position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 50, height: 50, image: undefined,
    });
    const s2 = createMockArtisItem('s2', ArtisItemType.SPRITE, {
      position: [100, 0], rotation: [0, 0, 0], scale: [1, 1], width: 50, height: 50, image: undefined,
    });
    const plugin = createPlugin({ items: [s1, s2] });
    const scene = plugin.createSceneByItemIds(['s1', 's2']);

    const cc = scene.components.find(c => c.dataType === spec.DataType.CompositionComponent) as unknown as CompositionComponentJsonStub;

    expect(cc).toBeDefined();

    expect(cc.sceneBindings).toHaveLength(2);
    const bindingByItem = new Map(cc.sceneBindings.map((b): [string, string] => [b.value.id, b.key.id]));

    expect(bindingByItem.get('s1')).toBeDefined();
    expect(bindingByItem.get('s2')).toBeDefined();
    cc.sceneBindings.forEach(b => expect(b.key.id).not.toBe(b.value.id));

    const miscsById = new Map(scene.miscs.map((m): [string, spec.EffectsObjectData] => [m.id, m]));
    const obTracks = scene.miscs.filter(m => m.dataType === spec.DataType.ObjectBindingTrack) as unknown as ObjectBindingTrackJsonStub[];

    expect(obTracks).toHaveLength(2);
    obTracks.forEach(ob => {
      expect(ob.children.length).toBe(2);
      ob.children.forEach((child: { id: string }) => {
        const track = miscsById.get(child.id);

        expect(track).toBeDefined();
      });
    });

    const timelineAsset = scene.miscs.find(m => m.dataType === spec.DataType.TimelineAsset) as unknown as TimelineAssetJsonStub;

    expect(timelineAsset).toBeDefined();
    const obIds = new Set(obTracks.map(o => o.id));

    timelineAsset.tracks.forEach(t => {
      expect(obIds.has(t.id)).toBe(true);
    });
    expect(timelineAsset.tracks).toHaveLength(2);

    cc.sceneBindings.forEach(b => {
      const ob = miscsById.get(b.key.id);

      expect(ob?.dataType).toBe('ObjectBindingTrack');
    });
  });
});
