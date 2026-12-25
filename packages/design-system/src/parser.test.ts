import { describe, expect, it } from 'vitest';

import {
  DESIGN_MD_CORNER_RADIUS_THEME_OPTIONS,
  DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS,
  TYPOGRAPHY_LANGUAGE_ROLE_PROFILES,
  createThemeFontLoadPlan,
  generateTypographyProfile,
  generateThemeFromSeed,
  parseDesignMd,
  themeToTailwindTheme,
  updateThemeColor,
  updateThemeCornerRadius,
  updateThemeCornerRadiusValue,
  updateThemeFontRole,
  updateThemeTypographyProfile,
  updateThemeTypographyTheme,
} from './index';
import type { DesignMdLintArtifact } from './index';
import { getFontFamily } from './fonts';
import type { LintArtifact } from './lint-artifact';

const lintResult: DesignMdLintArtifact = {
  summary: { errors: 0, warnings: 0, infos: 1 },
  sections: ['Colors', 'Components'],
  documentSections: [
    { heading: '', content: '---\nname: Precision Logic\n---\n\n# Precision Logic\n' },
    { heading: 'Colors', content: '## Colors\nToken prose lives here.\n' },
  ],
  tokens: {
    name: 'Precision Logic',
    colors: {
      primary: '#0053de',
      'on-primary': '#fefefe',
      'primary-container': '#0f62fe',
      'on-primary-container': '#ffffff',
      secondary: '#6f6f6f',
      tertiary: '#198038',
      accent: '#ff6a00',
      'on-accent': '#ffffff',
      success: '#00a870',
      'on-success': '#ffffff',
      warning: '#ed7b2f',
      'on-warning': '#000000',
      neutral: '#525252',
    },
    typography: {
      headline: {
        fontFamily: 'IBM Plex Sans',
      },
      body: {
        fontFamily: 'IBM Plex Sans',
      },
    },
    rounded: {
      card: '16px',
    },
    spacing: {
      md: '12px',
    },
    components: {
      button: {
        backgroundColor: '{colors.primary}',
        rounded: '{rounded.card}',
        height: '{spacing.md}',
      },
    },
  },
  tailwindConfig: { theme: { extend: {} } },
};

const lintArtifactContract: LintArtifact = lintResult;
const designMdLintArtifactContract: DesignMdLintArtifact = lintArtifactContract;

void designMdLintArtifactContract;

describe('parseDesignMd', () => {
  it('uses the skill-produced lint artifact as the only token source', () => {
    const parsed = parseDesignMd(lintResult);

    expect(parsed.tokens.colors['primary-container']).toBe('#0f62fe');
    expect(parsed.tokens.rounded.card).toBe('16px');
    expect(parsed.tokens.components.button?.rounded).toBe('{rounded.card}');
    expect(parsed.theme.semantic.primary).toBe('#0053de');
    expect(parsed.theme.semantic.onPrimary).toBe('#fefefe');
    expect(parsed.theme.semantic.primaryContainer).toBe('#0f62fe');
    expect(parsed.theme.semantic.onPrimaryContainer).toBe('#ffffff');
    expect(parsed.theme.semantic.accent).toBe('#ff6a00');
    expect(parsed.theme.semantic.onAccent).toBe('#ffffff');
    expect(parsed.theme.semantic.success).toBe('#00a870');
    expect(parsed.theme.semantic.onSuccess).toBe('#ffffff');
    expect(parsed.theme.semantic.warning).toBe('#ed7b2f');
    expect(parsed.theme.semantic.onWarning).toBe('#000000');
    expect(parsed.theme.colorTheme).toMatchObject({ id: 'custom', source: 'tokens' });
    expect(parsed.theme.semantic.fontHeadline).toBe('IBM Plex Sans');
    expect(parsed.theme.semantic.radiusLg).toBe('16px');
    expect(parsed.lint.summary.infos).toBe(1);
    expect(parsed.sections).toEqual(['Colors', 'Components']);
  });

  it('normalizes optional section fields without changing the source artifact', () => {
    const source: DesignMdLintArtifact = {
      summary: { errors: 0, warnings: 0, infos: 0 },
      sections: undefined,
      documentSections: undefined,
      tokens: lintResult.tokens,
      tailwindConfig: null,
    };
    const parsed = parseDesignMd(source);

    expect(parsed.lint).toBe(source);
    expect(parsed.sections).toEqual([]);
    expect(parsed.documentSections).toEqual([]);
    expect(parsed.markdownBody).toBe('');
  });

  it('returns all derived preview data from the single parse result', () => {
    const parsed = parseDesignMd(lintResult);

    expect(contrastRatio(parsed.theme.semantic.primaryContainer, parsed.theme.semantic.onPrimaryContainer)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(parsed.theme.semantic.inverseSurface, parsed.theme.semantic.inverseOnSurface)).toBeGreaterThanOrEqual(4.5);
    expect(parsed.components.button).toMatchObject({
      backgroundColor: '#0053de',
      rounded: '16px',
      height: '12px',
    });
    expect(parsed.theme.colorPalette.primary.tones).toHaveLength(12);
    expect(parsed.theme.colorPalette.primary.tones[0]).toMatchObject({ tone: 0, value: '#000000' });
    expect(parsed.theme.colorPalette.primary.tones.at(-1)).toMatchObject({ tone: 100, value: '#ffffff' });
  });

  it('returns Stitch-like theme editor parameters from parsed design tokens', () => {
    const parsed = parseDesignMd(lintResult);

    expect(parsed.theme).toMatchObject({
      mode: 'light',
      seedColor: '#0f62fe',
      seedColorSource: 'tokens.colors.primary-container',
      seedColorConfidence: 'medium',
      colorTheme: {
        id: 'custom',
        name: 'Custom',
        source: 'tokens',
      },
      font: {
        headline: 'IBM Plex Sans',
        body: 'IBM Plex Sans',
        label: 'IBM Plex Sans',
      },
      cornerRadius: {
        value: '8px',
        sm: '4px',
        md: '8px',
        lg: '16px',
        xl: '16px',
        full: '9999px',
      },
    });
    expect(parsed.theme.colorPalette.primary.value).toBe(parsed.theme.semantic.primary);
    expect(parsed.theme.colorPalette.neutral.tones).toHaveLength(12);
  });

  it('prefers a more brand-like primary-container over primary for the inferred seed color', () => {
    const parsed = parseDesignMd({
      ...lintResult,
      tokens: {
        ...lintResult.tokens,
        colors: {
          primary: '#7d5700',
          'primary-container': '#f59e0b',
          secondary: '#451a03',
          tertiary: '#b45309',
          neutral: '#111111',
        },
      },
    });

    expect(parsed.theme.seedColor).toBe('#f59e0b');
    expect(parsed.theme.seedColorSource).toBe('tokens.colors.primary-container');
    expect(parsed.theme.seedColorConfidence).toBe('high');
  });
});

describe('generateThemeFromSeed', () => {
  it('generates a Material color theme and palettes from a seed color', () => {
    const theme = generateThemeFromSeed({ seedColor: '#F59E0B', mode: 'light' });

    expect(theme.seedColor).toBe('#f59e0b');
    expect(theme.seedColorSource).toBe('input.seedColor');
    expect(theme.colorTheme).toMatchObject({
      id: 'fidelity',
      name: 'Fidelity',
      source: 'generated',
    });
    expect(theme.colorPalette.primary.tones).toHaveLength(12);
    expect(theme.colorPalette.primary.tones[0]).toMatchObject({ tone: 0, value: '#000000' });
    expect(theme.colorPalette.primary.tones.at(-1)).toMatchObject({ tone: 100, value: '#ffffff' });
    expect(theme.semantic.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrastRatio(theme.semantic.accent, theme.semantic.onAccent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme.semantic.success, theme.semantic.onSuccess)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme.semantic.warning, theme.semantic.onWarning)).toBeGreaterThanOrEqual(4.5);
  });

  it('exports Material role pairs for preview components instead of relying on CSS fallbacks', () => {
    const theme = generateThemeFromSeed({
      seedColor: '#08A750',
      mode: 'light',
      colorTheme: 'fidelity',
    });

    expect(theme.semantic).toMatchObject({
      primaryContainer: expect.stringMatching(/^#[0-9a-f]{6}$/),
      onPrimaryContainer: expect.stringMatching(/^#[0-9a-f]{6}$/),
      secondaryContainer: expect.stringMatching(/^#[0-9a-f]{6}$/),
      onSecondaryContainer: expect.stringMatching(/^#[0-9a-f]{6}$/),
      tertiaryContainer: expect.stringMatching(/^#[0-9a-f]{6}$/),
      onTertiaryContainer: expect.stringMatching(/^#[0-9a-f]{6}$/),
      inverseSurface: expect.stringMatching(/^#[0-9a-f]{6}$/),
      inverseOnSurface: expect.stringMatching(/^#[0-9a-f]{6}$/),
      inversePrimary: expect.stringMatching(/^#[0-9a-f]{6}$/),
    });
    expect(contrastRatio(theme.semantic.primaryContainer, theme.semantic.onPrimaryContainer)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme.semantic.tertiaryContainer, theme.semantic.onTertiaryContainer)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(theme.semantic.inverseSurface, theme.semantic.inverseOnSurface)).toBeGreaterThanOrEqual(4.5);
  });

  it('uses the selected Color theme variant to derive semantic colors and palettes', () => {
    const fidelity = generateThemeFromSeed({
      seedColor: '#3F232B',
      mode: 'light',
      colorTheme: 'fidelity',
    });
    const tonalSpot = generateThemeFromSeed({
      seedColor: '#3F232B',
      mode: 'light',
      colorTheme: 'tonalSpot',
    });

    expect(fidelity.colorTheme).toMatchObject({
      id: 'fidelity',
      name: 'Fidelity',
      source: 'generated',
    });
    expect(tonalSpot.colorTheme).toMatchObject({
      id: 'tonalSpot',
      name: 'Tonal Spot',
      source: 'generated',
    });
    expect(fidelity.seedColor).toBe(tonalSpot.seedColor);
    expect(fidelity.colorPalette.primary.value).toBe(fidelity.semantic.primary);
    expect(tonalSpot.colorPalette.primary.value).toBe(tonalSpot.semantic.primary);
    expect(fidelity.semantic.secondary).not.toBe(tonalSpot.semantic.secondary);
    expect(fidelity.colorPalette.tertiary.value).not.toBe(tonalSpot.colorPalette.tertiary.value);
  });

  it('preserves the selected Color theme when switching mode', () => {
    const dark = generateThemeFromSeed({
      seedColor: '#3F232B',
      mode: 'dark',
      colorTheme: 'vibrant',
    });

    expect(dark.mode).toBe('dark');
    expect(dark.colorTheme).toMatchObject({
      id: 'vibrant',
      name: 'Vibrant',
      source: 'generated',
    });
    expect(dark.semantic.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrastRatio(dark.semantic.success, dark.semantic.onSuccess)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.semantic.warning, dark.semantic.onWarning)).toBeGreaterThanOrEqual(4.5);
  });

  it('changes semantic surface colors when the mode changes', () => {
    const light = generateThemeFromSeed({ seedColor: '#F59E0B', mode: 'light' });
    const dark = generateThemeFromSeed({ seedColor: '#F59E0B', mode: 'dark' });

    expect(light.semantic.background).not.toBe(dark.semantic.background);
    expect(light.semantic.surface).not.toBe(dark.semantic.surface);
    expect(light.semantic.onSurface).not.toBe(dark.semantic.onSurface);
  });
});

describe('updateThemeColor', () => {
  it('updates one generated palette color without changing the seed or sibling colors', () => {
    const theme = generateThemeFromSeed({ seedColor: '#F59E0B', mode: 'light' });
    const updated = updateThemeColor({
      theme,
      colorKey: 'secondary',
      color: '#12AB34',
    });

    expect(updated.seedColor).toBe(theme.seedColor);
    expect(updated.colorPalette.primary.value).toBe(theme.colorPalette.primary.value);
    expect(updated.colorPalette.tertiary.value).toBe(theme.colorPalette.tertiary.value);
    expect(updated.colorPalette.secondary.value).toBe('#12ab34');
    expect(updated.semantic.secondary).toBe('#12ab34');
    expect(updated.semantic.onSecondary).toBe('#ffffff');
    expect(updated.colorPalette.secondary.tones).toHaveLength(12);
  });

  it('updates neutral-driven surface tokens when the neutral palette color changes', () => {
    const theme = generateThemeFromSeed({ seedColor: '#F59E0B', mode: 'light' });
    const updated = updateThemeColor({
      theme,
      colorKey: 'neutral',
      color: '#32514b',
    });

    expect(updated.colorPalette.neutral.value).toBe('#32514b');
    expect(updated.semantic.neutral).toBe('#32514b');
    expect(updated.semantic.surface).not.toBe(theme.semantic.surface);
    expect(updated.semantic.surfaceContainer).not.toBe(theme.semantic.surfaceContainer);
    expect(updated.semantic.outline).not.toBe(theme.semantic.outline);
    expect(contrastRatio(updated.semantic.inverseSurface, updated.semantic.inverseOnSurface)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('typography profiles', () => {
  it('defines role candidates for every non-language dimension in each supported language', () => {
    const dimensions = {
      tone: ['neutral', 'professional', 'warm', 'playful', 'bold', 'vintage', 'futuristic'],
      expression: ['restrained', 'balanced', 'distinctive'],
      reading: ['interface', 'long-form', 'display'],
      familyPreference: ['auto', 'sans', 'serif', 'display', 'mono', 'handwriting'],
    } as const;

    for (const language of ['zh-CN', 'latin'] as const) {
      for (const dimension of Object.keys(dimensions) as (keyof typeof dimensions)[]) {
        const profile = TYPOGRAPHY_LANGUAGE_ROLE_PROFILES[language][dimension];

        expect(Object.keys(profile)).toEqual([...dimensions[dimension]]);
        for (const [value, contribution] of Object.entries(profile)) {
          expect(contribution.headline.length, `${language}.${dimension}.${value}.headline`).toBeGreaterThan(0);
          expect(contribution.body.length, `${language}.${dimension}.${value}.body`).toBeGreaterThan(0);
          expect(contribution.label.length, `${language}.${dimension}.${value}.label`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('only references families present in the curated runtime catalog', () => {
    for (const languageProfile of Object.values(TYPOGRAPHY_LANGUAGE_ROLE_PROFILES)) {
      for (const dimensionProfile of Object.values(languageProfile)) {
        for (const roleCandidates of Object.values(dimensionProfile)) {
          for (const families of Object.values(roleCandidates)) {
            for (const family of families) {
              expect(getFontFamily(family), family).toBeDefined();
            }
          }
        }
      }
    }
  });

  it('applies typography presets as dimension vectors and marks later edits custom', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF' });
    const preset = updateThemeTypographyTheme({ theme, typographyTheme: 'editorial' });
    const edited = updateThemeTypographyProfile({ theme: preset, profile: { expression: 'distinctive' } });

    expect(preset.typographyTheme).toBe('editorial');
    expect(preset.typographyProfile).toMatchObject({
      tone: 'vintage',
      reading: 'long-form',
      familyPreference: 'serif',
    });
    expect(edited.typographyTheme).toBe('custom');
  });
  it('resolves a dimension vector into role stacks and a provider-neutral load plan', () => {
    const generated = generateTypographyProfile({
      tone: 'vintage', reading: 'long-form', expression: 'balanced', familyPreference: 'serif', language: 'zh-CN',
    });

    expect(generated.typographyProfile).toMatchObject({ tone: 'vintage', reading: 'long-form', customized: false });
    expect(generated.constraints).toMatchObject({ tone: 'vintage', reading: 'long-form' });
    expect(generated.font.headline).toContain(generated.selections.headline);
    expect(generated.font.body).toContain(generated.selections.body);
    expect(generated.fontLoadPlan.families.map(entry => entry.family)).toContain(generated.selections.headline);
    expect(JSON.stringify(generated.fontLoadPlan)).not.toMatch(/https?:/i);
  });

  it('combines the current language role contributions instead of anchoring a required example font', () => {
    const zh = generateTypographyProfile({
      tone: 'bold', expression: 'distinctive', reading: 'display', familyPreference: 'display', language: 'zh-CN',
    });
    const latin = generateTypographyProfile({
      tone: 'bold', expression: 'distinctive', reading: 'display', familyPreference: 'display', language: 'latin',
    });

    expect(zh.selections).toMatchObject({
      headline: 'WDXL Lubrifont SC',
      body: 'Noto Sans SC',
      label: 'Noto Sans SC',
    });
    expect(zh.selections.headline).not.toBe('Ma Shan Zheng');
    expect(latin.selections.headline).not.toBe(zh.selections.headline);
    expect(latin.selections.body).not.toBe(zh.selections.body);
  });

  it('keeps the CJK preset headline coverage meaningfully distinct', () => {
    const headlines = DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS.map(option =>
      generateTypographyProfile(option.profile).selections.headline,
    );

    expect(new Set(headlines).size, headlines.join(', ')).toBeGreaterThanOrEqual(6);
  });

  it('provides a language-aware handwriting theme without using handwriting for body or labels', () => {
    const option = DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS.find(item => item.id === 'handwritten');

    expect(option?.name).toBe('手写表达');

    const zh = generateTypographyProfile(option?.profile);
    const latin = generateTypographyProfile({ ...option?.profile, language: 'latin' });

    expect(zh.selections).toEqual({
      headline: 'Ma Shan Zheng',
      body: 'Noto Sans SC',
      label: 'Noto Sans SC',
    });
    expect(latin.selections.headline).toBe('Dancing Script');
    expect(latin.selections.body).not.toBe(latin.selections.headline);
    expect(latin.selections.label).not.toBe(latin.selections.headline);
  });

  it('keeps the futuristic theme visually distinctive in both language groups', () => {
    const option = DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS.find(item => item.id === 'futuristic');

    expect(option).toBeDefined();
    expect(generateTypographyProfile({ ...option!.profile, language: 'zh-CN' }).selections.headline).toBe('ZCOOL QingKe HuangYou');
    expect(generateTypographyProfile({ ...option!.profile, language: 'latin' }).selections.headline).toBe('Audiowide');
  });

  it('switches typography without changing color, mode, or radius choices', () => {
    const theme = generateThemeFromSeed({
      seedColor: '#345DFF',
      colorTheme: 'expressive',
      mode: 'dark',
      typographyProfile: { tone: 'neutral' },
      cornerRadius: { value: '14px' },
    });
    const updated = updateThemeTypographyProfile({ theme, profile: { tone: 'professional' } });

    expect(updated.typographyProfile).toMatchObject({ tone: 'professional', customized: false });
    expect(updated.font.headline).toBe(generateTypographyProfile({ tone: 'professional' }).font.headline);
    expect(updated.font.body).toBe(generateTypographyProfile({ tone: 'professional' }).font.body);
    expect(updated.semantic.fontHeadline).toBe(updated.font.headline);
    expect(updated.seedColor).toBe(theme.seedColor);
    expect(updated.colorTheme).toEqual(theme.colorTheme);
    expect(updated.colorPalette).toEqual(theme.colorPalette);
    expect(updated.mode).toBe('dark');
    expect(updated.cornerRadius.value).toBe('14px');
  });

  it('updates one font role and marks the typography profile as customized', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF' });
    const updated = updateThemeFontRole({ theme, role: 'headline', family: 'Playfair Display' });

    expect(updated.font.headline).toContain('Playfair Display');
    expect(updated.font.headline).toContain('Noto Serif SC');
    expect(updated.font.body).toBe(theme.font.body);
    expect(updated.font.label).toBe(theme.font.label);
    expect(updated.typographyProfile.customized).toBe(true);
    expect(updated.semantic.fontHeadline).toBe(updated.font.headline);
    expect(updated).not.toHaveProperty('fontLoadPlan');
    expect(createThemeFontLoadPlan(updated.font).families.map(item => item.family)).toContain('Playfair Display');
  });

  it('loads every catalog font in a role stack while ignoring system fallbacks', () => {
    const plan = createThemeFontLoadPlan({
      headline: 'Playfair Display, "Noto Serif SC", Georgia, serif',
      body: 'Inter, "Noto Sans SC", system-ui, sans-serif',
      label: 'Inter, "Noto Sans SC", system-ui, sans-serif',
    });

    expect(plan.families.map(item => item.family)).toEqual([
      'Inter',
      'Noto Sans SC',
      'Noto Serif SC',
      'Playfair Display',
    ]);
    expect(plan.families.find(item => item.family === 'Inter')?.weights).toEqual([400, 700]);
  });

  it('keeps single-weight display faces loadable after resolving display profiles', () => {
    for (const tone of ['bold', 'playful'] as const) {
      const generated = generateTypographyProfile({ tone, expression: 'distinctive', reading: 'display', familyPreference: 'display' });
      const plan = createThemeFontLoadPlan(generated.font);
      const headline = plan.families.find(item => item.family === generated.selections.headline);

      expect(headline?.weights).toContain(400);
    }
  });

  it('applies corner radius presets as complete token scales', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF' });
    const updated = updateThemeCornerRadius({ theme, cornerRadiusTheme: 'soft' });

    expect(DESIGN_MD_CORNER_RADIUS_THEME_OPTIONS.map(option => option.id)).toEqual([
      'sharp', 'subtle', 'rounded', 'soft',
    ]);
    expect(updated.cornerRadius).toEqual({
      value: '16px', sm: '8px', md: '16px', lg: '24px', xl: '32px', full: '9999px',
    });
    expect(updated.semantic.radiusLg).toBe('24px');
    expect(updated.seedColor).toBe(theme.seedColor);
    expect(updated.font).toEqual(theme.font);
  });

  it('updates one corner radius token without changing the rest of the scale', () => {
    const theme = generateThemeFromSeed({ seedColor: '#345DFF', cornerRadius: { value: '8px' } });
    const updated = updateThemeCornerRadiusValue({ theme, key: 'lg', value: '20px' });

    expect(updated.cornerRadius).toEqual({
      ...theme.cornerRadius,
      lg: '20px',
    });
    expect(updated.semantic.radiusLg).toBe('20px');
    expect(updated.colorPalette).toEqual(theme.colorPalette);
    expect(updated.font).toEqual(theme.font);
  });
});

describe('theme exporters', () => {
  it('exports concrete Tailwind theme values', () => {
    const theme = generateThemeFromSeed({
      seedColor: '#08A750',
      mode: 'light',
      colorTheme: 'fidelity',
    });

    const tailwindTheme = themeToTailwindTheme(theme);

    expect(tailwindTheme).toMatchObject({
      colors: {
        primary: theme.semantic.primary,
        'on-primary': theme.semantic.onPrimary,
        'primary-container': theme.semantic.primaryContainer,
        'inverse-surface': theme.semantic.inverseSurface,
      },
      borderRadius: {
        DEFAULT: theme.semantic.radius,
        lg: theme.semantic.radiusLg,
      },
      fontFamily: {
        body: theme.semantic.fontBody,
      },
    });
  });

});

function contrastRatio (background: string, foreground: string): number {
  const bg = relativeLuminance(background);
  const fg = relativeLuminance(foreground);
  const lighter = Math.max(bg, fg);
  const darker = Math.min(bg, fg);

  return (lighter + 0.05) / (darker + 0.05);
}

function relativeLuminance (hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map(index => Number.parseInt(value.slice(index, index + 2), 16) / 255);
  const [r, g, b] = channels.map(channel => (
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  ));

  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}
