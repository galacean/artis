import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  getDesignSystemPreviewParsedSample,
  updateThemeCornerRadius,
} from '@galacean/design-system';
import { DesignSystemPreview } from './design-system-preview';
import { DesignSystemThemePalette } from './design-system-theme-palette';
import { updatePreviewThemeMode } from '../utils/theme';

describe('DesignSystemPreview', () => {
  it('resolves stylesheet URLs for the active theme fonts', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const resolveFontStylesheetUrls = vi.fn(() => []);
    const theme = {
      ...sample.theme,
      font: {
        body: 'Noto Sans SC, sans-serif',
        headline: 'Ma Shan Zheng, cursive',
        label: 'Noto Sans SC, sans-serif',
      },
    };

    renderToStaticMarkup(
      <DesignSystemPreview
        parsed={sample}
        resolveFontStylesheetUrls={resolveFontStylesheetUrls}
        theme={theme}
      />,
    );

    expect(resolveFontStylesheetUrls).toHaveBeenCalledWith(expect.objectContaining({
      families: expect.arrayContaining([
        expect.objectContaining({ family: 'Ma Shan Zheng' }),
        expect.objectContaining({ family: 'Noto Sans SC' }),
      ]),
    }));
  });

  it('renders concrete scoped theme styles without CSS variables', () => {
    const html = renderToStaticMarkup(
      <DesignSystemPreview parsed={getDesignSystemPreviewParsedSample()} />,
    );

    expect(html).toContain('data-artis-preview-theme=');
    expect(html).toContain('data-artis-preview-theme-style=');
    expect(html).not.toContain('--hm-');
    expect(html).not.toContain('var(');
  });

  it('derives the preview surface hierarchy from the active primary color', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const theme = {
      ...sample.theme,
      semantic: {
        ...sample.theme.semantic,
        primary: '#2563EB',
      },
    };
    const html = renderToStaticMarkup(
      <DesignSystemPreview parsed={sample} theme={theme} />,
    );

    expect(html).toContain(
      `background:color-mix(in oklab, #2563EB 20%, ${theme.semantic.background})`,
    );
    expect(html).toContain(
      `background:color-mix(in oklab, #2563EB 8%, ${theme.semantic.surface})`,
    );
    expect(html).toContain(
      `background:color-mix(in oklab, #2563EB 14%, ${theme.semantic.surface})`,
    );
    expect(html).toContain(
      `border-color:color-mix(in oklab, #2563EB 12%, ${theme.semantic.outlineVariant})`,
    );
    expect(html).toContain(' button:focus-visible{outline-color:');
    expect(html).not.toContain(' .artis-ds-ui-preview button:focus-visible');
    expect(html).toMatch(/\.artis-ds-ui-preview-icon-row (?:>|&gt;) span:nth-of-type\(2\)\{color:/);
    expect(html).toMatch(/\.artis-ds-ui-preview-nav-card (?:>|&gt;) div (?:>|&gt;) \.active\{color:/);
    expect(html).not.toContain('.artis-ds-ui-preview-icon-row span{');

    const boardRule = /\.artis-ds-ui-preview-board\{([^}]*)\}/.exec(html)?.[1];
    const paletteCardRule = /\.artis-ds-ui-preview-palette-card\{([^}]*)\}/.exec(html)?.[1];
    const demoCardRule = /\.artis-ds-ui-preview-demo-card\{([^}]*)\}/.exec(html)?.[1];

    expect(boardRule).not.toContain('border-color');
    expect(paletteCardRule).not.toContain('border-color');
    expect(demoCardRule).not.toContain('border-color');
    expect(paletteCardRule).toContain(
      'box-shadow:0 2px 10px rgba(76, 77, 81, 0.06)',
    );
    expect(demoCardRule).toContain(
      'box-shadow:0 2px 10px rgba(76, 77, 81, 0.06)',
    );
    expect(html).toContain(`border-radius:calc(${theme.semantic.radiusXl} + 8px)`);
    expect(html).toContain(`border-radius:calc(${theme.semantic.radiusLg} + 8px)`);
    expect(html).toContain(
      `.artis-ds-ui-preview-type-sample{color:${theme.semantic.onSurface}}`,
    );
    expect(html).toContain(
      `.artis-ds-ui-preview-type-sample-muted{color:${theme.semantic.onSurfaceVariant}}`,
    );
    expect(html).toContain(
      `.artis-ds-ui-preview-type-card header{color:color-mix(in oklab, ${theme.semantic.onSurfaceVariant} 82%, ${theme.semantic.surface});`,
    );
    expect(html).toContain(
      `.artis-ds-ui-preview-search-card .search-label{color:color-mix(in oklab, ${theme.semantic.onSurface} 65%, color-mix(in oklab, #2563EB 14%, ${theme.semantic.surface}))}`,
    );
    expect(html).toContain(
      `.artis-ds-ui-preview-search-card .search-icon{color:color-mix(in oklab, ${theme.semantic.onSurface} 50%, color-mix(in oklab, #2563EB 14%, ${theme.semantic.surface}))}`,
    );
  });

  it('keeps dark preview cards lighter than the panel background', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const darkTheme = updatePreviewThemeMode(sample.theme, 'dark');
    const html = renderToStaticMarkup(
      <DesignSystemPreview parsed={sample} theme={darkTheme} />,
    );

    expect(darkTheme.semantic.background).not.toBe(sample.theme.semantic.background);
    expect(html).toContain(
      `background:color-mix(in oklab, ${darkTheme.semantic.primary} 6%, ${darkTheme.semantic.background})`,
    );
    expect(html).toContain(
      `background:color-mix(in oklab, ${darkTheme.semantic.primary} 14%, ${darkTheme.semantic.surface})`,
    );
    expect(html).toContain(
      `.artis-ds-ui-preview-type-sample{color:${darkTheme.semantic.onSurface}}`,
    );
    expect(html).toContain(
      `.artis-ds-ui-preview-type-sample-muted{color:${darkTheme.semantic.onSurfaceVariant}}`,
    );
    expect(html).toContain('box-shadow:0 2px 12px rgba(0, 0, 0, 0.28)');
  });

  it('renders final content without the card title caption', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemPreview parsed={sample} />,
    );

    expect(html).toContain('artis-ds-ui-preview-board');
    expect(html).not.toContain('artis-ds-ui-preview-caption');
    expect(html).not.toContain(sample.tokens.name ?? sample.title);
  });

  it('uses the active corner radius theme for preview components', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const theme = updateThemeCornerRadius({
      theme: sample.theme,
      cornerRadiusTheme: 'soft',
    });
    const html = renderToStaticMarkup(
      <DesignSystemPreview parsed={sample} theme={theme} />,
    );

    expect(html).toContain(`border-radius:${theme.semantic.radius}`);
    expect(html).toContain(`border-radius:${theme.semantic.radiusLg}`);
  });

  it('uses the active theme font family while preserving typography metrics', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const headlineToken = sample.tokens.typography['headline-lg'] ?? sample.tokens.typography['headline-xl'];
    const theme = {
      ...sample.theme,
      font: {
        ...sample.theme.font,
        headline: 'Playfair Display',
      },
    };
    const html = renderToStaticMarkup(
      <DesignSystemPreview parsed={sample} theme={theme} />,
    );

    expect(html).toMatch(
      /artis-ds-ui-preview-type-sample[^>]*style="[^"]*font-family:Playfair Display[^"]*"[^>]*><span class="artis-ds-ui-preview-type-sample-cjk">漢汉<\/span><span class="artis-ds-ui-preview-type-sample-latin">Aa<\/span>/,
    );
    expect(html).toContain(`font-weight:${headlineToken?.fontWeight}`);
  });

  it('renders language-aware typography samples without exposing a language switch by default', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemPreview parsed={sample} theme={sample.theme} />,
    );

    expect(html).toContain('>漢汉</span>');
    expect(html).toContain('>Aa</span>');
    expect(html).toContain('>主按钮<');
    expect(html).toContain('>搜索<');
    expect(html).not.toContain('aria-label="预览语言"');
  });

  it('accepts an explicit host language without rendering a local selector', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemPreview
        language="en"
        parsed={sample}
        theme={sample.theme}
      />,
    );

    expect(html).toContain('data-artis-preview-language="en"');
    expect(html).toContain('>Aa<');
    expect(html).not.toContain('aria-label="预览语言"');
  });

  it('renders Stitch-scale typography, a bordered input, and a semantic icon-label button', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemPreview parsed={sample} />,
    );
    const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');

    expect(html).toMatch(/<button type="button"><span[^>]*aria-label="edit"[^>]*>.*<b>标签<\/b><\/button>/);
    expect(css).not.toContain('.artis-ds-ui-preview-language-switch');
    expect(css).toContain('container-type: size;');
    expect(css).toContain('@container artis-type-sample (max-height: 110px)');
    expect(css).toContain('font-size: clamp(56px, min(43cqi, 68cqb), 132px);');
    expect(css).toContain('font-size: clamp(48px, min(32cqi, 50cqb), 104px);');
    expect(css).toContain('font-size: clamp(36px, min(24cqi, 33cqb), 76px);');
    expect(css).toContain('.artis-ds-ui-preview-type-sample-latin {\n    display: none;');
    expect(css).toContain('text-align: right;');
    expect(css).toContain('.artis-ds-ui-preview-search-card div {');
    expect(css).toContain('max-width: 288px;');
    expect(css).toContain('border: 1px solid;');
    expect(html).toContain('class="search-label">搜索</span>');
    expect(html).not.toContain('<b>搜索</b>');
    expect(html).toContain('class="anticon anticon-search search-icon"');
    expect(html).toContain('aria-hidden="true"');
  });

  it('uses the spacious single-surface Stitch card layout', () => {
    const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');

    expect(css).toContain('grid-template-columns: minmax(220px, 22%) minmax(0, 1fr);');
    expect(css).toContain('.artis-ds-ui-preview-board {\n  position: relative;\n  width: 100%;\n  height: 100%;\n  min-height: 0;\n  display: block;\n  padding: 18px;');
    expect(css).toContain('box-sizing: border-box;\n  border: 0;\n  box-shadow: none;');
    expect(css).toContain('box-shadow: none;');
    expect(css).toContain('.artis-ds-ui-preview-palette-card {\n  min-width: 0;\n  min-height: 0;\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n  border: 0;\n  box-shadow: none;');
    expect(css).toContain('.artis-ds-ui-preview-demo-card {\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  padding: 18px;\n  border: 0;\n  box-shadow: none;');
    expect(css).toContain('.artis-ds-ui-preview-grid {\n  min-width: 0;\n  min-height: 0;\n  height: 100%;\n  display: grid;\n  grid-template-columns: repeat(3, minmax(0, 1fr));\n  grid-template-rows: repeat(3, minmax(0, 1fr));\n  gap: 16px;');
    expect(css).toContain('.artis-ds-ui-preview-nav-card > div > span {');
    expect(css).toContain('.artis-ds-ui-preview-icon-row > span:nth-of-type(4) {');
    expect(css).not.toContain('.artis-ds-ui-preview-icon-row span {');
    expect(css).toContain('height: 60px;');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
  });

  it('renders the English component copy and Aa sample for a Latin design report', () => {
    const sample = getDesignSystemPreviewParsedSample();
    const latinTheme = {
      ...sample.theme,
      typographyProfile: {
        ...sample.theme.typographyProfile,
        language: 'latin' as const,
      },
    };
    const html = renderToStaticMarkup(
      <DesignSystemPreview parsed={sample} theme={latinTheme} />,
    );

    expect(html).toContain('data-artis-preview-language="en"');
    expect(html).toContain('>Aa<');
    expect(html).toContain('>Primary<');
    expect(html).toContain('>Search<');
    expect(html).not.toContain('漢汉Aa');
  });

  it('keeps the prefill loading skeleton stretched to the preview surface', () => {
    const css = fs.readFileSync(
      path.join(__dirname, '../styles.css'),
      'utf8',
    );

    expect(css).toContain('.artis-ds-ui-preview-loading {\n  display: grid;\n  align-items: stretch;\n  justify-items: stretch;');
    expect(css).toContain('.artis-ds-ui-preview-loading-frame {\n  width: 100%;\n  height: 100%;\n  min-height: 0;');
  });

  it('keeps the final preview board stretched to the card surface', () => {
    const css = fs.readFileSync(
      path.join(__dirname, '../styles.css'),
      'utf8',
    );

    expect(css).toContain('.artis-ds-ui-preview-board {\n  position: relative;\n  width: 100%;\n  height: 100%;\n  min-height: 0;');
    expect(css).toContain('.artis-ds-ui-preview-token-frame {\n  height: 100%;\n  min-height: 0;');
    expect(css).not.toContain('.artis-ds-ui-preview-caption');
  });

  it('wraps long typography names without applying browser-default bold', () => {
    const css = fs.readFileSync(
      path.join(__dirname, '../styles.css'),
      'utf8',
    );

    expect(css).toContain('.artis-ds-ui-preview-type-card b {\n  min-width: 0;\n  text-align: right;\n  overflow-wrap: anywhere;\n  font-weight: inherit;\n  white-space: normal;');
  });

  it('renders the theme palette mode switch with the current dark mode selected', () => {
    const parsed = getDesignSystemPreviewParsedSample();
    const darkTheme = {
      ...parsed.theme,
      mode: 'dark' as const,
    };
    const html = renderToStaticMarkup(
      <DesignSystemThemePalette
        theme={darkTheme}
        onReset={() => {}}
        onThemeChange={() => {}}
      />,
    );

    expect(html).toContain('artis-ds-ui-mode-switch');
    expect(html).toContain('aria-label="主题模式"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('深色');
  });

  it('renders typography theme with the same dropdown pattern and collapsible dimensions', () => {
    const parsed = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemThemePalette
        theme={{ ...parsed.theme, typographyTheme: 'handwritten' }}
        onReset={() => {}}
        onThemeChange={() => {}}
      />,
    );

    expect(html).toContain('主题方案');
    expect(html).toContain('aria-label="字体主题方案"');
    expect(html).toContain('data-design-system-typography-theme-trigger="true"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('<details class="artis-ds-ui-typography-profile-details"');
    expect(html).toContain('高级排版设置');
    expect(html).toContain('手写表达');
    expect(html).toContain('value="handwriting"');
    expect(html.match(/data-design-system-typography-profile=/g)).toHaveLength(5);
    expect(html).toContain('aria-label="语气"');
    expect(html).toContain('aria-label="语言覆盖"');
    expect(html).toContain('data-design-system-font-role="headline"');
    expect(html).toContain('data-design-system-font-role="body"');
    expect(html).toContain('data-design-system-font-role="label"');
    expect(html).toContain('标题字体');
    expect(html).toContain('正文字体');
    expect(html).toContain('标签字体');
    expect(html).toContain('aria-label="选择标题字体"');
  });

  it('renders four visual corner radius choices', () => {
    const parsed = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemThemePalette
        theme={parsed.theme}
        onReset={() => {}}
        onThemeChange={() => {}}
      />,
    );

    expect(html.match(/data-design-system-radius-option=/g)).toHaveLength(4);
    expect(html).toContain('aria-label="圆角主题方案"');
    expect(html.match(/data-design-system-radius-field=/g)).toHaveLength(5);
    expect(html).toContain('data-design-system-radius-field="lg"');
  });

  it('organizes theme controls into four always-expanded work areas', () => {
    const parsed = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemThemePalette
        theme={parsed.theme}
        onReset={() => {}}
        onThemeChange={() => {}}
      />,
    );

    expect(html.match(/data-design-system-theme-group=/g)).toHaveLength(4);
    expect(html).toContain('data-design-system-theme-group="appearance"');
    expect(html).toContain('data-design-system-theme-group="colors"');
    expect(html).toContain('data-design-system-theme-group="typography"');
    expect(html).toContain('data-design-system-theme-group="shape"');
    expect(html).not.toContain('<details class="artis-ds-ui-theme-group"');
    expect(html).toContain('data-design-system-subgroup="color-preset"');
    expect(html).toContain('data-design-system-subgroup="color-values"');
    expect(html).toContain('data-design-system-subgroup="typography-profile"');
    expect(html).toContain('data-design-system-subgroup="typography-values"');
    expect(html).toContain('data-design-system-subgroup="shape-preset"');
    expect(html).toContain('data-design-system-subgroup="shape-values"');
    expect(html).toContain('语义色');
    expect(html).toContain('角色字体');
    expect(html).toContain('圆角等级');
  });

  it('uses Chinese labels for theme panel controls', () => {
    const parsed = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemThemePalette
        theme={parsed.theme}
        onReset={() => {}}
        onThemeChange={() => {}}
      />,
    );

    expect(html).toContain('浅色');
    expect(html).toContain('深色');
    expect(html).toContain('选择标题字体');
    expect(html).toContain('标题字体');
    expect(html).toContain('正文字体');
    expect(html).toContain('标签字体');
  });

  it('localizes the complete theme panel and color theme labels in English', () => {
    const parsed = getDesignSystemPreviewParsedSample();
    const theme = {
      ...parsed.theme,
      colorTheme: { ...parsed.theme.colorTheme, id: 'fidelity' as const, name: 'Fidelity' },
    };
    const html = renderToStaticMarkup(
      <DesignSystemThemePalette
        language="en"
        theme={theme}
        onReset={() => {}}
        onThemeChange={() => {}}
        onSave={() => {}}
        onSaveAndApply={() => {}}
      />,
    );

    expect(html).toContain('Appearance');
    expect(html).toContain('Colors');
    expect(html).toContain('Seed color');
    expect(html).toContain('Fidelity');
    expect(html).toContain('Semantic colors');
    expect(html).toContain('Typography');
    expect(html).toContain('Role fonts');
    expect(html).toContain('Corner radius preset');
    expect(html).toContain('Reset theme');
    expect(html).toContain('Save and apply');
    expect(html).not.toContain('种子色');
  });

  it('localizes generated color theme labels in Chinese', () => {
    const parsed = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemThemePalette
        language="zh"
        theme={{ ...parsed.theme, colorTheme: { ...parsed.theme.colorTheme, id: 'fidelity', name: 'Fidelity' } }}
        onReset={() => {}}
        onThemeChange={() => {}}
      />,
    );

    expect(html).toContain('保真');
    expect(html).not.toContain('>Fidelity<');
  });

  it('rotates theme dropdown arrows from the expanded state', () => {
    const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');

    expect(css).toContain('.artis-ds-ui-theme-summary-button[aria-expanded="true"] > .anticon');
  });

  it('uses a compact vertical rhythm for the always-expanded panel', () => {
    const parsed = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemThemePalette
        theme={parsed.theme}
        onReset={() => {}}
        onThemeChange={() => {}}
      />,
    );
    const css = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');

    expect(html).not.toContain('artis-ds-ui-tool-section-title">模式</h3>');
    expect(css).toContain('.artis-ds-ui-theme-group {\n  padding: 16px 0;');
    expect(css).toContain('.artis-ds-ui-theme-group-header {\n  display: flex;\n  align-items: baseline;');
    expect(css).toContain('.artis-ds-ui-theme-group-content .artis-ds-ui-tool-section + .artis-ds-ui-tool-section {\n  margin-top: 14px;');
    expect(css).toContain('min-height: 40px;\n  grid-template-columns: 30px minmax(0, 1fr);');
  });

  it('does not render provider stylesheets into component markup', () => {
    const parsed = getDesignSystemPreviewParsedSample();
    const html = renderToStaticMarkup(
      <DesignSystemThemePalette
        theme={parsed.theme}
        resolveFontStylesheetUrls={plan => plan.families.map(item => `https://font.test/${item.family}`)}
        onReset={() => {}}
        onThemeChange={() => {}}
      />,
    );

    expect(html).not.toContain('https://font.test/');
    expect(html).not.toContain('rel="stylesheet"');
  });

  it('keeps dark theme palette surfaces owned by the shared UI package', () => {
    const css = fs.readFileSync(
      path.join(__dirname, '../styles.css'),
      'utf8',
    );

    expect(css).toContain('.artis-ds-ui-theme-palette {\n  min-width: 0;\n  color: #19182a;\n  background: #ffffff;');
    expect(css).toContain('.artis-ds-ui-theme-palette-dark {\n  color: #eef2f8;\n  background: #151a22;');
  });

  it('renders DESIGN.md without a precomputed design report', () => {
    const designMd = `---
name: Direct Preview
colors:
  primary: "#1457FF"
  on-primary: "#FFFFFF"
  secondary: "#08A750"
  on-secondary: "#FFFFFF"
  tertiary: "#7C3AED"
  on-tertiary: "#FFFFFF"
---

## Overview

Rendered directly in the browser.
`;
    const html = renderToStaticMarkup(
      <DesignSystemPreview designMd={designMd} />,
    );

    expect(html).toContain('artis-ds-ui-preview');
    expect(html).toContain('#1457ff');
    expect(html).not.toContain('design-report');
  });
});
