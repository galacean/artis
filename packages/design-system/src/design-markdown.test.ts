import { describe, expect, it } from 'vitest';

import {
  createDesignSystemLintArtifactFromMarkdown,
  getDesignSystemPreviewParsedSample,
  parseDesignSystemMarkdown,
  updateDesignSystemMarkdownTheme,
} from './design-markdown';
import { generateThemeFromSeed, updateThemeTypographyProfile } from './theme';

const STITCH_DESIGN_MARKDOWN = `---
name: NovaMart
version: "1.0"
description: Commerce design system
colors:
  primary: "#345DFF"
  on-primary: "#FFFFFF"
  secondary: "#7C3AED"
  error: "#FF4D4F"
  background: "#F6F8FF"
  surface: "#FFFFFF"
  surface-container: "#EDF2FF"
rounded:
  card: 18px
  DEFAULT: 12px
  md: 12px
---

# NovaMart DESIGN.md

## Design Tokens

| Token | Value | Usage |
| --- | --- | --- |
| appName | NovaMart | 品牌标识 |
| primary | #345DFF | 主 CTA |
| accent | #7C3AED | 科技感点缀 |
| danger | #FF4D4F | 限时优惠 |
| background | #F6F8FF | 页面背景 |
| surface | #FFFFFF | 内容区 |
| surfaceAlt | #EDF2FF | 标签底色 |
| radius.card | 18px | 商品卡片 |
| radius.control | 12px | 按钮 |
`;

describe('design-system-ui design markdown utilities', () => {
  it('creates a neutral default preview without product-specific sample data', () => {
    const parsed = getDesignSystemPreviewParsedSample();

    expect(parsed.tokens.name).toBe('Design System Preview');
    expect(parsed.components['button-primary']).toMatchObject({
      backgroundColor: '#345dff',
      textColor: '#ffffff',
    });
  });

  it('does not let default container tokens override markdown primary colors', () => {
    const artifact =
      createDesignSystemLintArtifactFromMarkdown(STITCH_DESIGN_MARKDOWN);
    const parsed = parseDesignSystemMarkdown(STITCH_DESIGN_MARKDOWN);

    expect(artifact.tokens.name).toBe('NovaMart');
    expect(artifact.tokens.colors).toMatchObject({
      primary: '#345dff',
      secondary: '#7c3aed',
      error: '#ff4d4f',
      background: '#f6f8ff',
      surface: '#ffffff',
      'surface-container': '#edf2ff',
    });
    expect(artifact.tokens.colors['primary-container']).toBeUndefined();
    expect(parsed.theme.semantic.primary).toBe('#345dff');
  });

  it('round-trips edited theme values through YAML frontmatter', () => {
    const parsed = parseDesignSystemMarkdown(STITCH_DESIGN_MARKDOWN);
    const theme = generateThemeFromSeed({
      seedColor: '#08A750',
      mode: parsed.theme.mode,
      colorTheme: 'fidelity',
      font: parsed.theme.font,
      cornerRadius: parsed.theme.cornerRadius,
    });
    const markdown = updateDesignSystemMarkdownTheme(
      STITCH_DESIGN_MARKDOWN,
      theme,
    );
    const savedTheme = parseDesignSystemMarkdown(markdown).theme;

    expect(markdown).toContain('seed-color: "#08a750"');
    expect(markdown).toContain('version: "1.0"');
    expect(markdown).toContain('description: Commerce design system');
    expect(markdown).not.toContain('huamei-theme-overrides');
    expect(savedTheme.seedColor).toBe('#08a750');
    expect(savedTheme.colorTheme.id).toBe('custom');
    expect(savedTheme.colorPalette.primary.value.toLowerCase()).toBe(
      theme.colorPalette.primary.value.toLowerCase(),
    );
  });

  it('round-trips typography role families through YAML frontmatter', () => {
    const parsed = parseDesignSystemMarkdown(STITCH_DESIGN_MARKDOWN);
    const theme = updateThemeTypographyProfile({
      theme: parsed.theme,
      profile: { tone: 'vintage', reading: 'long-form', familyPreference: 'serif' },
    });
    const markdown = updateDesignSystemMarkdownTheme(STITCH_DESIGN_MARKDOWN, theme);
    const savedTheme = parseDesignSystemMarkdown(markdown).theme;

    expect(markdown).toContain(`fontFamily: ${theme.font.headline}`);
    expect(markdown).toContain(`fontFamily: ${theme.font.body}`);
    expect(markdown).not.toContain('typography-profile');
    expect(savedTheme.font).toEqual(theme.font);
  });
});
