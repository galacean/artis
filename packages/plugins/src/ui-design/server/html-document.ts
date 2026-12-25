import { createDesignSystemLintArtifactFromMarkdown } from '@galacean/design-system';
import { UIFileFormatError } from './file-system.js';
import type { UIWorkflowState } from './project-file-store.js';

const HTML_DOCUMENT_SHELL_TAG_PATTERN = /<!doctype|<\/?(?:html|head|body)(?=[\s/>]|$)/i;

export function containsHTMLDocumentShell (html: string): boolean {
  return HTML_DOCUMENT_SHELL_TAG_PATTERN.test(html);
}

function cssColor (value: string | undefined, fallback: string): string {
  return value !== undefined && /^#[\da-f]{3,8}$/i.test(value) ? value : fallback;
}

function cssFont (value: string | undefined): string {
  if (value === undefined || value === '' || /[\r\n;{}]/.test(value)) {
    return 'Arial, sans-serif';
  }

  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}", Arial, sans-serif`;
}

export function createTokenCSS (markdown: string): string {
  const lint = createDesignSystemLintArtifactFromMarkdown(markdown);

  if (lint.summary.errors > 0) {
    throw new UIFileFormatError('Pinned design system has lint errors and cannot be used for generation.');
  }
  const colors = lint.tokens.colors;
  const bodyFont = lint.tokens.typography.body?.fontFamily;
  const headingFont = lint.tokens.typography.heading?.fontFamily;

  return [
    ':root {',
    `  --ui-color-primary: ${cssColor(colors.primary, '#635bff')};`,
    `  --ui-color-background: ${cssColor(colors.background, '#ffffff')};`,
    `  --ui-color-surface: ${cssColor(colors.surface, '#f7f7f8')};`,
    `  --ui-color-foreground: ${cssColor(colors.foreground ?? colors['on-background'], '#1a1a1a')};`,
    `  --ui-color-outline: ${cssColor(colors.outline, '#777777')};`,
    `  --ui-font-body: ${cssFont(bodyFont)};`,
    `  --ui-font-heading: ${cssFont(headingFont ?? bodyFont)};`,
    '}',
    '*, *::before, *::after { box-sizing: border-box; }',
    'html { color: var(--ui-color-foreground); background: var(--ui-color-background); font-family: var(--ui-font-body); }',
    'body { margin: 0; min-width: 320px; }',
    'h1, h2, h3, h4, h5, h6 { font-family: var(--ui-font-heading); }',
  ].join('\n');
}

export function createHTMLDocumentWithCSS (
  workflow: Pick<UIWorkflowState, 'workflowId' | 'designSystemSnapshotId'>,
  title: string,
  body: string,
  css: string,
): { html: string; css: string } {
  const snapshotMarker = workflow.designSystemSnapshotId !== undefined && workflow.designSystemSnapshotId !== ''
    ? ` data-ui-design-snapshot="${workflow.designSystemSnapshotId}"`
    : '';
  const safeTitle = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const html = [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${safeTitle}</title>`,
    '<link rel="stylesheet" href="styles/tokens.css">',
    '</head>',
    `<body data-ui-workflow="${workflow.workflowId}"${snapshotMarker}>`,
    body,
    '</body>',
    '</html>',
  ].join('\n');

  return { html, css };
}
