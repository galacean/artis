/**
 * TransformMoveCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { TransformMoveCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';

/**
 * Build a Store fixture from specified items, implementing only command-query requirements.
 * @param items Expose the elements to the command.
 */
function createMockStore (items: { id: string; property: Record<string, unknown> }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an `ItemService` spy for recording location transformation updates. */
function createMockItemService () {
  return {
    updateItemTransform: vi.fn(),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

/** Create elements with different initial positions. */
function createMockItems () {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] } },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [100, 100], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] } },
  ];
}

describe('TransformMoveCommand', () => {
  it('execute: 应按 delta 移动所有目标元素', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TransformMoveCommand({
      itemIds: ['a', 'b'],
      deltaPosition: [50, -30],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).toHaveBeenCalledTimes(2);
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [50, -30] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('b', { position: [150, 70] });
  });

  it('undo: 应恢复到原始位置', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TransformMoveCommand({
      itemIds: ['a', 'b'],
      deltaPosition: [50, -30],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [0, 0] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('b', { position: [100, 100] });
  });

  it('redo: 应重新应用移动', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TransformMoveCommand({
      itemIds: ['a', 'b'],
      deltaPosition: [50, -30],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.updateItemTransform.mockClear();
    command.redo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [50, -30] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('b', { position: [150, 70] });
  });

  it('merge: 同一批元素连续移动应合并 delta', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TransformMoveCommand({
      itemIds: ['a', 'b'],
      deltaPosition: [10, 20],
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TransformMoveCommand({
      itemIds: ['a', 'b'],
      deltaPosition: [30, -10],
      itemService: asItemService(itemService),
      store,
    });

    const merged = command1.merge(command2);

    expect(merged).toBe(true);
    command1.execute();
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [40, 10] });
  });

  it('merge: 不同元素不应合并', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TransformMoveCommand({
      itemIds: ['a'],
      deltaPosition: [10, 20],
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TransformMoveCommand({
      itemIds: ['b'],
      deltaPosition: [30, -10],
      itemService: asItemService(itemService),
      store,
    });

    const merged = command1.merge(command2);

    expect(merged).toBe(false);
  });

  it('元素不存在时应跳过', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TransformMoveCommand({
      itemIds: ['not-exist'],
      deltaPosition: [50, -30],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).not.toHaveBeenCalled();
    expect(command.isHistorical).toBe(false);
  });

  it('应去重 itemIds，属性变化交由 transaction recorder 采集', () => {
    const store = createMockStore(createMockItems());
    const itemService = createMockItemService();
    const command = new TransformMoveCommand({
      itemIds: ['a', 'a', 'b'],
      deltaPosition: [1, 2],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).toHaveBeenCalledTimes(2);
    expect(command.itemIds).toEqual(['a', 'b']);
  });

  it('零位移不修改元素且不进入 History', () => {
    const store = createMockStore(createMockItems());
    const itemService = createMockItemService();
    const command = new TransformMoveCommand({
      itemIds: ['a'],
      deltaPosition: [0, 0],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).not.toHaveBeenCalled();
    expect(command.isHistorical).toBe(false);
  });

  it('拒绝非有限 deltaPosition', () => {
    const store = createMockStore(createMockItems());
    const itemService = createMockItemService();

    expect(() => new TransformMoveCommand({
      itemIds: ['a'],
      deltaPosition: [Number.NaN, 0],
      itemService: asItemService(itemService),
      store,
    })).toThrow('有限二维元组');
  });
});
