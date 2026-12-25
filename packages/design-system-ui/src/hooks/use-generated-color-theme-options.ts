import { useMemo } from 'react';

import type { DesignSystemPreviewTheme } from '../types';
import { getGeneratedColorThemeOptions } from '../utils/theme';

/** In a React component, retrieve color options based on the current theme. */
export function useGeneratedColorThemeOptions (theme: DesignSystemPreviewTheme) {
  return useMemo(
    () => getGeneratedColorThemeOptions(theme),
    [theme],
  );
}
