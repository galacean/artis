import { describe, expect, it, vi } from 'vitest';
import { CardItem } from '@galacean/artis';
import { updateThemeFontRole } from '@galacean/design-system';
import {
  updateThemeSeedColor,
} from '@galacean/design-system-ui';
import { createHtmlStreamLoadingPreviewDocument } from './demo-html-prototype';

import {
  DESIGN_SYSTEM_CARD_EXTENSION_KEYS,
  UI_AGENT_CARD_TYPE,
} from './constants';
import { createDefaultDesignSystemSourceState } from './design-system-source';
import {
  applyDesignSystemThemeToHtmlCards,
  saveDesignSystemThemeToCard,
} from './theme-application';
import {
  createGoogleStitchHtmlStreamCanonicalInitialDocument,
  createRealMeituanFinalHtmlDocument,
} from './patch-flow';

const TEST_LOGICAL_VIEWPORT = { height: 520, width: 760 };

function createCardItem ({
  cardType,
  extension,
  id,
}: {
  cardType: string;
  extension?: Record<string, unknown>;
  id: string;
}) {
  return new CardItem({
    extension,
    id,
    isCoreEditable: true,
    name: id,
    property: {
      cardType,
      height: 360,
      position: [0, 0],
      width: 480,
    },
  });
}

function createMockArtis (items: CardItem[]) {
  const patch = vi.fn(() => true);
  const refresh = vi.fn();
  const setItemExtension = vi.fn((id: string, extension: Record<string, unknown>) => {
    const item = items.find(candidate => candidate.id === id);

    if (!item) {
      return false;
    }
    item.setExtensions(extension);

    return true;
  });

  return {
    htmlCard: { patch, refresh },
    operations: {
      getItems: vi.fn(() => items),
      setItemExtension,
    },
  };
}

describe('design system theme application', () => {
  it('saves edited theme into the design system card source', () => {
    const source = createDefaultDesignSystemSourceState();
    const designCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
      id: 'design-card',
    });
    const artis = createMockArtis([designCard]);
    const theme = updateThemeSeedColor(source.theme, '#08A750');

    const saved = saveDesignSystemThemeToCard({
      cardId: designCard.id,
      artis: artis as never,
      state: source,
      theme,
    });

    expect(saved.theme.seedColor).toBe('#08a750');
    const savedSource = designCard.getExtension(DESIGN_SYSTEM_CARD_EXTENSION_KEYS.source) as typeof source;

    expect(savedSource.phase).toBe('final');
    expect(savedSource.theme).toMatchObject({
      seedColor: '#08a750',
    });
    expect(savedSource.lint.tailwindConfig?.theme?.extend?.colors?.primary?.toLowerCase()).toBe(
      saved.theme.semantic.primary.toLowerCase(),
    );
    expect(artis.htmlCard.refresh).toHaveBeenCalledWith(designCard.id);
  });

  it('does not infer theme targets from demo mock metadata', () => {
    const source = createDefaultDesignSystemSourceState();
    const designCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
      id: 'design-card',
    });
    const htmlCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      extension: {
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: 'html-patch',
        html: createHtmlStreamLoadingPreviewDocument({ logicalViewport: TEST_LOGICAL_VIEWPORT }),
      },
      id: 'html-card',
    });
    const unrelatedHtmlCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      extension: {
        html: '<!doctype html><html><body>plain</body></html>',
      },
      id: 'other-html-card',
    });
    const artis = createMockArtis([designCard, htmlCard, unrelatedHtmlCard]);
    const saved = saveDesignSystemThemeToCard({
      cardId: designCard.id,
      artis: artis as never,
      state: source,
      theme: updateThemeSeedColor(source.theme, '#08A750'),
    });

    const count = applyDesignSystemThemeToHtmlCards({
      artis: artis as never,
      source: saved.source,
    });

    expect(count).toBe(0);
    expect(artis.htmlCard.patch).not.toHaveBeenCalledWith(htmlCard.id, expect.anything());
  });

  it('applies saved theme to HTML cards in the same agent requirement batch', () => {
    const source = createDefaultDesignSystemSourceState();
    const requirementId = 'REQ_insert_design_batch';
    const designCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
      extension: {
        uiAgentCard: {
          artifactType: 'design-system',
          requirementId,
        },
      },
      id: 'design-card',
    });
    const batchHtmlCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      extension: {
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: 'agent-insert-design-html',
        html: createHtmlStreamLoadingPreviewDocument({ logicalViewport: TEST_LOGICAL_VIEWPORT }),
        uiAgentCard: {
          artifactType: 'html',
          requirementId,
        },
      },
      id: 'batch-html-card',
    });
    const otherBatchHtmlCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      extension: {
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: 'agent-insert-design-html',
        html: createHtmlStreamLoadingPreviewDocument({ logicalViewport: TEST_LOGICAL_VIEWPORT }),
        uiAgentCard: {
          artifactType: 'html',
          requirementId: 'REQ_other_batch',
        },
      },
      id: 'other-batch-html-card',
    });
    const artis = createMockArtis([designCard, batchHtmlCard, otherBatchHtmlCard]);
    const saved = saveDesignSystemThemeToCard({
      cardId: designCard.id,
      artis: artis as never,
      state: source,
      theme: updateThemeSeedColor(source.theme, '#08A750'),
    });

    const count = applyDesignSystemThemeToHtmlCards({
      requirementId,
      artis: artis as never,
      source: saved.source,
    });

    expect(count).toBe(1);
    expect(artis.htmlCard.patch).toHaveBeenCalledWith(
      batchHtmlCard.id,
      expect.objectContaining({
        tailwindConfig: expect.any(Object),
      }),
    );
    expect(artis.htmlCard.patch).not.toHaveBeenCalledWith(
      otherBatchHtmlCard.id,
      expect.anything(),
    );
  });

  it('applies saved theme to Tailwind-backed Google Stitch HTML cards through config', () => {
    const source = createDefaultDesignSystemSourceState();
    const requirementId = 'REQ_google_stitch_html_stream_batch';
    const stitchHtmlCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      extension: {
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: 'agent-insert-google-stitch-html-stream-html',
        html: createGoogleStitchHtmlStreamCanonicalInitialDocument(),
        uiAgentCard: {
          artifactType: 'html',
          requirementId,
        },
      },
      id: 'stitch-html-card',
    });
    const artis = createMockArtis([stitchHtmlCard]);
    const themeWithWebFont = updateThemeFontRole({
      family: 'Playfair Display',
      role: 'headline',
      theme: updateThemeSeedColor(source.theme, '#08A750'),
    });
    const saved = saveDesignSystemThemeToCard({
      cardId: 'design-card',
      artis: artis as never,
      state: source,
      theme: themeWithWebFont,
    });

    const count = applyDesignSystemThemeToHtmlCards({
      requirementId,
      artis: artis as never,
      source: saved.source,
    });

    expect(count).toBe(1);
    expect(artis.htmlCard.patch).toHaveBeenCalledWith(
      stitchHtmlCard.id,
      expect.objectContaining({
        fontStylesheets: expect.arrayContaining([
          expect.stringContaining('https://fonts.googleapis.com/css2?family=Playfair+Display:'),
        ]),
        tailwindConfig: expect.any(Object),
      }),
    );
    expect(artis.htmlCard.refresh).toHaveBeenCalledWith(stitchHtmlCard.id);
  });

  it('applies saved theme to production Meituan HTML through the same canonical config path', () => {
    const source = createDefaultDesignSystemSourceState();
    const requirementId = 'REQ_real_meituan_html_stream';
    const meituanHtmlCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      extension: {
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: 'html-patch',
        html: createRealMeituanFinalHtmlDocument(),
        uiAgentCard: {
          artifactType: 'html',
          requirementId,
        },
      },
      id: 'meituan-html-card',
    });
    const artis = createMockArtis([meituanHtmlCard]);
    const saved = saveDesignSystemThemeToCard({
      cardId: 'design-card',
      artis: artis as never,
      state: source,
      theme: updateThemeSeedColor(source.theme, '#08A750'),
    });

    const count = applyDesignSystemThemeToHtmlCards({
      requirementId,
      artis: artis as never,
      source: saved.source,
    });

    expect(count).toBe(1);
    expect(artis.htmlCard.patch).toHaveBeenCalledWith(
      meituanHtmlCard.id,
      expect.objectContaining({
        tailwindConfig: expect.any(Object),
      }),
    );
    expect(artis.htmlCard.refresh).toHaveBeenCalledWith(meituanHtmlCard.id);
  });

  it('ignores ordinary HTML cards outside the target group', () => {
    const source = createDefaultDesignSystemSourceState();
    const htmlCard = createCardItem({
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      extension: {
        html: createHtmlStreamLoadingPreviewDocument({ logicalViewport: TEST_LOGICAL_VIEWPORT }),
      },
      id: 'html-card',
    });
    const artis = createMockArtis([htmlCard]);
    const saved = saveDesignSystemThemeToCard({
      cardId: 'design-card',
      artis: artis as never,
      state: source,
      theme: updateThemeSeedColor(source.theme, '#08A750'),
    });

    const count = applyDesignSystemThemeToHtmlCards({
      artis: artis as never,
      source: saved.source,
    });

    expect(count).toBe(0);
    expect(artis.htmlCard.patch).not.toHaveBeenCalledWith(
      htmlCard.id,
      expect.anything(),
    );
  });
});
