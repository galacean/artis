import { describe, expect, it } from 'vitest';

import {
  applyDesignSystemThemeToSourceState,
  buildDesignMdTailwindConfig,
  buildDesignMdThemeTailwindConfig,
  createDefaultDesignSystemSourceState,
  generateThemeFromSeed,
} from './index';
import type { DesignMdTokens } from './index';
import { SEMANTIC_COLOR_TOKEN_NAMES } from './semantic-tokens';

const tokens: DesignMdTokens = {
  name: 'Tailwind Demo',
  colors: {
    primary: '#1457FF',
    brand: '{colors.primary}',
  },
  typography: {
    'headline-lg': {
      fontFamily: 'Inter',
      fontSize: '72px',
      fontWeight: '600',
      lineHeight: '80px',
      letterSpacing: '-1px',
    },
    'body-md': {
      fontFamily: 'Inter',
      fontSize: '16px',
      lineHeight: '24px',
    },
  },
  rounded: {
    DEFAULT: '12px',
    card: '{rounded.DEFAULT}',
  },
  spacing: {
    gutter: '24px',
    page: '{spacing.gutter}',
  },
  components: {},
};

describe('DESIGN.md Tailwind config emitter', () => {
  it('uses one semantic color token registry for runtime and exporters', () => {
    expect(SEMANTIC_COLOR_TOKEN_NAMES).toEqual(expect.arrayContaining([
      'neutral',
      'on-background',
    ]));
  });

  it('emits the same Tailwind v3 extend shape as @google/design.md json-tailwind', () => {
    const config = buildDesignMdTailwindConfig(tokens);

    expect(config).toEqual({
      theme: {
        extend: {
          colors: {
            primary: '#1457ff',
            brand: '#1457ff',
          },
          fontFamily: {
            heading: ['Inter'],
            body: ['Inter'],
          },
          fontSize: {
            'headline-lg': [
              '72px',
              {
                fontWeight: '600',
                letterSpacing: '-1px',
                lineHeight: '80px',
              },
            ],
            'body-md': [
              '16px',
              {
                lineHeight: '24px',
              },
            ],
          },
          borderRadius: {
            DEFAULT: '12px',
            card: '12px',
          },
          spacing: {
            gutter: '24px',
            page: '24px',
          },
        },
      },
    });
  });

  it('rebuilds token-based Tailwind config from the active generated theme', () => {
    const theme = generateThemeFromSeed({
      seedColor: '#08A750',
      font: {
        headline: 'Alibaba PuHuiTi',
        body: 'Roboto',
        label: 'Roboto Mono',
      },
      cornerRadius: {
        value: '20px',
        sm: '8px',
        md: '16px',
        lg: '24px',
        xl: '32px',
        full: '9999px',
      },
    });
    const config = buildDesignMdThemeTailwindConfig(tokens, theme);
    const extend = config.theme.extend;

    expect(extend.colors).toBeDefined();
    expect(extend.fontFamily).toBeDefined();
    expect(extend.borderRadius).toBeDefined();
    expect(extend.spacing).toBeDefined();
    const colors = extend.colors!;
    const fontFamily = extend.fontFamily!;
    const borderRadius = extend.borderRadius!;
    const spacing = extend.spacing!;

    expect(colors.primary).toBe(theme.semantic.primary);
    expect(colors['on-primary']).toBe(theme.semantic.onPrimary);
    expect(fontFamily.heading).toEqual(['Alibaba PuHuiTi']);
    expect(fontFamily.body).toEqual(['Roboto']);
    expect(fontFamily.label).toEqual(['Roboto Mono']);
    expect(fontFamily['headline-lg']).toBeUndefined();
    expect(borderRadius.DEFAULT).toBe('20px');
    expect(borderRadius.lg).toBe('24px');
    expect(spacing.gutter).toBe('24px');
  });

  it('applies role fonts to every existing typography level without changing its metrics', () => {
    const richTokens: DesignMdTokens = {
      ...tokens,
      typography: {
        ...tokens.typography,
        'display-xl': { fontFamily: 'Old Display', fontSize: '96px', lineHeight: '1' },
        'title-sm': { fontFamily: 'Old Title', fontSize: '20px', lineHeight: '28px' },
        'body-lg': { fontFamily: 'Old Body', fontSize: '18px', lineHeight: '28px' },
        caption: { fontFamily: 'Old Label', fontSize: '12px', lineHeight: '16px' },
        code: { fontFamily: 'JetBrains Mono', fontSize: '14px', lineHeight: '20px' },
      },
    };
    const theme = generateThemeFromSeed({ seedColor: '#08A750', typographyProfile: { tone: 'vintage', reading: 'long-form', familyPreference: 'serif' } });
    const config = buildDesignMdThemeTailwindConfig(richTokens, theme);
    const extend = config.theme.extend;

    expect(extend.fontFamily?.heading).toEqual([theme.font.headline]);
    expect(extend.fontFamily?.body).toEqual([theme.font.body]);
    expect(extend.fontFamily?.label).toEqual([theme.font.label]);
    expect(extend.fontFamily?.['display-xl']).toBeUndefined();
    expect(extend.fontFamily?.['body-lg']).toBeUndefined();
    expect(extend.fontFamily?.code).toEqual(['JetBrains Mono']);
    expect(extend.fontSize?.['display-xl']).toEqual(['96px', { lineHeight: '1' }]);
    expect(extend.fontSize?.['body-lg']).toEqual(['18px', { lineHeight: '28px' }]);
  });

  it('syncs source tokens and tailwindConfig during theme changes', () => {
    const source = createDefaultDesignSystemSourceState();
    const theme = generateThemeFromSeed({
      seedColor: '#08A750',
      font: source.theme.font,
      cornerRadius: source.theme.cornerRadius,
    });
    const nextSource = applyDesignSystemThemeToSourceState(source, theme);

    expect(nextSource.lint.tokens.colors.primary).toBe(theme.semantic.primary);
    expect(nextSource.lint.tokens.colors['seed-color']).toBe(theme.seedColor);
    expect(nextSource.frontMatter.colors?.primary).toBe(theme.semantic.primary);
    const extend = nextSource.lint.tailwindConfig?.theme.extend;

    expect(extend?.colors).toBeDefined();
    expect(extend?.fontFamily).toBeDefined();
    expect(extend!.colors!.primary).toBe(theme.semantic.primary);
    expect(extend!.fontFamily!.heading).toEqual([theme.font.headline]);
  });
});
