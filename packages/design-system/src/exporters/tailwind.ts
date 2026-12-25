import { SEMANTIC_COLOR_TOKEN_MAP } from '../semantic-tokens';
import type { DesignMdSemanticTokens, DesignMdTheme } from '../types';

/** Export theme data required by Tailwind for the theme. */
export type DesignMdThemeExportInput = DesignMdTheme | DesignMdSemanticTokens;

/** Export the namespace and settings used for the Tailwind theme. */
export type ThemeToTailwindThemeOptions = {
  namespace?: string;
  prefix?: string;
}

/** Design values usable in Tailwind theme configuration. */
export type DesignMdTailwindTheme = {
  colors: Record<string, string | Record<string, string>>;
  borderRadius: Record<string, string>;
  fontFamily: Record<string, string>;
}

const RADIUS_TOKEN_NAMES = ['sm', 'md', 'lg', 'xl', 'full'] as const;
const FONT_TOKEN_NAMES = ['headline', 'body', 'label'] as const;

/** Export a theme for Tailwind CSS that can be isolated by namespace for design tokens. */
export function themeToTailwindTheme (
  input: DesignMdThemeExportInput,
  options: ThemeToTailwindThemeOptions = {},
): DesignMdTailwindTheme {
  const namespace = options.namespace;
  const semantic = semanticTokensFromInput(input);
  const colors = Object.fromEntries(
    SEMANTIC_COLOR_TOKEN_MAP.map(([key, name]) => [name, semantic[key]]),
  );

  return {
    colors: namespace ? { [namespace]: colors } : colors,
    borderRadius: namespace
      ? {
        [namespace]: semantic.radius,
        ...Object.fromEntries(RADIUS_TOKEN_NAMES.map(name => [`${namespace}-${name}`, semantic[radiusKey(name)]])),
      }
      : {
        DEFAULT: semantic.radius,
        ...Object.fromEntries(RADIUS_TOKEN_NAMES.map(name => [name, semantic[radiusKey(name)]])),
      },
    fontFamily: Object.fromEntries(
      FONT_TOKEN_NAMES.map(name => [
        namespace ? `${namespace}-${name}` : name === 'headline' ? 'heading' : name,
        semantic[fontKey(name)],
      ]),
    ),
  };
}

function radiusKey (name: typeof RADIUS_TOKEN_NAMES[number]) {
  return `radius${name[0].toUpperCase()}${name.slice(1)}` as keyof ReturnType<typeof semanticTokensFromInput>;
}

function fontKey (name: typeof FONT_TOKEN_NAMES[number]) {
  return `font${name[0].toUpperCase()}${name.slice(1)}` as keyof ReturnType<typeof semanticTokensFromInput>;
}

function semanticTokensFromInput (input: DesignMdThemeExportInput): DesignMdSemanticTokens {
  return 'semantic' in input ? input.semantic : input;
}
