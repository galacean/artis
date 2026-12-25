import { createDesignReport } from 'design-md-linter';
import { parseDocument } from 'yaml';

import { designMdTokensWithTheme } from './tailwind-config';
import { parseDesignMd } from './parser';
import type {
  DesignMdLintArtifact,
  DesignMdTheme,
  ParsedDesignMd,
} from './types';

/** When no design document is available, use the built-in DESIGN.md content. */
export const DEFAULT_DESIGN_SYSTEM_MARKDOWN = `---
name: Design System Preview
colors:
  primary: "#345DFF"
  on-primary: "#FFFFFF"
  secondary: "#7C3AED"
  on-secondary: "#FFFFFF"
  tertiary: "#08A750"
  on-tertiary: "#FFFFFF"
  error: "#FF4D4F"
  on-error: "#FFFFFF"
  background: "#F6F8FF"
  on-background: "#19182A"
  surface: "#FFFFFF"
  surface-dim: "#EEF2FF"
  surface-container: "#EDF2FF"
  surface-container-high: "#E2E8FF"
  surface-container-highest: "#D8E0FF"
  on-surface: "#19182A"
  on-surface-variant: "#6B7280"
  outline: "#A8B3CF"
  outline-variant: "#D5DDF2"
  inverse-surface: "#19182A"
  inverse-on-surface: "#FFFFFF"
typography:
  headline-lg:
    fontFamily: Alibaba PuHuiTi
    fontSize: 72px
    fontWeight: "600"
    lineHeight: 80px
  body-md:
    fontFamily: Alibaba PuHuiTi
    fontSize: 16px
    fontWeight: "400"
    lineHeight: 24px
  label-md:
    fontFamily: Alibaba PuHuiTi
    fontSize: 14px
    fontWeight: "600"
    lineHeight: 20px
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
spacing:
  unit: 8px
  gutter: 24px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.DEFAULT}"
    height: 44px
---

# Design System Preview

> A neutral DESIGN.md preview for generated interfaces.

## Tokens

| Token | Value | Usage |
| --- | --- | --- |
| primary | #345DFF | Key action color |
| accent | #7C3AED | Supporting accent |
| radius.default | 12px | Default component radius |
`;

/** Read the built-in DESIGN.md example text. */
export const getDefaultDesignSystemMarkdown = () => DEFAULT_DESIGN_SYSTEM_MARKDOWN;

/** Generate a product that can be passed to `parseDesignMd` for checking from DESIGN.md text. */
export const createDesignSystemLintArtifactFromMarkdown = (
  markdown = '',
): DesignMdLintArtifact => {
  const source = markdown.trim() ? markdown : DEFAULT_DESIGN_SYSTEM_MARKDOWN;

  return createDesignReport(source);
};

/** Parse DESIGN.md text directly, returning tokens, sections, and preview data. */
export const parseDesignSystemMarkdown = (markdown?: string): ParsedDesignMd =>
  parseDesignMd(createDesignSystemLintArtifactFromMarkdown(markdown));

/** Parse the built-in default DESIGN.md example for preview and initial state. */
export const getDesignSystemPreviewParsedSample = () =>
  parseDesignSystemMarkdown(DEFAULT_DESIGN_SYSTEM_MARKDOWN);

/** Write the theme changes to DESIGN.md and return the updated text. */
export const updateDesignSystemMarkdownTheme = (
  markdown: string | undefined,
  theme: DesignMdTheme,
) => {
  const source = markdown?.trim() ? markdown : DEFAULT_DESIGN_SYSTEM_MARKDOWN;
  const lint = createDesignSystemLintArtifactFromMarkdown(source);
  const tokens = designMdTokensWithTheme(lint.tokens, theme);
  const frontmatter = extractFrontmatter(source);
  const document = parseDocument(frontmatter?.yaml ?? '');

  if (document.errors.length) {
    throw new Error(`DESIGN.md frontmatter 解析失败: ${document.errors[0]?.message}`);
  }

  if (tokens.name) {
    document.set('name', tokens.name);
  }
  document.set('colors', tokens.colors);
  document.set('typography', tokens.typography);
  document.set('rounded', tokens.rounded);
  document.set('spacing', tokens.spacing);
  document.set('components', tokens.components);

  const yaml = document.toString({ lineWidth: 0 }).trimEnd();
  const body = frontmatter
    ? source.slice(frontmatter.end).trimStart()
    : source.trimStart();

  return `---\n${yaml}\n---\n\n${body}`.trimEnd() + '\n';
};

const extractFrontmatter = (markdown: string) => {
  const match = /^---[\t ]*\r?\n([\s\S]*?)\r?\n---[\t ]*(?:\r?\n|$)/.exec(markdown);

  return match
    ? {
      yaml: match[1] ?? '',
      end: match[0].length,
    }
    : null;
};
