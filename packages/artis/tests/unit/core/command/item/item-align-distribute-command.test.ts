/**
 * Unit tests for ItemAlignCommand and ItemDistributeCommand.
 *
 * Coverage:
 * 1. align 6 types: left / right / horizontal-center / top / bottom / vertical-center
 *    —— Verify target edge/centerline alignment against the combined selection bounds while leaving the orthogonal axis unchanged.
 * 2. There are 2 types of distribution: horizontal-spacing / vertical-spacing —— fixed at the start and end, and centered at the middle.
 * 3. undo / redo: batch revert / redo
 * 4. Boundary: make no changes when alignment has < 2 items or distribution has < 3 items.
 */
import { it, expect, describe } from 'vitest';
import { Box2, Vector2 } from '../../../../../src/shared/gizmo';
import { ItemAlignCommand, ItemDistributeCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import { AlignType, DistributeType } from '../../../../../src/core/predict';

type MockItem = { position: [number, number]; width: number; height: number }

/**
 * Build an ItemService stub implementing only methods needed for alignment/distribution:
 * The internal maintenance id → {position, width, height} memory table, where the position is the center point in pixels.
 * @param items Use element ID to index the layout data.
 */
function createMockItemService (items: Record<string, MockItem>): ItemService {
  const store = new Map<string, MockItem>(Object.entries(items));

  const service = {
    /**
     * Convert the element's center point to a pixel bounding box.
     * @param id Element ID.
     */
    getPixelBox (id: string): Box2 {
      const item = store.get(id);
      const box = new Box2();

      if (item) {
        box.setFromCenterAndSize(new Vector2(...item.position), new Vector2(item.width, item.height));
      }

      return box;
    },
    /**
     * Return a copy of the element carrying its current position.
     * @param id Element ID.
     */
    getArtisItem (id: string) {
      const item = store.get(id);

      if (!item) {
        return undefined;
      }

      return { property: { position: [...item.position] as [number, number] } };
    },
    /**
     * Write the command to calculate the position back into the memory table.
     * @param id Element ID.
     * @param transform Apply the position transformation.
     */
    updateItemTransform (id: string, transform: { position?: [number, number] }) {
      const item = store.get(id);

      if (item && transform.position) {
        item.position = [...transform.position] as [number, number];
      }
    },
  };

  return service as unknown as ItemService;
}

/**
 * Read the position of an element from the service proxy.
 * @param service ItemService replacement.
 * @param id Element ID.
 */
function getPosition (service: ItemService, id: string): [number, number] {
  return service.getArtisItem(id)!.property.position;
}

describe('ItemAlignCommand - 对齐', () => {
  /**
   * The layout consists of three 100x100 elements centered at (50,50), (200,300), and (400,150).
   * The bounding box encompasses the entire area with x:[0,450] and y:[0,350], with the center at (225,175).
   */
  function createService () {
    return createMockItemService({
      a: { position: [50, 50], width: 100, height: 100 },
      b: { position: [200, 300], width: 100, height: 100 },
      c: { position: [400, 150], width: 100, height: 100 },
    });
  }

  it('left：各元素左边贴整体包围盒左边，x = 0 + 50；y 不变', () => {
    const service = createService();

    new ItemAlignCommand({ alignType: AlignType.LEFT, itemIds: ['a', 'b', 'c'], itemService: service }).execute();

    expect(getPosition(service, 'a')).toEqual([50, 50]);
    expect(getPosition(service, 'b')).toEqual([50, 300]);
    expect(getPosition(service, 'c')).toEqual([50, 150]);
  });

  it('right：各元素右边贴整体包围盒右边，x = 450 - 50', () => {
    const service = createService();

    new ItemAlignCommand({ alignType: AlignType.RIGHT, itemIds: ['a', 'b', 'c'], itemService: service }).execute();

    expect(getPosition(service, 'a')).toEqual([400, 50]);
    expect(getPosition(service, 'b')).toEqual([400, 300]);
    expect(getPosition(service, 'c')).toEqual([400, 150]);
  });

  it('horizontal-center：各元素中心 x 对齐整体中心 225；y 不变', () => {
    const service = createService();

    new ItemAlignCommand({ alignType: AlignType.HORIZONTAL_CENTER, itemIds: ['a', 'b', 'c'], itemService: service }).execute();

    expect(getPosition(service, 'a')).toEqual([225, 50]);
    expect(getPosition(service, 'b')).toEqual([225, 300]);
    expect(getPosition(service, 'c')).toEqual([225, 150]);
  });

  it('top：各元素上边贴整体包围盒上边，y = 0 + 50；x 不变', () => {
    const service = createService();

    new ItemAlignCommand({ alignType: AlignType.TOP, itemIds: ['a', 'b', 'c'], itemService: service }).execute();

    expect(getPosition(service, 'a')).toEqual([50, 50]);
    expect(getPosition(service, 'b')).toEqual([200, 50]);
    expect(getPosition(service, 'c')).toEqual([400, 50]);
  });

  it('bottom：各元素下边贴整体包围盒下边，y = 350 - 50', () => {
    const service = createService();

    new ItemAlignCommand({ alignType: AlignType.BOTTOM, itemIds: ['a', 'b', 'c'], itemService: service }).execute();

    expect(getPosition(service, 'a')).toEqual([50, 300]);
    expect(getPosition(service, 'b')).toEqual([200, 300]);
    expect(getPosition(service, 'c')).toEqual([400, 300]);
  });

  it('vertical-center：各元素中心 y 对齐整体中心 175；x 不变', () => {
    const service = createService();

    new ItemAlignCommand({ alignType: AlignType.VERTICAL_CENTER, itemIds: ['a', 'b', 'c'], itemService: service }).execute();

    expect(getPosition(service, 'a')).toEqual([50, 175]);
    expect(getPosition(service, 'b')).toEqual([200, 175]);
    expect(getPosition(service, 'c')).toEqual([400, 175]);
  });

  it('undo / redo：还原后再重做', () => {
    const service = createService();
    const command = new ItemAlignCommand({ alignType: AlignType.LEFT, itemIds: ['a', 'b', 'c'], itemService: service });

    command.execute();
    expect(getPosition(service, 'b')).toEqual([50, 300]);

    command.undo();
    expect(getPosition(service, 'a')).toEqual([50, 50]);
    expect(getPosition(service, 'b')).toEqual([200, 300]);
    expect(getPosition(service, 'c')).toEqual([400, 150]);

    command.redo();
    expect(getPosition(service, 'b')).toEqual([50, 300]);
  });

  it('少于 2 个元素：不改动', () => {
    const service = createService();

    new ItemAlignCommand({ alignType: AlignType.LEFT, itemIds: ['b'], itemService: service }).execute();

    expect(getPosition(service, 'b')).toEqual([200, 300]);
  });
});

describe('ItemDistributeCommand - 分布', () => {
  it('horizontal-spacing：首尾固定，中间元素中心 x 等间距；y 不变', () => {
    // x: 0 / 50 / 300, sorted by tail 300, step 150 → x should be 150.
    const service = createMockItemService({
      a: { position: [0, 10], width: 20, height: 20 },
      b: { position: [50, 99], width: 20, height: 20 },
      c: { position: [300, 77], width: 20, height: 20 },
    });

    new ItemDistributeCommand({ distributeType: DistributeType.HORIZONTAL_SPACING, itemIds: ['a', 'b', 'c'], itemService: service }).execute();

    expect(getPosition(service, 'a')).toEqual([0, 10]);
    expect(getPosition(service, 'b')).toEqual([150, 99]);
    expect(getPosition(service, 'c')).toEqual([300, 77]);
  });

  it('vertical-spacing：首尾固定，中间元素中心 y 等间距；x 不变', () => {
    // Center y: 0 / 40 / 200, step size 100 → The middle should be 100.
    const service = createMockItemService({
      a: { position: [10, 0], width: 20, height: 20 },
      b: { position: [88, 40], width: 20, height: 20 },
      c: { position: [55, 200], width: 20, height: 20 },
    });

    new ItemDistributeCommand({ distributeType: DistributeType.VERTICAL_SPACING, itemIds: ['a', 'b', 'c'], itemService: service }).execute();

    expect(getPosition(service, 'a')).toEqual([10, 0]);
    expect(getPosition(service, 'b')).toEqual([88, 100]);
    expect(getPosition(service, 'c')).toEqual([55, 200]);
  });

  it('乱序输入按中心排序后分布，结果与顺序无关', () => {
    const service = createMockItemService({
      a: { position: [300, 0], width: 20, height: 20 },
      b: { position: [0, 0], width: 20, height: 20 },
      c: { position: [50, 0], width: 20, height: 20 },
    });

    new ItemDistributeCommand({ distributeType: DistributeType.HORIZONTAL_SPACING, itemIds: ['a', 'b', 'c'], itemService: service }).execute();

    expect(getPosition(service, 'b')).toEqual([0, 0]);
    expect(getPosition(service, 'c')).toEqual([150, 0]);
    expect(getPosition(service, 'a')).toEqual([300, 0]);
  });

  it('undo / redo：还原后再重做', () => {
    const service = createMockItemService({
      a: { position: [0, 0], width: 20, height: 20 },
      b: { position: [50, 0], width: 20, height: 20 },
      c: { position: [300, 0], width: 20, height: 20 },
    });
    const command = new ItemDistributeCommand({ distributeType: DistributeType.HORIZONTAL_SPACING, itemIds: ['a', 'b', 'c'], itemService: service });

    command.execute();
    expect(getPosition(service, 'b')).toEqual([150, 0]);

    command.undo();
    expect(getPosition(service, 'b')).toEqual([50, 0]);

    command.redo();
    expect(getPosition(service, 'b')).toEqual([150, 0]);
  });

  it('少于 3 个元素：不改动', () => {
    const service = createMockItemService({
      a: { position: [0, 0], width: 20, height: 20 },
      b: { position: [50, 0], width: 20, height: 20 },
    });

    new ItemDistributeCommand({ distributeType: DistributeType.HORIZONTAL_SPACING, itemIds: ['a', 'b'], itemService: service }).execute();

    expect(getPosition(service, 'b')).toEqual([50, 0]);
  });
});
