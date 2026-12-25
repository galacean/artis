import {
  DESIGN_MD_COLOR_THEME_OPTIONS,
  DESIGN_MD_CORNER_RADIUS_THEME_OPTIONS,
  generateThemeFromSeed,
  updateThemeColor,
  updateThemeTypographyProfile,
  updateThemeTypographyTheme,
  updateThemeCornerRadius,
  updateThemeCornerRadiusValue,
  updateThemeFontRole,
} from '@galacean/design-system';
import type {
  DesignMdColorPalette,
  DesignMdColorPaletteKey,
  DesignMdGeneratedColorThemeId,
  DesignMdTypographyConstraints,
  DesignMdTypographyThemeId,
  DesignMdCornerRadiusThemeId,
  DesignMdEditableCornerRadiusKey,
  DesignMdFontRole,
  DesignMdThemeMode,
  DesignMdPaletteToken,
  ParsedDesignMd,
} from '@galacean/design-system';
import { queryFontFamilies } from '@galacean/design-system/fonts';
import type { FontRole } from '@galacean/design-system/fonts';

import type {
  DesignSystemGeneratedColorThemeOption,
  DesignSystemCornerRadiusThemeOption,
  DesignSystemFontRoleOption,
  DesignSystemPaletteEntry,
  DesignSystemPaletteRowMeta,
  DesignSystemPreviewTheme,
} from '../types';

/** The default row order of the palette matches the color role information. */
export const PALETTE_ROW_META: Record<DesignMdColorPaletteKey, DesignSystemPaletteRowMeta> = {
  primary: { label: 'Primary', detail: '主色' },
  secondary: { label: 'Secondary', detail: '辅助色' },
  tertiary: { label: 'Tertiary', detail: '点缀色' },
  neutral: { label: 'Neutral', detail: '中性色' },
};

export type EditableRadiusUnit = 'px' | 'rem'

/** @hidden */
export function parseRadiusLength (input: string): { value: number; unit: EditableRadiusUnit } {
  const match = /^(-?(?:\d+\.?\d*|\.\d+))\s*(px|rem)$/i.exec(input.trim());

  if (!match) {
    return { value: Number.parseFloat(input) || 0, unit: 'px' };
  }

  return {
    value: Number.parseFloat(match[1]),
    unit: match[2].toLowerCase() as EditableRadiusUnit,
  };
}

/** Create an editable theme for design preview. */
export function createPreviewTheme (parsed: ParsedDesignMd): DesignSystemPreviewTheme {
  return parsed.theme;
}

/** Find the generated color scheme corresponding to the current theme. */
export function currentGeneratedColorTheme (
  theme: DesignSystemPreviewTheme,
): DesignMdGeneratedColorThemeId {
  return DESIGN_MD_COLOR_THEME_OPTIONS.some(option => option.id === theme.colorTheme.id)
    ? theme.colorTheme.id as DesignMdGeneratedColorThemeId
    : 'fidelity';
}

/** Change the seed color and regenerate associated colors. */
export function updateThemeSeedColor (
  theme: DesignSystemPreviewTheme,
  color: string,
): DesignSystemPreviewTheme {
  return preserveTypography(theme, generateThemeFromSeed({
    seedColor: color,
    mode: theme.mode,
    colorTheme: currentGeneratedColorTheme(theme),
    typographyProfile: theme.typographyProfile,
    font: theme.font,
    cornerRadius: theme.cornerRadius,
  }));
}

/** Switch to light/dark theme for preview mode. */
export function updatePreviewThemeMode (
  theme: DesignSystemPreviewTheme,
  mode: DesignMdThemeMode,
): DesignSystemPreviewTheme {
  return preserveTypography(theme, generateThemeFromSeed({
    seedColor: theme.seedColor,
    mode,
    colorTheme: currentGeneratedColorTheme(theme),
    typographyProfile: theme.typographyProfile,
    font: theme.font,
    cornerRadius: theme.cornerRadius,
  }));
}

/** Apply the selected color scheme to the preview theme. */
export function updatePreviewColorTheme (
  theme: DesignSystemPreviewTheme,
  colorTheme: DesignMdGeneratedColorThemeId,
): DesignSystemPreviewTheme {
  return preserveTypography(theme, generateThemeFromSeed({
    seedColor: theme.seedColor,
    mode: theme.mode,
    colorTheme,
    font: theme.font,
    cornerRadius: theme.cornerRadius,
  }));
}

/** Modify the palette to specify a color and return the updated preview theme. */
export function updatePreviewPaletteColor (
  theme: DesignSystemPreviewTheme,
  colorKey: DesignMdColorPaletteKey,
  color: string,
): DesignSystemPreviewTheme {
  return updateThemeColor({
    theme,
    colorKey,
    color,
  });
}

/** Update the preview theme based on the new layout preferences. */
export function updatePreviewTypographyProfile (
  theme: DesignSystemPreviewTheme,
  profile: Partial<DesignMdTypographyConstraints>,
): DesignSystemPreviewTheme {
  return updateThemeTypographyProfile({ theme, profile });
}

export function updatePreviewTypographyTheme (
  theme: DesignSystemPreviewTheme,
  typographyTheme: DesignMdTypographyThemeId,
): DesignSystemPreviewTheme {
  return updateThemeTypographyTheme({ theme, typographyTheme });
}

/** Replace the font used for a specific purpose in the preview theme. */
export function updatePreviewFontRole (
  theme: DesignSystemPreviewTheme,
  role: DesignMdFontRole,
  family: string,
): DesignSystemPreviewTheme {
  return updateThemeFontRole({ theme, role, family });
}

/** Apply rounded corners to the preview theme. */
export function updatePreviewCornerRadiusTheme (
  theme: DesignSystemPreviewTheme,
  cornerRadiusTheme: DesignMdCornerRadiusThemeId,
): DesignSystemPreviewTheme {
  return updateThemeCornerRadius({ theme, cornerRadiusTheme });
}

/** Adjust the rounded corners of the specified size in the preview theme independently. */
export function updatePreviewCornerRadiusValue (
  theme: DesignSystemPreviewTheme,
  key: DesignMdEditableCornerRadiusKey,
  value: string,
): DesignSystemPreviewTheme {
  return updateThemeCornerRadiusValue({ theme, key, value });
}

/** Find the preset that matches the current rounded setting. */
export function currentCornerRadiusTheme (
  theme: DesignSystemPreviewTheme,
): DesignMdCornerRadiusThemeId | 'custom' {
  const match = DESIGN_MD_CORNER_RADIUS_THEME_OPTIONS.find(option => (
    Object.entries(option.cornerRadius).every(([key, value]) => (
      theme.cornerRadius[key as keyof typeof theme.cornerRadius] === value
    ))
  ));

  return match?.id ?? 'custom';
}

/** Get the preset radius for the theme panel. */
export function getCornerRadiusThemeOptions (): DesignSystemCornerRadiusThemeOption[] {
  return DESIGN_MD_CORNER_RADIUS_THEME_OPTIONS.map(option => ({
    id: option.id,
    name: option.name,
    radius: option.cornerRadius.value,
    cornerRadius: option.cornerRadius,
  }));
}

/** Get the available fonts for a specified font role. */
export function getFontRoleOptions (
  role: DesignMdFontRole,
  search = '',
): DesignSystemFontRoleOption[] {
  const catalogRole: Record<DesignMdFontRole, FontRole> = {
    headline: 'heading',
    body: 'body',
    label: 'label',
  };

  return queryFontFamilies({ search, role: catalogRole[role], limit: 30 })
    .map(match => ({ role, family: match.font }));
}

/** Extract the main, secondary, and tertiary color values from the preview theme. */
export function splitSwatchColors (theme: DesignSystemPreviewTheme): string[] {
  return [
    theme.colorPalette.primary.value,
    theme.colorPalette.secondary.value,
    theme.colorPalette.tertiary.value,
  ];
}

/** Convert the preview theme color palette to a capital color draft mapping table. */
export function colorDraftsFromTheme (
  theme: DesignSystemPreviewTheme,
): Record<DesignMdColorPaletteKey, string> {
  return Object.fromEntries(
    paletteEntries(theme.colorPalette).map(([key, token]) => [key, token.value.toUpperCase()]),
  ) as Record<DesignMdColorPaletteKey, string>;
}

/** Organize the theme color by role into a list that can be used to display a palette. */
export function paletteEntries (palette: DesignMdColorPalette): DesignSystemPaletteEntry[] {
  return Object.entries(palette) as [DesignMdColorPaletteKey, DesignMdPaletteToken][];
}

/** Check if a string is a 3-digit or 6-digit hexadecimal color value. */
export function isHexColor (value: string): boolean {
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim());
}

/** Get color options that are applicable to the current theme. */
export function getGeneratedColorThemeOptions (
  theme: DesignSystemPreviewTheme,
): DesignSystemGeneratedColorThemeOption[] {
  return DESIGN_MD_COLOR_THEME_OPTIONS.map(option => ({
    ...option,
    colors: splitSwatchColors(generateThemeFromSeed({
      seedColor: theme.seedColor,
      mode: theme.mode,
      colorTheme: option.id,
      typographyProfile: theme.typographyProfile,
      font: theme.font,
      cornerRadius: theme.cornerRadius,
    })),
  }));
}

function preserveTypography (
  current: DesignSystemPreviewTheme,
  next: DesignSystemPreviewTheme,
): DesignSystemPreviewTheme {
  return {
    ...next,
    typographyProfile: current.typographyProfile,
    typographyTheme: current.typographyTheme,
    font: current.font,
  };
}
