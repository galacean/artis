import type { DesignMdTheme } from '@galacean/design-system';
import type { Artis } from '@galacean/artis';

import { createDesignSystemSourceExtension } from './design-system-source';
import type { DesignSystemSourceState } from './design-system-source';

export type DesignSystemThemeDraftSession = {
  cardId: string;
  dirty: boolean;
  originalSource?: DesignSystemSourceState;
  originalTheme: DesignMdTheme;
}

export function createDesignSystemThemeDraftSession (
  cardId: string,
  originalTheme: DesignMdTheme,
  originalSource?: DesignSystemSourceState,
): DesignSystemThemeDraftSession {
  return {
    cardId,
    dirty: false,
    originalSource,
    originalTheme,
  };
}

export function markDesignSystemThemeDraftDirty (
  session: DesignSystemThemeDraftSession,
): DesignSystemThemeDraftSession {
  return {
    ...session,
    dirty: true,
  };
}

export function markDesignSystemThemeDraftSaved (
  session: DesignSystemThemeDraftSession,
  savedTheme: DesignMdTheme,
  savedSource?: DesignSystemSourceState,
): DesignSystemThemeDraftSession {
  return {
    cardId: session.cardId,
    dirty: false,
    originalSource: savedSource,
    originalTheme: savedTheme,
  };
}

export function restoreUnsavedDesignSystemThemeDraft (
  artis: Artis,
  session: DesignSystemThemeDraftSession | undefined,
): boolean {
  if (!session?.dirty) {
    return false;
  }

  if (!session.originalSource) {
    return false;
  }

  const restored = artis.operations.setItemExtension(
    session.cardId,
    createDesignSystemSourceExtension(session.originalSource),
  );

  if (!restored) {
    return false;
  }

  artis.htmlCard.refresh(session.cardId);

  return true;
}
