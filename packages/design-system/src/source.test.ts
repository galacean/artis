import { describe, expect, it } from 'vitest';

import {
  applyDesignSystemPatchToSourceState,
  applyDesignSystemThemeToSourceState,
  createDefaultDesignSystemSourceState,
  resolveDesignSystemSourceState,
} from './source';
import { generateThemeFromSeed } from './theme';

describe('design-system source patching', () => {
  it('resolves raw DESIGN.md through the official linter', () => {
    const source = resolveDesignSystemSourceState({
      designMd: `---
name: Direct Source
colors:
  primary: "#1457FF"
  on-primary: "#FFFFFF"
---

## Overview

Direct browser input.
`,
      frontMatter: {
        name: 'Stale artifact',
      },
    });

    expect(source.phase).toBe('final');
    expect(source.frontMatter.name).toBe('Direct Source');
    expect(source.lint.tokens.colors.primary).toBe('#1457ff');
    expect(source.lint.findings).toEqual(expect.any(Array));
    expect(source.markdownBody).toContain('## Overview');
  });

  it('keeps theme intent outside the official DESIGN.md token front matter', () => {
    const current = createDefaultDesignSystemSourceState();
    const theme = generateThemeFromSeed({
      seedColor: '#08A750',
      colorTheme: 'expressive',
      typographyProfile: { tone: 'warm' },
    });

    const next = applyDesignSystemThemeToSourceState(current, theme);

    expect(next.frontMatter).not.toHaveProperty('colorTheme');
    expect(next.frontMatter).not.toHaveProperty('typographyProfile');
    expect(next.lint.tokens).not.toHaveProperty('colorTheme');
    expect(next.lint.tokens).not.toHaveProperty('typographyProfile');
    expect(next.theme.colorTheme.id).toBe('expressive');
    expect(next.theme.typographyProfile.tone).toBe('warm');
  });
  it('applies canonical design patch content without presentation messages', () => {
    const current = createDefaultDesignSystemSourceState();

    const patched = applyDesignSystemPatchToSourceState(current, {
      artifactType: 'design-system',
      frontMatter: {
        colors: {
          primary: '#123456',
        },
        name: 'Canonical DS',
      },
      kind: 'design-md-front-matter',
      mode: 'replace',
    });

    expect(patched?.phase).toBe('patching');
    expect(patched?.frontMatter.name).toBe('Canonical DS');
    expect(patched?.frontMatter.colors?.primary).toBe('#123456');
  });

  it('rejects legacy full patch payloads that only carry raw designMd text', () => {
    const current = createDefaultDesignSystemSourceState();

    const patched = applyDesignSystemPatchToSourceState(current, {
      artifactType: 'design-system',
      designMd: '# Legacy-only patch',
      kind: 'design-md-full',
      mode: 'replace',
    });

    expect(patched).toBeUndefined();
  });

  it('syncs source front matter tokens and tailwind config when applying a theme', () => {
    const current = createDefaultDesignSystemSourceState();
    const theme = generateThemeFromSeed({
      seedColor: '#08A750',
      font: current.theme.font,
      cornerRadius: current.theme.cornerRadius,
    });

    const themed = applyDesignSystemThemeToSourceState(current, theme);
    const extend = themed.lint.tailwindConfig?.theme.extend;

    expect(themed.theme.seedColor).toBe('#08a750');
    expect(themed.frontMatter.colors?.['seed-color']).toBe('#08a750');
    expect(themed.frontMatter.colors?.primary).toBe(theme.semantic.primary);
    expect(themed.frontMatter).not.toHaveProperty('typographyProfile');
    expect(themed.lint.tokens.colors['seed-color']).toBe('#08a750');
    expect(themed.lint.tokens.colors.primary).toBe(theme.semantic.primary);
    expect(extend?.colors?.primary).toBe(theme.semantic.primary);
    expect(extend?.fontFamily?.heading).toEqual([theme.font.headline]);
    expect(extend?.borderRadius?.DEFAULT).toBe(theme.cornerRadius.value);
  });
});
