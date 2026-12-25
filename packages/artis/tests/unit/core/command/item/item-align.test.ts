/**
 * ItemAlignCommand unit tests
 *
 * Coverage:
 * 1. execute: Calculate and apply the alignment position based on alignType.
 * 2. undo: revert to the previous location
 * 3. redo: Reapply new positions in batches
 * 4. When the element count is less than 2, the execute function is a no-op.
 * 5. Six alignment types (left, right, top, bottom, horizontal-center, vertical-center)
 */
import { it, vi, expect, describe } from 'vitest';
import { ItemAlignCommand } from '../../../../../src/core/command';
import { AlignType } from '../../../../../src/core/predict';
import type { ItemService } from '../../../../../src/core/service';
import { Box2, Vector2 } from '../../../../../src/shared/gizmo';

/**
 * Create a replacement for the ItemService that maintains the position of an element and its pixel bounding box.
 * @param items Use the element ID index and bounding box data.
 */
function createMockItemService (items: Record<string, { position: [number, number]; box: Box2 }>) {
  const positions = Object.fromEntries(
    Object.entries(items).map(([id, v]) => [id, [...v.position] as [number, number]]),
  );

  return {
    getArtisItem: vi.fn((id: string) => ({
      property: { position: [...positions[id]] },
    })),
    getPixelBox: vi.fn((id: string) => items[id]?.box ?? new Box2()),
    updateItemTransform: vi.fn((id: string, transform: { position: [number, number] }) => {
      positions[id] = [...transform.position];
    }),
  };
}

/**
 * Construct a pixel bounding box using the left-top coordinates and size.
 * @param x Left boundary coordinates.
 * @param y Top boundary coordinates.
 * @param w width
 * @param h height.
 */
function makeBox (x: number, y: number, w: number, h: number): Box2 {
  return new Box2(new Vector2(x, y), new Vector2(x + w, y + h));
}

describe('ItemAlignCommand - 元素数量校验', () => {
  it('只有 1 个元素时 execute 为 no-op，不调用 updateItemTransform', () => {
    const mock = createMockItemService({
      'a': { position: [100, 100], box: makeBox(50, 50, 100, 100) },
    });
    const command = new ItemAlignCommand({
      alignType: AlignType.LEFT,
      itemIds: ['a'],
      itemService: mock as unknown as ItemService,
    });

    command.execute();
    expect(mock.updateItemTransform).not.toHaveBeenCalled();
  });

  it('空 itemIds 时 execute 为 no-op', () => {
    const mock = createMockItemService({});
    const command = new ItemAlignCommand({
      alignType: AlignType.LEFT,
      itemIds: [],
      itemService: mock as unknown as ItemService,
    });

    command.execute();
    expect(mock.updateItemTransform).not.toHaveBeenCalled();
  });
});

describe('ItemAlignCommand - left 对齐', () => {
  it('所有元素左边沿对齐到整体包围盒左边', () => {
    // Element a has dimensions [0, 0, 100, 100] and is centered at [50, 50].
    // Element b: box [200, 50, 100, 100], center=[250, 100]
    // The overall union box is [0, 0, 300, 150], with left=0.
    // right-aligned: a.x = 0 + 50 = 50 (center), b.x = 0 + 50 = 50
    const mock = createMockItemService({
      'a': { position: [50, 50], box: makeBox(0, 0, 100, 100) },
      'b': { position: [250, 100], box: makeBox(200, 50, 100, 100) },
    });
    const command = new ItemAlignCommand({
      alignType: AlignType.LEFT,
      itemIds: ['a', 'b'],
      itemService: mock as unknown as ItemService,
    });

    command.execute();

    const calls = (mock.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls;
    const posMap = Object.fromEntries(calls.map(([id, t]) => [id, t.position]));

    expect(posMap.a[0]).toBe(50);
    expect(posMap.b[0]).toBe(50);
    expect(posMap.a[1]).toBe(50);
    expect(posMap.b[1]).toBe(100);
  });
});

describe('ItemAlignCommand - right 对齐', () => {
  it('所有元素右边沿对齐到整体包围盒右边', () => {
    // Element a has dimensions [0, 0, 100, 100], with halfWidth set to 50.
    // Element b: box [200, 0, 100, 100], halfWidth=50
    // union.max.x = 300, right align: center.x = 300 - 50 = 250
    const mock = createMockItemService({
      'a': { position: [50, 50], box: makeBox(0, 0, 100, 100) },
      'b': { position: [250, 50], box: makeBox(200, 0, 100, 100) },
    });
    const command = new ItemAlignCommand({
      alignType: AlignType.RIGHT,
      itemIds: ['a', 'b'],
      itemService: mock as unknown as ItemService,
    });

    command.execute();

    const calls = (mock.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls;
    const posMap = Object.fromEntries(calls.map(([id, t]) => [id, t.position]));

    expect(posMap.a[0]).toBe(250);
    expect(posMap.b[0]).toBe(250);
  });
});

describe('ItemAlignCommand - top 对齐', () => {
  it('所有元素顶边对齐到整体包围盒顶边', () => {
    // Item a: box [0, 0, 100, 100], center.y=50.
    // Item b: box [0, 100, 100, 100], center.y=150.
    // union.min.y = 0; top align: center.y = 0 + 50 = 50
    const mock = createMockItemService({
      'a': { position: [50, 50], box: makeBox(0, 0, 100, 100) },
      'b': { position: [50, 150], box: makeBox(0, 100, 100, 100) },
    });
    const command = new ItemAlignCommand({
      alignType: AlignType.TOP,
      itemIds: ['a', 'b'],
      itemService: mock as unknown as ItemService,
    });

    command.execute();

    const calls = (mock.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls;
    const posMap = Object.fromEntries(calls.map(([id, t]) => [id, t.position]));

    expect(posMap.a[1]).toBe(50);
    expect(posMap.b[1]).toBe(50);
  });
});

describe('ItemAlignCommand - bottom 对齐', () => {
  it('所有元素底边对齐到整体包围盒底边', () => {
    const mock = createMockItemService({
      'a': { position: [50, 50], box: makeBox(0, 0, 100, 100) },
      'b': { position: [50, 150], box: makeBox(0, 100, 100, 100) },
    });
    const command = new ItemAlignCommand({
      alignType: AlignType.BOTTOM,
      itemIds: ['a', 'b'],
      itemService: mock as unknown as ItemService,
    });

    command.execute();

    const calls = (mock.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls;
    const posMap = Object.fromEntries(calls.map(([id, t]) => [id, t.position]));

    // Union bound union.max.y = 200; bottom alignment: center.y = 200 - 50 = 150.
    expect(posMap.a[1]).toBe(150);
    expect(posMap.b[1]).toBe(150);
  });
});

describe('ItemAlignCommand - horizontal-center 对齐', () => {
  it('所有元素 x 对齐到整体包围盒水平中线', () => {
    const mock = createMockItemService({
      'a': { position: [50, 50], box: makeBox(0, 0, 100, 100) },
      'b': { position: [350, 50], box: makeBox(300, 0, 100, 100) },
    });
    const command = new ItemAlignCommand({
      alignType: AlignType.HORIZONTAL_CENTER,
      itemIds: ['a', 'b'],
      itemService: mock as unknown as ItemService,
    });

    command.execute();

    const calls = (mock.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls;
    const posMap = Object.fromEntries(calls.map(([id, t]) => [id, t.position]));

    // The union boundary is [0,0,400,100], with center.x set to 200.
    expect(posMap.a[0]).toBe(200);
    expect(posMap.b[0]).toBe(200);
  });
});

describe('ItemAlignCommand - vertical-center 对齐', () => {
  it('所有元素 y 对齐到整体包围盒垂直中线', () => {
    const mock = createMockItemService({
      'a': { position: [50, 50], box: makeBox(0, 0, 100, 100) },
      'b': { position: [50, 350], box: makeBox(0, 300, 100, 100) },
    });
    const command = new ItemAlignCommand({
      alignType: AlignType.VERTICAL_CENTER,
      itemIds: ['a', 'b'],
      itemService: mock as unknown as ItemService,
    });

    command.execute();

    const calls = (mock.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls;
    const posMap = Object.fromEntries(calls.map(([id, t]) => [id, t.position]));

    // The union boundary is [0,0,100,400], with center.y set to 200.
    expect(posMap.a[1]).toBe(200);
    expect(posMap.b[1]).toBe(200);
  });
});

describe('ItemAlignCommand - undo / redo', () => {
  /**
   * Construct a command and a service replacement that aligns with the same double-element layout.
   * @param alignType The verification alignment mode.
   */
  function setupTwoItemCommand (alignType: AlignType) {
    const mock = createMockItemService({
      'a': { position: [50, 50], box: makeBox(0, 0, 100, 100) },
      'b': { position: [250, 100], box: makeBox(200, 50, 100, 100) },
    });
    const command = new ItemAlignCommand({
      alignType,
      itemIds: ['a', 'b'],
      itemService: mock as unknown as ItemService,
    });

    return { mock, command };
  }

  it('undo 应还原到 execute 前的旧位置', () => {
    const { mock, command } = setupTwoItemCommand(AlignType.LEFT);

    command.execute()

    ;(mock.updateItemTransform as ReturnType<typeof vi.fn>).mockClear();
    command.undo();

    const calls = (mock.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls;
    const posMap = Object.fromEntries(calls.map(([id, t]) => [id, t.position]));

    expect(posMap.a).toEqual([50, 50]);
    expect(posMap.b).toEqual([250, 100]);
  });

  it('redo 应重新应用对齐后的新位置', () => {
    const { mock, command } = setupTwoItemCommand(AlignType.LEFT);

    command.execute();

    const afterExecuteCalls = (mock.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls;
    const executedPos = Object.fromEntries(afterExecuteCalls.map(([id, t]) => [id, t.position]));

    command.undo()
    ;(mock.updateItemTransform as ReturnType<typeof vi.fn>).mockClear();
    command.redo();

    const calls = (mock.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls;
    const posMap = Object.fromEntries(calls.map(([id, t]) => [id, t.position]));

    expect(posMap.a).toEqual(executedPos.a);
    expect(posMap.b).toEqual(executedPos.b);
  });

  it('重复 execute 不重新计算位置（幂等）', () => {
    const { mock, command } = setupTwoItemCommand(AlignType.LEFT);

    command.execute();

    const firstCallCount = (mock.getPixelBox as ReturnType<typeof vi.fn>).mock.calls.length;

    command.execute();
    const secondCallCount = (mock.getPixelBox as ReturnType<typeof vi.fn>).mock.calls.length;

    expect(secondCallCount).toBe(firstCallCount);
  });
});
