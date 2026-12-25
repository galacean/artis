/**
 * TextUpdateContentCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import type { TextContentData } from '../../../../../src/core/command/commands/text/text-update-content-command';
import { TextUpdateContentCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ArtisStore } from '../../../../../src/core/store';
import { ArtisItemType } from '../../../../../src/core/item';
import { spec } from '../../../../../src/shared';

/**
 * Build a Store fixture from specified items, implementing only command-query requirements.
 * @param items Expose the text elements to the command.
 */
function createMockStore (items: { id: string; property: Record<string, unknown> }[]): ArtisStore {
  return { items } as unknown as ArtisStore;
}

/** Create an `ItemService` spy for recording the text content synchronization. */
function createMockItemService () {
  return {
    updateTextContent: vi.fn((_id: string, _content: Record<string, unknown>) => Promise.resolve()),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

/** Create a fixed `Text` fixture that includes both text and layout properties. */
function createMockItems () {
  return [
    { id: 'text-1', type: ArtisItemType.TEXT, property: { text: 'Hello', fontSize: 24, fontFamily: 'Arial', fontUrl: 'old-font.woff', color: [0, 0, 0, 1], position: [0, 0], width: 200, height: 50, scale: [1, 1], rotation: [0, 0, 0] } },
  ];
}

describe('TextUpdateContentCommand', () => {
  it('textAlign 使用 TextAlignment 契约', () => {
    const content: TextContentData = { textAlign: spec.TextAlignment.middle };

    expect(content.textAlign).toBe(spec.TextAlignment.middle);
  });

  it('execute: 应应用新文本内容并快照旧值', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newContent = { text: 'World', fontSize: 36 };
    const command = new TextUpdateContentCommand({
      itemId: 'text-1',
      newContent,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateTextContent).toHaveBeenCalledWith('text-1', expect.objectContaining(newContent));
  });

  it('undo: 应恢复旧文本内容', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newContent = { text: 'World', fontSize: 36 };
    const command = new TextUpdateContentCommand({
      itemId: 'text-1',
      newContent,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateTextContent).toHaveBeenCalledWith('text-1', expect.objectContaining({ text: 'Hello', fontSize: 24 }));
  });

  it('redo: 应重新应用新文本内容', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newContent = { text: 'World', fontSize: 36 };
    const command = new TextUpdateContentCommand({
      itemId: 'text-1',
      newContent,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();
    itemService.updateTextContent.mockClear();
    command.redo();

    expect(itemService.updateTextContent).toHaveBeenCalledWith('text-1', expect.objectContaining(newContent));
  });

  it('元素不存在时应跳过', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newContent = { text: 'World' };
    const command = new TextUpdateContentCommand({
      itemId: 'not-exist',
      newContent,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();

    expect(itemService.updateTextContent).not.toHaveBeenCalled();
  });

  it('应只快照 newContent 中指定的属性', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const newContent = { text: 'World' };
    const command = new TextUpdateContentCommand({
      itemId: 'text-1',
      newContent,
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    // only restore text, do not restore fontSize (because newContent does not contain fontSize)
    const undoCall = itemService.updateTextContent.mock.calls.find(call => call[1]?.text === 'Hello');

    expect(undoCall).toBeTruthy();
  });

  it('撤销 fontFamily 时应同时恢复旧 fontUrl', () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextUpdateContentCommand({
      itemId: 'text-1',
      newContent: { fontFamily: 'Noto Sans' },
      itemService: asItemService(itemService),
      store,
    });

    command.execute();
    command.undo();

    expect(itemService.updateTextContent).toHaveBeenLastCalledWith('text-1', {
      fontFamily: 'Arial',
      fontUrl: 'old-font.woff',
    });
  });

  it('撤销和重做文本时应恢复对应的布局宽高', async () => {
    const items = createMockItems();
    const store = createMockStore(items);
    const itemService = createMockItemService();
    const command = new TextUpdateContentCommand({
      itemId: 'text-1',
      oldContent: { text: 'Hello', width: 200, height: 50 },
      newContent: { text: 'A much longer text', width: 300, height: 72 },
      itemService: asItemService(itemService),
      store,
    });

    command.undo();
    await command.completion;

    expect(itemService.updateTextContent).toHaveBeenLastCalledWith('text-1', { width: 200, height: 50 });

    itemService.updateTextContent.mockClear();
    command.redo();
    await command.completion;

    expect(itemService.updateTextContent).toHaveBeenLastCalledWith('text-1', { width: 300, height: 72 });
  });
});
