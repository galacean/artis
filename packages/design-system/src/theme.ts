import {
  argbFromHex,
  Hct,
  hexFromArgb,
  SchemeContent,
  SchemeExpressive,
  SchemeFidelity,
  SchemeTonalSpot,
  SchemeVibrant,
  TonalPalette,
} from '@material/material-color-utilities';
import type { DynamicScheme } from '@material/material-color-utilities';

import { buildToneRamp, isNeutral, luminance, normalizeHex, pickReadableForeground } from './color';
import { createFontStack, createWebFontLoadPlan } from './fonts';
import { DEFAULT_TYPOGRAPHY_PROFILE, resolveTypographyConstraints } from './typography-resolver';
import type {
  DesignMdColorPaletteKey,
  DesignMdColorPalette,
  DesignMdColorTheme,
  DesignMdColorThemeOption,
  DesignMdColorThemeSource,
  DesignMdCornerRadiusThemeId,
  DesignMdCornerRadiusThemeOption,
  DesignMdEditableCornerRadiusKey,
  DesignMdFontRole,
  DesignMdGeneratedColorThemeId,
  DesignMdPaletteToken,
  DesignMdSeedColorConfidence,
  DesignMdSemanticTokens,
  DesignMdTheme,
  DesignMdThemeCornerRadius,
  DesignMdThemeFont,
  DesignMdThemeMode,
  DesignMdTypographyConstraints,
  DesignMdTypographyThemeId,
  DesignMdTypographyThemeOption,
  DesignMdTypographyProfile,
  DesignMdTokens,
} from './types';

type SeedColorResult = {
  seedColor: string;
  seedColorSource: string;
  seedColorConfidence: DesignMdSeedColorConfidence;
}

/** The theme editor allows users to choose from available color schemes. */
export const DESIGN_MD_COLOR_THEME_OPTIONS: readonly DesignMdColorThemeOption[] = [
  { id: 'fidelity', name: 'Fidelity' },
  { id: 'tonalSpot', name: 'Tonal Spot' },
  { id: 'vibrant', name: 'Vibrant' },
  { id: 'expressive', name: 'Expressive' },
  { id: 'content', name: 'Content' },
];

/** The theme editor supports customizable corner radius options. */
export const DESIGN_MD_CORNER_RADIUS_THEME_OPTIONS: readonly DesignMdCornerRadiusThemeOption[] = [
  { id: 'sharp', name: 'Sharp', cornerRadius: { value: '0px', sm: '0px', md: '0px', lg: '0px', xl: '0px', full: '9999px' } },
  { id: 'subtle', name: 'Subtle', cornerRadius: { value: '4px', sm: '2px', md: '4px', lg: '8px', xl: '12px', full: '9999px' } },
  { id: 'rounded', name: 'Rounded', cornerRadius: { value: '8px', sm: '4px', md: '8px', lg: '12px', xl: '16px', full: '9999px' } },
  { id: 'soft', name: 'Soft', cornerRadius: { value: '16px', sm: '8px', md: '16px', lg: '24px', xl: '32px', full: '9999px' } },
];

/** The theme editor supports optional layout schemes. */
export const DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS: readonly DesignMdTypographyThemeOption[] = [
  { id: 'neutral', name: '中性界面', profile: { tone: 'neutral', expression: 'restrained', reading: 'interface', familyPreference: 'sans', language: 'zh-CN' } },
  { id: 'professional', name: '专业稳健', profile: { tone: 'professional', expression: 'balanced', reading: 'interface', familyPreference: 'sans', language: 'zh-CN' } },
  { id: 'humanist', name: '人文亲和', profile: { tone: 'warm', expression: 'balanced', reading: 'long-form', familyPreference: 'sans', language: 'zh-CN' } },
  { id: 'editorial', name: '编辑叙事', profile: { tone: 'vintage', expression: 'balanced', reading: 'long-form', familyPreference: 'serif', language: 'zh-CN' } },
  { id: 'expressive', name: '鲜明张力', profile: { tone: 'bold', expression: 'distinctive', reading: 'display', familyPreference: 'display', language: 'zh-CN' } },
  { id: 'playful', name: '活泼趣味', profile: { tone: 'playful', expression: 'distinctive', reading: 'display', familyPreference: 'display', language: 'zh-CN' } },
  { id: 'futuristic', name: '未来科技', profile: { tone: 'futuristic', expression: 'distinctive', reading: 'interface', familyPreference: 'auto', language: 'zh-CN' } },
  { id: 'handwritten', name: '手写表达', profile: { tone: 'warm', expression: 'distinctive', reading: 'display', familyPreference: 'handwriting', language: 'zh-CN' } },
];

type GeneratedTypographyProfile = {
  typographyProfile: DesignMdTypographyProfile;
  constraints: ReturnType<typeof resolveTypographyConstraints>['constraints'];
  selections: ReturnType<typeof resolveTypographyConstraints>['selections'];
  font: DesignMdThemeFont;
  fontLoadPlan: ReturnType<typeof createWebFontLoadPlan>;
}

function fontFamiliesFromStack (stack: string): string[] {
  return stack
    .split(',')
    .map(family => family.trim().replace(/^(['"])(.*)\1$/, '$2'))
    .filter(Boolean);
}

/** Generate a loading plan for the current theme's font. */
export function createThemeFontLoadPlan (font: DesignMdThemeFont): ReturnType<typeof createWebFontLoadPlan> {
  return createWebFontLoadPlan([
    ...fontFamiliesFromStack(font.body).map(family => ({ family, role: 'body' as const, weights: [400, 700] })),
    ...fontFamiliesFromStack(font.headline).map(family => ({ family, role: 'heading' as const, weights: [400, 600, 700] })),
    ...fontFamiliesFromStack(font.label).map(family => ({ family, role: 'label' as const, weights: [400, 700] })),
  ]);
}

/** Generate a font matching configuration based on layout preferences. */
export function generateTypographyProfile (
  profile: Partial<DesignMdTypographyConstraints> = {},
): GeneratedTypographyProfile {
  const resolved = resolveTypographyConstraints({ ...DEFAULT_TYPOGRAPHY_PROFILE, ...profile });

  return {
    typographyProfile: { ...resolved.constraints, customized: false },
    ...resolved,
  };
}

export type GenerateThemeFromSeedOptions = {
  seedColor: string;
  mode?: DesignMdThemeMode;
  colorTheme?: DesignMdGeneratedColorThemeId;
  typographyProfile?: Partial<DesignMdTypographyConstraints>;
  typographyTheme?: DesignMdTypographyThemeId;
  font?: Partial<DesignMdThemeFont>;
  cornerRadius?: Partial<DesignMdThemeCornerRadius>;
}

export type UpdateThemeColorOptions = {
  theme: DesignMdTheme;
  colorKey: DesignMdColorPaletteKey;
  color: string;
}

export type UpdateThemeTypographyProfileOptions = {
  theme: DesignMdTheme;
  profile: Partial<DesignMdTypographyConstraints>;
}

export type UpdateThemeTypographyThemeOptions = {
  theme: DesignMdTheme;
  typographyTheme: DesignMdTypographyThemeId;
}

export type UpdateThemeFontRoleOptions = {
  theme: DesignMdTheme;
  role: DesignMdFontRole;
  family: string;
}

export type UpdateThemeCornerRadiusOptions = {
  theme: DesignMdTheme;
  cornerRadiusTheme: DesignMdCornerRadiusThemeId;
}

export type UpdateThemeCornerRadiusValueOptions = {
  theme: DesignMdTheme;
  key: DesignMdEditableCornerRadiusKey;
  value: string;
}

/** Generate the theme using the seed color, and use a light mode by default when no mode is specified. */
export function generateThemeFromSeed (options: GenerateThemeFromSeedOptions): DesignMdTheme {
  const mode = options.mode ?? 'light';
  const seedColor = normalizeHex(options.seedColor) ?? '#1f6feb';
  const colorThemeId = options.colorTheme ?? 'fidelity';
  const scheme = dynamicSchemeFromSeed(seedColor, mode, colorThemeId);
  const typographyPreset = options.typographyTheme
    ? DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS.find(item => item.id === options.typographyTheme)
    : undefined;
  const generatedTypography = generateTypographyProfile(options.typographyProfile ?? typographyPreset?.profile);
  const font = options.font ? { ...generatedTypography.font, ...options.font } : generatedTypography.font;
  const semantic = semanticFromDynamicScheme(scheme, font, options.cornerRadius);
  const colorPalette = colorPaletteFromSemanticTokens(semantic);

  return {
    mode,
    seedColor,
    seedColorSource: 'input.seedColor',
    seedColorConfidence: 'high',
    colorTheme: colorThemeFromId(colorThemeId, 'generated'),
    colorPalette,
    typographyProfile: {
      ...generatedTypography.typographyProfile,
      customized: Boolean(options.font),
    },
    typographyTheme: options.typographyProfile ? 'custom' : options.typographyTheme ?? 'neutral',
    font: {
      headline: semantic.fontHeadline,
      body: semantic.fontBody,
      label: semantic.fontLabel,
    },
    cornerRadius: cornerRadiusFromSemantic(semantic),
    semantic,
  };
}

/** Adjust the layout preference of the theme and rematch the font. */
export function updateThemeTypographyProfile (options: UpdateThemeTypographyProfileOptions): DesignMdTheme {
  const generated = generateTypographyProfile({
    ...options.theme.typographyProfile,
    ...options.profile,
  });
  const semantic = {
    ...options.theme.semantic,
    fontHeadline: generated.font.headline,
    fontBody: generated.font.body,
    fontLabel: generated.font.label,
  };

  return {
    ...options.theme,
    typographyProfile: generated.typographyProfile,
    typographyTheme: 'custom',
    font: generated.font,
    semantic,
  };
}

/** Apply the selected layout scheme to the theme. */
export function updateThemeTypographyTheme (options: UpdateThemeTypographyThemeOptions): DesignMdTheme {
  const preset = DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS.find(item => item.id === options.typographyTheme);

  if (!preset) {
    return options.theme;
  }
  const generated = generateTypographyProfile(preset.profile);
  const semantic = {
    ...options.theme.semantic,
    fontHeadline: generated.font.headline,
    fontBody: generated.font.body,
    fontLabel: generated.font.label,
  };

  return {
    ...options.theme,
    typographyTheme: preset.id,
    typographyProfile: generated.typographyProfile,
    font: generated.font,
    semantic,
  };
}

/** Replace the font used by the specified role. */
export function updateThemeFontRole (options: UpdateThemeFontRoleOptions): DesignMdTheme {
  const font = {
    ...options.theme.font,
    [options.role]: createFontStack({ family: options.family, language: 'zh-CN' }).join(', '),
  };
  const semantic = {
    ...options.theme.semantic,
    fontHeadline: font.headline,
    fontBody: font.body,
    fontLabel: font.label,
  };

  return {
    ...options.theme,
    typographyProfile: { ...options.theme.typographyProfile, customized: true },
    typographyTheme: 'custom',
    font,
    semantic,
  };
}

/** Apply rounded corners to the theme. */
export function updateThemeCornerRadius (options: UpdateThemeCornerRadiusOptions): DesignMdTheme {
  const preset = DESIGN_MD_CORNER_RADIUS_THEME_OPTIONS.find(item => item.id === options.cornerRadiusTheme);

  if (!preset) {
    return options.theme;
  }
  const cornerRadius = { ...preset.cornerRadius };
  const semantic = {
    ...options.theme.semantic,
    radius: cornerRadius.value,
    radiusSm: cornerRadius.sm,
    radiusMd: cornerRadius.md,
    radiusLg: cornerRadius.lg,
    radiusXl: cornerRadius.xl,
    radiusFull: cornerRadius.full,
  };

  return {
    ...options.theme,
    cornerRadius,
    semantic,
  };
}

/** Modify a single corner radius, and update the corresponding semantic token synchronously. */
export function updateThemeCornerRadiusValue (options: UpdateThemeCornerRadiusValueOptions): DesignMdTheme {
  const cornerRadius = {
    ...options.theme.cornerRadius,
    [options.key]: options.value,
  };
  const semanticKey: Record<DesignMdEditableCornerRadiusKey, keyof DesignMdSemanticTokens> = {
    value: 'radius',
    sm: 'radiusSm',
    md: 'radiusMd',
    lg: 'radiusLg',
    xl: 'radiusXl',
  };
  const semantic = {
    ...options.theme.semantic,
    [semanticKey[options.key]]: options.value,
  };

  return {
    ...options.theme,
    cornerRadius,
    semantic,
  };
}

/** Change the theme color and update the associated semantic colors. */
export function updateThemeColor (options: UpdateThemeColorOptions): DesignMdTheme {
  const color = normalizeHex(options.color);

  if (!color) {
    return options.theme;
  }

  const semantic = semanticWithUpdatedColor(options.theme.semantic, options.colorKey, color, options.theme.mode);
  const colorPalette = {
    ...options.theme.colorPalette,
    [options.colorKey]: paletteToken(options.theme.colorPalette[options.colorKey].label, color),
  };

  return {
    ...options.theme,
    colorTheme: customColorTheme('manual'),
    colorPalette,
    semantic,
  };
}

export function buildThemeFromParsedTokens (
  tokens: DesignMdTokens,
  semantic: DesignMdSemanticTokens,
  colorPalette: DesignMdColorPalette,
): DesignMdTheme {
  const seed = inferSeedColor(tokens);
  const typographyProfile = {
    ...DEFAULT_TYPOGRAPHY_PROFILE,
    customized: true,
  };

  return {
    mode: 'light',
    seedColor: seed.seedColor,
    seedColorSource: seed.seedColorSource,
    seedColorConfidence: seed.seedColorConfidence,
    colorTheme: customColorTheme(seed.seedColorSource === 'fallback' ? 'fallback' : 'tokens'),
    colorPalette,
    font: {
      headline: semantic.fontHeadline,
      body: semantic.fontBody,
      label: semantic.fontLabel,
    },
    typographyProfile,
    typographyTheme: 'custom',
    cornerRadius: cornerRadiusFromSemantic(semantic),
    semantic,
  };
}

export function colorPaletteFromSemanticTokens (tokens: DesignMdSemanticTokens): DesignMdColorPalette {
  return {
    primary: paletteToken('Primary', tokens.primary),
    secondary: paletteToken('Secondary', tokens.secondary),
    tertiary: paletteToken('Tertiary', tokens.tertiary),
    neutral: paletteToken('Neutral', tokens.neutral),
  };
}

/** Infer the theme seed color from existing design colors. */
export function inferSeedColor (tokens: DesignMdTokens): SeedColorResult {
  const explicitKeys = ['seed-color', 'seedColor', 'seed'];

  for (const key of explicitKeys) {
    const explicit = normalizeHex(tokens.colors[key] ?? '');

    if (explicit) {
      return {
        seedColor: explicit,
        seedColorSource: `tokens.colors.${key}`,
        seedColorConfidence: 'high',
      };
    }
  }

  const primary = tokenCandidate(tokens, 'primary');
  const primaryContainer = tokenCandidate(tokens, 'primary-container');

  if (primaryContainer && primary) {
    const primaryContainerWins = primaryContainer.score >= primary.score - 2;
    const winner = primaryContainerWins ? primaryContainer : primary;

    return {
      seedColor: winner.value,
      seedColorSource: `tokens.colors.${winner.key}`,
      seedColorConfidence: primaryContainerWins && Math.abs(primaryContainer.tone - primary.tone) > 20 ? 'high' : 'medium',
    };
  }
  const singlePrimary = primaryContainer ?? primary;

  if (singlePrimary) {
    return {
      seedColor: singlePrimary.value,
      seedColorSource: `tokens.colors.${singlePrimary.key}`,
      seedColorConfidence: 'medium',
    };
  }

  const fallbackKeys = ['secondary', 'tertiary', 'accent', 'brand'];
  const fallback = fallbackKeys.map(key => tokenCandidate(tokens, key)).find(candidate => candidate && candidate.score > 0);

  if (fallback) {
    return {
      seedColor: fallback.value,
      seedColorSource: `tokens.colors.${fallback.key}`,
      seedColorConfidence: 'low',
    };
  }

  return {
    seedColor: '#1f6feb',
    seedColorSource: 'fallback',
    seedColorConfidence: 'low',
  };
}

function semanticFromDynamicScheme (
  scheme: DynamicScheme,
  font?: Partial<DesignMdThemeFont>,
  cornerRadius?: Partial<DesignMdThemeCornerRadius>,
): DesignMdSemanticTokens {
  const radius = {
    value: cornerRadius?.value ?? '8px',
    sm: cornerRadius?.sm ?? '4px',
    md: cornerRadius?.md ?? cornerRadius?.value ?? '8px',
    lg: cornerRadius?.lg ?? '12px',
    xl: cornerRadius?.xl ?? '16px',
    full: cornerRadius?.full ?? '9999px',
  };
  const success = statusSemanticFromColor('#2e7d32', scheme.isDark);
  const warning = statusSemanticFromColor('#b26a00', scheme.isDark);

  return {
    background: hexFromArgb(scheme.background),
    foreground: hexFromArgb(scheme.onBackground),
    primary: hexFromArgb(scheme.primary),
    onPrimary: hexFromArgb(scheme.onPrimary),
    primaryContainer: hexFromArgb(scheme.primaryContainer),
    onPrimaryContainer: hexFromArgb(scheme.onPrimaryContainer),
    secondary: hexFromArgb(scheme.secondary),
    onSecondary: hexFromArgb(scheme.onSecondary),
    secondaryContainer: hexFromArgb(scheme.secondaryContainer),
    onSecondaryContainer: hexFromArgb(scheme.onSecondaryContainer),
    tertiary: hexFromArgb(scheme.tertiary),
    onTertiary: hexFromArgb(scheme.onTertiary),
    tertiaryContainer: hexFromArgb(scheme.tertiaryContainer),
    onTertiaryContainer: hexFromArgb(scheme.onTertiaryContainer),
    accent: hexFromArgb(scheme.tertiary),
    onAccent: hexFromArgb(scheme.onTertiary),
    neutral: hexFromArgb(scheme.surfaceVariant),
    success: success.value,
    onSuccess: success.onValue,
    warning: warning.value,
    onWarning: warning.onValue,
    error: hexFromArgb(scheme.error),
    onError: hexFromArgb(scheme.onError),
    surface: hexFromArgb(scheme.surface),
    surfaceDim: hexFromArgb(scheme.surfaceDim),
    surfaceBright: hexFromArgb(scheme.surfaceBright),
    surfaceContainerLowest: hexFromArgb(scheme.surfaceContainerLowest),
    surfaceContainerLow: hexFromArgb(scheme.surfaceContainerLow),
    surfaceContainer: hexFromArgb(scheme.surfaceContainer),
    surfaceContainerHigh: hexFromArgb(scheme.surfaceContainerHigh),
    surfaceContainerHighest: hexFromArgb(scheme.surfaceContainerHighest),
    surfaceVariant: hexFromArgb(scheme.surfaceVariant),
    onSurface: hexFromArgb(scheme.onSurface),
    onSurfaceVariant: hexFromArgb(scheme.onSurfaceVariant),
    outline: hexFromArgb(scheme.outline),
    outlineVariant: hexFromArgb(scheme.outlineVariant),
    inverseSurface: hexFromArgb(scheme.inverseSurface),
    inverseOnSurface: hexFromArgb(scheme.inverseOnSurface),
    inversePrimary: hexFromArgb(scheme.inversePrimary),
    primaryFixed: hexFromArgb(scheme.primaryFixed),
    primaryFixedDim: hexFromArgb(scheme.primaryFixedDim),
    onPrimaryFixed: hexFromArgb(scheme.onPrimaryFixed),
    onPrimaryFixedVariant: hexFromArgb(scheme.onPrimaryFixedVariant),
    secondaryFixed: hexFromArgb(scheme.secondaryFixed),
    secondaryFixedDim: hexFromArgb(scheme.secondaryFixedDim),
    onSecondaryFixed: hexFromArgb(scheme.onSecondaryFixed),
    onSecondaryFixedVariant: hexFromArgb(scheme.onSecondaryFixedVariant),
    tertiaryFixed: hexFromArgb(scheme.tertiaryFixed),
    tertiaryFixedDim: hexFromArgb(scheme.tertiaryFixedDim),
    onTertiaryFixed: hexFromArgb(scheme.onTertiaryFixed),
    onTertiaryFixedVariant: hexFromArgb(scheme.onTertiaryFixedVariant),
    radius: radius.value,
    radiusSm: radius.sm,
    radiusMd: radius.md,
    radiusLg: radius.lg,
    radiusXl: radius.xl,
    radiusFull: radius.full,
    fontHeadline: font?.headline ?? 'system-ui, sans-serif',
    fontBody: font?.body ?? 'system-ui, sans-serif',
    fontLabel: font?.label ?? font?.body ?? 'system-ui, sans-serif',
  };
}

function statusSemanticFromColor (color: string, isDark: boolean) {
  const palette = TonalPalette.fromInt(argbFromHex(color));

  return {
    value: hexFromArgb(palette.tone(isDark ? 80 : 40)),
    onValue: hexFromArgb(palette.tone(isDark ? 20 : 100)),
  };
}

function dynamicSchemeFromSeed (
  seedColor: string,
  mode: DesignMdThemeMode,
  colorTheme: DesignMdGeneratedColorThemeId,
): DynamicScheme {
  const sourceColor = Hct.fromInt(argbFromHex(seedColor));
  const isDark = mode === 'dark';
  const contrastLevel = 0;

  if (colorTheme === 'tonalSpot') {
    return new SchemeTonalSpot(sourceColor, isDark, contrastLevel);
  }
  if (colorTheme === 'vibrant') {
    return new SchemeVibrant(sourceColor, isDark, contrastLevel);
  }
  if (colorTheme === 'expressive') {
    return new SchemeExpressive(sourceColor, isDark, contrastLevel);
  }
  if (colorTheme === 'content') {
    return new SchemeContent(sourceColor, isDark, contrastLevel);
  }

  return new SchemeFidelity(sourceColor, isDark, contrastLevel);
}

function colorThemeFromId (
  id: DesignMdGeneratedColorThemeId,
  source: Extract<DesignMdColorThemeSource, 'generated'>,
): DesignMdColorTheme {
  return {
    id,
    name: DESIGN_MD_COLOR_THEME_OPTIONS.find(option => option.id === id)?.name ?? 'Fidelity',
    source,
  };
}

function customColorTheme (source: DesignMdColorThemeSource): DesignMdColorTheme {
  return {
    id: 'custom',
    name: 'Custom',
    source,
  };
}

function paletteToken (label: string, value: string): DesignMdPaletteToken {
  return {
    label,
    value,
    foreground: pickReadableForeground(value),
    tones: buildToneRamp(value),
  };
}

function semanticWithUpdatedColor (
  semantic: DesignMdSemanticTokens,
  colorKey: DesignMdColorPaletteKey,
  color: string,
  mode: DesignMdThemeMode,
): DesignMdSemanticTokens {
  const fixed = fixedSemanticFromColor(color);

  if (colorKey === 'primary') {
    return {
      ...semantic,
      primary: color,
      onPrimary: pickReadableForeground(color),
      primaryContainer: color,
      onPrimaryContainer: pickReadableForeground(color),
      inversePrimary: color,
      primaryFixed: fixed.fixed,
      primaryFixedDim: fixed.fixedDim,
      onPrimaryFixed: fixed.onFixed,
      onPrimaryFixedVariant: fixed.onFixedVariant,
    };
  }
  if (colorKey === 'secondary') {
    return {
      ...semantic,
      secondary: color,
      onSecondary: pickReadableForeground(color),
      secondaryContainer: color,
      onSecondaryContainer: pickReadableForeground(color),
      secondaryFixed: fixed.fixed,
      secondaryFixedDim: fixed.fixedDim,
      onSecondaryFixed: fixed.onFixed,
      onSecondaryFixedVariant: fixed.onFixedVariant,
    };
  }
  if (colorKey === 'tertiary') {
    return {
      ...semantic,
      tertiary: color,
      onTertiary: pickReadableForeground(color),
      tertiaryContainer: color,
      onTertiaryContainer: pickReadableForeground(color),
      tertiaryFixed: fixed.fixed,
      tertiaryFixedDim: fixed.fixedDim,
      onTertiaryFixed: fixed.onFixed,
      onTertiaryFixedVariant: fixed.onFixedVariant,
    };
  }

  return {
    ...semantic,
    ...neutralSemanticFromColor(color, mode),
  };
}

function neutralSemanticFromColor (
  color: string,
  mode: DesignMdThemeMode,
): Pick<
  DesignMdSemanticTokens,
  | 'background'
  | 'foreground'
  | 'neutral'
  | 'surface'
  | 'surfaceDim'
  | 'surfaceBright'
  | 'surfaceContainerLowest'
  | 'surfaceContainerLow'
  | 'surfaceContainer'
  | 'surfaceContainerHigh'
  | 'surfaceContainerHighest'
  | 'surfaceVariant'
  | 'onSurface'
  | 'onSurfaceVariant'
  | 'outline'
  | 'outlineVariant'
  | 'inverseSurface'
  | 'inverseOnSurface'
> {
  const palette = TonalPalette.fromInt(argbFromHex(color));
  const tone = (value: number) => hexFromArgb(palette.tone(value));

  if (mode === 'dark') {
    return {
      background: tone(6),
      foreground: tone(90),
      neutral: color,
      surface: tone(6),
      surfaceDim: tone(6),
      surfaceBright: tone(24),
      surfaceContainerLowest: tone(4),
      surfaceContainerLow: tone(10),
      surfaceContainer: tone(12),
      surfaceContainerHigh: tone(17),
      surfaceContainerHighest: tone(22),
      surfaceVariant: tone(30),
      onSurface: tone(90),
      onSurfaceVariant: tone(80),
      outline: tone(60),
      outlineVariant: tone(30),
      inverseSurface: tone(90),
      inverseOnSurface: tone(20),
    };
  }

  return {
    background: tone(98),
    foreground: tone(10),
    neutral: color,
    surface: tone(98),
    surfaceDim: tone(87),
    surfaceBright: tone(98),
    surfaceContainerLowest: tone(100),
    surfaceContainerLow: tone(96),
    surfaceContainer: tone(94),
    surfaceContainerHigh: tone(92),
    surfaceContainerHighest: tone(90),
    surfaceVariant: tone(90),
    onSurface: tone(10),
    onSurfaceVariant: tone(30),
    outline: tone(50),
    outlineVariant: tone(80),
    inverseSurface: tone(20),
    inverseOnSurface: tone(95),
  };
}

function fixedSemanticFromColor (color: string) {
  const palette = TonalPalette.fromInt(argbFromHex(color));
  const tone = (value: number) => hexFromArgb(palette.tone(value));

  return {
    fixed: tone(90),
    fixedDim: tone(80),
    onFixed: tone(10),
    onFixedVariant: tone(30),
  };
}

function cornerRadiusFromSemantic (semantic: DesignMdSemanticTokens): DesignMdThemeCornerRadius {
  return {
    value: semantic.radius,
    sm: semantic.radiusSm,
    md: semantic.radiusMd,
    lg: semantic.radiusLg,
    xl: semantic.radiusXl,
    full: semantic.radiusFull,
  };
}

function tokenCandidate (tokens: DesignMdTokens, key: string): { key: string; value: string; score: number; tone: number } | null {
  const value = normalizeHex(tokens.colors[key] ?? '');

  if (!value || isNeutral(value)) {
    return null;
  }
  const hct = Hct.fromInt(argbFromHex(value));
  const tonePenalty = hct.tone < 18 || hct.tone > 92 ? 20 : 0;

  return {
    key,
    value,
    score: hct.chroma - tonePenalty + luminance(value) * 4,
    tone: hct.tone,
  };
}
