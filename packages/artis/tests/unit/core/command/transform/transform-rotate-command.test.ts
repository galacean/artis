/**
 * TransformRotateCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { TransformRotateCommand } from '../../../../../src/core/command';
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

/** Create an ItemService spy containing only methods used by the rotation command. */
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

/** Create elements with different initial positions and rotation angles. */
function createMockItems () {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 45] } },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [100, 100], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 90] } },
  ];
}

describe('TransformRotateCommand', () => {
  it('execute: 应应用新的 rotation + position 快照', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newSnapshots = new Map([
      ['a', { position: [10, 20] as [number, number], rotation: 60 }],
      ['b', { position: [110, 120] as [number, number], rotation: 120 }],
    ]);
    const command = new TransformRotateCommand({
      itemIds: ['a', 'b'],
      newSnapshots,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).toHaveBeenCalledTimes(2);
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', newSnapshots.get('a'));
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('b', newSnapshots.get('b'));
  });

  it('undo: 应恢复到原始 rotation + position', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newSnapshots = new Map([
      ['a', { position: [10, 20] as [number, number], rotation: 60 }],
    ]);
    const command = new TransformRotateCommand({
      itemIds: ['a'],
      newSnapshots,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', {
      position: [0, 0],
      rotation: 45,
    });
  });

  it('redo: 应重新应用新快照', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newSnapshots = new Map([
      ['a', { position: [10, 20] as [number, number], rotation: 60 }],
    ]);
    const command = new TransformRotateCommand({
      itemIds: ['a'],
      newSnapshots,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.updateItemTransform.mockClear();
    command.redo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', newSnapshots.get('a'));
  });

  it('merge: 同一批元素连续旋转应更新 newSnapshots', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TransformRotateCommand({
      itemIds: ['a'],
      newSnapshots: new Map([['a', { position: [10, 20] as [number, number], rotation: 60 }]]),
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TransformRotateCommand({
      itemIds: ['a'],
      newSnapshots: new Map([['a', { position: [30, 40] as [number, number], rotation: 90 }]]),
      itemService: asItemService(itemService),
      store,
    });

    const merged = command1.merge(command2);

    expect(merged).toBe(true);
  });

  it('元素不存在时应跳过', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TransformRotateCommand({
      itemIds: ['not-exist'],
      newSnapshots: new Map(),
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).not.toHaveBeenCalled();
  });
});
