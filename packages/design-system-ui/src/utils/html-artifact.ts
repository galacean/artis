const HTML_LOAD_TIMEOUT = 8000;
const HTML_PREVIEW_VIEWPORT_MARKER = 'data-artis-ds-ui-html-preview-viewport';
const HTML_PREVIEW_BASE_MARKER = 'data-artis-html-preview-base';
const HTML_PREVIEW_VIEWPORT_STYLE = `<style ${HTML_PREVIEW_VIEWPORT_MARKER}>html,body{width:100%;height:100%;margin:0;}*,*::before,*::after{box-sizing:border-box;}</style>`;

type JsonRecord = Record<string, unknown>

/** HTML work data containing htmlContent. */
export type HtmlArtifactPayload = {
  htmlContent: string;
}

function isRecord (value: unknown): value is JsonRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Parse the wrapped JSON data of an HTML work and extract `htmlContent`. Return null on invalid format. */
export function resolveHtmlArtifactPayload (content: string): HtmlArtifactPayload | null {
  try {
    const payload: unknown = JSON.parse(content.trim());

    if (isRecord(payload) && typeof payload.htmlContent === 'string') {
      return {
        htmlContent: payload.htmlContent,
      };
    }
  } catch {
    return null;
  }

  return null;
}

/** Read the HTML content either from the original HTML file or from a JSON work that extracts the htmlContent. */
export function resolveHtmlArtifactContent (content: string): string {
  const payload = resolveHtmlArtifactPayload(content);

  return payload?.htmlContent ?? content;
}

function escapeHtmlAttribute (value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** Set the base URL for resolving relative resource addresses for previewing documentation. */
export function withHtmlPreviewBase (html: string, baseUrl: string): string {
  const base = `<base ${HTML_PREVIEW_BASE_MARKER} href="${escapeHtmlAttribute(baseUrl)}" />`;

  if (/<head(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(\s[^>]*)?>/i, match => `${match}${base}`);
  }

  if (/<html(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<html(\s[^>]*)?>/i, match => `${match}<head>${base}</head>`);
  }

  return `<!doctype html><html><head>${base}</head><body>${html}</body></html>`;
}

/** Inject styles to adapt to the specified viewport for previewing documents. */
export function withHtmlPreviewViewportStyle (html: string): string {
  if (html.includes(HTML_PREVIEW_VIEWPORT_MARKER)) {
    return html;
  }

  if (/<head(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(\s[^>]*)?>/i, match => `${match}${HTML_PREVIEW_VIEWPORT_STYLE}`);
  }

  if (/<html(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<html(\s[^>]*)?>/i, match => `${match}<head>${HTML_PREVIEW_VIEWPORT_STYLE}</head>`);
  }

  return `<!doctype html><html><head>${HTML_PREVIEW_VIEWPORT_STYLE}</head><body>${html}</body></html>`;
}

/** Add base URL and viewport styles for the preview of the work. */
export function prepareHtmlArtifactPreview (content: string, baseUrl?: string): string {
  const html = resolveHtmlArtifactContent(content);

  return withHtmlPreviewViewportStyle(baseUrl ? withHtmlPreviewBase(html, baseUrl) : html);
}

/** Load remote HTML work and return document content. */
export async function loadHtmlArtifact (url: string): Promise<string> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    controller.abort();
  }, HTML_LOAD_TIMEOUT);

  try {
    const response = await fetch(url, {
      credentials: 'omit',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTML 获取失败: ${response.status}`);
    }

    return prepareHtmlArtifactPreview(await response.text(), url);
  } finally {
    globalThis.clearTimeout(timer);
  }
}
