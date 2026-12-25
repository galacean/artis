import { describe, expect, it, vi } from 'vitest';

import type { CardHTML, CardHTMLInlineContent } from '@galacean/artis';
import type { CardItem } from '@galacean/artis';
import {
  createDesignSystemDemoCardTypeConfigs,
  refreshDesignSystemDemoCards,
  registerDesignSystemDemoCardTypes,
} from './card-types';
import { UI_AGENT_CARD_TYPE } from './constants';

const { createDesignSystemCardContent } = vi.hoisted(() => ({
  createDesignSystemCardContent: vi.fn(() => ({
    cleanup: vi.fn(),
    kind: 'dom' as const,
    patch: vi.fn(),
    render: vi.fn(),
  })),
}));

vi.mock('@galacean/design-system-ui', async importOriginal => ({
  ...await importOriginal<typeof import('@galacean/design-system-ui')>(),
  createDesignSystemCardContent,
}));

function createMockHtmlCardItem (extensions: Record<string, unknown> = {}) {
  const extensionMap = { ...extensions };

  return {
    cardType: UI_AGENT_CARD_TYPE.HTML.type,
    getExtension: vi.fn((key: string) => extensionMap[key]),
    setExtensions: vi.fn((next: Record<string, unknown>) => {
      Object.assign(extensionMap, next);
    }),
  };
}

function createMockDesignSystemCardItem (id: string) {
  return {
    cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
    getExtension: vi.fn(() => undefined),
    id,
    setExtensions: vi.fn(),
  };
}

function getHtmlCardHTML (item: ReturnType<typeof createMockHtmlCardItem>): CardHTML {
  const config = createDesignSystemDemoCardTypeConfigs().find(
    candidate => candidate.type === UI_AGENT_CARD_TYPE.HTML.type,
  );
  const html = config?.html?.(item as unknown as CardItem);

  if (!html) {
    throw new Error('HTML card renderer returned empty content');
  }

  return html;
}

function expectInlineContent (content: CardHTML['content']): asserts content is CardHTMLInlineContent {
  expect(content.kind).toBe('inline');
}

function createStreamWindow () {
  const open = vi.fn();
  const write = vi.fn();
  const document = {
    addEventListener: vi.fn(),
    close: vi.fn(),
    defaultView: {},
    open,
    querySelectorAll: vi.fn(() => []),
    readyState: 'interactive',
    write,
  };

  return {
    contentWindow: { document, postMessage: vi.fn() } as unknown as Window,
    open,
    write,
  };
}

describe('design system demo card type registration', () => {
  it('passes each card id through to isolate independently mounted previews', () => {
    const config = createDesignSystemDemoCardTypeConfigs().find(
      candidate => candidate.type === UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
    );
    const firstItem = createMockDesignSystemCardItem('design-card-first');
    const secondItem = createMockDesignSystemCardItem('design-card-second');

    config?.html?.(firstItem as unknown as CardItem);
    config?.html?.(secondItem as unknown as CardItem);

    expect(createDesignSystemCardContent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ cardId: 'design-card-first' }),
    );
    expect(createDesignSystemCardContent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cardId: 'design-card-second' }),
    );
  });

  it('replaces existing registrations with the two canonical card renderers', () => {
    const existing = new Set<string>([
      UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
      UI_AGENT_CARD_TYPE.HTML.type,
    ]);
    const registry = {
      has: vi.fn((type: string) => existing.has(type)),
      registerMany: vi.fn((configs: ReturnType<typeof createDesignSystemDemoCardTypeConfigs>) => configs.length),
      unregister: vi.fn((type: string) => existing.delete(type)),
    };

    expect(registerDesignSystemDemoCardTypes(registry)).toBe(2);
    expect(registry.unregister).toHaveBeenCalledTimes(2);
  });

  it('refreshes only DesignSystem cards through the native Artis interfaces', () => {
    const refresh = vi.fn(() => true);
    const artis = {
      element: {
        getSchemas: vi.fn(() => [
          {
            id: 'design-system-card',
            type: 'card',
            property: { cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type },
          },
          {
            id: 'html-card',
            type: 'card',
            property: { cardType: UI_AGENT_CARD_TYPE.HTML.type },
          },
          {
            id: 'text-item',
            type: 'text',
            property: {},
          },
        ]),
      },
      htmlCard: { refresh },
    };

    expect(refreshDesignSystemDemoCards(artis as never)).toBe(1);
    expect(refresh).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledWith('design-system-card');
  });

  it('streams every chunk into one document and persists structured source', () => {
    const item = createMockHtmlCardItem({
      htmlDocumentMode: 'view',
      htmlDocumentPhase: 'prefill',
      htmlDocumentPreview: '<!doctype html><html><body>loading</body></html>',
      htmlLogicalViewport: { height: 667, width: 375 },
    });
    const html = getHtmlCardHTML(item);

    expectInlineContent(html.content);
    const { contentWindow, open, write } = createStreamWindow();
    const context = { contentWindow, refresh: vi.fn() } as never;

    expect(html.content.patch?.({
      htmlChunk: '<!doctype html><html><head></head><body><img data-hm-html-picture-key="hero" src="loading://hero">',
      kind: 'html-stream-chunk',
      replacements: { hero: 'https://cdn.example.com/hero.png' },
      revision: 1,
    }, context)).toBe(true);
    expect(html.content.patch?.({
      htmlChunk: '</body></html>',
      kind: 'html-stream-chunk',
      revision: 2,
    }, context)).toBe(true);
    expect(html.content.patch?.({
      done: true,
      kind: 'html-stream-complete',
      revision: 3,
    }, context)).toBe(true);
    expect(html.content.patch?.({
      done: true,
      kind: 'html-stream-finalize',
    }, context)).toBe(true);

    expect(open).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenCalledWith(
      expect.stringContaining('"logicalViewport":{"height":667,"width":375}'),
    );
    const persisted = item.setExtensions.mock.calls
      .findLast(call => call[0].htmlDocumentSource)?.[0].htmlDocumentSource;

    expect(persisted).toMatchObject({
      agentHtml: expect.stringContaining('loading://hero'),
      logicalViewport: { height: 667, width: 375 },
      resolvedHtml: expect.stringContaining('https://cdn.example.com/hero.png'),
      revision: 3,
    });
    expect(item.setExtensions).toHaveBeenCalledWith(expect.objectContaining({
      htmlDocumentPhase: 'final',
      htmlDocumentMode: 'view',
    }));
  });

  it('restores a completed card directly from resolved source', () => {
    const item = createMockHtmlCardItem({
      htmlDocumentMode: 'view',
      htmlDocumentPhase: 'final',
      htmlDocumentPreview: '<html><body>loading</body></html>',
      htmlDocumentSource: {
        agentHtml: '<html><body>Agent</body></html>',
        logicalViewport: { height: 667, width: 375 },
        resolvedHtml: '<html><body>Resolved</body></html>',
        revision: 4,
      },
      htmlLogicalViewport: { height: 667, width: 375 },
    });
    const html = getHtmlCardHTML(item);

    expectInlineContent(html.content);

    expect(html.content.html).toContain('Resolved');
    expect(html.content.html).not.toContain('loading');
    expect(html.content.html).not.toContain('data-hm-stream-runtime');
  });

  it('keeps Artis auto height enabled with a stable top anchor', () => {
    const config = createDesignSystemDemoCardTypeConfigs().find(
      candidate => candidate.type === UI_AGENT_CARD_TYPE.HTML.type,
    );

    expect(config).toMatchObject({ autoHeight: true, autoHeightAnchor: 'top' });
  });
});
