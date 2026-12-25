import { patchHtmlTailwindConfig } from '@galacean/design-system';
import type { DesignMdThemeMode, DesignSystemRuntimePayload } from '@galacean/design-system';

import { ensureHtmlDoctype, stripHtmlRuntimeArtifacts } from './html-design-mode';
import type { HtmlRuntimeArtifactStripOptions } from './html-design-mode';
import { freezeViewportHeightUnitsForHtml } from './html-viewport-freeze';
import type { HtmlViewportFreezeBasis } from './html-viewport-freeze';

/** Set the HTML environment option for canvas preview. */
export type PrepareHtmlForCanvasOptions = {
  baseUrl?: string;
  designRuntimePayload?: DesignSystemRuntimePayload;
  freezeViewport?: boolean;
  logicalViewport: HtmlViewportFreezeBasis;
  previewHeadHtml?: string | string[];
}

/** Use the cleanup settings when generating deliverable HTML from the preview. */
export type PrepareHtmlForExportOptions = {
  designRuntimePayload?: DesignSystemRuntimePayload;
  stripArtifacts?: HtmlRuntimeArtifactStripOptions;
}

const MANAGED_FONT_STYLESHEET_ATTRIBUTE = 'data-hm-font-stylesheet';
const MANAGED_FONT_STYLESHEET_PATTERN = /\s*<link\b(?=[^>]*\bdata-hm-font-stylesheet(?:=["'][^"']*["'])?)[^>]*>\s*/gi;

function escapeHtmlAttribute (value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function normalizeHeadFragments (value: string | string[] | undefined): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter((fragment): fragment is string => typeof fragment === 'string' && fragment.trim().length > 0);
}

function extractHtmlPart (html: string, pattern: RegExp, fallback = ''): string {
  return html.match(pattern)?.[1] ?? fallback;
}

function extractHtmlElement (html: string, pattern: RegExp, fallback = ''): string {
  return html.match(pattern)?.[0] ?? fallback;
}

function extractBodyParts (html: string): { content: string; openingTag: string } {
  // A streamed document may have an opening body tag before its closing tags
  // arrive. Search after head so body-like text in head scripts is ignored.
  const headClose = /<\/head\s*>/i.exec(html);
  const searchStart = headClose ? headClose.index + headClose[0].length : 0;
  const remaining = html.slice(searchStart);
  const bodyOpen = /<body\b[^>]*>/i.exec(remaining);

  if (bodyOpen) {
    const contentStart = bodyOpen.index + bodyOpen[0].length;
    const contentAndTail = remaining.slice(contentStart);
    const bodyClose = /<\/body\s*>/i.exec(contentAndTail);

    return {
      content: bodyClose ? contentAndTail.slice(0, bodyClose.index) : contentAndTail,
      openingTag: bodyOpen[0],
    };
  }

  return { content: html, openingTag: '<body>' };
}

function withBaseHref (html: string, baseUrl: string | undefined): string {
  if (!baseUrl) {
    return html;
  }

  const base = `<base href="${escapeHtmlAttribute(baseUrl)}" />`;

  if (/<head(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(\s[^>]*)?>/i, match => `${match}${base}`);
  }
  if (/<html(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<html(\s[^>]*)?>/i, match => `${match}<head>${base}</head>`);
  }

  return `<!doctype html><html><head>${base}</head><body>${html}</body></html>`;
}

function normalizeThemeMode (themeMode: DesignMdThemeMode | undefined): 'dark' | 'light' {
  return themeMode === 'dark' ? 'dark' : 'light';
}

function patchHtmlThemeModeClass (
  html: string,
  themeMode: DesignMdThemeMode | undefined,
): string {
  const mode = normalizeThemeMode(themeMode);
  const htmlTagPattern = /<html\b([^>]*)>/i;
  const match = htmlTagPattern.exec(html);

  if (!match) {
    return html;
  }

  const attributes = match[1] ?? '';

  if (/\bclass\s*=/.test(attributes)) {
    return html.replace(htmlTagPattern, (_tag, currentAttributes: string) => {
      const nextAttributes = currentAttributes.replace(
        /\bclass\s*=\s*(["'])(.*?)\1/i,
        (_classAttribute: string, quote: string, classValue: string) => {
          const classes = classValue
            .split(/\s+/)
            .filter(Boolean)
            .filter(name => name !== 'light' && name !== 'dark');

          classes.unshift(mode);

          return `class=${quote}${Array.from(new Set(classes)).join(' ')}${quote}`;
        },
      );

      return `<html${nextAttributes}>`;
    });
  }

  return html.replace(htmlTagPattern, `<html class="${mode}"${attributes}>`);
}

function normalizeFontStylesheetUrls (urls: readonly string[] | undefined): string[] {
  return Array.from(new Set((urls ?? []).filter(url => {
    try {
      const parsed = new URL(url);

      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  })));
}

function patchHtmlFontStylesheets (
  html: string,
  urls: readonly string[] | undefined,
): string {
  const cleaned = html.replace(MANAGED_FONT_STYLESHEET_PATTERN, '\n');
  const links = normalizeFontStylesheetUrls(urls)
    .map(url => `<link ${MANAGED_FONT_STYLESHEET_ATTRIBUTE} href="${escapeHtmlAttribute(url)}" rel="stylesheet">`)
    .join('\n');

  return insertIntoHead(cleaned, links);
}

function prepareHtmlThemeSurface (
  html: string,
  payload: DesignSystemRuntimePayload | undefined,
): string {
  if (!payload) {
    return html;
  }

  const htmlWithThemeConfig = patchHtmlTailwindConfig(html, payload.tailwindConfig).html;

  const htmlWithFontStylesheets = patchHtmlFontStylesheets(
    htmlWithThemeConfig,
    payload.fontStylesheets,
  );

  return patchHtmlThemeModeClass(htmlWithFontStylesheets, payload.themeMode);
}

function insertIntoHead (html: string, insertion: string): string {
  if (!insertion.trim()) {
    return html;
  }

  if (/<\/head>/i.test(html)) {
    return html.replace(/\s*<\/head>/i, `\n${insertion}\n</head>`);
  }
  if (/<body\b/i.test(html)) {
    return html.replace(/\s*<body\b/i, `\n<head>\n${insertion}\n</head>\n<body`);
  }

  return `<!doctype html><html><head>\n${insertion}\n</head><body>${html}</body></html>`;
}

/** Prepare the HTML for the canvas, preserving runtime support for previewing. */
export function prepareHtmlForCanvas (
  html: string,
  {
    baseUrl,
    designRuntimePayload,
    freezeViewport = true,
    previewHeadHtml,
    logicalViewport,
  }: PrepareHtmlForCanvasOptions,
): string {
  const source = prepareHtmlThemeSurface(
    withBaseHref(stripHtmlRuntimeArtifacts(html), baseUrl),
    designRuntimePayload,
  );
  const headFragments = [
    ...normalizeHeadFragments(previewHeadHtml),
    extractHtmlPart(source, /<head[^>]*>([\s\S]*?)<\/head>/i),
  ].filter(fragment => fragment.trim().length > 0)
    .map(fragment => freezeViewport ? freezeViewportHeightUnitsForHtml(fragment, logicalViewport) : fragment);
  const sourceHtmlOpen = extractHtmlElement(source, /<html[^>]*>/i, '<html>');
  const htmlOpen = freezeViewport ? freezeViewportHeightUnitsForHtml(sourceHtmlOpen, logicalViewport) : sourceHtmlOpen;
  const { content: sourceBodyContent, openingTag: sourceBodyOpen } = extractBodyParts(source);
  const bodyOpen = freezeViewport ? freezeViewportHeightUnitsForHtml(sourceBodyOpen, logicalViewport) : sourceBodyOpen;
  const bodyContent = freezeViewport ? freezeViewportHeightUnitsForHtml(sourceBodyContent, logicalViewport) : sourceBodyContent;

  return `<!doctype html>
${htmlOpen}
  <head>
${headFragments.join('\n')}
  </head>
  ${bodyOpen}
${bodyContent}
  </body>
</html>`;
}

/** Generate a standalone HTML file that cleans up edit and preview tags. */
export function prepareHtmlForExport (
  html: string,
  {
    designRuntimePayload,
    stripArtifacts,
  }: PrepareHtmlForExportOptions = {},
): string {
  let nextHtml = stripHtmlRuntimeArtifacts(html, stripArtifacts);

  nextHtml = prepareHtmlThemeSurface(nextHtml, designRuntimePayload);

  return ensureHtmlDoctype(nextHtml);
}
