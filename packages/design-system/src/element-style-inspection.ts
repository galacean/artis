import { getTailwindV3Config, getTailwindV3TokenCandidates, inspectHtmlAuthoredStyle } from './html-style-authoring';
import type { HtmlStyleAuthoringOptions, TailwindTokenCandidate } from './html-style-authoring';

/** Check the declaration against the computed result of the element's style. */
export type ElementStyleInspection = {
  computedValue?: string;
  resolved: boolean;
  token?: TailwindTokenCandidate;
  matchingTokens: TailwindTokenCandidate[];
}

/** Resolve variables without modifying the document; arithmetic stays with the browser. */
function styleFor (element: Element, cache: Map<Element, CSSStyleDeclaration>): CSSStyleDeclaration | undefined {
  const current = cache.get(element);

  if (current) {
    return current;
  }
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);

  if (style) {
    cache.set(element, style);
  }

  return style;
}

/** Parse an element's style reference to CSS custom properties. */
export function resolveElementCssVariables (
  value: string,
  element: Element,
  seen = new Set<string>(),
  cache = new Map<Element, CSSStyleDeclaration>(),
): string | undefined {
  const style = styleFor(element, cache);
  let result = value;
  let start = result.indexOf('var(');

  while (start !== -1) {
    let depth = 1;
    let end = start + 4;
    let comma = -1;

    for (; end < result.length && depth; end++) {
      if (result[end] === '(') {
        depth++;
      } else if (result[end] === ')') {
        depth--;
      } else if (result[end] === ',' && depth === 1 && comma === -1) {
        comma = end;
      }
    }
    if (depth) {
      return undefined;
    }
    const name = result.slice(start + 4, comma === -1 ? end - 1 : comma).trim();

    if (!/^--[\w-]+$/.test(name)) {
      return undefined;
    }
    const raw = style?.getPropertyValue(name).trim();
    const resolvedRaw =
      raw && !seen.has(name) ? resolveElementCssVariables(raw, element, new Set([...seen, name]), cache) : undefined;
    const resolved =
      resolvedRaw ??
      (comma === -1
        ? undefined
        : resolveElementCssVariables(result.slice(comma + 1, end - 1).trim(), element, new Set([...seen, name]), cache));

    if (resolved === undefined) {
      return undefined;
    }
    result = result.slice(0, start) + resolved + result.slice(end);
    start = result.indexOf('var(');
  }

  return result;
}

function fontSize (element: Element, cache: Map<Element, CSSStyleDeclaration>): number {
  const size = Number.parseFloat(styleFor(element, cache)?.fontSize ?? '');

  return Number.isFinite(size) ? size : 16;
}

function comparableValue (
  value: string,
  element: Element,
  property: string,
  cache: Map<Element, CSSStyleDeclaration>,
): string | number | undefined {
  const resolved = resolveElementCssVariables(value, element, new Set(), cache)?.trim();

  if (resolved === undefined) {
    return undefined;
  }
  const match = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem|em)?$/.exec(resolved);

  if (!match) {
    if (property === 'color' || property.endsWith('-color') || property === 'fill' || property === 'stroke') {
      const style = element.ownerDocument.createElement('span').style;

      style.color = resolved;
      if (style.color) {
        return style.color;
      }
    }

    return resolved.replace(/\s+/g, ' ');
  }
  const number = Number(match[1]);
  const unit = match[2];

  if (!unit) {
    return property === 'line-height' ? number * fontSize(element, cache) : number === 0 ? 0 : resolved;
  }
  if (unit === 'px') {
    return number;
  }
  if (unit === 'rem') {
    return number * fontSize(element.ownerDocument.documentElement, cache);
  }

  return number * fontSize(property === 'font-size' ? (element.parentElement ?? element) : element, cache);
}

/** Check the actual value of a specified style on an element against its declaration source. */
export function inspectElementStyleValue (
  element: Element,
  property: string,
  value: string,
  options: HtmlStyleAuthoringOptions = {},
): ElementStyleInspection {
  const cache = options.readScope?.computedStyles ?? new Map<Element, CSSStyleDeclaration>();
  const config = options.tailwindConfig ?? getTailwindV3Config(element.ownerDocument);
  const candidates = getTailwindV3TokenCandidates(property, config, options.context);
  const authored = inspectHtmlAuthoredStyle(element, property, { ...options, tailwindConfig: config });
  const variable = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value.trim());
  const variableCandidates = variable
    ? candidates.filter(
      candidate => candidate.value.trim() === value.trim() || `--${candidate.token}` === variable[1],
    )
    : [];
  const token =
    candidates.find(candidate => candidate.classToken === authored?.classToken) ??
    (variableCandidates.length === 1 ? variableCandidates[0] : undefined);
  const rawComputed = styleFor(element, cache)?.getPropertyValue(property).trim();
  const resolved =
    Boolean(rawComputed) &&
    !/(?:var|calc|clamp|min|max)\(/.test(rawComputed ?? '') &&
    resolveElementCssVariables(value, element, new Set(), cache) !== undefined &&
    (!authored || resolveElementCssVariables(authored.value, element, new Set(), cache) !== undefined);
  const current = comparableValue(value, element, property, cache);
  const matchingTokens =
    current === undefined
      ? []
      : candidates.filter(candidate => {
        const other = comparableValue(candidate.value, element, property, cache);

        return typeof current === 'number' && typeof other === 'number'
          ? Math.abs(current - other) < 0.000001
          : current === other;
      });

  return { computedValue: resolved ? rawComputed : undefined, resolved, token, matchingTokens };
}
