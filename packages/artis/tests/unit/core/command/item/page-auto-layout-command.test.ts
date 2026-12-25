/**
 * PageAutoLayoutCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { PageAutoLayoutCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';
import { GlobalLayoutMode } from '../../../../../src/utils';

/**
 * Construct a Store fixture using the specified element for the page's automatic layout.
 * @param items Top-level and nested element lists
 */
function createMockStore (items: { id: string; property: Record<string, unknown>; parentId?: string }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an ItemService spy for the record page layout. */
function createMockItemService () {
  return {
    autoLayoutPage: vi.fn(),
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

/** Create a layout fixture with a top-level element and a nested element. */
function createMockItems () {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: undefined },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [100, 100], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: undefined },
    { id: 'c', type: ArtisItemType.SPRITE, property: { position: [200, 200], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: 'frame-1' },
  ];
}

describe('PageAutoLayoutCommand', () => {
  it('execute: 应执行自动排布并记录旧位置', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const param = { ids: ['a', 'b'], mode: GlobalLayoutMode.ADAPTIVE };
    const command = new PageAutoLayoutCommand({
      param,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.autoLayoutPage).toHaveBeenCalledWith(param);
  });

  it('undo: 应恢复受影响元素的旧位置', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const param = { ids: ['a', 'b'], mode: GlobalLayoutMode.ADAPTIVE };
    const command = new PageAutoLayoutCommand({
      param,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [0, 0] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('b', { position: [100, 100] });
    // c has parentId and must not be restored.
    expect(itemService.updateItemTransform).not.toHaveBeenCalledWith('c', expect.anything());
  });

  it('redo: 应重新执行自动排布', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const param = { ids: ['a'], mode: GlobalLayoutMode.ADAPTIVE };
    const command = new PageAutoLayoutCommand({
      param,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.autoLayoutPage.mockClear();
    command.redo();

    expect(itemService.autoLayoutPage).toHaveBeenCalledWith(param);
  });

  it('未指定 ids 时应记录所有顶层元素位置', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const param = { mode: GlobalLayoutMode.ADAPTIVE };
    const command = new PageAutoLayoutCommand({
      param,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    // a and b are top-level elements that should be recorded.
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('a', { position: [0, 0] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('b', { position: [100, 100] });
    // c has parentId and must not be recorded.
    expect(itemService.updateItemTransform).not.toHaveBeenCalledWith('c', expect.anything());
  });

  it('指定 parentId 时应记录该容器直属子元素位置', () => {
    const items = [
      ...createMockItems(),
      { id: 'c2', type: ArtisItemType.SPRITE, property: { position: [300, 300], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: 'frame-1' },
    ];
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const param = { parentId: 'frame-1', mode: GlobalLayoutMode.ADAPTIVE };
    const command = new PageAutoLayoutCommand({
      param,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    // c and c2 are children of frame-1 and should be recorded for rollback.
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('c', { position: [200, 200] });
    expect(itemService.updateItemTransform).toHaveBeenCalledWith('c2', { position: [300, 300] });
    // Top-level items outside this container must not be recorded.
    expect(itemService.updateItemTransform).not.toHaveBeenCalledWith('a', expect.anything());
    expect(itemService.updateItemTransform).not.toHaveBeenCalledWith('b', expect.anything());
  });

  it('同时指定 parentId 与 ids 时仅记录命中的子元素', () => {
    const items = [
      ...createMockItems(),
      { id: 'c2', type: ArtisItemType.SPRITE, property: { position: [300, 300], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] }, parentId: 'frame-1' },
    ];
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const param = { parentId: 'frame-1', ids: ['c'], mode: GlobalLayoutMode.ADAPTIVE };
    const command = new PageAutoLayoutCommand({
      param,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateItemTransform).toHaveBeenCalledWith('c', { position: [200, 200] });
    expect(itemService.updateItemTransform).not.toHaveBeenCalledWith('c2', expect.anything());
    expect(itemService.updateItemTransform).not.toHaveBeenCalledWith('a', expect.anything());
  });
});
