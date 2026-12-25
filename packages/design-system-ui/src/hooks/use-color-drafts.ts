import { useCallback, useEffect, useState } from 'react';
import type { DesignMdColorPaletteKey } from '@galacean/design-system';

import type { DesignSystemPreviewTheme } from '../types';
import { colorDraftsFromTheme } from '../utils/theme';

/** Maintain the color input that has not been submitted in a React component. */
export function useDesignSystemColorDrafts (theme: DesignSystemPreviewTheme) {
  const [colorDrafts, setColorDrafts] = useState(() => colorDraftsFromTheme(theme));

  useEffect(() => {
    setColorDrafts(colorDraftsFromTheme(theme));
  }, [theme]);

  const setColorDraft = useCallback((colorKey: DesignMdColorPaletteKey, color: string) => {
    setColorDrafts(drafts => ({
      ...drafts,
      [colorKey]: color,
    }));
  }, []);

  return {
    colorDrafts,
    setColorDraft,
  };
}
