/**
 * FrameLayoutModeCommand Unit Test
 */
import { it, vi, expect, describe } from 'vitest';
import type { ArtisStore } from '../../../../../src/core/store';
import { FrameLayoutMode } from '../../../../../src/shared';
import { ArtisItemType } from '../../../../../src/core/item';
import type { ItemService } from '../../../../../src/core/service';
import { FrameLayoutModeCommand } from '../../../../../src/core/command';

/**
 * Build a Store fixture from specified items, implementing only command-query requirements.
 * @param items Expose the elements to the command.
 */
function createMockStore (items: { id: string; property: Record<string, unknown>; parentId?: string }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an ItemService spy containing only methods used by the layout-mode switch command. */
function createMockItemService () {
  return {
    updateFrameLayoutMode: vi.fn(),
    updateFrameItemSize: vi.fn(),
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

/** Create a fixture containing the FREE Frame and its children. */
function createMockItems () {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [10, 10], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: 'frame-1' },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [120, 10], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: 'frame-1' },
    { id: 'frame-1', type: ArtisItemType.FRAME, property: { position: [0, 0], width: 300, height: 200, scale: [1, 1], rotation: [0, 0, 0], layoutMode: FrameLayoutMode.FREE, children: ['a', 'b'] } },
  ];
}

describe('FrameLayoutModeCommand', () => {
  it('execute: 应切换布局模式并快照旧状态', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameLayoutModeCommand({
      frameId: 'frame-1',
      targetMode: 'auto',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateFrameLayoutMode).toHaveBeenCalledWith('frame-1', 'auto');
    expect(command.mode).toBe('auto');
  });

  it('undo: 应恢复旧布局模式、子元素位置、Frame 尺寸', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameLayoutModeCommand({
      frameId: 'frame-1',
      targetMode: 'auto',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateFrameLayoutMode).toHaveBeenCalledWith('frame-1', 'free');
    expect(command.mode).toBe('free');
    expect(itemService.updateFrameItemSize).toHaveBeenCalledWith('frame-1', [300, 200]);
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [10, 10] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('b', { position: [120, 10] });
  });

  it('redo: 应重新切换模式', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameLayoutModeCommand({
      frameId: 'frame-1',
      targetMode: 'auto',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.updateFrameLayoutMode.mockClear();
    command.redo();

    expect(itemService.updateFrameLayoutMode).toHaveBeenCalledWith('frame-1', 'auto');
    expect(command.mode).toBe('auto');
  });

  it('Frame 不存在时不应报错', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new FrameLayoutModeCommand({
      frameId: 'not-exist',
      targetMode: 'auto',
      itemService: asItemService(itemService),
      store,
    });

    expect(() => command.execute()).not.toThrow();
  });
});
