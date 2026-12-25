import {
  HTML_VIEWPORT_FREEZE_ATTRIBUTE,
  freezeViewportHeightUnitsForHtml,
  restoreViewportFreezeRecords,
} from './html-viewport-freeze';
import type { HtmlViewportFreezeBasis } from './html-viewport-freeze';
import { htmlRuntimeArtifactStripOptions } from './html-runtime-manifest';

/** @hidden */
export const HTML_DESIGN_MODE_SCRIPT_ATTRIBUTE = 'data-artis-html-design-mode';

/** A temporary ID is attached to the element at runtime for identification. */
export type HtmlRuntimeElementIdArtifact = {
  id: string;
  tagName: string;
}

/** Clear the temporary attribute from a specified element. */
export type HtmlRuntimeElementAttributeArtifact = {
  attributeName: string;
  tagName: string;
}

/** Export the document with the preview markers to be cleaned. */
export type HtmlRuntimeArtifactStripOptions = {
  attributes?: string[];
  classes?: string[];
  elementAttributes?: HtmlRuntimeElementAttributeArtifact[];
  elementIds?: HtmlRuntimeElementIdArtifact[];
}

const DESIGN_SYSTEM_RUNTIME_ELEMENT_IDS: HtmlRuntimeElementIdArtifact[] = [];

const DESIGN_SYSTEM_RUNTIME_ELEMENT_ATTRIBUTES: HtmlRuntimeElementAttributeArtifact[] = [
  { attributeName: HTML_DESIGN_MODE_SCRIPT_ATTRIBUTE, tagName: 'script' },
  { attributeName: HTML_DESIGN_MODE_SCRIPT_ATTRIBUTE, tagName: 'style' },
];

const DESIGN_SYSTEM_RUNTIME_ATTRIBUTES = [
  'data-design-system-runtime',
  'data-design-system-theme-mode',
  'data-design-system-tailwind-config',
  HTML_DESIGN_MODE_SCRIPT_ATTRIBUTE,
  HTML_VIEWPORT_FREEZE_ATTRIBUTE,
];

function stripElementsById (html: string, tagName: string, id: string): string {
  const pattern = new RegExp(
    `\\s*<${tagName}\\b(?=[^>]*\\bid=["']${id}["'])[^>]*>[\\s\\S]*?<\\/${tagName}>\\s*`,
    'gi',
  );

  return html.replace(pattern, '\n');
}

function stripElementsByAttribute (html: string, tagName: string, attributeName: string): string {
  const pattern = new RegExp(
    `\\s*<${tagName}\\b(?=[^>]*\\b${attributeName}(?:\\s*=|\\s|>|/))[^>]*>[\\s\\S]*?<\\/${tagName}>\\s*`,
    'gi',
  );

  return html.replace(pattern, '\n');
}

function stripAttribute (html: string, attributeName: string): string {
  const pattern = new RegExp(
    `\\s${attributeName}(?:=(["'])[^"']*\\1|=[^\\s>]+)?`,
    'gi',
  );

  return html.replace(pattern, '');
}

/** Clean up runtime-added temporary properties, styles, and identifiers, returning a saved HTML. */
export function stripHtmlRuntimeArtifacts (html: string, options: HtmlRuntimeArtifactStripOptions = {}): string {
  let nextHtml = restoreViewportFreezeRecords(html);
  const manifestArtifacts = htmlRuntimeArtifactStripOptions();

  if (typeof DOMParser !== 'undefined' && typeof document !== 'undefined') {
    const isDocument = /^\s*(?:<!--[\s\S]*?-->\s*)*(?:<!doctype[^>]*>\s*)?<html\b/i.test(nextHtml);
    const parsed = isDocument ? new DOMParser().parseFromString(nextHtml, 'text/html') : null;
    const fragment = parsed ? null : document.createElement('template');

    if (fragment) {
      fragment.innerHTML = nextHtml;
    }
    const root = parsed?.documentElement ?? fragment?.content;

    if (root) {
      const elementIds = DESIGN_SYSTEM_RUNTIME_ELEMENT_IDS.concat(manifestArtifacts.elementIds, options.elementIds ?? []);
      const elementAttributes = DESIGN_SYSTEM_RUNTIME_ELEMENT_ATTRIBUTES.concat(manifestArtifacts.elementAttributes, options.elementAttributes ?? []);
      const attributes = DESIGN_SYSTEM_RUNTIME_ATTRIBUTES.concat(options.attributes ?? []);

      for (const element of Array.from(root.querySelectorAll('*'))) {
        if (elementIds.some(({ id, tagName }) => element.localName === tagName && element.id === id) ||
          elementAttributes.some(({ attributeName, tagName }) => element.localName === tagName && element.hasAttribute(attributeName))) {
          element.remove();
          continue;
        }
        attributes.forEach(attribute => {
          element.removeAttribute(attribute);
        });
        options.classes?.forEach(className => {
          element.classList.remove(className);
        });
        if (element.hasAttribute('class') && !element.classList.length) {
          element.removeAttribute('class');
        }
      }
      if (parsed) {
        attributes.forEach(attribute => {
          parsed.documentElement.removeAttribute(attribute);
        });
        options.classes?.forEach(className => {
          parsed.documentElement.classList.remove(className);
        });
        if (parsed.documentElement.hasAttribute('class') && !parsed.documentElement.classList.length) {
          parsed.documentElement.removeAttribute('class');
        }
        const doctypeMatch = /^\s*<!doctype[^>]*>/i.exec(nextHtml);
        const doctype = doctypeMatch?.[0]?.trim() ?? '';

        return `${doctype}${parsed.documentElement.outerHTML}`;
      }

      return fragment?.innerHTML ?? nextHtml;
    }
  }

  DESIGN_SYSTEM_RUNTIME_ELEMENT_IDS
    .concat(manifestArtifacts.elementIds)
    .concat(options.elementIds ?? [])
    .forEach(({ id, tagName }) => {
      nextHtml = stripElementsById(nextHtml, tagName, id);
    });

  DESIGN_SYSTEM_RUNTIME_ELEMENT_ATTRIBUTES
    .concat(manifestArtifacts.elementAttributes)
    .concat(options.elementAttributes ?? [])
    .forEach(({ attributeName, tagName }) => {
      nextHtml = stripElementsByAttribute(nextHtml, tagName, attributeName);
    });

  DESIGN_SYSTEM_RUNTIME_ATTRIBUTES
    .concat(options.attributes ?? [])
    .forEach(attributeName => {
      nextHtml = stripAttribute(nextHtml, attributeName);
    });

  return nextHtml.replace(/\n{3,}/g, '\n\n').trim();
}

/** @hidden */
export function ensureHtmlDoctype (html: string): string {
  return /^<!doctype\s+html>/i.test(html)
    ? html
    : `<!doctype html>\n${html}`;
}

/** Read from the preview window to clean up the temporary editing state of the current document. */
export function serializeCanonicalHtmlFromWindow (
  targetWindow: Window | null | undefined,
  options?: HtmlRuntimeArtifactStripOptions,
): string | undefined {
  const outerHTML = targetWindow?.document?.documentElement?.outerHTML;

  if (!outerHTML) {
    return undefined;
  }

  return ensureHtmlDoctype(stripHtmlRuntimeArtifacts(outerHTML, options));
}

/** Generate a preview document with design patterns support for selecting and editing elements. */
export function createHtmlDesignModeDocument (
  html: string,
  logicalViewport: HtmlViewportFreezeBasis,
  options?: HtmlRuntimeArtifactStripOptions,
): string {
  const cleanHtml = freezeViewportHeightUnitsForHtml(stripHtmlRuntimeArtifacts(html, options), logicalViewport);
  const script = `<script ${HTML_DESIGN_MODE_SCRIPT_ATTRIBUTE}>
(function () {
  function enableDesignMode() {
    document.designMode = 'on';
    document.documentElement.setAttribute('${HTML_DESIGN_MODE_SCRIPT_ATTRIBUTE}', 'on');
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', enableDesignMode, { once: true });
  } else {
    enableDesignMode();
  }
}());
</script>`;

  if (/<\/body>/i.test(cleanHtml)) {
    return cleanHtml.replace(/<\/body>/i, `${script}\n</body>`);
  }

  return `${cleanHtml}\n${script}`;
}
