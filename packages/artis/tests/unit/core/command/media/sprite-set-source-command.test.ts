/**
 * Unit test for SpriteSetSourceCommand
 */
import { it, vi, expect, describe } from 'vitest';
import { SpriteSetSourceCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';

/**
 * Build a Store fixture from specified items, implementing only command-query requirements.
 * @param items Expose the Sprite list to the command.
 */
function createMockStore (items: { id: string; property: Record<string, unknown> }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an `ItemService` spy for recording image resource updates. */
function createMockItemService () {
  return {
    updateSpriteImage: vi.fn(() => Promise.resolve()),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

/** Create a Sprite fixture with a fixed old image URL. */
function createMockItems () {
  return [
    { id: 'sprite-1', type: ArtisItemType.SPRITE, property: { image: 'old-url.png', position: [0, 0], width: 100, height: 100, scale: [1, 1], rotation: [0, 0, 0] } },
  ];
}

describe('SpriteSetSourceCommand', () => {
  it('execute: 应替换贴图为新 URL', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new SpriteSetSourceCommand({
      itemId: 'sprite-1',
      newImageUrl: 'new-url.png',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateSpriteImage).toHaveBeenCalledWith('sprite-1', 'new-url.png');
    expect(command.completion).toBe(itemService.updateSpriteImage.mock.results[0].value);
  });

  it('undo: 应恢复旧贴图 URL', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new SpriteSetSourceCommand({
      itemId: 'sprite-1',
      newImageUrl: 'new-url.png',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateSpriteImage).toHaveBeenCalledWith('sprite-1', 'old-url.png');
  });

  it('redo: 应重新应用新贴图 URL', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new SpriteSetSourceCommand({
      itemId: 'sprite-1',
      newImageUrl: 'new-url.png',
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.updateSpriteImage.mockClear();
    command.redo();

    expect(itemService.updateSpriteImage).toHaveBeenCalledWith('sprite-1', 'new-url.png');
  });

  it('构造时应快照旧贴图 URL', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new SpriteSetSourceCommand({
      itemId: 'sprite-1',
      newImageUrl: 'new-url.png',
      itemService: asItemService(itemService),
      store,
    });

    // Construct immediately to snapshot the old value, and undo should correctly restore.
    command.undo();
    expect(itemService.updateSpriteImage).toHaveBeenCalledWith('sprite-1', 'old-url.png');
  });
});
