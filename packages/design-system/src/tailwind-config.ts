import { normalizeHex } from './color';
import { SEMANTIC_COLOR_TOKEN_MAP } from './semantic-tokens';
import type { TailwindConfigOutput } from './lint-artifact';
import type { DesignMdLintArtifact, DesignMdTheme, DesignMdTokens } from './types';

type TokenSection = Record<string, string>

/** Cover the original token with the corresponding design value of the theme, and return the merged token. */
export function designMdTokensWithTheme (
  tokens: DesignMdTokens,
  theme: DesignMdTheme,
): DesignMdTokens {
  const typography = tokens.typography || {};
  const themedTypography = Object.fromEntries(
    Object.entries(typography).map(([name, value]) => {
      const role = typographyRole(name);

      return [name, role ? { ...value, fontFamily: theme.font[role] } : { ...value }];
    }),
  );

  return {
    ...cloneJson(tokens),
    colors: {
      ...tokens.colors,
      'seed-color': theme.seedColor,
      ...semanticColorTokensFromTheme(theme),
    },
    typography: {
      ...themedTypography,
      'headline-lg': {
        ...themedTypography['headline-lg'],
        fontFamily: theme.font.headline,
      },
      'body-md': {
        ...themedTypography['body-md'],
        fontFamily: theme.font.body,
      },
      'label-md': {
        ...themedTypography['label-md'],
        fontFamily: theme.font.label,
      },
    },
    rounded: {
      ...tokens.rounded,
      DEFAULT: theme.cornerRadius.value,
      sm: theme.cornerRadius.sm,
      md: theme.cornerRadius.md,
      lg: theme.cornerRadius.lg,
      xl: theme.cornerRadius.xl,
      full: theme.cornerRadius.full,
    },
  };
}

function typographyRole (name: string): 'headline' | 'body' | 'label' | null {
  const segments = name.toLowerCase().split(/[^a-z0-9]+/);

  if (segments.some(segment => ['display', 'headline', 'heading', 'title', 'hero'].includes(segment))) {
    return 'headline';
  }
  if (segments.some(segment => ['label', 'button', 'caption', 'overline'].includes(segment))) {
    return 'label';
  }
  if (segments.some(segment => ['body', 'paragraph', 'content'].includes(segment))) {
    return 'body';
  }

  return null;
}

/** Map the design tokens to the Tailwind `theme.extend` configuration. */
export function buildDesignMdTailwindConfig (
  tokens: DesignMdTokens,
): NonNullable<TailwindConfigOutput> {
  return {
    theme: {
      extend: {
        colors: mapColors(tokens),
        fontFamily: mapFontFamilies(tokens),
        fontSize: mapFontSizes(tokens),
        borderRadius: mapDimensions(tokens.rounded, tokens),
        spacing: mapDimensions(tokens.spacing, tokens),
      },
    },
  };
}

/** Apply the edited theme before generating the Tailwind configuration. */
export function buildDesignMdThemeTailwindConfig (
  tokens: DesignMdTokens,
  theme: DesignMdTheme,
): NonNullable<TailwindConfigOutput> {
  return buildDesignMdTailwindConfig(designMdTokensWithTheme(tokens, theme));
}

/** Returns the result of the check product that includes the original token corresponding to the Tailwind configuration. */
export function withDesignMdTailwindConfig (
  lint: DesignMdLintArtifact,
): DesignMdLintArtifact {
  return {
    ...lint,
    tailwindConfig: buildDesignMdTailwindConfig(lint.tokens),
  };
}

/** Returns the output of the current theme's Tailwind configuration. */
export function withDesignMdThemeTailwindConfig (
  lint: DesignMdLintArtifact,
  theme: DesignMdTheme,
): DesignMdLintArtifact {
  return {
    ...lint,
    tailwindConfig: buildDesignMdThemeTailwindConfig(lint.tokens, theme),
  };
}

function mapColors (tokens: DesignMdTokens): Record<string, string> {
  return Object.fromEntries(
    Object.entries(tokens.colors).flatMap(([name, value]) => {
      const resolved = resolveTokenReference(value, 'colors', tokens.colors);
      const color = resolved ? normalizeHex(resolved) ?? resolved.trim() : '';

      return color ? [[name, color]] : [];
    }),
  );
}

function mapFontFamilies (tokens: DesignMdTokens): Record<string, string[]> {
  const roleFonts = new Map<string, string[]>();
  const otherFonts: [string, string[]][] = [];

  for (const [name, typography] of Object.entries(tokens.typography)) {
    const fontFamily = typography.fontFamily ?? typography['font-family'];

    if (!fontFamily) {
      continue;
    }
    const role = typographyRole(name);

    if (role) {
      roleFonts.set(role === 'headline' ? 'heading' : role, [fontFamily]);
    } else {
      otherFonts.push([name, [fontFamily]]);
    }
  }

  return Object.fromEntries([...otherFonts, ...roleFonts]);
}

function mapFontSizes (
  tokens: DesignMdTokens,
): Record<string, [string, Record<string, string>]> {
  return Object.fromEntries(
    Object.entries(tokens.typography).flatMap(([name, typography]) => {
      const fontSize = resolveTypographyDimension(
        typography.fontSize ?? typography['font-size'],
        tokens,
      );

      if (!fontSize) {
        return [];
      }

      const meta: Record<string, string> = {};
      const lineHeight = resolveTypographyDimension(
        typography.lineHeight ?? typography['line-height'],
        tokens,
      );
      const letterSpacing = resolveTypographyDimension(
        typography.letterSpacing ?? typography['letter-spacing'],
        tokens,
      );
      const fontWeight = typography.fontWeight ?? typography['font-weight'];

      if (lineHeight) {
        meta.lineHeight = lineHeight;
      }
      if (letterSpacing) {
        meta.letterSpacing = letterSpacing;
      }
      if (fontWeight !== undefined) {
        meta.fontWeight = fontWeight;
      }

      return [[name, [fontSize, meta]]];
    }),
  );
}

function mapDimensions (
  dimensions: TokenSection,
  tokens: DesignMdTokens,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(dimensions).flatMap(([name, value]) => {
      const dimension = resolveDimension(value, tokens);

      return dimension ? [[name, dimension]] : [];
    }),
  );
}

function resolveTypographyDimension (
  value: string | undefined,
  tokens: DesignMdTokens,
): string | undefined {
  return resolveDimension(value, tokens);
}

function resolveDimension (
  value: string | undefined,
  tokens: DesignMdTokens,
): string | undefined {
  const resolved = resolveTokenReference(value, 'rounded', tokens.rounded) ??
    resolveTokenReference(value, 'spacing', tokens.spacing) ??
    value;

  return normalizeTokenValue(resolved);
}

function resolveTokenReference (
  value: string | undefined,
  sectionName: string,
  section: TokenSection,
  seen = new Set<string>(),
): string | undefined {
  if (!value) {
    return value;
  }

  const match = /^\{([^}.]+)\.([^}]+)\}$/.exec(value.trim());

  if (!match) {
    return value;
  }
  const [, refSection, ref] = match;

  if (refSection !== sectionName) {
    return undefined;
  }
  if (seen.has(ref)) {
    return undefined;
  }

  seen.add(ref);

  return resolveTokenReference(section[ref], sectionName, section, seen);
}

function normalizeTokenValue (value: string | undefined): string | undefined {
  const normalized = value?.trim();

  return normalized || undefined;
}

function semanticColorTokensFromTheme (theme: DesignMdTheme): Record<string, string> {
  return Object.fromEntries(
    SEMANTIC_COLOR_TOKEN_MAP.map(([semanticKey, tokenName]) => [
      tokenName,
      theme.semantic[semanticKey],
    ]),
  );
}

function cloneJson<T> (value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value)) as T;
}
