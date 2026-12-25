/**
 * FrameMoveOutCommand Unit Test
 */
import { it, vi, expect, describe } from 'vitest';
import { FrameMoveOutCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';
import type { FrameItem } from '../../../../../src/core/item';

/**
 * Construct a Store fixture with the specified element, preserving the `parentId`.
 * @param items List of direct children of the Frame element.
 */
function createMockStore (items: { id: string; property: Record<string, unknown>; parentId?: string }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an ItemService spy recording moves out/back into containers and position restoration. */
function createMockItemService () {
  return {
    moveItemsOutOfFrame: vi.fn(),
    moveItemsToFrame: vi.fn(),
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

/** Create a fixed fixture containing Frame children and parentId snapshots. */
function createMockItems () {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: 'frame-1' },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [100, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: 'frame-1' },
    {
      id: 'frame-1',
      type: ArtisItemType.FRAME,
      property: {
        position: [0, 0], width: 300, height: 200, scale: [1, 1], rotation: [0, 0, 0],
        children: ['a', 'b'],
        layoutInfos: {
          a: { row: 0, column: 0, position: [10, 20] },
          b: { row: 1, column: 0, position: [30, 40] },
        },
      },
    },
  ];
}

describe('FrameMoveOutCommand', () => {
  it('execute: 应将元素从 Frame 移出', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveOutCommand({
      itemIds: ['a', 'b'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.moveItemsOutOfFrame).toHaveBeenCalledWith(['a', 'b']);
  });

  it('undo: 应将元素移回原 Frame 并恢复位置', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveOutCommand({
      itemIds: ['a', 'b'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute()
    ;(items[2].property as unknown as FrameItem['property']).children = []
    ;(items[2].property as unknown as FrameItem['property']).layoutInfos = {};
    command.undo();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['a', 'b'], 'frame-1');
    // Restore position
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [0, 0] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('b', { position: [100, 0] });
    expect((items[2].property as unknown as FrameItem['property']).layoutInfos).toEqual({
      a: { row: 0, column: 0, position: [10, 20] },
      b: { row: 1, column: 0, position: [30, 40] },
    });
  });

  it('redo: 应重新移出 Frame', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveOutCommand({
      itemIds: ['a', 'b'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.moveItemsOutOfFrame.mockClear();
    command.redo();

    expect(itemService.moveItemsOutOfFrame).toHaveBeenCalledWith(['a', 'b']);
  });

  it('不传 frameId 时应从元素 parentId 推断', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveOutCommand({
      itemIds: ['a', 'b'],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.moveItemsOutOfFrame).toHaveBeenCalledWith(['a', 'b']);
  });

  it('空 itemIds 时不应报错', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveOutCommand({
      itemIds: [],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    expect(() => command.execute()).not.toThrow();
    expect(itemService.moveItemsOutOfFrame).toHaveBeenCalledWith([]);
  });
});
