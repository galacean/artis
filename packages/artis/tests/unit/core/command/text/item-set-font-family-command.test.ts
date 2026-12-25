/**
 * ItemSetFontFamilyCommand unit test
 */
import { it, vi, expect, describe } from 'vitest';
import { ItemSetFontFamilyCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';

/** The minimum text element attribute shape required for the font example. */
interface TestTextProperty {
  fontFamily?: string;
  fontUrl?: string;
}

/** Store a fixture containing the smallest text element replacement, for use by the font command to read and write the property. */
interface TestTextItem {
  id: string;
  type: string;
  property: TestTextProperty;
}

/**
 * Create an `ItemService` fixture with a spy that returns an item containing a text element and updates the font.
 * @param initialProperty Set the initial value of the default font attribute for covered text elements.
 */
function createMockItemService (initialProperty: TestTextProperty = {}) {
  const itemMap = new Map<string, TestTextItem>();

  itemMap.set('text-1', { id: 'text-1', type: 'text', property: { fontFamily: 'Arial', fontUrl: 'url1', ...initialProperty } });

  return {
    getArtisItem: vi.fn((id: string) => itemMap.get(id)),
    // Simulate the real `updateTextContent` method: write the target state synchronously and return the runtime projection `completion`.
    updateTextContent: vi.fn((id: string, content: { fontFamily?: string; fontUrl?: string }) => {
      const item = itemMap.get(id);

      if (!item) {
        return Promise.resolve();
      }
      if (content.fontFamily !== undefined) {
        item.property.fontFamily = content.fontFamily;
        item.property.fontUrl = content.fontUrl;
      }

      return Promise.resolve();
    }),
  };
}

/**
 * Convert the smallest spy object to an ItemService as required by the command constructor.
 * @param mock Current test creates an ItemService spy.
 */
function asItemService (mock: ReturnType<typeof createMockItemService>): ItemService {
  return mock as unknown as ItemService;
}

/**
 * Modify the font size —— Font address and name configuration (test case)
 *
 * TODO: Replace the placeholder constants with actual available fonts.
 *   - FONT_FAMILY: The font name (fontFamily) must match the family in the font file;
 *   - FONT_URL: The URL of the font file (supports remote URL or local resource path).
 * Both will be passed to ItemSetFontFamilyCommand, ensuring fontFamily is synchronized to TextComponent.
 * Write `fontUrl` to `ArtisItem.property` so that it can be correctly undone/redoed.
 */
const FONT_FAMILY = 'WDCH-';
const FONT_URL = 'https://gw.alipayobjects.com/hrn/font?bizType=common&fontFamily=WDCH-&text=%E8%AF%B7%E8%BE%93%E5%85%A5%E6%96%87%E6%9C%AC';

describe('ItemSetFontFamilyCommand', () => {
  it('execute: 应应用新字体并快照旧值', () => {
    const itemService = createMockItemService();
    const command = new ItemSetFontFamilyCommand({
      itemId: 'text-1',
      fontFamily: 'Helvetica',
      fontUrl: 'url2',
      itemService: asItemService(itemService),
    });

    command.execute();

    // fontFamily and fontUrl are sent to updateTextContent in pairs.
    expect(itemService.updateTextContent).toHaveBeenCalledWith('text-1', { fontFamily: 'Helvetica', fontUrl: 'url2' });
    expect(itemService.getArtisItem('text-1')!.property.fontUrl).toBe('url2');
  });

  it('undo: 应恢复旧字体', () => {
    const itemService = createMockItemService();
    const command = new ItemSetFontFamilyCommand({
      itemId: 'text-1',
      fontFamily: 'Helvetica',
      fontUrl: 'url2',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    expect(itemService.updateTextContent).toHaveBeenCalledWith('text-1', { fontFamily: 'Arial', fontUrl: 'url1' });
    expect(itemService.getArtisItem('text-1')!.property.fontUrl).toBe('url1');
  });

  it('redo: 应重新应用新字体', () => {
    const itemService = createMockItemService();
    const command = new ItemSetFontFamilyCommand({
      itemId: 'text-1',
      fontFamily: 'Helvetica',
      fontUrl: 'url2',
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();
    itemService.updateTextContent.mockClear();
    command.redo();

    expect(itemService.updateTextContent).toHaveBeenCalledWith('text-1', { fontFamily: 'Helvetica', fontUrl: 'url2' });
  });

  it('元素不存在时不应报错', () => {
    const itemService = createMockItemService();
    const command = new ItemSetFontFamilyCommand({
      itemId: 'not-exist',
      fontFamily: 'Helvetica',
      itemService: asItemService(itemService),
    });

    expect(() => command.execute()).not.toThrow();
    expect(itemService.updateTextContent).not.toHaveBeenCalled();
  });

  it('不传递 fontUrl 时应同步应用系统字体并清除旧 fontUrl', () => {
    const itemService = createMockItemService();
    const command = new ItemSetFontFamilyCommand({
      itemId: 'text-1',
      fontFamily: 'Helvetica',
      itemService: asItemService(itemService),
    });

    command.execute();
    expect(itemService.updateTextContent).toHaveBeenCalledWith('text-1', { fontFamily: 'Helvetica', fontUrl: undefined });
    expect(itemService.getArtisItem('text-1')!.property.fontFamily).toBe('Helvetica');
    expect(itemService.getArtisItem('text-1')!.property.fontUrl).toBeUndefined();
  });

  it('completion 应指向 updateTextContent 返回的字体加载任务', () => {
    let resolve!: () => void;
        const pending = new Promise<void>(_resolve => {
      resolve = _resolve;
    });
    const itemService = createMockItemService();

    itemService.updateTextContent.mockReturnValueOnce(pending);
    const command = new ItemSetFontFamilyCommand({
      itemId: 'text-1',
      fontFamily: 'Helvetica',
      fontUrl: 'url2',
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(command.completion).toBe(pending);
    resolve();
  });

  describe('修改文字字体 —— 配置字体地址与名称', () => {
    it('execute: 应将配置的字体名称同步到 TextComponent、字体地址写入 property', () => {
      const itemService = createMockItemService();
      const command = new ItemSetFontFamilyCommand({
        itemId: 'text-1',
        fontFamily: FONT_FAMILY,
        fontUrl: FONT_URL,
        itemService: asItemService(itemService),
      });

      command.execute();

      expect(itemService.updateTextContent).toHaveBeenCalledWith('text-1', { fontFamily: FONT_FAMILY, fontUrl: FONT_URL });
      expect(itemService.getArtisItem('text-1')!.property.fontUrl).toBe(FONT_URL);
    });

    it('undo: 应回滚为原始字体名称与地址', () => {
      const itemService = createMockItemService();
      const item = itemService.getArtisItem('text-1')!;
      const originalFontFamily = item.property.fontFamily;
      const originalFontUrl = item.property.fontUrl;
      const command = new ItemSetFontFamilyCommand({
        itemId: 'text-1',
        fontFamily: FONT_FAMILY,
        fontUrl: FONT_URL,
        itemService: asItemService(itemService),
      });

      command.execute();
      command.undo();

      expect(itemService.updateTextContent).toHaveBeenLastCalledWith('text-1', { fontFamily: originalFontFamily, fontUrl: originalFontUrl });
      expect(itemService.getArtisItem('text-1')!.property.fontUrl).toBe(originalFontUrl);
    });

    it('redo: 应重新应用配置的字体名称与地址', () => {
      const itemService = createMockItemService();
      const command = new ItemSetFontFamilyCommand({
        itemId: 'text-1',
        fontFamily: FONT_FAMILY,
        fontUrl: FONT_URL,
        itemService: asItemService(itemService),
      });

      command.execute();
      command.undo();
      itemService.updateTextContent.mockClear();
      command.redo();

      expect(itemService.updateTextContent).toHaveBeenCalledWith('text-1', { fontFamily: FONT_FAMILY, fontUrl: FONT_URL });
      expect(itemService.getArtisItem('text-1')!.property.fontUrl).toBe(FONT_URL);
    });
  });
});
