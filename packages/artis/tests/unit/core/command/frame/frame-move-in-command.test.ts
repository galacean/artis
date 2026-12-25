/**
 * FrameMoveInCommand Unit Test
 */
import { it, vi, expect, describe } from 'vitest';
import { FrameMoveInCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';
import type { FrameItem } from '../../../../../src/core/item';

/** Store fixture to find the minimum element attribute: cover Frame children/layoutInfos and base transform fields. */
type TestSceneProperty = {
  position?: number[];
  width?: number;
  height?: number;
  scale?: number[];
  rotation?: number[];
  children?: string[];
  layoutInfos?: Record<string, unknown>;
};

/** Minimal item stub in Store fixtures, allowing commands to locate/update by id/parentId/property. */
interface TestSceneItem {
  id: string;
  type: ArtisItemType;
  parentId?: string;
  property: TestSceneProperty;
}

/**
 * Construct a Store fixture with the specified element, preserving the `parentId`.
 * @param items Frame and the list of elements to be moved in.
 */
function createMockStore (items: TestSceneItem[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an ItemService spy recording moves into/out of containers and position restoration. */
function createMockItemService () {
  return {
    moveItemsToFrame: vi.fn(),
    moveItemsOutOfFrame: vi.fn(),
    restoreGroupChildren: vi.fn(),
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

/** Create a root element and an empty `Frame` group to form a fixed fixture. */
function createMockItems (): TestSceneItem[] {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: undefined },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [100, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: undefined },
    { id: 'frame-1', type: ArtisItemType.FRAME, property: { position: [0, 0], width: 300, height: 200, scale: [1, 1], rotation: [0, 0, 0], children: [], layoutInfos: {} } },
  ];
}

describe('FrameMoveInCommand', () => {
  it('execute: 应将元素移入 Frame', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveInCommand({
      itemIds: ['a', 'b'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['a', 'b'], 'frame-1');
  });

  it('undo: 应恢复元素 parentId 和位置', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveInCommand({
      itemIds: ['a', 'b'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    // During undo, first use moveItemsOutOfFrame to move items back to the root.
    expect(itemService.moveItemsOutOfFrame).toHaveBeenCalled();
    // Restore parentId.
    expect(store.items.find(i => i.id === 'a')!.parentId).toBeUndefined();
    expect(store.items.find(i => i.id === 'b')!.parentId).toBeUndefined();
    // Restore Frame children
    expect((store.items.find(i => i.id === 'frame-1')!.property as unknown as FrameItem['property']).children).toEqual([]);
  });

  it('redo: 应重新移入 Frame', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveInCommand({
      itemIds: ['a', 'b'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.moveItemsToFrame.mockClear();
    itemService.moveItemsOutOfFrame.mockClear();
    command.redo();

    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['a', 'b'], 'frame-1');
  });

  it('undo: 跨 Frame 移入后应通过 service 移回旧 Frame 并恢复双方布局快照', () => {
    const items = createMockItems();

    items[0].parentId = 'frame-old';
    items.push({
      id: 'frame-old',
      type: ArtisItemType.FRAME,
      property: {
        position: [0, 0], width: 300, height: 200, scale: [1, 1], rotation: [0, 0, 0],
        children: ['a'], layoutInfos: { a: { row: 2, column: 3, position: [40, 50] } },
      },
    });
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveInCommand({
      itemIds: ['a'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    items[0].parentId = 'frame-1';
    items[3].property.children = [];
    items[3].property.layoutInfos = {};
    items[2].property.children = ['a'];
    items[2].property.layoutInfos = { a: { row: 0, column: 0 } };
    command.undo();

    expect(itemService.moveItemsOutOfFrame).toHaveBeenCalledWith(['a']);
    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith(['a'], 'frame-old');
    expect(items[3].property.layoutInfos).toEqual({
      a: { row: 2, column: 3, position: [40, 50] },
    });
    expect(items[2].property.layoutInfos).toEqual({});
  });

  it('undo: 原父节点为 Group 时应恢复 children 并通过 service 重建 Player 父子关系', () => {
    const items = createMockItems();

    items[0].parentId = 'group-old';
    items.push({
      id: 'group-old',
      type: ArtisItemType.GROUP,
      property: { children: ['before', 'a', 'after'], position: [0, 0] },
    });
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveInCommand({
      itemIds: ['a'],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    items[3].property.children = ['before', 'after'];
    command.undo();

    expect(itemService.restoreGroupChildren).toHaveBeenCalledWith(
      'group-old',
      ['before', 'a', 'after'],
      ['a'],
    );
  });

  it('空 itemIds 时不应报错', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameMoveInCommand({
      itemIds: [],
      frameId: 'frame-1',
      itemService: asItemService(itemService),
      store,
    });

    expect(() => command.execute()).not.toThrow();
    expect(itemService.moveItemsToFrame).toHaveBeenCalledWith([], 'frame-1');
  });
});
