/**
 * ItemReorderCommand unit tests
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { ReorderType, ItemReorderCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';

/**
 * Create an observable array store fixture using a specified element.
 * @param items List of elements to be rearranged.
 */
function createMockStore (items: { id: string; property: Record<string, unknown>; parentId?: string }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an `ItemService` spy that synchronizes the rendering order of `Player` records. */
function createMockItemService () {
  return {
    syncRenderOrder: vi.fn(),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

/** Create three ordered, stable, and re-arrangeable elements fixture. */
function createMockItems () {
  return [
    { id: 'a', type: ArtisItemType.SPRITE, property: { position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] } },
    { id: 'b', type: ArtisItemType.SPRITE, property: { position: [100, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] } },
    { id: 'c', type: ArtisItemType.SPRITE, property: { position: [200, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] } },
  ];
}

describe('ItemReorderCommand', () => {
  let itemService: ReturnType<typeof createMockItemService>;

  beforeEach(() => {
    itemService = createMockItemService();
  });

  it('execute: bringToFront 应将元素移到末尾', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'a',
      reorderType: ReorderType.BRING_TO_FRONT,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(store.items.map(i => i.id)).toEqual(['b', 'c', 'a']);
    expect(itemService.syncRenderOrder).toHaveBeenCalled();
  });

  it('execute: sendToBack 应将元素移到开头', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'c',
      reorderType: ReorderType.SEND_TO_BACK,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(store.items.map(i => i.id)).toEqual(['c', 'a', 'b']);
  });

  it('execute: moveUp 应交换相邻元素', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'a',
      reorderType: ReorderType.MOVE_UP,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(store.items.map(i => i.id)).toEqual(['b', 'a', 'c']);
  });

  it('execute: moveDown 应交换相邻元素', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'b',
      reorderType: ReorderType.MOVE_DOWN,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(store.items.map(i => i.id)).toEqual(['b', 'a', 'c']);
  });

  it('容器层级调整应携带所有后代元素一起移动', () => {
    const items = [
      { id: 'child-a', parentId: 'group', property: { children: [] } },
      { id: 'grandchild', parentId: 'child-b', property: { children: [] } },
      { id: 'child-b', parentId: 'group', property: { children: ['grandchild'] } },
      { id: 'group', property: { children: ['child-a', 'child-b'] } },
      { id: 'other', property: { children: [] } },
    ];
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'group',
      reorderType: ReorderType.BRING_TO_FRONT,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(store.items.map(i => i.id)).toEqual(['other', 'child-a', 'grandchild', 'child-b', 'group']);

    command.undo();
    expect(store.items.map(i => i.id)).toEqual(['child-a', 'grandchild', 'child-b', 'group', 'other']);
  });

  it('容器单步下移应跨过下一个元素而保持子树完整', () => {
    const items = [
      { id: 'other', property: { children: [] } },
      { id: 'group', property: { children: ['child'] } },
      { id: 'child', parentId: 'group', property: { children: [] } },
    ];
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'group',
      reorderType: ReorderType.MOVE_DOWN,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(store.items.map(i => i.id)).toEqual(['group', 'child', 'other']);
  });

  it('子元素重排只能作用于同级兄弟', () => {
    const items = [
      { id: 'group', property: { children: ['child-a', 'child-b'] } },
      { id: 'child-a', parentId: 'group', property: { children: [] } },
      { id: 'child-b', parentId: 'group', property: { children: [] } },
      { id: 'other', property: { children: [] } },
    ];
    const store = createMockStore(items);
    const moveDown = new ItemReorderCommand({
      itemId: 'child-a',
      reorderType: ReorderType.MOVE_DOWN,
      store,
      itemService: asItemService(itemService),
    });

    moveDown.execute();

    expect(store.items.map(i => i.id)).toEqual(['group', 'child-a', 'child-b', 'other']);

    const bringToFront = new ItemReorderCommand({
      itemId: 'child-a',
      reorderType: ReorderType.BRING_TO_FRONT,
      store,
      itemService: asItemService(itemService),
    });

    bringToFront.execute();

    expect(store.items.map(i => i.id)).toEqual(['group', 'child-b', 'child-a', 'other']);
  });

  it('undo: 应恢复到原始顺序', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'a',
      reorderType: ReorderType.BRING_TO_FRONT,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();
    expect(store.items.map(i => i.id)).toEqual(['b', 'c', 'a']);

    command.undo();
    expect(store.items.map(i => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('redo: 应重新应用变更', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'a',
      reorderType: ReorderType.BRING_TO_FRONT,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();
    command.redo();

    expect(store.items.map(i => i.id)).toEqual(['b', 'c', 'a']);
  });

  it('undo: 应恢复容器直属子级顺序快照', () => {
    const group = { id: 'group', property: { children: ['child-a', 'child-b'] } };
    const items = [group, { id: 'child-a', parentId: 'group', property: {} }, { id: 'child-b', parentId: 'group', property: {} }, { id: 'other', property: {} }];
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'group',
      reorderType: ReorderType.BRING_TO_FRONT,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();
    group.property.children = ['child-b', 'child-a'];
    command.undo();

    expect(group.property.children).toEqual(['child-a', 'child-b']);
  });

  it('元素不存在时不应报错', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'not-exist',
      reorderType: ReorderType.BRING_TO_FRONT,
      store,
      itemService: asItemService(itemService),
    });

    expect(() => command.execute()).not.toThrow();
    expect(store.items.map(i => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('已在末尾时 bringToFront 不应变化', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'c',
      reorderType: ReorderType.BRING_TO_FRONT,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(store.items.map(i => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('已在开头时 sendToBack 不应变化', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const command = new ItemReorderCommand({
      itemId: 'a',
      reorderType: ReorderType.SEND_TO_BACK,
      store,
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(store.items.map(i => i.id)).toEqual(['a', 'b', 'c']);
  });
});
