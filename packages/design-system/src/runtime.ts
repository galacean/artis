import { themeToTailwindTheme } from './exporters/tailwind';
import {
  buildDesignMdTailwindConfig,
  designMdTokensWithTheme,
} from './tailwind-config';
import type { DesignMdTheme, DesignMdThemeMode, DesignMdTokens, ParsedDesignMd } from './types';

/** The event name used to listen for changes in the document's theme. */
export const DESIGN_SYSTEM_UPDATE_EVENT = 'huamei:design-system-update';
const TAILWIND_CONFIG_SCRIPT_ID = 'tailwind-config';
const TAILWIND_CDN_SCRIPT_SRC = 'cdn.tailwindcss.com';
const TAILWIND_CDN_SCRIPT_PATTERN = /<script\b(?=[^>]*\bsrc=["'][^"']*cdn\.tailwindcss\.com[^"']*["'])[^>]*><\/script>/i;
const MANAGED_FONT_STYLESHEET_ATTRIBUTE = 'data-hm-font-stylesheet';

function buildTailwindConfigAssignment (tailwindConfig: unknown): string {
  const normalizedConfig = withTailwindClassDarkMode(tailwindConfig);

  return [
    'window.tailwind = window.tailwind || {};',
    `window.tailwind.config = ${safeJsonForScript(normalizedConfig)}`,
  ].join('\n');
}

type JsonRecord = Record<string, unknown>
type TailwindConfig = NonNullable<ParsedDesignMd['lint']['tailwindConfig']>
/** Sync data for theme, font, and styles to a running page. */
export type DesignSystemRuntimePayload = {
  fontStylesheets?: string[];
  themeMode: DesignMdThemeMode;
  tailwindConfig: TailwindConfig | null;
}

/** Build the fields required for the runtime theme from the design report. */
export type DesignSystemRuntimeReportInput = {
  tailwindConfig?: unknown;
}

/** Convert the design document to actual page theme data. */
export function buildDesignSystemRuntimePayload (
  parsed: ParsedDesignMd,
  theme: DesignMdTheme,
): DesignSystemRuntimePayload {
  const tokens = designMdTokensWithTheme(parsed.tokens, theme);

  const tailwindConfig = normalizeTailwindConfigFontFamily(
    mergeTailwindConfig(buildDesignMdTailwindConfig(tokens), theme, tokens),
  ) as TailwindConfig;

  return {
    themeMode: theme.mode,
    tailwindConfig,
  };
}

/** Extract theme data from the design report for runtime. */
export function buildDesignSystemRuntimePayloadFromReport (
  report: DesignSystemRuntimeReportInput,
): DesignSystemRuntimePayload {
  const tailwindConfig = isRecord(report.tailwindConfig)
    ? (normalizeTailwindConfigFontFamily(withTailwindClassDarkMode(cloneJson(report.tailwindConfig))) as TailwindConfig)
    : null;

  return {
    themeMode: 'light',
    tailwindConfig,
  };
}

/** Update the HTML with runtime data from the design system. */
export function patchHtmlDesignSystemPayload (
  html: string,
  payload: DesignSystemRuntimePayload,
) {
  const htmlWithThemeSurface = patchTailwindConfigScript(html, payload.tailwindConfig);
  const htmlWithThemeMode = patchHtmlThemeModeClass(htmlWithThemeSurface, payload.themeMode);
  const nextHtml = htmlWithThemeMode;

  return {
    changed: nextHtml !== html,
    html: nextHtml,
  };
}

/** Sync theme mode, font, and style to the target document. Return false if no document head is present. */
export function applyDesignSystemRuntimePayloadToDocument (
  targetDocument: Document | null | undefined,
  payload: DesignSystemRuntimePayload,
): boolean {
  if (!targetDocument?.head) {
    return false;
  }

  syncDocumentThemeMode(targetDocument, payload.themeMode);
  applyTailwindConfigToDocument(targetDocument, payload.tailwindConfig);
  syncDocumentFontStylesheets(targetDocument, payload.fontStylesheets);

  targetDocument.documentElement?.setAttribute('data-design-system-runtime', 'ready');

  return true;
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

function syncDocumentFontStylesheets (
  targetDocument: Document,
  urls: readonly string[] | undefined,
) {
  const nextUrls = new Set(normalizeFontStylesheetUrls(urls));
  const existing = Array.from(targetDocument.querySelectorAll<HTMLLinkElement>(
    `link[${MANAGED_FONT_STYLESHEET_ATTRIBUTE}]`,
  ));

  existing.forEach(link => {
    const href = link.getAttribute('href') ?? '';

    if (nextUrls.delete(href)) {
      return;
    }
    link.parentNode?.removeChild(link);
  });

  nextUrls.forEach(href => {
    const link = targetDocument.createElement('link');

    link.setAttribute(MANAGED_FONT_STYLESHEET_ATTRIBUTE, '');
    link.setAttribute('href', href);
    link.setAttribute('rel', 'stylesheet');
    targetDocument.head.appendChild(link);
  });
}

/** Send a design system update event to the target window. */
export function dispatchDesignSystemRuntimeUpdate (
  targetWindow: Window | null | undefined,
  payload: DesignSystemRuntimePayload,
): boolean {
  if (!targetWindow) {
    return false;
  }

  try {
    if (typeof targetWindow.postMessage !== 'function') {
      return false;
    }
    targetWindow.postMessage({
      source: 'huamei-design-system',
      type: DESIGN_SYSTEM_UPDATE_EVENT,
      payload,
    }, '*');

    return true;
  } catch {
    return false;
  }
}

/** Prioritize the application of the theme to the target document. If direct application is not possible, send an update to the target window. */
export function applyOrDispatchDesignSystemRuntimePayload (
  targetDocument: Document | null | undefined,
  targetWindow: Window | null | undefined,
  payload: DesignSystemRuntimePayload,
): boolean {
  if (applyDesignSystemRuntimePayloadToDocument(targetDocument, payload)) {
    return true;
  }

  return dispatchDesignSystemRuntimeUpdate(targetWindow, payload);
}

function insertRuntimePayload (html: string, injection: string): string {
  if (/<\/head>/i.test(html)) {
    return html.replace(/\s*<\/head>/i, `\n${injection}\n</head>`);
  }
  if (/<body\b/i.test(html)) {
    return html.replace(/\s*<body\b/i, `\n${injection}\n<body`);
  }

  return `${injection}\n${html}`;
}

function patchHtmlThemeModeClass (
  html: string,
  themeMode: DesignMdThemeMode | undefined,
): string {
  const mode = themeMode === 'dark' ? 'dark' : 'light';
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

function syncDocumentThemeMode (
  targetDocument: Document,
  themeMode: DesignMdThemeMode | undefined,
) {
  const mode = themeMode === 'dark' ? 'dark' : 'light';
  const root = targetDocument.documentElement;

  if (!root) {
    return;
  }

  root.classList?.remove('light', 'dark');
  root.classList?.add(mode);
  root.setAttribute('data-design-system-theme-mode', mode);
}

function getDocumentScripts (targetDocument: Document): HTMLScriptElement[] {
  return Array.from(targetDocument.getElementsByTagName('script'));
}

function findTailwindCdnScript (targetDocument: Document): HTMLScriptElement | null {
  return getDocumentScripts(targetDocument).find(script => {
    const src = script.getAttribute('src') ?? script.src ?? '';

    return src.includes(TAILWIND_CDN_SCRIPT_SRC);
  }) ?? null;
}

function applyTailwindConfigToDocument (
  targetDocument: Document,
  tailwindConfig: TailwindConfig | null,
) {
  if (!tailwindConfig) {
    return;
  }

  const existingConfig = targetDocument.getElementById(TAILWIND_CONFIG_SCRIPT_ID);
  const cdnScript = findTailwindCdnScript(targetDocument);

  if (!existingConfig && !cdnScript) {
    return;
  }

  const configScript = existingConfig ??
    createTailwindConfigElement(targetDocument, cdnScript);

  configScript.textContent = buildTailwindConfigAssignment(tailwindConfig);

  const targetWindow = targetDocument.defaultView as
    | (Window & { tailwind?: TailwindRuntime })
    | null
    | undefined;

  if (targetWindow) {
    targetWindow.tailwind = targetWindow.tailwind ?? {};
    targetWindow.tailwind.config = tailwindConfig;
  }

  targetDocument.documentElement?.setAttribute('data-design-system-tailwind-config', 'ready');
}

type TailwindRuntime = {
  config?: TailwindConfig;
}

function createTailwindConfigElement (
  targetDocument: Document,
  cdnScript: Element | null,
) {
  const configScript = targetDocument.createElement('script');

  configScript.id = TAILWIND_CONFIG_SCRIPT_ID;

  if (cdnScript?.parentNode) {
    cdnScript.parentNode.insertBefore(configScript, cdnScript);

    return configScript;
  }

  targetDocument.head.appendChild(configScript);

  return configScript;
}

function mergeTailwindConfig (
  tailwindConfig: ParsedDesignMd['lint']['tailwindConfig'],
  theme: DesignMdTheme,
  tokens: DesignMdTokens,
): TailwindConfig {
  const config = (cloneJson(tailwindConfig) ?? {}) as JsonRecord;
  const configTheme = isRecord(config.theme) ? config.theme : {};
  const extend = isRecord(configTheme.extend) ? configTheme.extend : {};
  const tailwindTheme = themeToTailwindTheme(theme);

  return {
    ...config,
    darkMode: 'class',
    theme: {
      ...configTheme,
      extend: {
        ...extend,
        colors: {
          ...(isRecord(extend.colors) ? extend.colors : {}),
          ...tokens.colors,
          ...tailwindTheme.colors,
        },
        borderRadius: {
          ...(isRecord(extend.borderRadius) ? extend.borderRadius : {}),
          ...tailwindTheme.borderRadius,
        },
        fontFamily: {
          ...(isRecord(extend.fontFamily) ? extend.fontFamily : {}),
          ...tailwindTheme.fontFamily,
        },
      },
    },
  } as TailwindConfig;
}

function withTailwindClassDarkMode (tailwindConfig: unknown): unknown {
  if (!isRecord(tailwindConfig)) {
    return tailwindConfig;
  }

  return {
    ...tailwindConfig,
    darkMode: 'class',
  };
}

function buildTailwindConfigScript (tailwindConfig: TailwindConfig): string {
  return `<script id="${TAILWIND_CONFIG_SCRIPT_ID}">\n${buildTailwindConfigAssignment(tailwindConfig)}\n</script>`;
}

function patchTailwindConfigScript (
  html: string,
  tailwindConfig: TailwindConfig | null,
): string {
  if (!tailwindConfig) {
    return html;
  }

  const hasTailwindSurface = TAILWIND_CDN_SCRIPT_PATTERN.test(html) ||
    new RegExp(`\\bid=["']${escapeRegExp(TAILWIND_CONFIG_SCRIPT_ID)}["']`, 'i').test(html);

  if (!hasTailwindSurface) {
    return html;
  }

  const script = buildTailwindConfigScript(tailwindConfig);
  const configPattern = new RegExp(
    `<script\\b(?=[^>]*\\bid=["']${escapeRegExp(TAILWIND_CONFIG_SCRIPT_ID)}["'])[^>]*>[\\s\\S]*?<\\/script>`,
    'i',
  );

  if (configPattern.test(html)) {
    return html.replace(configPattern, script);
  }

  if (TAILWIND_CDN_SCRIPT_PATTERN.test(html)) {
    return html.replace(TAILWIND_CDN_SCRIPT_PATTERN, `${script}\n$&`);
  }

  return insertRuntimePayload(html, script);
}

/** Replace Tailwind configuration in HTML. */
export function patchHtmlTailwindConfig (
  html: string,
  tailwindConfig: TailwindConfig | null,
) {
  const nextHtml = patchTailwindConfigScript(html, tailwindConfig);

  return {
    changed: nextHtml !== html,
    html: nextHtml,
  };
}

function safeJsonForScript (value: unknown) {
  return JSON.stringify(value, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function escapeRegExp (value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isRecord (value: unknown): value is JsonRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneJson<T> (value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value)) as T;
}

function splitFontFamilyList (cssList: string): string[] {
  const fonts: string[] = [];
  let current = '';
  let inQuote: string | null = null;

  for (const ch of cssList) {
    if (inQuote) {
      if (ch === inQuote) {
        inQuote = null;
      } else {
        current += ch;
      }
    } else if (ch === '\'' || ch === '"') {
      inQuote = ch;
    } else if (ch === ',') {
      const trimmed = current.trim();

      if (trimmed) {
        fonts.push(trimmed);
      }
      current = '';
    } else {
      current += ch;
    }
  }
  const trimmed = current.trim();

  if (trimmed) {
    fonts.push(trimmed);
  }

  return fonts;
}

/** Convert the font family in the Tailwind configuration to a uniform format. */
export function normalizeTailwindConfigFontFamily (tailwindConfig: unknown): unknown {
  if (!isRecord(tailwindConfig)) {
    return tailwindConfig;
  }
  const theme = isRecord(tailwindConfig.theme) ? tailwindConfig.theme : {};
  const extend = isRecord(theme.extend) ? theme.extend : {};
  const fontFamily = isRecord(extend.fontFamily) ? extend.fontFamily : {};

  if (Object.keys(fontFamily).length === 0) {
    return tailwindConfig;
  }

  let changed = false;
  const nextFontFamily: Record<string, unknown> = {};

  for (const [name, value] of Object.entries(fontFamily)) {
    if (Array.isArray(value) && value.length === 1 && typeof value[0] === 'string' && value[0].includes(',')) {
      nextFontFamily[name] = splitFontFamilyList(value[0]);
      changed = true;
    } else {
      nextFontFamily[name] = value;
    }
  }

  if (!changed) {
    return tailwindConfig;
  }

  return {
    ...tailwindConfig,
    theme: {
      ...theme,
      extend: {
        ...extend,
        fontFamily: nextFontFamily,
      },
    },
  };
}
