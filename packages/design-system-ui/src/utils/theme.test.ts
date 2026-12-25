import { describe, expect, it } from 'vitest';
import {
  createThemeFontLoadPlan,
  generateThemeFromSeed,
  generateTypographyProfile,
} from '@galacean/design-system';

import {
  currentGeneratedColorTheme,
  currentCornerRadiusTheme,
  getGeneratedColorThemeOptions,
  getCornerRadiusThemeOptions,
  isHexColor,
  parseRadiusLength,
  splitSwatchColors,
  updatePreviewThemeMode,
  updatePreviewPaletteColor,
  updateThemeSeedColor,
  updatePreviewTypographyProfile,
  updatePreviewFontRole,
  updatePreviewCornerRadiusTheme,
  updatePreviewCornerRadiusValue,
} from './theme';

describe('design-system-ui theme utilities', () => {
  it('updates generated seed themes while preserving shape options', () => {
    const theme = generateThemeFromSeed({
      seedColor: '#345DFF',
      colorTheme: 'expressive',
      cornerRadius: {
        value: '14px',
      },
      font: {
        headline: 'Alibaba PuHuiTi',
      },
    });
    const nextTheme = updateThemeSeedColor(theme, '#08A750');

    expect(nextTheme.seedColor).toBe('#08a750');
    expect(nextTheme.colorTheme.id).toBe('expressive');
    expect(nextTheme.cornerRadius.value).toBe('14px');
    expect(nextTheme.font.headline).toBe('Alibaba PuHuiTi');
    expect(nextTheme.typographyProfile.customized).toBe(true);
    expect(nextTheme).not.toHaveProperty('fontLoadPlan');
    expect(createThemeFontLoadPlan(nextTheme.font).families.map(entry => entry.family))
      .toContain(nextTheme.font.body.split(',')[0]);
  });

  it('updates a single palette color as a manual theme', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF' });
    const nextTheme = updatePreviewPaletteColor(theme, 'secondary', '#123456');

    expect(nextTheme.colorTheme).toMatchObject({
      id: 'custom',
      source: 'manual',
    });
    expect(nextTheme.colorPalette.secondary.value).toBe('#123456');
  });

  it('switches between light and dark generated themes while preserving editor choices', () => {
    const theme = generateThemeFromSeed({
      seedColor: '#345DFF',
      colorTheme: 'vibrant',
      cornerRadius: {
        value: '14px',
      },
      font: {
        headline: 'Alibaba PuHuiTi',
      },
    });
    const darkTheme = updatePreviewThemeMode(theme, 'dark');

    expect(darkTheme.mode).toBe('dark');
    expect(darkTheme.seedColor).toBe(theme.seedColor);
    expect(darkTheme.colorTheme.id).toBe('vibrant');
    expect(darkTheme.cornerRadius.value).toBe('14px');
    expect(darkTheme.font.headline).toBe('Alibaba PuHuiTi');
    expect(darkTheme.semantic.surface).not.toBe(theme.semantic.surface);
    expect(darkTheme.semantic.background).not.toBe(theme.semantic.background);
  });

  it('creates generated theme swatches for every selectable theme', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF' });
    const options = getGeneratedColorThemeOptions(theme);

    expect(options.map(option => option.id)).toEqual([
      'fidelity',
      'tonalSpot',
      'vibrant',
      'expressive',
      'content',
    ]);
    expect(options.every(option => option.colors.length === 3)).toBe(true);
    expect(splitSwatchColors(theme)).toHaveLength(3);
  });

  it('falls back to fidelity when the current theme is manually edited', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF' });
    const manualTheme = updatePreviewPaletteColor(theme, 'primary', '#654321');

    expect(currentGeneratedColorTheme(manualTheme)).toBe('fidelity');
  });

  it('validates three and six digit hex colors', () => {
    expect(isHexColor('#123')).toBe(true);
    expect(isHexColor('#123456')).toBe(true);
    expect(isHexColor('123456')).toBe(false);
    expect(isHexColor('#12345g')).toBe(false);
  });

  it('updates typography dimensions while preserving color editor choices', () => {
    const theme = generateThemeFromSeed({
      seedColor: '#345DFF',
      colorTheme: 'vibrant',
      typographyProfile: { tone: 'neutral' },
      cornerRadius: { value: '14px' },
    });
    const profile = { tone: 'vintage' as const, reading: 'long-form' as const, familyPreference: 'serif' as const };
    const nextTheme = updatePreviewTypographyProfile(theme, profile);

    expect(nextTheme.typographyProfile).toMatchObject({ ...profile, customized: false });
    expect(nextTheme.font.headline).toBe(generateTypographyProfile(profile).font.headline);
    expect(nextTheme.seedColor).toBe(theme.seedColor);
    expect(nextTheme.colorTheme).toEqual(theme.colorTheme);
    expect(nextTheme.colorPalette).toEqual(theme.colorPalette);
    expect(nextTheme.cornerRadius).toEqual(theme.cornerRadius);
  });

  it('preserves the active typography profile across seed and mode changes', () => {
    const theme = generateThemeFromSeed({
      seedColor: '#345DFF',
      typographyProfile: { tone: 'professional' },
    });

    expect(updateThemeSeedColor(theme, '#08A750').typographyProfile.tone).toBe('professional');
    expect(updatePreviewThemeMode(theme, 'dark').typographyProfile.tone).toBe('professional');
  });

  it('updates individual font roles and exposes searchable catalog matches', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF' });
    const updated = updatePreviewFontRole(theme, 'body', 'Lato');

    expect(updated.font.body).toContain('Lato');
    expect(updated.font.headline).toBe(theme.font.headline);
    expect(updated.typographyProfile.customized).toBe(true);
  });

  it('provides four visual corner radius presets and applies the selected scale', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF' });
    const options = getCornerRadiusThemeOptions();
    const updated = updatePreviewCornerRadiusTheme(theme, 'sharp');

    expect(options.map(option => option.id)).toEqual(['sharp', 'subtle', 'rounded', 'soft']);
    expect(updated.cornerRadius.value).toBe('0px');
    expect(updated.cornerRadius.full).toBe('9999px');
    expect(currentCornerRadiusTheme(updated)).toBe('sharp');
  });

  it('updates one corner radius level and identifies the result as custom', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF' });
    const updated = updatePreviewCornerRadiusValue(theme, 'lg', '21px');

    expect(updated.cornerRadius.lg).toBe('21px');
    expect(updated.cornerRadius.md).toBe(theme.cornerRadius.md);
    expect(currentCornerRadiusTheme(updated)).toBe('custom');
  });

  it('parses editable radius values without losing their unit', () => {
    expect(parseRadiusLength('0.75rem')).toEqual({ value: 0.75, unit: 'rem' });
    expect(parseRadiusLength('12px')).toEqual({ value: 12, unit: 'px' });
  });
});
