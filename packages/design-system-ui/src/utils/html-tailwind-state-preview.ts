import { parseTailwindV3ClassToken } from '@galacean/design-system/html-style-authoring';
import type { TailwindAuthoringContext } from '@galacean/design-system/html-style-authoring';

const PREVIEW_CLASS = 'artis-html-tailwind-state-preview';
const PREVIEW_STYLE_ID = 'artis-html-tailwind-state-preview-style';
const previewObservers = new WeakMap<Document, MutationObserver>();
const BREAKPOINT_RANK = {
  base: 0,
  sm: 1,
  md: 2,
  lg: 3,
  xl: 4,
  '2xl': 5,
} as const;
const KNOWN_VARIANTS = new Set([
  'sm', 'md', 'lg', 'xl', '2xl',
  'hover', 'focus', 'active', 'disabled',
]);

function escapeClassName (document: Document, value: string): string {
  return document.defaultView?.CSS?.escape?.(value) || value.replace(/([^a-zA-Z0-9_-])/g, '\\$1');
}

function previewRules (
  rules: CSSRuleList,
  escapedTokens: readonly string[],
  context: Required<TailwindAuthoringContext>,
): string {
  return Array.from(rules).flatMap(rule => {
    if ('selectorText' in rule && 'style' in rule) {
      const styleRule = rule as CSSStyleRule;

      if (!escapedTokens.some(token => styleRule.selectorText.includes(`.${token}`))) {
        return [];
      }
      const selector = context.state === 'default'
        ? styleRule.selectorText
          .split(',')
          .map(part => `${part.trim()}.${PREVIEW_CLASS}`)
          .join(',')
        : styleRule.selectorText.replace(
          new RegExp(`(^|[^\\\\]):${context.state}\\b`, 'g'),
          `$1.${PREVIEW_CLASS}`,
        );

      if (context.state !== 'default' && selector === styleRule.selectorText) {
        return [];
      }

      return [`${selector}{${styleRule.style.cssText}}`];
    }
    if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) {
      const nested = previewRules((rule as CSSGroupingRule).cssRules, escapedTokens, context);

      if (!nested) {
        return [];
      }
      const forceBreakpoint = context.breakpoint !== 'base' && 'media' in rule;

      return 'conditionText' in rule && !forceBreakpoint
        ? [`@media ${(rule as CSSMediaRule).conditionText}{${nested}}`]
        : [nested];
    }

    return [];
  }).join('');
}

/** Clear the temporary styles used for previewing Tailwind interactive states. */
export function clearHtmlTailwindStatePreview (element?: Element | null): void {
  const document = element?.ownerDocument;

  if (document) {
    previewObservers.get(document)?.disconnect();
    previewObservers.delete(document);
  }
  element?.classList.remove(PREVIEW_CLASS);
  document?.getElementById(PREVIEW_STYLE_ID)?.remove();
}

/** Generate preview content for the specified Tailwind context. */
export function renderHtmlTailwindContextPreview (
  element: Element | null | undefined,
  context: Required<TailwindAuthoringContext>,
): void {
  if (!element?.isConnected) {
    return;
  }
  clearHtmlTailwindStatePreview(element);
  // Use the page's own CSS cascade by default; do not raise base utilities above responsive rules.
  if (context.breakpoint === 'base' && context.state === 'default') {
    return;
  }
  const document = element.ownerDocument;
  const escapedTokens = Array.from(element.classList)
    .filter(token => {
      const descriptor = parseTailwindV3ClassToken(token);

      return descriptor.variants.every(variant => KNOWN_VARIANTS.has(variant)) &&
        descriptor.state === context.state &&
        BREAKPOINT_RANK[descriptor.breakpoint] <= BREAKPOINT_RANK[context.breakpoint];
    })
    .map(token => escapeClassName(document, token));

  if (!escapedTokens.length) {
    return;
  }
  const css = Array.from(document.styleSheets).flatMap(sheet => {
    try {
      return previewRules(sheet.cssRules, escapedTokens, context);
    } catch {
      return '';
    }
  }).join('');

  if (!css) {
    const MutationObserverConstructor =
      document.defaultView?.MutationObserver ?? MutationObserver;
    const observer = new MutationObserverConstructor(() => {
      observer.disconnect();
      previewObservers.delete(document);
      renderHtmlTailwindContextPreview(element, context);
    });

    previewObservers.set(document, observer);
    observer.observe(document.head, {
      characterData: true,
      childList: true,
      subtree: true,
    });

    return;
  }
  const style = document.createElement('style');

  style.id = PREVIEW_STYLE_ID;
  style.setAttribute('data-artis-html-element-targeting-runtime', '');
  style.textContent = css;
  document.head.appendChild(style);
  element.classList.add(PREVIEW_CLASS);
}

/** @hidden */
export const HTML_TAILWIND_STATE_PREVIEW_CLASS = PREVIEW_CLASS;
