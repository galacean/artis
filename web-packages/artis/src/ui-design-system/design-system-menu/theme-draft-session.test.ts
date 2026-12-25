import { describe, expect, it, vi } from 'vitest';
import { updateThemeSeedColor } from '@galacean/design-system-ui';

import { DESIGN_SYSTEM_CARD_EXTENSION_KEYS } from './constants';
import { createDefaultDesignSystemSourceState } from './design-system-source';
import {
  createDesignSystemThemeDraftSession,
  markDesignSystemThemeDraftDirty,
  markDesignSystemThemeDraftSaved,
  restoreUnsavedDesignSystemThemeDraft,
} from './theme-draft-session';

describe('design system theme draft session', () => {
  it('does not restore a dirty draft without a full source snapshot', () => {
    const source = createDefaultDesignSystemSourceState();
    const session = markDesignSystemThemeDraftDirty(
      createDesignSystemThemeDraftSession('design-card', source.theme),
    );
    const artis = {
      htmlCard: { refresh: vi.fn(() => true) },
      operations: { setItemExtension: vi.fn(() => true) },
    };

    expect(restoreUnsavedDesignSystemThemeDraft(artis as never, session)).toBe(false);
    expect(artis.operations.setItemExtension).not.toHaveBeenCalled();
    expect(artis.htmlCard.refresh).not.toHaveBeenCalled();
  });

  it('does not restore after the draft has been saved', () => {
    const source = createDefaultDesignSystemSourceState();
    const savedTheme = updateThemeSeedColor(source.theme, '#08A750');
    const session = markDesignSystemThemeDraftSaved(
      markDesignSystemThemeDraftDirty(
        createDesignSystemThemeDraftSession('design-card', source.theme, source),
      ),
      savedTheme,
      source,
    );
    const artis = {
      htmlCard: { refresh: vi.fn(() => true) },
      operations: { setItemExtension: vi.fn(() => true) },
    };

    expect(restoreUnsavedDesignSystemThemeDraft(artis as never, session)).toBe(false);
    expect(artis.operations.setItemExtension).not.toHaveBeenCalled();
    expect(session.originalTheme).toBe(savedTheme);
  });

  it('restores the full source when the draft changed lint tailwindConfig', () => {
    const source = createDefaultDesignSystemSourceState();
    const session = markDesignSystemThemeDraftDirty(
      createDesignSystemThemeDraftSession('design-card', source.theme, source),
    );
    const artis = {
      htmlCard: { refresh: vi.fn(() => true) },
      operations: { setItemExtension: vi.fn(() => true) },
    };

    expect(restoreUnsavedDesignSystemThemeDraft(artis as never, session)).toBe(true);
    expect(artis.operations.setItemExtension).toHaveBeenCalledWith(
      'design-card',
      expect.objectContaining({
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.source]: expect.objectContaining({
          lint: source.lint,
          theme: source.theme,
        }),
      }),
    );
  });
});
