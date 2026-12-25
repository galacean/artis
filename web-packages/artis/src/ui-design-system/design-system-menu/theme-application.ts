import {
  buildDesignSystemRuntimePayload,
  createThemeFontLoadPlan,
  createDesignSystemLintArtifactFromMarkdown,
  parseDesignMd,
  resolveDesignSystemSourceState,
  updateDesignSystemMarkdownTheme,
} from '@galacean/design-system';
import type { DesignMdTheme } from '@galacean/design-system';
import { isCardItem } from '@galacean/artis';
import type { Artis } from '@galacean/artis';

import {
  UI_AGENT_CARD_TYPE,
} from './constants';
import type { DesignSystemSourceState } from './design-system-source';
import { createDesignSystemSourceExtension } from './design-system-source';
import {
  getUiAgentRequirementId,
} from './agent-protocol';
import { resolveFontStylesheetUrls } from '../../../../font-stylesheets';

function getDesignSystemMarkdown (state: DesignSystemSourceState): string {
  return state.lint.documentSections?.map(section => section.content).join('\n\n') || '';
}

function isThemeTargetHtmlCard (item: unknown, requirementId?: string) {
  return (
    Boolean(requirementId) &&
    isCardItem(item) &&
    item.cardType === UI_AGENT_CARD_TYPE.HTML.type &&
    getUiAgentRequirementId(item) === requirementId
  );
}

function updateDesignSystemCardSource ({
  artis,
  cardId,
  source,
}: {
  cardId: string;
  artis: Artis;
  source: DesignSystemSourceState;
}) {
  artis.operations.setItemExtension(cardId, {
    ...createDesignSystemSourceExtension(source),
  });
  artis.htmlCard.refresh(cardId);
}

export function saveDesignSystemThemeToCard ({
  cardId,
  artis,
  state,
  theme,
}: {
  cardId: string;
  artis: Artis;
  state: DesignSystemSourceState;
  theme: DesignMdTheme;
}) {
  const nextMarkdown = updateDesignSystemMarkdownTheme(
    getDesignSystemMarkdown(state),
    theme,
  );
  const nextLint = createDesignSystemLintArtifactFromMarkdown(nextMarkdown);
  const nextParsed = parseDesignMd(nextLint);
  const nextSource = resolveDesignSystemSourceState({
    frontMatter: nextLint.tokens,
    lint: nextLint,
    phase: 'final',
    theme: nextParsed.theme,
  });

  updateDesignSystemCardSource({
    cardId,
    artis,
    source: nextSource,
  });

  return {
    markdown: nextMarkdown,
    parsed: nextParsed,
    source: nextSource,
    theme: nextParsed.theme,
  };
}

export function applyDesignSystemThemeToHtmlCards ({
  requirementId,
  artis,
  source,
}: {
  requirementId?: string;
  artis: Artis;
  source: DesignSystemSourceState;
}) {
  const parsed = parseDesignMd(source.lint);
  let appliedCount = 0;

  artis.operations.getItems().forEach(item => {
    if (!isThemeTargetHtmlCard(item, requirementId)) {
      return;
    }
    const runtimePayload = buildDesignSystemRuntimePayload(
      parsed,
      source.theme,
    );
    const payload = {
      ...runtimePayload,
      fontStylesheets: resolveFontStylesheetUrls(
        createThemeFontLoadPlan(source.theme.font),
      ),
    };

    if (!artis.htmlCard.patch(item.id, payload)) {
      return;
    }
    artis.htmlCard.refresh(item.id);
    appliedCount += 1;
  });

  return appliedCount;
}
