/**
 * TextMoveCommand unit tests
 */
import { it, vi, expect, describe } from 'vitest';
import { TextMoveCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';

/**
 * Build a Store fixture from specified items, implementing only command-query requirements.
 * @param items Expose the text elements to the command.
 */
function createMockStore (items: { id: string; property: Record<string, unknown> }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an `ItemService` spy for recording location updates. */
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

/** Create a single Text fixture with a fixed initial position. */
function createMockItems () {
  return [
    { id: 'text-1', type: ArtisItemType.TEXT, property: { position: [100, 200], width: 200, height: 50, scale: [1, 1], rotation: [0, 0, 0], text: 'Hello' } },
  ];
}

describe('TextMoveCommand', () => {
  it('execute: 应按 delta 移动文本元素', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextMoveCommand({
      itemId: 'text-1',
      deltaPosition: [50, -30],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { position: [150, 170] });
  });

  it('undo: 应恢复到原始位置', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextMoveCommand({
      itemId: 'text-1',
      deltaPosition: [50, -30],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { position: [100, 200] });
  });

  it('redo: 应重新应用移动', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextMoveCommand({
      itemId: 'text-1',
      deltaPosition: [50, -30],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.updateItemTransform.mockClear();
    command.redo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { position: [150, 170] });
  });

  it('merge: 同一元素连续移动应合并 delta', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TextMoveCommand({
      itemId: 'text-1',
      deltaPosition: [10, 20],
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TextMoveCommand({
      itemId: 'text-1',
      deltaPosition: [30, -10],
      itemService: asItemService(itemService),
      store,
    });

    const merged = command1.merge(command2);

    expect(merged).toBe(true);
    command1.execute();
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { position: [140, 210] });
  });

  it('merge: 不同元素不应合并', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TextMoveCommand({
      itemId: 'text-1',
      deltaPosition: [10, 20],
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TextMoveCommand({
      itemId: 'text-2',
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
    const command = new TextMoveCommand({
      itemId: 'not-exist',
      deltaPosition: [50, -30],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).not.toHaveBeenCalled();
  });

  it('传入 oldPosition 时应使用传入值', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextMoveCommand({
      itemId: 'text-1',
      deltaPosition: [50, -30],
      oldPosition: [0, 0],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { position: [50, -30] });
  });
});
