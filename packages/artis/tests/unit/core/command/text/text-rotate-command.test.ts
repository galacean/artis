/**
 * TextRotateCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { TextRotateCommand } from '../../../../../src/core/command';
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

/** Create an ItemService spy containing only methods used by the text-rotation command. */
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

/** Create a fixed element with a cover text that rotates between states. */
function createMockItems () {
  return [
    { id: 'text-1', type: ArtisItemType.TEXT, property: { position: [100, 200], width: 200, height: 50, scale: [1, 1], rotation: [0, 0, 45], text: 'Hello' } },
  ];
}

describe('TextRotateCommand', () => {
  it('execute: 应应用新的 rotation + position', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextRotateCommand({
      itemId: 'text-1',
      newRotation: 90,
      newPosition: [110, 210],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { rotation: 90, position: [110, 210] });
  });

  it('undo: 应恢复到原始 rotation + position', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextRotateCommand({
      itemId: 'text-1',
      newRotation: 90,
      newPosition: [110, 210],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { rotation: 45, position: [100, 200] });
  });

  it('redo: 应重新应用新 rotation + position', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextRotateCommand({
      itemId: 'text-1',
      newRotation: 90,
      newPosition: [110, 210],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.updateItemTransform.mockClear();
    command.redo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { rotation: 90, position: [110, 210] });
  });

  it('merge: 同一元素连续旋转应更新 newRotation/newPosition', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TextRotateCommand({
      itemId: 'text-1',
      newRotation: 60,
      newPosition: [110, 210],
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TextRotateCommand({
      itemId: 'text-1',
      newRotation: 90,
      newPosition: [120, 220],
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
    const command1 = new TextRotateCommand({
      itemId: 'text-1',
      newRotation: 60,
      newPosition: [110, 210],
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TextRotateCommand({
      itemId: 'text-2',
      newRotation: 90,
      newPosition: [120, 220],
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
    const command = new TextRotateCommand({
      itemId: 'not-exist',
      newRotation: 90,
      newPosition: [110, 210],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).not.toHaveBeenCalled();
  });

  it('传入 oldRotation/oldPosition 时应使用传入值', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextRotateCommand({
      itemId: 'text-1',
      newRotation: 90,
      newPosition: [110, 210],
      oldRotation: 30,
      oldPosition: [90, 190],
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { rotation: 30, position: [90, 190] });
  });
});
