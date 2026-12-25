import {
  applyDesignSystemPatchToSourceState,
  applyDesignSystemThemeToSourceState,
  createDefaultDesignSystemSourceState,
  resolveDesignSystemSourceState,
} from '@galacean/design-system';
import type { DesignSystemSourceState } from '@galacean/design-system';
import type { CardItem } from '@galacean/artis';

import { DESIGN_SYSTEM_CARD_EXTENSION_KEYS } from './constants';

export type {
  DesignSystemFrontMatter,
  DesignSystemPatchEvent,
  DesignSystemPatchMode,
  DesignSystemSourceState,
} from '@galacean/design-system';

export { createDefaultDesignSystemSourceState };
export { applyDesignSystemThemeToSourceState };

export function createDesignSystemSourceExtension (
  source: DesignSystemSourceState,
) {
  return {
    [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.source]: source,
    [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.patchRevision]: Date.now(),
  };
}

export function getDesignSystemSourceState (item: CardItem): DesignSystemSourceState {
  const source = item.getExtension(DESIGN_SYSTEM_CARD_EXTENSION_KEYS.source);

  return resolveDesignSystemSourceState(isPlainRecord(source) ? source : {});
}

export function applyDesignSystemPatch (
  item: CardItem,
  patch: unknown,
): boolean {
  const nextState = applyDesignSystemPatchToSourceState(
    getDesignSystemSourceState(item),
    patch,
  );

  if (!nextState) {
    return false;
  }

  item.setExtensions({
    ...createDesignSystemSourceExtension(nextState),
  });

  return true;
}

function isPlainRecord (value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
