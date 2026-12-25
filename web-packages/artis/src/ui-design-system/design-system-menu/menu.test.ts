import { beforeEach, describe, expect, it, vi } from 'vitest';

import { message } from '@/ui';
import { downloadHTML } from '@/utils';
import { HTML_CARD_DESIGN_MODE_PATCH_KIND } from '@galacean/design-system-ui';
import { ArtisItemType } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import {
  DESIGN_SYSTEM_CARD_EXTENSION_KEYS,
  UI_AGENT_CARD_TYPE,
} from './constants';
import {
  startInsertDesignAgentHtmlStreamMockFlow,
  startInsertDesignGoogleStitchHtmlStreamMockFlow,
} from './insert-design-flow';
import { DESIGN_SYSTEM_DEMO_SCENARIO_GROUPS } from './design-system-demo-actions';
import { createDesignSystemMenuItems } from './menu';
import {
  startHtmlStreamDebugMockFlow,
  startOrdinaryHtmlStreamDebugMockFlow,
  startRealHtmlStreamDebugMockFlow,
} from './patch-flow';

vi.mock('@/ui', () => ({
  message: {
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock('@/utils', () => ({
  downloadHTML: vi.fn(),
}));

vi.mock('./insert-design-flow', () => ({
  startInsertDesignAgentHtmlStreamMockFlow: vi.fn(() => 'REQ_test_insert_design_stream'),
  startInsertDesignGoogleStitchHtmlStreamMockFlow: vi.fn(() => 'REQ_test_google_stitch_stream'),
}));

vi.mock('./patch-flow', async importOriginal => {
  const actual = await importOriginal<typeof import('./patch-flow')>();

  return {
    ...actual,
    startHtmlStreamDebugMockFlow: vi.fn(),
    startOrdinaryHtmlStreamDebugMockFlow: vi.fn(),
    startRealHtmlStreamDebugMockFlow: vi.fn(),
  };
});

type MockArtisOptions = {
  cardType?: string;
  selectedExtension?: Record<string, unknown>;
  selectedItems?: string[];
  selectedName?: string;
}

type CreatedCardInfo = {
  extension: Record<string, unknown> & {
    htmlDocumentPreview?: string;
    htmlDocumentSource?: { agentHtml: string; resolvedHtml: string };
    uiAgentCard?: { requirementId?: string };
  };
  id: string;
  name?: string;
  property: {
    cardType?: string;
    position?: [number, number];
  };
}

function createMockArtis (options: MockArtisOptions = {}) {
  const selectedExtension = options.selectedExtension ?? {
    html: '<!doctype html><html><body><main>Selected HTML</main></body></html>',
  };
  const selectedItem = {
    id: 'selected-html-card',
    name: options.selectedName ?? 'Selected HTML',
    property: {
      cardType: options.cardType ?? UI_AGENT_CARD_TYPE.HTML.type,
    },
    type: ArtisItemType.CARD,
  };

  const execute = vi.fn((commandId: string, payload: ItemSchema | { schemas: ItemSchema } | string[]) => {
    if (commandId === 'item.create') {
      const schema = 'schemas' in payload ? payload.schemas : payload as ItemSchema;

      return { createdIds: [schema.id] };
    }

    return undefined;
  });

  return {
    command: { execute },
    htmlCard: {
      patch: vi.fn((_cardId: string, _patch: unknown) => true),
    },
    item: {
      getArtisItem: vi.fn((_id: string) => selectedItem),
    },
    operations: {
      getActiveItemIds: vi.fn(() => options.selectedItems ?? ['selected-html-card']),
      getItemExtension: vi.fn((_id: string) => selectedExtension),
    },
  };
}

function getCreatedCardInfos (artis: ReturnType<typeof createMockArtis>) {
  return artis.command.execute.mock.calls
    .filter(([commandId]) => commandId === 'item.create')
    .map(([, payload]) => (
      'schemas' in payload ? payload.schemas : payload
    ) as unknown as CreatedCardInfo);
}

function withConsoleLogSpy () {
  return vi.spyOn(console, 'log').mockImplementation(() => {});
}

function getMenuItem (key: string) {
  const item = createDesignSystemMenuItems(createMockArtis() as never)?.find(
    candidate => candidate && 'key' in candidate && candidate.key === key,
  );

  if (!item || !('onClick' in item)) {
    throw new Error(`Menu item ${key} not found`);
  }

  return item;
}

function getMenuGroup (label: string, artis = createMockArtis()) {
  const group = createDesignSystemMenuItems(artis as never)?.find(
    item => item && 'type' in item && item.type === 'group' && item.label === label,
  );

  if (!group || !('children' in group)) {
    throw new Error(`Menu group ${label} not found`);
  }

  return group;
}

describe('createDesignSystemMenuItems', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('groups final insert entries below a divider', () => {
    const items = createDesignSystemMenuItems(createMockArtis() as never);

    expect(items?.map(item => item && 'type' in item ? item.type : item?.key)).toEqual([
      'group',
      'divider',
      'insert-design-system-card',
      'insert-html-stream-debug-card',
      'insert-ordinary-html-stream-debug-card',
      'divider',
      'insert-final-design-system-card',
      'divider',
      'group',
      'group',
    ]);
  });

  it('adds an insert design group for the full agent artifact flow', () => {
    const artis = createMockArtis();
    const items = createDesignSystemMenuItems(artis as never);
    const group = items?.find(
      item => item && 'type' in item && item.type === 'group' && item.label === '插入设计',
    );

    if (!group || !('children' in group)) {
      throw new Error('insert design group not found');
    }

    expect(group.label).toBe('插入设计');
    expect(group.children?.map(child => child && 'key' in child ? child.key : undefined)).toEqual([
      'insert-design-agent-html-stream-flow',
      'google-stitch-html-design-mode-enter',
      'google-stitch-html-design-mode-save',
      'google-stitch-html-design-mode-exit',
      'export-selected-html-card',
    ]);

    const streamChild = group.children?.[0];

    if (!streamChild || !('onClick' in streamChild)) {
      throw new Error('insert design html stream menu item not found');
    }
    streamChild.onClick?.({} as never);
    expect(startInsertDesignAgentHtmlStreamMockFlow).toHaveBeenCalledWith(artis);

  });

  it('exposes the host language selector and reports the selected language', () => {
    const onLanguageChange = vi.fn();
    const items = createDesignSystemMenuItems(createMockArtis() as never, {
      language: 'en',
      onLanguageChange,
    });
    const group = items?.find(
      item => item && 'type' in item && item.type === 'group' && item.label === 'Interface language',
    );

    if (!group || !('children' in group)) {
      throw new Error('language group not found');
    }
    const english = group.children?.find(
      item => item && 'key' in item && item.key === 'design-system-language-en',
    );
    const chinese = group.children?.find(
      item => item && 'key' in item && item.key === 'design-system-language-zh',
    );

    expect(english && 'label' in english ? english.label : undefined).toBe('English ✓');
    if (!chinese || !('onClick' in chinese)) {
      throw new Error('Chinese language item not found');
    }
    chinese.onClick?.({} as never);
    expect(onLanguageChange).toHaveBeenCalledWith('zh');
  });

  it('adds Google Stitch designMode commands for the selected HTML card', () => {
    const artis = createMockArtis();
    const items = createDesignSystemMenuItems(artis as never);
    const group = items?.find(
      item => item && 'type' in item && item.type === 'group' && item.label === '插入设计',
    );

    if (!group || !('children' in group)) {
      throw new Error('insert design group not found');
    }

    const actions = [
      ['google-stitch-html-design-mode-enter', 'enter'],
      ['google-stitch-html-design-mode-save', 'save'],
      ['google-stitch-html-design-mode-exit', 'exit'],
    ] as const;

    actions.forEach(([key, action]) => {
      const child = group.children?.find(candidate => candidate && 'key' in candidate && candidate.key === key);

      if (!child || !('onClick' in child)) {
        throw new Error(`designMode menu item ${key} not found`);
      }
      child.onClick?.({} as never);
      expect(artis.htmlCard.patch).toHaveBeenLastCalledWith('selected-html-card', {
        action,
        kind: HTML_CARD_DESIGN_MODE_PATCH_KIND,
      });
    });
  });

  it('exports the selected HTML card as clean HTML', () => {
    const artis = createMockArtis({
      selectedExtension: {
        htmlDocumentSource: {
          agentHtml: [
            '<!doctype html>',
            '<html>',
            '<head>',
            '<script id="tailwind-config">window.tailwind = window.tailwind || {}; window.tailwind.config = { theme: { extend: {} } }</script>',
            '<script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>',
            '</head>',
            '<body><main>Export me</main></body>',
            '</html>',
          ].join(''),
        },
      },
      selectedName: 'Google Stitch HTML Stream',
    });
    const items = createDesignSystemMenuItems(artis as never);
    const group = items?.find(
      item => item && 'type' in item && item.type === 'group' && item.label === '插入设计',
    );

    if (!group || !('children' in group)) {
      throw new Error('insert design group not found');
    }

    const exportChild = group.children?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'export-selected-html-card',
    );

    if (!exportChild || !('onClick' in exportChild)) {
      throw new Error('export html menu item not found');
    }

    exportChild.onClick?.({} as never);

    expect(downloadHTML).toHaveBeenCalledTimes(1);
    const [html, fileName] = vi.mocked(downloadHTML).mock.calls[0];

    expect(fileName).toBe('Google-Stitch-HTML-Stream.html');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('Export me');
    expect(html).toContain('id="tailwind-config"');
    expect(html).toContain('cdn.tailwindcss.com');
  });

  it('warns when exporting without a selected card', () => {
    const artis = createMockArtis({ selectedItems: [] });
    const items = createDesignSystemMenuItems(artis as never);
    const group = items?.find(
      item => item && 'type' in item && item.type === 'group' && item.label === '插入设计',
    );

    if (!group || !('children' in group)) {
      throw new Error('insert design group not found');
    }

    const exportChild = group.children?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'export-selected-html-card',
    );

    if (!exportChild || !('onClick' in exportChild)) {
      throw new Error('export html menu item not found');
    }

    exportChild.onClick?.({} as never);

    expect(downloadHTML).not.toHaveBeenCalled();
    expect(message.warning).toHaveBeenCalledWith('请先选中一个 HTML 卡片');
  });

  it('warns when the selected card is not an HTML card', () => {
    const artis = createMockArtis({
      cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
    });
    const items = createDesignSystemMenuItems(artis as never);
    const group = items?.find(
      item => item && 'type' in item && item.type === 'group' && item.label === '插入设计',
    );

    if (!group || !('children' in group)) {
      throw new Error('insert design group not found');
    }

    const exportChild = group.children?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'export-selected-html-card',
    );

    if (!exportChild || !('onClick' in exportChild)) {
      throw new Error('export html menu item not found');
    }

    exportChild.onClick?.({} as never);

    expect(downloadHTML).not.toHaveBeenCalled();
    expect(message.warning).toHaveBeenCalledWith('当前选中项不是 HTML 卡片');
  });

  it('warns when the selected HTML card has no inline HTML', () => {
    const artis = createMockArtis({
      selectedExtension: {},
    });
    const items = createDesignSystemMenuItems(artis as never);
    const group = items?.find(
      item => item && 'type' in item && item.type === 'group' && item.label === '插入设计',
    );

    if (!group || !('children' in group)) {
      throw new Error('insert design group not found');
    }

    const exportChild = group.children?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'export-selected-html-card',
    );

    if (!exportChild || !('onClick' in exportChild)) {
      throw new Error('export html menu item not found');
    }

    exportChild.onClick?.({} as never);

    expect(downloadHTML).not.toHaveBeenCalled();
    expect(message.warning).toHaveBeenCalledWith('当前 HTML 卡片还没有可导出的内联 HTML');
  });

  it('inserts a final design system card directly', () => {
    const artis = createMockArtis();
    const consoleLog = withConsoleLogSpy();
    const item = createDesignSystemMenuItems(artis as never)?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'insert-final-design-system-card',
    );

    if (!item || !('onClick' in item)) {
      throw new Error('final design system menu item not found');
    }

    item.onClick?.({} as never);

    expect(getCreatedCardInfos(artis)).toHaveLength(1);
    const cardInfo = getCreatedCardInfos(artis)[0];

    expect(cardInfo.property.cardType).toBe(UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type);
    expect(cardInfo.extension[DESIGN_SYSTEM_CARD_EXTENSION_KEYS.source]).toMatchObject({
      phase: 'final',
      frontMatter: {
        name: 'Aurora Runtime',
      },
    });
    expect(artis.command.execute).toHaveBeenCalledWith('selection.set', { newSelectedIds: [cardInfo.id] });
    expect(consoleLog).toHaveBeenCalledWith(
      '[DesignSystemMenu] inserted design system info',
      {
        id: cardInfo.id,
        designSystemInfo: cardInfo,
      },
    );

    consoleLog.mockRestore();
  });

  it('keeps the current stream entries available', () => {
    expect(getMenuItem('insert-design-system-card')).toBeTruthy();
    expect(getMenuItem('insert-html-stream-debug-card')).toBeTruthy();
    expect(getMenuItem('insert-ordinary-html-stream-debug-card')).toBeTruthy();
  });

  it('places the stream debug card in the visible demo viewport', () => {
    const artis = createMockArtis();
    const consoleLog = withConsoleLogSpy();
    const item = createDesignSystemMenuItems(artis as never)?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'insert-html-stream-debug-card',
    );

    if (!item || !('onClick' in item)) {
      throw new Error('stream debug menu item not found');
    }

    item.onClick?.({} as never);

    const cardInfo = getCreatedCardInfos(artis)[0];

    expect(cardInfo.name).toBe('HTML Stream Debug 卡片');
    expect(cardInfo.property.position).toEqual([380, 220]);
    expect(startHtmlStreamDebugMockFlow).toHaveBeenCalledWith(artis, cardInfo.id);

    consoleLog.mockRestore();
  });

  it('adds an ordinary full-document stream debug card for Stitch-style HTML', () => {
    const artis = createMockArtis();
    const consoleLog = withConsoleLogSpy();
    const item = createDesignSystemMenuItems(artis as never)?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'insert-ordinary-html-stream-debug-card',
    );

    if (!item || !('onClick' in item)) {
      throw new Error('ordinary stream debug menu item not found');
    }

    item.onClick?.({} as never);

    const cardInfo = getCreatedCardInfos(artis)[0];

    expect(cardInfo.name).toBe('普通 HTML Stream Debug 卡片');
    expect(cardInfo.extension.htmlDocumentPreview).toContain('data-agent-empty-html="true"');
    expect(startOrdinaryHtmlStreamDebugMockFlow).toHaveBeenCalledWith(artis, cardInfo.id);

    consoleLog.mockRestore();
  });

  it('inserts the real design system and Tailwind HTML cards before replaying production events', () => {
    const artis = createMockArtis();
    const consoleLog = withConsoleLogSpy();
    const item = getMenuGroup('HTML Stream Cases', artis).children?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'insert-real-html-stream-debug-card',
    );

    if (!item || !('onClick' in item)) {
      throw new Error('real stream debug menu item not found');
    }

    item.onClick?.({} as never);

    const createdCards = getCreatedCardInfos(artis);

    expect(createdCards).toHaveLength(2);
    const designSystemCard = createdCards[0];
    const htmlCard = createdCards[1];

    expect(designSystemCard.name).toBe('真实美团 Design System 卡片');
    expect(htmlCard.name).toBe('真实美团 HTML Chunk 卡片');
    expect(designSystemCard.extension.uiAgentCard?.requirementId).toEqual(
      htmlCard.extension.uiAgentCard?.requirementId,
    );
    expect(designSystemCard.extension.uiAgentCard?.requirementId).toMatch(/^REQ_/);
    expect(artis.command.execute).toHaveBeenCalledWith('selection.set', { newSelectedIds: [htmlCard.id] });
    expect(startRealHtmlStreamDebugMockFlow).toHaveBeenCalledWith(artis, htmlCard.id);

    consoleLog.mockRestore();
  });

  it('groups the Google Stitch and Meituan HTML stream cases together', () => {
    const group = getMenuGroup('HTML Stream Cases');

    expect(group.children?.map(child => child && 'key' in child ? child.key : undefined)).toEqual([
      'insert-google-stitch-html-stream-debug-card',
      'insert-real-html-stream-debug-card',
      'insert-real-meituan-final-html-card',
    ]);

    const googleStitch = group.children?.[0];

    if (!googleStitch || !('onClick' in googleStitch)) {
      throw new Error('google stitch stream menu item not found');
    }
    googleStitch.onClick?.({} as never);
    expect(startInsertDesignGoogleStitchHtmlStreamMockFlow).toHaveBeenCalled();
  });

  it('inserts the complete final Meituan HTML without replaying stream events', () => {
    const artis = createMockArtis();
    const consoleLog = withConsoleLogSpy();
    const item = getMenuGroup('HTML Stream Cases', artis).children?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'insert-real-meituan-final-html-card',
    );

    if (!item || !('onClick' in item)) {
      throw new Error('final Meituan HTML menu item not found');
    }

    item.onClick?.({} as never);

    expect(getCreatedCardInfos(artis)).toHaveLength(1);
    const htmlCard = getCreatedCardInfos(artis)[0];

    expect(htmlCard.name).toBe('真实美团最终 HTML 卡片');
    expect(htmlCard.extension[DESIGN_SYSTEM_CARD_EXTENSION_KEYS.phase]).toBe('final');
    expect(htmlCard.extension.htmlDocumentSource?.agentHtml).toContain('<!DOCTYPE html>');
    expect(htmlCard.extension.htmlDocumentSource?.resolvedHtml).toContain('底部 Tab 导航栏');
    expect(htmlCard.extension.htmlDocumentSource?.resolvedHtml).toContain('A*FcZiSpqpjYMAAAAAY8AAAAgAenh5AQ');
    expect(artis.command.execute).toHaveBeenCalledWith('selection.set', { newSelectedIds: [htmlCard.id] });
    expect(startRealHtmlStreamDebugMockFlow).not.toHaveBeenCalled();

    consoleLog.mockRestore();
  });

  it('does not expose Google Stitch stream as a top-level debug card', () => {
    const item = createDesignSystemMenuItems(createMockArtis() as never)?.find(
      candidate => candidate && 'key' in candidate && candidate.key === 'insert-google-stitch-html-stream-debug-card',
    );

    expect(item).toBeUndefined();
  });
});

describe('DESIGN_SYSTEM_DEMO_SCENARIO_GROUPS', () => {
  it('exposes every legacy design-system example to the Artis test panel', () => {
    expect(DESIGN_SYSTEM_DEMO_SCENARIO_GROUPS.map(group => [
      group.key,
      group.scenarios.map(scenario => scenario.key),
    ])).toEqual([
      ['cards-and-streams', [
        'design-system-patch',
        'html-stream-debug',
        'ordinary-html-stream',
        'final-design-system',
        'natural-agent-stream',
      ]],
      ['selected-html-actions', [
        'design-mode-enter',
        'design-mode-save',
        'design-mode-exit',
        'export-html',
      ]],
      ['production-cases', [
        'google-stitch',
        'real-meituan-stream',
        'real-meituan-final',
      ]],
    ]);
  });

  it('does not emit AntD messages when invoked by the Artis test panel', () => {
    vi.clearAllMocks();
    const exportScenario = DESIGN_SYSTEM_DEMO_SCENARIO_GROUPS
      .flatMap(group => group.scenarios)
      .find(scenario => scenario.key === 'export-html');

    if (!exportScenario) {
      throw new Error('export-html scenario not found');
    }

    exportScenario.run(createMockArtis({ selectedItems: [] }) as never);

    expect(message.warning).not.toHaveBeenCalled();
  });
});
