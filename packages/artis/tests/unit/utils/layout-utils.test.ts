/**
 * Unit tests for layout-utils functions.
 *
 * Coverage:
 * 1. calculateDisplacement: Calculate the displacement vector between two points.
 * 2. calculateLayoutDisplacements: Batch calculation of displacements for autoLayout result.
 */
import { it, expect, describe } from 'vitest';
import {
  adjustOtherElementsLayoutInfo,
  autoLayout,
  calculateDisplacement,
  calculateLayoutDisplacements,
  GlobalLayoutMode,
  globalAutoLayout,
  updateItemLayoutInfo,
} from '../../../src/utils/layout-utils';
import { Box2, Vector2 } from '../../../src/shared';

describe('calculateDisplacement', () => {
  it('正方向位移', () => {
    expect(calculateDisplacement([0, 0], [100, 200])).toEqual([100, 200]);
  });

  it('负方向位移', () => {
    expect(calculateDisplacement([100, 200], [0, 0])).toEqual([-100, -200]);
  });

  it('相同坐标位移为 [0, 0]', () => {
    expect(calculateDisplacement([50, 50], [50, 50])).toEqual([0, 0]);
  });

  it('小数坐标位移', () => {
    const result = calculateDisplacement([1.5, 2.5], [3.0, 5.0]);

    expect(result[0]).toBeCloseTo(1.5);
    expect(result[1]).toBeCloseTo(2.5);
  });

  it('负坐标输入', () => {
    expect(calculateDisplacement([-100, -50], [100, 50])).toEqual([200, 100]);
  });
});

describe('calculateLayoutDisplacements', () => {
  it('应返回每个元素的 targetPosition 和 displacement', () => {
    const items = [
      { id: 'a', currentPosition: [0, 0] as [number, number] },
      { id: 'b', currentPosition: [100, 0] as [number, number] },
    ];
    const layoutResult = {
      items: [
        { id: 'a', position: [50, 0] as [number, number], row: 0, column: 0 },
        { id: 'b', position: [150, 0] as [number, number], row: 0, column: 1 },
      ],
      size: [200, 100] as [number, number],
    };

    const result = calculateLayoutDisplacements(items, layoutResult);

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('a');
    expect(result[0].targetPosition).toEqual([50, 0]);
    expect(result[0].displacement).toEqual([50, 0]);

    expect(result[1].id).toBe('b');
    expect(result[1].targetPosition).toEqual([150, 0]);
    expect(result[1].displacement).toEqual([50, 0]);
  });

  it('当 currentPosition 找不到时使用 [0, 0] 作为默认值', () => {
    const items: { id: string; currentPosition: [number, number] }[] = [];
    const layoutResult = {
      items: [{ id: 'missing', position: [200, 100] as [number, number], row: 0, column: 0 }],
      size: [200, 100] as [number, number],
    };

    const result = calculateLayoutDisplacements(items, layoutResult);

    expect(result[0].displacement).toEqual([200, 100]);
  });

  it('空 layoutResult 返回空数组', () => {
    const items = [{ id: 'a', currentPosition: [0, 0] as [number, number] }];
    const result = calculateLayoutDisplacements(items, { items: [], size: [0, 0] });

    expect(result).toHaveLength(0);
  });

  it('位移为负数（元素向左/上移动）', () => {
    const items = [{ id: 'a', currentPosition: [300, 200] as [number, number] }];
    const layoutResult = { items: [{ id: 'a', position: [100, 50] as [number, number], row: 0, column: 0 }], size: [100, 50] as [number, number] };

    const result = calculateLayoutDisplacements(items, layoutResult);

    expect(result[0].displacement).toEqual([-200, -150]);
  });
});

function layoutItem (id: string, width: number, height: number, row?: number, column?: number) {
  return {
    id,
    box: new Box2(new Vector2(0, 0), new Vector2(width, height)),
    ...(row === undefined ? {} : { row }),
    ...(column === undefined ? {} : { column }),
  };
}

describe('autoLayout', () => {
  it('空输入使用 padding 生成最小画布', () => {
    expect(autoLayout([], { padding: 12 })).toEqual({ items: [], size: [24, 24] });
  });

  it('无行列信息时按 shelf 排列并在 maxRowWidth 超限后换层', () => {
    const result = autoLayout([
      layoutItem('a', 40, 20),
      layoutItem('b', 40, 30),
      layoutItem('c', 40, 10),
    ], { padding: 10, gap: 5, config: { maxRowWidth: 90 } });

    expect(result.items.map(item => item.id)).toEqual(['a', 'b', 'c']);
    expect(result.items.map(item => item.position[1])).toEqual([20, 50, 75]);
    expect(result.size).toEqual([60, 90]);
  });

  it('存在行列信息时保留行并为冲突列顺延', () => {
    const result = autoLayout([
      layoutItem('explicit', 20, 10, 0, 0),
      layoutItem('conflict', 30, 10, 0, 0),
      layoutItem('implicit', 10, 10, 0),
      layoutItem('next-row', 15, 12, 1, 2),
    ], { padding: 5, gap: 2 });

    expect(result.items.map(item => [item.id, item.row, item.column])).toEqual([
      ['explicit', 0, 0],
      ['conflict', 0, 1],
      ['implicit', 0, 2],
      ['next-row', 1, 2],
    ]);
    expect(result.size[0]).toBeGreaterThan(0);
    expect(result.size[1]).toBeGreaterThan(0);
  });
});

describe('globalAutoLayout', () => {
  it('ordered 模式保留输入顺序并按目标宽度换行', () => {
    const elements = [layoutItem('a', 100, 20), layoutItem('b', 100, 30), layoutItem('c', 100, 10)];
    const result = globalAutoLayout(elements, { mode: GlobalLayoutMode.ORDERED, gap: 10, targetAspectRatio: 1 });

    expect(result.items.map(item => item.id)).toEqual(['a', 'b', 'c']);
    expect(result.items[0]?.position[1]).toBeLessThan(result.items[1]?.position[1] ?? 0);
    expect(result.items[1]?.position[1]).toBeLessThan(result.items[2]?.position[1] ?? 0);
    expect(result.boundingBox.max.x).toBeGreaterThan(0);
  });

  it('adaptive 模式为空时返回空包围盒，并为元素生成唯一位置', () => {
    expect(globalAutoLayout([])).toEqual({
      items: [],
      boundingBox: new Box2(new Vector2(0, 0), new Vector2(0, 0)),
    });

    const result = globalAutoLayout([
      layoutItem('tall', 20, 100),
      layoutItem('wide', 100, 20),
      layoutItem('square', 40, 40),
    ], { gap: 8 });

    expect(result.items.map(item => item.id)).toEqual(expect.arrayContaining(['tall', 'wide', 'square']));
    expect(new Set(result.items.map(item => item.position.join(','))).size).toBe(3);
    expect(result.boundingBox.max.x).toBeGreaterThan(0);
    expect(result.boundingBox.max.y).toBeGreaterThan(0);
  });

  it('自适应列布局在列宽被后续元素撑大时仍保持元素不重叠', () => {
    const elements = [
      layoutItem('video-wide', 1280, 720),
      layoutItem('video', 864, 480),
      layoutItem('video-2', 864, 480),
      layoutItem('video-3', 864, 480),
      layoutItem('image', 1024, 1366),
      layoutItem('image-2', 1024, 1366),
    ];
    const result = globalAutoLayout(elements, { mode: GlobalLayoutMode.ADAPTIVE, gap: 20 });
    const sizeById = new Map(elements.map(element => [element.id, element.box.getSize()]));

    for (let i = 0; i < result.items.length; i++) {
      const current = result.items[i];
      const currentSize = sizeById.get(current.id);

      expect(currentSize).toBeDefined();
      if (!currentSize) {
        continue;
      }
      for (let j = i + 1; j < result.items.length; j++) {
        const next = result.items[j];
        const nextSize = sizeById.get(next.id);

        expect(nextSize).toBeDefined();
        if (!nextSize) {
          continue;
        }
        const separatedHorizontally = Math.abs(current.position[0] - next.position[0]) >= (currentSize.x + nextSize.x) / 2;
        const separatedVertically = Math.abs(current.position[1] - next.position[1]) >= (currentSize.y + nextSize.y) / 2;

        expect(separatedHorizontally || separatedVertically).toBe(true);
      }
    }
  });
});

describe('layout metadata updates', () => {
  it('更新 layoutInfo 时保留其他字段并写入 row/column', () => {
    const parent = { property: { layoutInfos: { a: { row: 1, column: 2, locked: true } as never } } };

    updateItemLayoutInfo({ id: 'a' }, parent, { row: 4, column: 5 });

    expect(parent.property.layoutInfos).toEqual({ a: { row: 4, column: 5, locked: true } });
  });

  it('同行前后移动分别压缩与腾出列，原对象保持不变', () => {
    const source = {
      a: { row: 0, column: 0 },
      b: { row: 0, column: 1 },
      c: { row: 0, column: 2 },
      other: { row: 1, column: 0 },
    } as never;

    expect(adjustOtherElementsLayoutInfo(source, 'a', 0, 0, 0, 2)).toMatchObject({
      b: { row: 0, column: 0 },
      c: { row: 0, column: 1 },
    });
    expect(adjustOtherElementsLayoutInfo(source, 'c', 0, 2, 0, 0)).toMatchObject({
      a: { row: 0, column: 1 },
      b: { row: 0, column: 2 },
    });
    expect(source).toMatchObject({ a: { column: 0 }, c: { column: 2 } });
  });

  it('跨行移动时压缩原行并为目标行插入位置', () => {
    const source = {
      a: { row: 0, column: 0 },
      b: { row: 0, column: 1 },
      c: { row: 1, column: 0 },
      d: { row: 1, column: 1 },
    } as never;
    const result = adjustOtherElementsLayoutInfo(source, 'a', 0, 0, 1, 1);

    expect(result).toMatchObject({
      b: { row: 0, column: 0 },
      c: { row: 1, column: 0 },
      d: { row: 1, column: 2 },
    });
  });

  it('移动到原位时直接返回原布局对象', () => {
    const source = { a: { row: 1, column: 2 } } as never;

    expect(adjustOtherElementsLayoutInfo(source, 'a', 1, 2, 1, 2)).toBe(source);
  });
});
