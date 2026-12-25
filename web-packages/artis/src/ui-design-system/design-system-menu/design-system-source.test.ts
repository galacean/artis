import { describe, expect, it } from 'vitest';
import { CardItem } from '@galacean/artis';
import { updateThemeSeedColor } from '@galacean/design-system-ui';

import { UI_AGENT_CARD_TYPE } from './constants';
import { UI_GENERATOR_ARTIFACT_EXTENSION_KEY } from './agent-protocol';
import {
  applyDesignSystemThemeToSourceState,
  createDefaultDesignSystemSourceState,
  createDesignSystemSourceExtension,
  getDesignSystemSourceState,
} from './design-system-source';

function createDesignSystemCard (extension: Record<string, unknown>) {
  return new CardItem({
    extension,
    id: 'design-card',
    isCoreEditable: true,
    name: 'DesignSystem',
    property: {
      cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
      height: 360,
      position: [0, 0],
      width: 480,
    },
  });
}

describe('design system source extension', () => {
  it('stores the source under one canonical extension field', () => {
    const source = createDefaultDesignSystemSourceState();
    const extension = createDesignSystemSourceExtension(source);

    expect(extension.designSystemSource).toMatchObject({
      phase: source.phase,
      theme: source.theme,
    });
    expect(extension).not.toHaveProperty('designSystemFrontMatter');
    expect(extension).not.toHaveProperty('designSystemLint');
    expect(extension).not.toHaveProperty('designSystemTheme');
  });

  it('reads canonical source before stale agent artifact metadata', () => {
    const originalSource = createDefaultDesignSystemSourceState();
    const themedSource = applyDesignSystemThemeToSourceState(
      originalSource,
      updateThemeSeedColor(originalSource.theme, '#08A750'),
    );
    const card = createDesignSystemCard({
      ...createDesignSystemSourceExtension(themedSource),
      [UI_GENERATOR_ARTIFACT_EXTENSION_KEY]: {
        artifactType: 'design-system',
        phase: originalSource.phase,
        requirementId: 'REQ_design',
        source: originalSource,
      },
    });

    expect(getDesignSystemSourceState(card).theme.seedColor).toBe('#08a750');
  });
});
