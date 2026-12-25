import { it, expect, describe } from 'vitest';
import { applyGeometry, readGeometryProperty, snapshotGeometryComponent } from '../../../../src/core/item/geometry-projection';
import { ShapeItem } from '../../../../src/core/item';
import { Vector2 } from '../../../../src/shared';
import type { ShapeComponent, VFXItem } from '../../../../src/shared';
import {
  CardItem,
  TextItem,
  RichTextItem,
  FrameItem,
  GroupItem,
  VideoItem,
  SpriteItem,
  EffectsItem,
  ArtisItemType,
  GeneratorItem,
} from '../../../../src/core/item';
import type { ArtisItem } from '../../../../src/core/item';
import { GeneratorType } from '../../../../src/core/types';
import {
  readArtisItemSchema,
  createArtisItemVFXData,
  writeArtisItemMetadata,
  ARTIS_ITEM_METADATA_KEY,
  createArtisItemFromSchema,
  ARTIS_ITEM_METADATA_VERSION,
  syncArtisItemToVFXItemData,
} from '../../../../src/core/scene-io';
import { spec, FrameLayoutMode } from '../../../../src/shared';
import { getBasicScene } from '../../../../src/core/scene-io/protocol';

/** Construct an element with non-default properties for class-based validation schema. */
function createItems (): ArtisItem[] {
  const base = {
    name: 'M11 item',
    parentId: 'parent-1',
    duration: 12,
    delay: 0.5,
    endBehavior: spec.EndBehavior.restart,
    visible: false,
    isLocked: true,
    isCoreEditable: false,
    extension: { source: { kind: 'm11' }, domainReference: { id: 'not-a-ge-datapath' } },
  };

  return [
    new SpriteItem({
      ...base,
      id: 'sprite-1',
      property: {
        position: [1, 2], rotation: [3, 4, 5], scale: [1.2, 0.8], width: 120, height: 80,
        image: 'https://example.com/image.png', sizeMode: 'fixed', loadingTips: { type: 'text', text: 'sprite loading' },
      },
    }),
    new TextItem({
      ...base,
      id: 'text-1',
      property: {
        position: [2, 3], rotation: [0, 0, 6], scale: [1, 1], width: 240, height: 90,
        text: 'Artis M11', fontSize: 32, fontFamily: 'Inter', lineHeight: 40,
        color: [128, 64, 32, 0.5], fontUrl: 'https://example.com/inter.woff2',
        letterSpacing: 2, outlineEnabled: true, outlineColor: [255, 0, 0, 1], outlineWidth: 1,
      },
    }),
    new VideoItem({
      ...base,
      id: 'video-1',
      property: {
        position: [3, 4], rotation: [0, 0, 7], scale: [1, 1], width: 320, height: 180,
        video: 'https://example.com/video.mp4', muted: false, transparent: true,
        playbackRate: 1.5, volume: 0.75, sizeMode: 'auto',
      },
    }),
    new GroupItem({
      ...base,
      id: 'group-1',
      children: ['sprite-1', 'text-1'],
      property: { position: [4, 5], rotation: [0, 0, 8], scale: [0.9, 1.1] },
    }),
    new GeneratorItem({
      ...base,
      id: 'generator-1',
      property: {
        position: [5, 6], rotation: [0, 0, 9], scale: [1, 1], width: 300, height: 200,
        generatorType: GeneratorType.VIDEO, loadingTips: { type: 'text', text: 'generating' },
      },
    }),
    new EffectsItem({
      ...base,
      id: 'effects-1',
      property: {
        position: [6, 7], rotation: [0, 0, 10], scale: [1, 1], width: 400, height: 300,
        effects: 'https://example.com/effects.json', autoFit: true, backgroundColor: [1, 1, 1, 0], children: ['sprite-1'],
      },
    }),
    new FrameItem({
      ...base,
      id: 'frame-1',
      children: ['sprite-1'],
      property: {
        position: [7, 8], rotation: [0, 0, 11], scale: [1, 1], width: 500, height: 400,
        layoutMode: FrameLayoutMode.FREE, children: ['sprite-1'],
      },
    }),
    new CardItem({
      ...base,
      id: 'card-1',
      property: {
        position: [8, 9], rotation: [0, 0, 12], scale: [1, 1], width: 280, height: 160,
        cardType: 'profile', autoHeight: true,
        html: { content: { kind: 'inline', html: '<strong>M11</strong>' } },
      },
    }),
  ];
}

describe('Scene IO - Artis Item 版本化往返', () => {
  it('八类 Item 经 Store schema -> JSON metadata -> Store 后保持可逆', () => {
    for (const item of createItems()) {
      const jsonItem = { id: item.id, content: undefined } as unknown as spec.VFXItemData;

      expect(writeArtisItemMetadata(item, jsonItem)).toBe(true);
      // The GE runtime retains the original VFXItemData to simulate the read boundary after the Player's projection.
      const schema = readArtisItemSchema({ definition: jsonItem });
      const restored = schema && createArtisItemFromSchema(schema, {
        id: item.id,
        vfxItemId: item.vfxItemId,
      });

      expect(restored?.type).toBe(item.type);
      expect(restored?.toSchema(true)).toEqual(JSON.parse(JSON.stringify(item.toSchema(true))));
      const content = jsonItem.content;
      const metadata = content.options[ARTIS_ITEM_METADATA_KEY];

      expect(metadata.version).toBe(ARTIS_ITEM_METADATA_VERSION);
      expect(typeof metadata.schema).toBe('string');
      expect(JSON.parse(metadata.schema)).toMatchObject({ schemaVersion: 1, type: item.type });
    }
  });

  it('重复写入同一 schema 应保持幂等', () => {
    const item = createItems()[0];
    const jsonItem = { id: item.id } as unknown as spec.VFXItemData;

    expect(writeArtisItemMetadata(item, jsonItem)).toBe(true);
    expect(writeArtisItemMetadata(item, jsonItem)).toBe(false);
  });

  it('旧元素缺少 components 时仍能回写属性和 metadata', () => {
    const item = new GroupItem({ id: 'legacy-group', name: 'old', children: [] });
    const jsonItem = createArtisItemVFXData(item)!;
    const scene = getBasicScene();

    delete (jsonItem as Partial<spec.VFXItemData>).components;
    item.name = 'updated';

    expect(syncArtisItemToVFXItemData(item, jsonItem, scene)).toBe(true);
    expect(jsonItem.name).toBe('updated');
    expect(readArtisItemSchema(jsonItem)?.name).toBe('updated');
  });

  it('场景缺少组件池时跳过未解析引用，继续回写 metadata', () => {
    const item = new TextItem({ id: 'legacy-text', name: 'old', property: { text: 'hello' } });
    const jsonItem = createArtisItemVFXData(item)!;
    const scene = getBasicScene();

    jsonItem.components = [{ id: 'missing-component' }];
    delete (scene as Partial<spec.JSONScene>).components;
    item.name = 'updated';

    expect(syncArtisItemToVFXItemData(item, jsonItem, scene)).toBe(true);
    expect(jsonItem.components).toEqual([{ id: 'missing-component' }]);
    expect(readArtisItemSchema(jsonItem)?.name).toBe('updated');
  });

  it('富文本更换字体时同步组件与字体资源池', () => {
    const item = new RichTextItem({
      id: 'rich-text-font', name: 'Rich text',
      property: { text: '<b>Text</b>', fontFamily: 'Inter', fontUrl: '/inter.woff2' },
    });
    const previous = item.toSchema();
    const jsonItem = createArtisItemVFXData(item)!;
    const scene = getBasicScene();

    scene.fonts = [{ fontFamily: 'Inter', fontURL: '/inter.woff2' }];
    item.property.fontFamily = 'Custom';
    item.property.fontUrl = '/custom.woff2';

    expect(syncArtisItemToVFXItemData(item, jsonItem, scene, undefined, previous)).toBe(true);
    expect(jsonItem.components[0]).toMatchObject({ options: { fontFamily: 'Custom' } });
    expect(scene.fonts).toContainEqual({ fontFamily: 'Custom', fontURL: '/custom.woff2' });
  });

  it('无资源池的 Video 降级为可加载投影，不伪造悬空 video DataPath', () => {
    const video = createItems().find(item => item.type === ArtisItemType.VIDEO)!;
    const jsonItem = createArtisItemVFXData(video)!;

    expect(jsonItem.type).toBe(spec.ItemType.null);
    expect(jsonItem.components).toEqual([]);
    expect(readArtisItemSchema(jsonItem)?.type).toBe(ArtisItemType.VIDEO);
  });

  it('可从 Player 保留的 definition 中读取 metadata', () => {
    const item = createItems().find(candidate => candidate.type === ArtisItemType.GENERATOR)!;
    const definition = { id: item.id } as unknown as spec.VFXItemData;

    writeArtisItemMetadata(item, definition);

    expect(readArtisItemSchema({ definition })).toEqual(JSON.parse(JSON.stringify(item.toSchema(true))));
  });
});

describe('原生几何的未支持样式保真', () => {
  it('改名和尺寸回写保留原始非纯色 paint 与 renderer 配置', () => {
    const gradient = { type: spec.FillType.GradientLinear,
      gradientStops: [spec.ValueType.GRADIENT_COLOR, [[0, 1, 0, 0, 1], [1, 0, 0, 1, 1]]],
      startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } };
    const data = { id: 'shape-component', dataType: spec.DataType.ShapeComponent, item: { id: 'shape' },
      type: spec.ShapePrimitiveType.Polygon, radius: 50, pointCount: 4,
      fills: [gradient], strokes: [], strokeWidth: 0, renderer: { blending: spec.BlendingMode.ADD } };
    const component = { definition: data, getInstanceId: () => data.id, item: { getInstanceId: () => 'shape' },
      shape: { type: spec.ShapePrimitiveType.Polygon, radius: 50, pointCount: 4 },
      fills: [{ type: spec.FillType.GradientLinear }], strokes: [], strokeWidth: 0 } as unknown as ShapeComponent;
    const item = new ShapeItem({ id: 'shape', name: 'Original', property: { width: 100, height: 100, fill: null, shape: { type: 'polygon', pointCount: 4 } } });
    const previous = item.toSchema(true);

    item.name = 'Renamed';
    item.property.height = 200;
    const transform = { position: { x: 0, y: 0, z: 0 }, eulerHint: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 }, size: { x: 1, y: 1 } };
    const jsonItem = { id: 'shape', name: 'Original', dataType: spec.DataType.VFXItemData,
      type: spec.ItemType.shape, components: [{ id: data.id }], transform } as spec.VFXItemData;
    const scene = { items: [jsonItem], components: [data], compositions: [], miscs: [] } as unknown as spec.JSONScene;

    syncArtisItemToVFXItemData(item, jsonItem, scene, {
      parentId: undefined, transform: { ...transform, scale: { x: 1, y: 2, z: 1 } }, geometry: snapshotGeometryComponent(component),
    }, previous);
    expect(jsonItem.name).toBe('Renamed');
    expect(jsonItem.transform?.scale.y).toBe(2);
    expect(data.fills).toEqual([gradient]);
    expect(data.renderer.blending).toBe(spec.BlendingMode.ADD);
    expect(snapshotGeometryComponent(component)).toMatchObject({ fills: [gradient], renderer: data.renderer });

    const beforePrimitive = item.toSchema(true);

    item.property.shape = { type: 'ellipse' };
    Object.assign(component, { shape: { type: spec.ShapePrimitiveType.Ellipse, xRadius: 50, yRadius: 100 } });
    syncArtisItemToVFXItemData(item, jsonItem, scene, {
      parentId: undefined, transform: { ...transform, scale: { x: 1, y: 1, z: 1 } }, geometry: snapshotGeometryComponent(component),
    }, beforePrimitive);
    expect(jsonItem.transform?.scale.y).toBe(1);
    expect(data.fills).toEqual([gradient]);
  });

  it('载入并调整原生矩形时保留圆角半径和 paint，显式改填充才替换 paint', () => {
    const fill = { type: spec.FillType.GradientLinear };
    const original = { renderer: { blending: spec.BlendingMode.ADD }, strokeCap: spec.LineCap.Round };
    const unit = 0.02;
    let projectedRoundness: number | undefined;
    const component = {
      shape: { type: spec.ShapePrimitiveType.Rectangle, width: 2, height: 1.2, roundness: 50 },
      fills: [fill], strokes: [], strokeWidth: 0,
      getBoundingBox: () => ({ getSize: () => new Vector2(2, 1.2) }),
      definition: original,
      fromData (this: ShapeComponent, data: spec.ShapeComponentData) {
        expect(data).toMatchObject(original);
        projectedRoundness = (data as spec.RectangleData).roundness;
        this.fills = []; this.strokes = [];
      },
    } as unknown as ShapeComponent;
    const playerItem = { getComponent: () => component, transform: { scaleBy () {}, setSize () {} } } as unknown as VFXItem;
    const { width, height, shape, style } = readGeometryProperty(component, unit);
    const item = new ShapeItem({ id: 'shape', name: 'Shape', property: { width, height, shape, ...style } });

    expect(item.property.shape).toEqual({ type: 'rect', roundness: 15 });
    item.property.height = 20;
    applyGeometry(item, playerItem, unit, false, ['height']);
    expect(projectedRoundness).toBe(100);
    expect(component.fills).toEqual([fill]);

    item.property.height = height;
    applyGeometry(item, playerItem, unit, false, ['height', 'fill']);
    expect(projectedRoundness).toBe(50);
    expect(component.fills).toEqual([]);
  });
});
