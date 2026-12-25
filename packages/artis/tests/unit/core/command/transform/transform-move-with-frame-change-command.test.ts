/**
 * Test TransformMoveWithFrameChangeCommand
 */
import { it, vi, expect, describe } from 'vitest';
import { TransformMoveWithFrameChangeCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';
import type { FrameItem } from '../../../../../src/core/item';

/**
 * Construct a Store fixture with the specified element, preserving parent-child relationships.
 * @param items Frame with the list of elements participating in the movement.
 */
function createMockStore (items: { id: string; property: Record<string, unknown>; parentId?: string }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an `ItemService` spy that records `reparent` and `position` updates. */
function createMockItemService () {
  return {
    updateItemTransform: vi.fn(),
    moveItemsToFrame: vi.fn(),
    moveItemsOutOfFrame: vi.fn(),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

/** Create a fixed parent-child relationship between the root element and the target Frame. */
function createMockItems () {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: undefined },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [100, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: undefined },
    { id: 'frame-1', type: ArtisItemType.FRAME, property: { position: [0, 0], width: 300, height: 200, scale: [1, 1], rotation: [0, 0, 0], children: [] } },
  ];
}

describe('TransformMoveWithFrameChangeCommand', () => {
  it('execute: 应移动元素并变更 parentId + Frame.children', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newPositions = new Map([
      ['a', [50, 50] as [number, number]],
    ]);
    const newParentIds = new Map([
      ['a', 'frame-1'],
    ]);
    const newFrameChildren = new Map([
      ['frame-1', ['a']],
    ]);
    const command = new TransformMoveWithFrameChangeCommand({
      itemIds: ['a'],
      newPositions,
      newParentIds,
      newFrameChildren,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['a'], 'frame-1');
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [50, 50] });
    const frameItem = store.items.find(i => i.id === 'frame-1');

    expect((frameItem!.property as unknown as FrameItem['property']).children).toEqual(['a']);
  });

  it('undo: 应恢复元素位置、parentId 和 Frame.children', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newPositions = new Map([
      ['a', [50, 50] as [number, number]],
    ]);
    const newParentIds = new Map([
      ['a', 'frame-1'],
    ]);
    const newFrameChildren = new Map([
      ['frame-1', ['a']],
    ]);
    const command = new TransformMoveWithFrameChangeCommand({
      itemIds: ['a'],
      newPositions,
      newParentIds,
      newFrameChildren,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    // revert to restore position
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [0, 0] });
    const frameItem = store.items.find(i => i.id === 'frame-1');

    expect((frameItem!.property as unknown as FrameItem['property']).children).toEqual([]);
  });

  it('redo: 应重新应用变更', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newPositions = new Map([
      ['a', [50, 50] as [number, number]],
    ]);
    const newParentIds = new Map([
      ['a', 'frame-1'],
    ]);
    const newFrameChildren = new Map([
      ['frame-1', ['a']],
    ]);
    const command = new TransformMoveWithFrameChangeCommand({
      itemIds: ['a'],
      newPositions,
      newParentIds,
      newFrameChildren,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.moveItemsToFrame.mockClear();
    itemService.updateItemTransform.mockClear();
    command.redo();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['a'], 'frame-1');
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [50, 50] });
  });

  it('merge: 同一批元素连续变化应合并', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TransformMoveWithFrameChangeCommand({
      itemIds: ['a'],
      newPositions: new Map([['a', [10, 20] as [number, number]]]),
      newParentIds: new Map([['a', 'frame-1']]),
      newFrameChildren: new Map([['frame-1', ['a']]]),
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TransformMoveWithFrameChangeCommand({
      itemIds: ['a'],
      newPositions: new Map([['a', [30, 40] as [number, number]]]),
      newParentIds: new Map([['a', 'frame-1']]),
      newFrameChildren: new Map([['frame-1', ['a']]]),
      itemService: asItemService(itemService),
      store,
    });

    const merged = command1.merge(command2);

    expect(merged).toBe(true);
  });

  it('merge: 不同元素不应合并', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TransformMoveWithFrameChangeCommand({
      itemIds: ['a'],
      newPositions: new Map(),
      newParentIds: new Map(),
      newFrameChildren: new Map(),
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TransformMoveWithFrameChangeCommand({
      itemIds: ['b'],
      newPositions: new Map(),
      newParentIds: new Map(),
      newFrameChildren: new Map(),
      itemService: asItemService(itemService),
      store,
    });

    const merged = command1.merge(command2);

    expect(merged).toBe(false);
  });
});
