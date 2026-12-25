/**
 * TextScaleCommand unit tests
 */
import { it, vi, expect, describe } from 'vitest';
import { TextScaleCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { TextItem } from '../../../../../src/core/item';

/**
 * Build a Store fixture from specified items, implementing only command-query requirements.
 * @param items Expose the elements to the command.
 */
function createMockStore (items: { id: string; property: Record<string, unknown> }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an ItemService spy containing only methods used by the text-scaling command. */
function createMockItemService () {
  return {
    updateItemTransform: vi.fn(),
    updateTextItemBox: vi.fn(),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

/** Create a `TextItem` fixture with complete layout and transform states. */
function createMockItems () {
  return [
    new TextItem({
      id: 'text-1',
      name: 'text',
      property: {
        position: [100, 200],
        width: 200,
        height: 50,
        scale: [1, 1],
        rotation: [0, 0, 0],
        text: 'Hello',
        fontSize: 40,
        lineHeight: 48,
      },
    }),
  ];
}

describe('TextScaleCommand', () => {
  it('execute: 应应用新的 scale/size/position 快照', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newSnapshot = { position: [110, 210] as [number, number], scale: [1.5, 1.5] as [number, number], rotation: 0, width: 300, height: 75, fontSize: 60, lineHeight: 72 };
    const command = new TextScaleCommand({
      itemId: 'text-1',
      newSnapshot,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateTextItemBox).toHaveBeenCalledWith('text-1', newSnapshot.position, newSnapshot.width, {
      scale: newSnapshot.scale,
      height: newSnapshot.height,
      fontSize: newSnapshot.fontSize,
      lineHeight: newSnapshot.lineHeight,
    });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { rotation: 0 });
  });

  it('undo: 应恢复到原始快照', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newSnapshot = { position: [110, 210] as [number, number], scale: [1.5, 1.5] as [number, number], rotation: 0, width: 300, height: 75, fontSize: 60, lineHeight: 72 };
    const command = new TextScaleCommand({
      itemId: 'text-1',
      newSnapshot,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateTextItemBox).toHaveBeenLastCalledWith('text-1', [100, 200], 200, {
      scale: [1, 1],
      height: 50,
      fontSize: 40,
      lineHeight: 48,
    });
    expect(itemService.updateItemTransform).toHaveBeenLastCalledWith('text-1', { rotation: 0 });
  });

  it('redo: 应重新应用新快照', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newSnapshot = { position: [110, 210] as [number, number], scale: [1.5, 1.5] as [number, number], rotation: 0, width: 300, height: 75, fontSize: 60, lineHeight: 72 };
    const command = new TextScaleCommand({
      itemId: 'text-1',
      newSnapshot,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.updateTextItemBox.mockClear();
    itemService.updateItemTransform.mockClear();
    command.redo();

    expect(itemService.updateTextItemBox).toHaveBeenCalledWith('text-1', newSnapshot.position, newSnapshot.width, {
      scale: newSnapshot.scale,
      height: newSnapshot.height,
      fontSize: newSnapshot.fontSize,
      lineHeight: newSnapshot.lineHeight,
    });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { rotation: 0 });
  });

  it('左右边宽度拖拽的 undo/redo 应恢复排版宽度，不能通过 transform.size 拉伸文字', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const oldSnapshot = {
      position: [100, 200] as [number, number],
      scale: [1, 1] as [number, number],
      rotation: 0,
      width: 200,
      height: 50,
      fontSize: 40,
      lineHeight: 48,
    };
    const newSnapshot = {
      position: [150, 200] as [number, number],
      scale: [1.01, 1] as [number, number],
      rotation: 0,
      width: 300,
      height: 74,
      fontSize: 40,
      lineHeight: 48,
    };
    const command = new TextScaleCommand({
      itemId: 'text-1',
      newSnapshot,
      oldSnapshot,
      itemService: asItemService(itemService),
      store,
    });

    command.undo();
    expect(itemService.updateTextItemBox).toHaveBeenLastCalledWith(
      'text-1',
      oldSnapshot.position,
      oldSnapshot.width,
      { scale: oldSnapshot.scale, height: oldSnapshot.height, fontSize: oldSnapshot.fontSize, lineHeight: oldSnapshot.lineHeight },
    );
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('text-1', { rotation: 0 });

    command.redo();
    expect(itemService.updateTextItemBox).toHaveBeenLastCalledWith(
      'text-1',
      newSnapshot.position,
      newSnapshot.width,
      { scale: newSnapshot.scale, height: newSnapshot.height, fontSize: newSnapshot.fontSize, lineHeight: newSnapshot.lineHeight },
    );
    expect(itemService.updateItemTransform).toHaveBeenLastCalledWith('text-1', { rotation: 0 });
  });

  it('merge: 同一元素连续缩放应更新 newSnapshot', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command1 = new TextScaleCommand({
      itemId: 'text-1',
      newSnapshot: { position: [110, 210] as [number, number], scale: [1.5, 1.5] as [number, number], rotation: 0, width: 300, height: 75, fontSize: 60, lineHeight: 72 },
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TextScaleCommand({
      itemId: 'text-1',
      newSnapshot: { position: [120, 220] as [number, number], scale: [2, 2] as [number, number], rotation: 0, width: 400, height: 100, fontSize: 80, lineHeight: 96 },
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
    const command1 = new TextScaleCommand({
      itemId: 'text-1',
      newSnapshot: { position: [0, 0] as [number, number], scale: [1, 1] as [number, number], rotation: 0, width: 100, height: 50, fontSize: 40, lineHeight: 48 },
      itemService: asItemService(itemService),
      store,
    });
    const command2 = new TextScaleCommand({
      itemId: 'text-2',
      newSnapshot: { position: [0, 0] as [number, number], scale: [1, 1] as [number, number], rotation: 0, width: 100, height: 50, fontSize: 40, lineHeight: 48 },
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
    const command = new TextScaleCommand({
      itemId: 'not-exist',
      newSnapshot: { position: [0, 0] as [number, number], scale: [1, 1] as [number, number], rotation: 0, width: 100, height: 50, fontSize: 40, lineHeight: 48 },
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateItemTransform).not.toHaveBeenCalled();
  });

  it('缩放导致的镜像 rotation 变化应在 undo/redo 中恢复', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const oldSnapshot = {
      position: [100, 200] as [number, number],
      scale: [1, 1] as [number, number],
      rotation: 0,
      width: 200,
      height: 50,
      fontSize: 40,
      lineHeight: 48,
    };
    const newSnapshot = {
      ...oldSnapshot,
      scale: [-1, 1] as [number, number],
      rotation: Math.PI,
    };
    const command = new TextScaleCommand({
      itemId: 'text-1',
      newSnapshot,
      oldSnapshot,
      itemService: asItemService(itemService),
      store,
    });

    command.undo();
    expect(itemService.updateItemTransform).toHaveBeenLastCalledWith('text-1', { rotation: 0 });

    command.redo();
    expect(itemService.updateItemTransform).toHaveBeenLastCalledWith('text-1', { rotation: Math.PI });
  });
});
