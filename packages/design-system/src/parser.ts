import { isNeutral, normalizeHex, pickReadableForeground, luminance } from './color';
import { buildThemeFromParsedTokens, colorPaletteFromSemanticTokens } from './theme';
import type { DesignMdColorToken, DesignMdComponentToken, DesignMdLintArtifact, DesignMdSemanticTokens, ParsedDesignMd, DesignMdTokens } from './types';

/** Convert the parsed inspection results to a design document that is suitable for previewing and editing the theme. */
export function parseDesignMd (lint: DesignMdLintArtifact): ParsedDesignMd {
  const tokens = lint.tokens;
  const sections = lint.sections ?? [];
  const documentSections = lint.documentSections ?? [];
  const markdownBody = documentSections.map(section => section.content).join('\n').trim();
  const title = tokens.name ?? firstDocumentTitle(documentSections) ?? 'Design System';
  const subtitle = firstProseSection(documentSections);
  const colors = colorsFromTokens(tokens);
  const semantic = buildSemanticTokens(colors, tokens);
  const palette = colorPaletteFromSemanticTokens(semantic);
  const theme = buildThemeFromParsedTokens(tokens, semantic, palette);
  const components = resolveComponentTokens(tokens.components, tokens);

  return {
    title,
    subtitle,
    markdownBody,
    tokens,
    colors,
    theme,
    components,
    lint,
    sections,
    documentSections,
  };
}

function resolveDesignTokenReference (value: string | undefined, tokens: DesignMdTokens): string | undefined {
  if (!value) {
    return value;
  }
  const ref = /^\{([^}]+)\}$/.exec(value)?.[1];

  if (!ref) {
    return value;
  }
  const [section, key] = ref.split('.');

  if (section === 'colors' && key) {
    return tokens.colors[key];
  }
  if (section === 'rounded' && key) {
    return tokens.rounded[key];
  }
  if (section === 'spacing' && key) {
    return tokens.spacing[key];
  }

  return value;
}

function resolveComponentTokens (
  components: Record<string, DesignMdComponentToken>,
  tokens: DesignMdTokens,
): Record<string, DesignMdComponentToken> {
  return Object.fromEntries(
    Object.entries(components).map(([name, component]) => [
      name,
      Object.fromEntries(
        Object.entries(component).map(([key, value]) => [
          key,
          resolveDesignTokenReference(value, tokens) ?? value,
        ]),
      ),
    ]),
  );
}

function buildSemanticTokens (colors: DesignMdColorToken[], tokens: DesignMdTokens): DesignMdSemanticTokens {
  const c = tokens.colors;
  const r = tokens.rounded;
  const typography = tokens.typography;
  const background = c.background ?? c.surface ?? '#ffffff';
  const foreground = c['on-background'] ?? c['on-surface'] ?? pickReadableForeground(background);
  const primary = c.primary ?? c['primary-container'] ?? firstNonNeutral(colors, [background, foreground]) ?? '#1f6feb';
  const primaryContainer = c['primary-container'] ?? primary;
  const secondary = c.secondary ?? c['secondary-container'] ?? secondNonNeutral(colors, [primary, background, foreground]) ?? '#6b7280';
  const secondaryContainer = c['secondary-container'] ?? secondary;
  const tertiary = c.tertiary ?? c['tertiary-container'] ?? '#198038';
  const tertiaryContainer = c['tertiary-container'] ?? tertiary;
  const accent = c.accent ?? tertiary;
  const success = c.success ?? '#2e7d32';
  const warning = c.warning ?? '#b26a00';
  const surface = c.surface ?? background;
  const surfaceContainer = c['surface-container'] ?? c['inverse-surface'] ?? (luminance(background) > 0.55 ? '#f4f6f8' : '#171b22');
  const inverseSurface = c['inverse-surface'] ?? foreground;
  const primaryFixed = c['primary-fixed'] ?? c['primary-container'] ?? primary;
  const secondaryFixed = c['secondary-fixed'] ?? c['secondary-container'] ?? secondary;
  const tertiaryFixed = c['tertiary-fixed'] ?? c['tertiary-container'] ?? tertiary;

  return {
    background,
    foreground,
    primary,
    onPrimary: c['on-primary'] ?? c['on-primary-container'] ?? pickReadableForeground(primary),
    primaryContainer,
    onPrimaryContainer: c['on-primary-container'] ?? pickReadableForeground(primaryContainer),
    secondary,
    onSecondary: c['on-secondary'] ?? pickReadableForeground(secondary),
    secondaryContainer,
    onSecondaryContainer: c['on-secondary-container'] ?? pickReadableForeground(secondaryContainer),
    tertiary,
    onTertiary: c['on-tertiary'] ?? pickReadableForeground(tertiary),
    tertiaryContainer,
    onTertiaryContainer: c['on-tertiary-container'] ?? pickReadableForeground(tertiaryContainer),
    accent,
    onAccent: c['on-accent'] ?? pickReadableForeground(accent),
    neutral: c['surface-variant'] ?? c.outline ?? '#525252',
    success,
    onSuccess: c['on-success'] ?? pickReadableForeground(success),
    warning,
    onWarning: c['on-warning'] ?? pickReadableForeground(warning),
    error: c.error ?? '#a83836',
    onError: c['on-error'] ?? '#fff7f6',
    surface,
    surfaceDim: c['surface-dim'] ?? surface,
    surfaceBright: c['surface-bright'] ?? surface,
    surfaceContainerLowest: c['surface-container-lowest'] ?? surface,
    surfaceContainerLow: c['surface-container-low'] ?? surfaceContainer,
    surfaceContainer,
    surfaceContainerHigh: c['surface-container-high'] ?? surfaceContainer,
    surfaceContainerHighest: c['surface-container-highest'] ?? surfaceContainer,
    surfaceVariant: c['surface-variant'] ?? c['outline-variant'] ?? surfaceContainer,
    onSurface: c['on-surface'] ?? foreground,
    onSurfaceVariant: c['on-surface-variant'] ?? c.outline ?? '#5e5f5f',
    outline: c.outline ?? '#7a7b7b',
    outlineVariant: c['outline-variant'] ?? '#b2b2b2',
    inverseSurface,
    inverseOnSurface: c['inverse-on-surface'] ?? pickReadableForeground(inverseSurface),
    inversePrimary: c['inverse-primary'] ?? primary,
    primaryFixed,
    primaryFixedDim: c['primary-fixed-dim'] ?? primaryFixed,
    onPrimaryFixed: c['on-primary-fixed'] ?? pickReadableForeground(primaryFixed),
    onPrimaryFixedVariant: c['on-primary-fixed-variant'] ?? c['on-primary-container'] ?? pickReadableForeground(primaryFixed),
    secondaryFixed,
    secondaryFixedDim: c['secondary-fixed-dim'] ?? secondaryFixed,
    onSecondaryFixed: c['on-secondary-fixed'] ?? pickReadableForeground(secondaryFixed),
    onSecondaryFixedVariant: c['on-secondary-fixed-variant'] ?? c['on-secondary-container'] ?? pickReadableForeground(secondaryFixed),
    tertiaryFixed,
    tertiaryFixedDim: c['tertiary-fixed-dim'] ?? tertiaryFixed,
    onTertiaryFixed: c['on-tertiary-fixed'] ?? pickReadableForeground(tertiaryFixed),
    onTertiaryFixedVariant: c['on-tertiary-fixed-variant'] ?? c['on-tertiary-container'] ?? pickReadableForeground(tertiaryFixed),
    radius: r.DEFAULT ?? r.md ?? '8px',
    radiusSm: r.sm ?? r.DEFAULT ?? '4px',
    radiusMd: r.md ?? r.DEFAULT ?? '8px',
    radiusLg: r.card ?? r.lg ?? r.DEFAULT ?? '12px',
    radiusXl: r.xl ?? r.card ?? r.lg ?? '16px',
    radiusFull: r.full ?? '9999px',
    fontHeadline: typographyFont(typography, ['headline-lg', 'headline-xl', 'headline']),
    fontBody: typographyFont(typography, ['body-md', 'body-lg', 'body']),
    fontLabel: typographyFont(typography, ['label-md', 'label-lg', 'label', 'body-md']),
  };
}

function typographyFont (typography: Record<string, { fontFamily?: string; [key: string]: string | undefined }>, preferredKeys: string[]): string {
  for (const key of preferredKeys) {
    const font = typography[key]?.fontFamily ?? typography[key]?.['font-family'];

    if (font) {
      return font;
    }
  }
  for (const token of Object.values(typography)) {
    const font = token.fontFamily ?? token['font-family'];

    if (font) {
      return font;
    }
  }

  return 'system-ui, sans-serif';
}

function colorsFromTokens (tokens: DesignMdTokens): DesignMdColorToken[] {
  return Object.entries(tokens.colors).flatMap(([name, value]): DesignMdColorToken[] => {
    const hex = normalizeHex(value);

    return hex ? [{ name: humanizeTokenName(name), value: hex, role: `tokens.colors.${name}`, source: 'tokens' }] : [];
  });
}

function firstNonNeutral (colors: DesignMdColorToken[], exclude: string[] = []): string | null {
  const excluded = new Set(exclude.map(hex => hex.toLowerCase()));

  return colors.find(color => !excluded.has(color.value.toLowerCase()) && !isNeutral(color.value))?.value ?? null;
}

function secondNonNeutral (colors: DesignMdColorToken[], exclude: string[] = []): string | null {
  const first = firstNonNeutral(colors, exclude);

  return first ? firstNonNeutral(colors, [...exclude, first]) : null;
}

function firstDocumentTitle (sections: { heading: string; content: string }[]): string | null {
  for (const section of sections) {
    const title = /^#\s+(.+?)\s*$/m.exec(section.content)?.[1];

    if (title) {
      return cleanTitle(title);
    }
  }

  return null;
}

function firstProseSection (sections: { heading: string; content: string }[]): string {
  for (const section of sections) {
    const prose = section.content
      .replace(/^---[\s\S]*?---\s*/m, '')
      .replace(/^#{1,6}\s+.*$/gm, '')
      .replace(/^>\s*Category:.*$/gim, '')
      .replace(/^>\s*Surface:.*$/gim, '')
      .replace(/^>\s*/gm, '')
      .trim();

    if (prose) {
      return prose.split(/\n\n/)[0]?.slice(0, 240) ?? '';
    }
  }

  return '';
}

function cleanTitle (raw: string): string {
  return raw.replace(/^Design System (Inspired by|for)\s+/i, '').trim();
}

function humanizeTokenName (name: string): string {
  return name
    .split(/[-_.\s]+/)
    .filter(Boolean)
    .map(part => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(' ');
}
