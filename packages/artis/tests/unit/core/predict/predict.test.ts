import { it, expect, describe } from 'vitest';
import { ArtisItemType } from '../../../../src/core/item';
import type { ItemSchema, FrameItemSchema } from '../../../../src/core/types';
import { Box2, Vector2, FrameLayoutMode, computeFrameAutoLayout } from '../../../../src/shared/gizmo';
import {
  boxSize,
  AlignType,
  boxCenter,
  unionBoxes,
  transformBox,
  DistributeType,
  schemaToBoxMap,
  localToWorldBox,
  worldToLocalBox,
  buildFrameLayoutInput,
  computeAlignedPositions,
  computeDistributedPositions,
} from '../../../../src/core/predict';

/**
 * Build Box2 from center and dimensions using the same box-model conventions as the prediction module.
 *
 * @param cx - X-coordinate of the center point.
 * @param cy - Center point y-coordinate.
 * @param w - Box width.
 * @param h - Box height.
 */
function box (cx: number, cy: number, w: number, h: number): Box2 {
  return new Box2().setFromCenterAndSize(new Vector2(cx, cy), new Vector2(w, h));
}

/**
 * Construct a Sprite schema with a specified pixel center and dimensions.
 *
 * @param id Element ID.
 * @param cx - X coordinate of the element's center.
 * @param cy - Center of the element's Y coordinate.
 * @param w - Element width.
 * @param h - Element height.
 */
function sprite (id: string, cx: number, cy: number, w: number, h: number): ItemSchema {
  return {
    id,
    type: 'sprite',
    name: id,
    property: { position: [cx, cy], rotation: 0, scale: [1, 1], width: w, height: h },
  } as ItemSchema;
}

describe('core/predict/base/box-ops', () => {
  it('unionBoxes 合并多个盒，空数组得空盒', () => {
    const union = unionBoxes([box(5, 5, 10, 10), box(20, 20, 10, 10)]);

    expect(union.isEmpty()).toBe(false);
    expect(union.min.x).toBeLessThanOrEqual(0);
    expect(union.max.x).toBeGreaterThanOrEqual(20);
    expect(unionBoxes([]).isEmpty()).toBe(true);
  });

  it('boxCenter / boxSize 返回 [x,y]；空盒为 [0,0]', () => {
    const b = box(10, 20, 40, 60);

    expect(boxCenter(b)[0]).toBeCloseTo(10);
    expect(boxCenter(b)[1]).toBeCloseTo(20);
    expect(boxSize(b)[0]).toBeCloseTo(40);
    expect(boxSize(b)[1]).toBeCloseTo(60);
    expect(boxCenter(new Box2())).toEqual([0, 0]);
  });

  it('transformBox 按新中心重算，尺寸不变，与 getPixelBoxBySchema 同口径', () => {
    const base = box(0, 0, 100, 50);
    const moved = transformBox(base, [100, 50]);
    const [cx, cy] = boxCenter(moved);

    expect(cx).toBeCloseTo(100);
    expect(cy).toBeCloseTo(50);
    expect(boxSize(moved)).toEqual([100, 50]);
  });
});

describe('core/predict/base/schema-box', () => {
  it('schemaToBoxMap 复用 schema-box 权威实现，GROUP 空节点按 children union 收敛', () => {
    const child = sprite('c1', 0, 0, 40, 40);
    const group: ItemSchema = {
      id: 'g1', type: ArtisItemType.GROUP, name: 'g1',
      property: { children: ['c1'] },
    };
    const map = schemaToBoxMap([child, group]);

    expect(map.has('c1')).toBe(true);
    expect(map.has('g1')).toBe(true);
    expect(map.get('g1')!.isEmpty()).toBe(false);
  });
});

describe('core/predict/base/parent-coord', () => {
  it('worldToLocalBox / localToWorldBox 互逆', () => {
    const parent = box(100, 100, 200, 200);
    const child = box(150, 80, 10, 10);
    const local = worldToLocalBox(child, parent);
    const back = localToWorldBox(local, parent);

    expect(back.min.x).toBeCloseTo(child.min.x);
    expect(back.min.y).toBeCloseTo(child.min.y);
  });
  it('父级空盒时原样返回（无父级信息）', () => {
    const child = box(0, 0, 10, 10);

    expect(worldToLocalBox(child, new Box2()).min.x).toBeCloseTo(-5);
  });
});

describe('core/predict/align-predict - 与命令同源', () => {
  it('left：各元素中心 x = unionBox.min.x + halfWidth；y 不变', () => {
    const boxes = [
      { id: 'a', box: box(50, 50, 100, 100) },
      { id: 'b', box: box(150, 50, 100, 100) },
    ];
    const positions = computeAlignedPositions(boxes, AlignType.LEFT);

    expect(positions.get('a')![0]).toBeCloseTo(50);
    expect(positions.get('b')![0]).toBeCloseTo(50);
  });

  it('horizontal-center：各元素中心 x = unionCenter.x', () => {
    const boxes = [
      { id: 'a', box: box(50, 50, 100, 100) },
      { id: 'b', box: box(250, 50, 100, 100) },
    ];
    const positions = computeAlignedPositions(boxes, AlignType.HORIZONTAL_CENTER);

    expect(positions.get('a')![0]).toBeCloseTo(150);
    expect(positions.get('b')![0]).toBeCloseTo(150);
  });

  it('元素少于 2 个返回空映射（与命令守卫一致）', () => {
    const single = [{ id: 'a', box: box(0, 0, 10, 10) }];

    expect(computeAlignedPositions(single, AlignType.LEFT).size).toBe(0);
  });
});

describe('core/predict/distribute-predict - 与命令同源', () => {
  it('horizontal-spacing：首尾固定，中间等间距', () => {
    const centers = [
      { id: 'a', center: [0, 0] as [number, number] },
      { id: 'b', center: [50, 10] as [number, number] },
      { id: 'c', center: [100, 20] as [number, number] },
    ];
    const positions = computeDistributedPositions(centers, DistributeType.HORIZONTAL_SPACING);

    expect(positions.get('a')![0]).toBeCloseTo(0);
    expect(positions.get('b')![0]).toBeCloseTo(50);
    expect(positions.get('c')![0]).toBeCloseTo(100);
    expect(positions.get('b')![1]).toBeCloseTo(10);
  });

  it('乱序输入按中心排序后结果与顺序无关', () => {
    const sorted = [
      { id: 'a', center: [0, 0] as [number, number] },
      { id: 'b', center: [50, 0] as [number, number] },
      { id: 'c', center: [100, 0] as [number, number] },
    ];
    const shuffled = [sorted[2], sorted[0], sorted[1]];

    expect(computeDistributedPositions(shuffled, DistributeType.HORIZONTAL_SPACING)).toEqual(
      computeDistributedPositions(sorted, DistributeType.HORIZONTAL_SPACING),
    );
  });
});

describe('core/predict/frame-layout-predict', () => {
  it('buildFrameLayoutInput 从子 schema + frame 组装布局输入', () => {
    const child = sprite('c1', 0, 0, 100, 100);
    const frame: ItemSchema = {
      id: 'f1', type: 'frame', name: 'f1',
      property: { position: [0, 0], width: 500, height: 500, children: ['c1'], layoutMode: FrameLayoutMode.FREE },
    } as FrameItemSchema;
    const { items, options } = buildFrameLayoutInput([child], frame);

    expect(items.length).toBe(1);
    expect(items[0].id).toBe('c1');
    expect(options?.gap).toBe(20);
  });

  it('computeFrameAutoLayout re-export 自 @galacean/effects-plugin-editor-gizmo 可离线调用', () => {
    const items = [{ id: 'c1', box: box(0, 0, 100, 100) }];
    const result = computeFrameAutoLayout(items);

    expect(result.items).toBeInstanceOf(Array);
  });
});
