/**
 * TransformMoveWithLayoutCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { TransformMoveWithLayoutCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';
import type { FrameItem } from '../../../../../src/core/item';

/**
 * Build a Store fixture from specified items, implementing only command-query requirements.
 * @param items Expose the elements to the command.
 */
function createMockStore (items: { id: string; property: Record<string, unknown> }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an ItemService spy containing only methods used by the layout-move command. */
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

/** Create a fixed element fixture that covers multiple moving elements and Frame layoutInfos. */
function createMockItems () {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] } },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [100, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] } },
    { id: 'frame-1', type: ArtisItemType.FRAME, property: { position: [0, 0], width: 300, height: 200, scale: [1, 1], rotation: [0, 0, 0], layoutInfos: { a: { row: 0, column: 0 }, b: { row: 0, column: 1 } } } },
  ];
}

describe('TransformMoveWithLayoutCommand', () => {
  it('execute: 应移动元素并更新 Frame layoutInfos', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newPositions = new Map([
      ['a', [50, 50] as [number, number]],
      ['b', [150, 50] as [number, number]],
    ]);
    const newLayoutInfos = {
      a: { row: 0, column: 1 },
      b: { row: 0, column: 0 },
    };
    const command = new TransformMoveWithLayoutCommand({
      itemIds: ['a', 'b'],
      frameId: 'frame-1',
      newPositions,
      newFrameLayoutInfos: newLayoutInfos,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).toHaveBeenCalledTimes(2);
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [50, 50] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('b', { position: [150, 50] });
    const frameItem = store.items.find(i => i.id === 'frame-1');

    expect((frameItem!.property as unknown as FrameItem['property']).layoutInfos).toEqual(newLayoutInfos);
  });

  it('undo: 应恢复元素位置和 Frame layoutInfos', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newPositions = new Map([
      ['a', [50, 50] as [number, number]],
    ]);
    const newLayoutInfos = { a: { row: 0, column: 1 } };
    const command = new TransformMoveWithLayoutCommand({
      itemIds: ['a'],
      frameId: 'frame-1',
      newPositions,
      newFrameLayoutInfos: newLayoutInfos,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [0, 0] });
    const frameItem = store.items.find(i => i.id === 'frame-1');

    expect((frameItem!.property as unknown as FrameItem['property']).layoutInfos).toEqual({ a: { row: 0, column: 0 }, b: { row: 0, column: 1 } });
  });

  it('redo: 应重新应用新位置和 layoutInfos', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newPositions = new Map([
      ['a', [50, 50] as [number, number]],
    ]);
    const newLayoutInfos = { a: { row: 0, column: 1 } };
    const command = new TransformMoveWithLayoutCommand({
      itemIds: ['a'],
      frameId: 'frame-1',
      newPositions,
      newFrameLayoutInfos: newLayoutInfos,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.updateItemTransform.mockClear();
    command.redo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [50, 50] });
    const frameItem = store.items.find(i => i.id === 'frame-1');

    expect((frameItem!.property as unknown as FrameItem['property']).layoutInfos).toEqual(newLayoutInfos);
  });

  it('merge: 同一 Frame 同一批元素应合并', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TransformMoveWithLayoutCommand({
      itemIds: ['a'],
      frameId: 'frame-1',
      newPositions: new Map([['a', [10, 20] as [number, number]]]),
      newFrameLayoutInfos: { a: { row: 0, column: 0 } },
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TransformMoveWithLayoutCommand({
      itemIds: ['a'],
      frameId: 'frame-1',
      newPositions: new Map([['a', [30, 40] as [number, number]]]),
      newFrameLayoutInfos: { a: { row: 0, column: 1 } },
      itemService: asItemService(itemService),
      store,
    });

    const merged = command1.merge(command2);

    expect(merged).toBe(true);
  });

  it('merge: 不同 Frame 不应合并', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TransformMoveWithLayoutCommand({
      itemIds: ['a'],
      frameId: 'frame-1',
      newPositions: new Map(),
      newFrameLayoutInfos: {},
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TransformMoveWithLayoutCommand({
      itemIds: ['a'],
      frameId: 'frame-2',
      newPositions: new Map(),
      newFrameLayoutInfos: {},
      itemService: asItemService(itemService),
      store,
    });

    const merged = command1.merge(command2);

    expect(merged).toBe(false);
  });
});
