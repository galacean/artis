/**
 * TransformScaleCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { TransformScaleCommand } from '../../../../../src/core/command';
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

/** Create an `ItemService` spy for recording scale transformations. */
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

/** Create elements with different initial positions and scales. */
function createMockItems () {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] } },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [100, 100], width: 200, height: 200, scale: [2, 2], rotation: [0, 0, 0] } },
  ];
}

describe('TransformScaleCommand', () => {
  it('execute: 应应用新的 scale/size/position 快照', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newSnapshots = new Map([
      ['a', { position: [10, 20] as [number, number], scale: [1.5, 1.5] as [number, number], rotation: 0, width: 150, height: 150 }],
      ['b', { position: [110, 120] as [number, number], scale: [2.5, 2.5] as [number, number], rotation: 0, width: 250, height: 250 }],
    ]);
    const command = new TransformScaleCommand({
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

  it('undo: 应恢复到原始快照', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newSnapshots = new Map([
      ['a', { position: [10, 20] as [number, number], scale: [1.5, 1.5] as [number, number], rotation: 0, width: 150, height: 150 }],
    ]);
    const command = new TransformScaleCommand({
      itemIds: ['a'],
      newSnapshots,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', {
      position: [0, 0],
      scale: [1, 1],
      rotation: 0,
      width: 100,
      height: 100,
    });
  });

  it('redo: 应重新应用新快照', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newSnapshots = new Map([
      ['a', { position: [10, 20] as [number, number], scale: [1.5, 1.5] as [number, number], rotation: 0, width: 150, height: 150 }],
    ]);
    const command = new TransformScaleCommand({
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

  it('merge: 同一批元素连续缩放应更新 newSnapshots', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TransformScaleCommand({
      itemIds: ['a'],
      newSnapshots: new Map([['a', { position: [10, 20] as [number, number], scale: [1.5, 1.5] as [number, number], rotation: 0, width: 150, height: 150 }]]),
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TransformScaleCommand({
      itemIds: ['a'],
      newSnapshots: new Map([['a', { position: [30, 40] as [number, number], scale: [2, 2] as [number, number], rotation: 0, width: 200, height: 200 }]]),
      itemService: asItemService(itemService),
      store,
    });

    const merged = command1.merge(command2);

    expect(merged).toBe(true);
    expect(command1.oldSnapshots.size).toBe(0); // Not executed, oldSnapshots is empty.
  });

  it('元素不存在时应跳过', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TransformScaleCommand({
      itemIds: ['not-exist'],
      newSnapshots: new Map(),
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).not.toHaveBeenCalled();
  });

  it('多选中的文字撤销/重做只恢复 transform，不覆盖文本排版宽高', () => {
    const text = {
      id: 'text-1',
      type: ArtisItemType.TEXT,
      property: {
        position: [10, 20],
        scale: [1, 1],
        rotation: [0, 0, 0],
        width: 240,
        height: 48,
      },
    };
    const store = createMockStore([text]);
    const itemService = createMockItemService();
    const command = new TransformScaleCommand({
      itemIds: ['text-1'],
      newSnapshots: new Map([['text-1', {
        position: [20, 30],
        scale: [2, 2],
        rotation: 0,
        width: 480,
        height: 96,
      }]]),
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    expect(itemService.updateItemTransform).toHaveBeenLastCalledWith('text-1', {
      position: [10, 20],
      scale: [1, 1],
      rotation: 0,
    });

    command.redo();
    expect(itemService.updateItemTransform).toHaveBeenLastCalledWith('text-1', {
      position: [20, 30],
      scale: [2, 2],
      rotation: 0,
    });
  });
});
