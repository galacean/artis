import { useCallback, useState } from 'react';
import type {
  DesignMdColorPaletteKey,
  DesignMdGeneratedColorThemeId,
  DesignMdThemeMode,
  DesignMdTypographyConstraints,
  DesignMdTypographyThemeId,
  DesignMdCornerRadiusThemeId,
  DesignMdEditableCornerRadiusKey,
  DesignMdFontRole,
} from '@galacean/design-system';

import type { DesignSystemThemePaletteProps } from '../types';
import { useDesignSystemColorDrafts } from './use-color-drafts';
import { useGeneratedColorThemeOptions } from './use-generated-color-theme-options';
import {
  currentGeneratedColorTheme,
  isHexColor,
  updatePreviewPaletteColor,
  updatePreviewColorTheme,
  updatePreviewThemeMode,
  updateThemeSeedColor,
  updatePreviewTypographyProfile,
  updatePreviewTypographyTheme,
  updatePreviewCornerRadiusTheme,
  updatePreviewCornerRadiusValue,
  updatePreviewFontRole,
} from '../utils/theme';

/** Provide a palette state and editing operations for custom theme panels. */
export function useThemePaletteController ({
  theme,
  onThemeChange,
}: Pick<DesignSystemThemePaletteProps, 'theme' | 'onThemeChange'>) {
  const [isColorThemeOpen, setIsColorThemeOpen] = useState(false);
  const { colorDrafts, setColorDraft } = useDesignSystemColorDrafts(theme);
  const colorThemeOptions = useGeneratedColorThemeOptions(theme);

  const updateSeedColor = useCallback((color: string) => {
    if (!isHexColor(color)) {
      return;
    }
    onThemeChange(updateThemeSeedColor(theme, color));
  }, [onThemeChange, theme]);

  const updateGeneratedTheme = useCallback((
    colorTheme: DesignMdGeneratedColorThemeId = currentGeneratedColorTheme(theme),
  ) => {
    onThemeChange(updatePreviewColorTheme(theme, colorTheme));
  }, [onThemeChange, theme]);

  const updateTypographyProfile = useCallback((profile: Partial<DesignMdTypographyConstraints>) => {
    onThemeChange(updatePreviewTypographyProfile(theme, profile));
  }, [onThemeChange, theme]);

  const updateTypographyTheme = useCallback((typographyTheme: DesignMdTypographyThemeId) => {
    onThemeChange(updatePreviewTypographyTheme(theme, typographyTheme));
  }, [onThemeChange, theme]);

  const updateFontRole = useCallback((role: DesignMdFontRole, family: string) => {
    onThemeChange(updatePreviewFontRole(theme, role, family));
  }, [onThemeChange, theme]);

  const updateCornerRadiusTheme = useCallback((cornerRadiusTheme: DesignMdCornerRadiusThemeId) => {
    onThemeChange(updatePreviewCornerRadiusTheme(theme, cornerRadiusTheme));
  }, [onThemeChange, theme]);

  const updateCornerRadiusValue = useCallback((key: DesignMdEditableCornerRadiusKey, value: string) => {
    onThemeChange(updatePreviewCornerRadiusValue(theme, key, value));
  }, [onThemeChange, theme]);

  const updateThemeMode = useCallback((mode: DesignMdThemeMode) => {
    if (mode === theme.mode) {
      return;
    }
    onThemeChange(updatePreviewThemeMode(theme, mode));
  }, [onThemeChange, theme]);

  const updatePaletteColor = useCallback((
    colorKey: DesignMdColorPaletteKey,
    color: string,
  ) => {
    if (!isHexColor(color)) {
      return;
    }
    onThemeChange(updatePreviewPaletteColor(theme, colorKey, color));
  }, [onThemeChange, theme]);

  const handlePaletteDraftChange = useCallback((
    colorKey: DesignMdColorPaletteKey,
    color: string,
  ) => {
    setColorDraft(colorKey, color);
    updatePaletteColor(colorKey, color);
  }, [setColorDraft, updatePaletteColor]);

  const handlePalettePickerChange = useCallback((
    colorKey: DesignMdColorPaletteKey,
    color: string,
  ) => {
    const normalizedColor = color.toUpperCase();

    setColorDraft(colorKey, normalizedColor);
    updatePaletteColor(colorKey, normalizedColor);
  }, [setColorDraft, updatePaletteColor]);

  return {
    colorDrafts,
    colorThemeOptions,
    handlePaletteDraftChange,
    handlePalettePickerChange,
    isColorThemeOpen,
    setIsColorThemeOpen,
    updateGeneratedTheme,
    updateCornerRadiusTheme,
    updateCornerRadiusValue,
    updateFontRole,
    updateThemeMode,
    updateTypographyProfile,
    updateTypographyTheme,
    updateSeedColor,
  };
}
