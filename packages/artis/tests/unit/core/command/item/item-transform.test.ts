/**
 * ItemTransformCommand unit test
 *
 * Coverage:
 * 1. execute: Save the old transform snapshot and call updateItemTransform with the new value.
 * 2. undo: revert to the snapshot with the old transform
 * 3. redo: reapply the new transform
 * 4. merge: Combine consecutive transforms for the same element, preserving the original `old` value and updating to the `new` value.
 * 5. merge: Combine only matching elements.
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { ItemTransformCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import type { ArtisItem, SpriteItem } from '../../../../../src/core/item';

/**
 * Build a Store fixture from specified items, implementing only command-query requirements.
 * @param items Expose the elements to the command.
 */
function createMockStore (items: Partial<ArtisItem>[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an ItemService spy for recording generic transformation updates. */
function createMockItemService () {
  return {
    updateItemTransform: vi.fn(),
  } as unknown as ItemService;
}

/**
 * Create a Sprite fixture that is independently configurable for position, rotation, and scale, as well as for the image.
 * @param id Item ID
 * @param position Initial two-dimensional position
 * @param rotation Initial Z-axis rotation angle
 * @param scale Initial two-dimensional scaling
 * @param image Initial image resource
 */
function makeSpriteItem (id: string, position: [number, number], rotation = 0, scale: [number, number] = [1, 1], image = ''): Partial<SpriteItem> {
  return {
    id,
    property: {
      position,
      rotation: [0, 0, rotation] as [number, number, number],
      scale,
      width: 100,
      height: 100,
      image,
    },
  };
}

describe('ItemTransformCommand - execute', () => {
  let itemService: ItemService;
  let store: ArtisStore;

  beforeEach(() => {
    itemService = createMockItemService();
    store = createMockStore([makeSpriteItem('item-1', [0, 0])]);
  });

  it('应调用 updateItemTransform 应用新 transform', () => {
    const command = new ItemTransformCommand({
      itemId: 'item-1',
      newTransform: { position: [100, 200] },
      itemService,
      store,
    });

    command.execute();
    expect(vi.mocked(itemService.updateItemTransform)).toHaveBeenCalledWith('item-1', { position: [100, 200] });
  });

  it('元素不存在时不抛错，且不调用 updateItemTransform', () => {
    const emptyStore = createMockStore([]);
    const command = new ItemTransformCommand({
      itemId: 'non-existent',
      newTransform: { position: [100, 100] },
      itemService,
      store: emptyStore,
    });

    expect(() => command.execute()).not.toThrow();
    expect(vi.mocked(itemService.updateItemTransform)).not.toHaveBeenCalled();
  });
});

describe('ItemTransformCommand - undo / redo', () => {
  it('undo 应还原到执行前的旧 transform', () => {
    const itemService = createMockItemService();
    const store = createMockStore([makeSpriteItem('item-1', [0, 0], 45, [1, 1])]);

    const command = new ItemTransformCommand({
      itemId: 'item-1',
      newTransform: { position: [100, 200], rotation: 90 },
      itemService,
      store,
    });

    command.execute();
    command.undo();

    const undoCall = (itemService.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls[1];

    expect(undoCall[0]).toBe('item-1');
    expect(undoCall[1].position).toEqual([0, 0]);
    expect(undoCall[1].rotation).toBe(45);
  });

  it('redo 应重新应用 newTransform', () => {
    const itemService = createMockItemService();
    const store = createMockStore([makeSpriteItem('item-1', [0, 0])]);

    const command = new ItemTransformCommand({
      itemId: 'item-1',
      newTransform: { position: [300, 400] },
      itemService,
      store,
    });

    command.execute();
    command.undo();
    const callCountAfterUndo = (itemService.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls.length;

    command.redo();
    const redoCall = (itemService.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls[callCountAfterUndo];

    expect(redoCall[1]).toEqual({ position: [300, 400] });
  });

  it('未执行 execute 直接 undo 不抛错', () => {
    const itemService = createMockItemService();
    const store = createMockStore([makeSpriteItem('item-1', [0, 0])]);

    const command = new ItemTransformCommand({
      itemId: 'item-1',
      newTransform: { position: [100, 100] },
      itemService,
      store,
    });

    expect(() => command.undo()).not.toThrow();
  });
});

describe('ItemTransformCommand - merge', () => {
  it('同一元素的连续 transform 应合并：保留最初 old，更新为最新 new', () => {
    const itemService = createMockItemService();
    const store = createMockStore([makeSpriteItem('item-1', [0, 0])]);

    const first = new ItemTransformCommand({
      itemId: 'item-1',
      newTransform: { position: [100, 0] },
      itemService,
      store,
    });

    first.execute(); // old = [0, 0]

    const second = new ItemTransformCommand({
      itemId: 'item-1',
      newTransform: { position: [200, 0] },
      itemService,
      store,
    });

    const merged = first.merge(second);

    expect(merged).toBe(true);

    // redo should use the latest newTransform
    first.redo();
    const redoCall = (itemService.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls.at(-1);

    expect(redoCall?.[1].position).toEqual([200, 0])

    // undo should revert to the original value.
    ;(itemService.updateItemTransform as ReturnType<typeof vi.fn>).mockClear();
    first.undo();
    const undoCall = (itemService.updateItemTransform as ReturnType<typeof vi.fn>).mock.calls[0];

    expect(undoCall[1].position).toEqual([0, 0]);
  });

  it('不同元素不合并，返回 false', () => {
    const itemService = createMockItemService();
    const store1 = createMockStore([makeSpriteItem('item-1', [0, 0])]);
    const store2 = createMockStore([makeSpriteItem('item-2', [0, 0])]);

    const first = new ItemTransformCommand({ itemId: 'item-1', newTransform: { position: [100, 0] }, itemService, store: store1 });
    const second = new ItemTransformCommand({ itemId: 'item-2', newTransform: { position: [200, 0] }, itemService, store: store2 });

    first.execute();
    expect(first.merge(second)).toBe(false);
  });

  it('与非 ItemTransformCommand 类型不合并', () => {
    const itemService = createMockItemService();
    const store = createMockStore([makeSpriteItem('item-1', [0, 0])]);

    const command = new ItemTransformCommand({ itemId: 'item-1', newTransform: { position: [100, 0] }, itemService, store });

    command.execute();

    const other = { id: 'other', commandId: 'other.cmd', execute: vi.fn(), undo: vi.fn(), redo: vi.fn() };

    expect(command.merge(other)).toBe(false);
  });
});
