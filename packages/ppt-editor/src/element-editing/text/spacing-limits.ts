import type { ElementEditorValue } from '@galacean/design-system/element-editor';
import { PPT_FIELD_HANDLERS } from '../field-handlers';
import { readPPTMultilineText } from './multiline-text';
import { getPPTLetterSpacingLimits as sdkLimits } from './text-advance';
import { textLeaves } from './text-leaves';
import type { TextRange } from './text-leaves';
import { rangeLineHeightLimits, selectedTextLines } from './range-line-height';

type Targets = Element | readonly Element[];
type Limits = { min: number; max: number };
type Run = { element: Element; text: string };
const tracking = {
  kind: 'handler',
  name: 'ppt.text-style',
  property: 'letter-spacing',
} as const;

function runs(targets: Targets, range?: TextRange): Run[] {
  const roots: readonly Element[] = Array.isArray(targets) ? targets : [targets];

  return roots.flatMap(root => {
    if (range && range.start < range.end) {
      const text = readPPTMultilineText(root) ?? root.textContent ?? '';

      if (range.start > 0 || range.end < text.length) {
        return textLeaves(root, text)
          .filter(leaf => leaf.start < range.end && leaf.end > range.start)
          .map(({ node, start }) => ({
            element: node.parentElement!,
            text: node.data.slice(Math.max(0, range.start - start), range.end - start),
          }));
      }
    }

    return PPT_FIELD_HANDLERS[tracking.name].targets(root, tracking).flatMap(element => {
      const all = [{ element, text: element.textContent ?? '' }];

      // When exporting, the direct text nodes on both sides of the segment are independent runs, so they need to be checked together.
      if (element.childElementCount) {
        for (const child of Array.from(element.childNodes)) {
          if (child.nodeType === 3 && child.textContent?.trim()) {
            all.push({ element, text: child.textContent });
          }
        }
      }

      return all;
    });
  });
}

function style(element: Element, property: string) {
  const css = element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue(property);

  if (css && css !== 'medium' && css !== 'normal') {
    return css;
  }
  for (let node: Element | null = element; node; node = node.parentElement) {
    const value = (node as SVGElement).style?.getPropertyValue(property) || node.getAttribute(property);

    if (value && value !== 'inherit') {
      return value;
    }
  }

  return '';
}

function pixels(raw: string, em = 16) {
  return (Number.parseFloat(raw) || 0) * (raw.endsWith('pt') ? 4 / 3 : raw.endsWith('em') ? em : 1);
}

// Write the entire row to have the same incremental distance from the baseline: the baseline of the first line is <= 3 times the font size of the main text.
// The line height must be less than or equal to 3 times the baseline line height, with a maximum error of 0.5px.
export function getPPTLineHeightLimits(element: Element, unit: string, range?: TextRange) {
  const text = readPPTMultilineText(element) ?? '';
  const lines = text.includes('\n') ? selectedTextLines(element, text, { start: 0, end: text.length }) : undefined;
  const fallback = pixels(style(element, 'font-size')) || 16;
  const positive = { min: unit === 'px' ? 1 : 0.1, max: Infinity };

  if (!lines || lines.length < 2) {
    return { ...positive, fontSize: fallback };
  }
  if (range) {
    return rangeLineHeightLimits(lines, range, unit);
  }
  const own = (node?: Element | null) =>
    Number.parseFloat(node?.getAttribute('font-size') || (node as SVGElement | undefined)?.style?.fontSize || '');
  const starter = lines.find(line => line.starter)?.starter;
  const fontSize = own(starter) || own(element) || 16;
  const gaps = lines.slice(1).map(line => line.gap);
  const base = Math.min(...gaps);
  const extra = Math.max(...gaps) - base;
  const divisor = unit === 'px' ? 1 : fontSize;
  const min = Math.min(base, Math.max(fontSize, (extra - 0.5) / 2));
  const max = own(element) ? Math.max(base, 3 * own(element)) : Infinity;

  return {
    min: Math.ceil((min / divisor) * 1e6) / 1e6,
    max: Math.floor((max / divisor) * 1e6) / 1e6,
    fontSize,
  };
}

// Take the boundary from the security side with an accuracy of one percent of the panel's write-back capability.
function firstAllowed(min: number, max: number, accepts: (n: number) => boolean) {
  let left = Math.ceil(min * 100);
  let right = Math.floor(max * 100);

  while (left < right) {
    const middle = Math.floor((left + right) / 2);

    if (accepts(middle / 100)) {
      right = middle;
    } else {
      left = middle + 1;
    }
  }

  return left / 100;
}

export function getPPTLetterSpacingLimits(targets: Targets, range?: TextRange): Limits {
  let min = -5333.33;
  let max = 5333.33;

  for (const run of runs(targets, range)) {
    const fontSize = pixels(style(run.element, 'font-size')) || 16;
    const limits = sdkLimits([run.element], { fontSize, text: run.text });

    min = Math.max(min, limits.min);
    max = Math.min(max, limits.max);
  }

  return { min, max };
}

export function getPPTFontSizeLimits(targets: Targets, unit: string, range?: TextRange): Limits {
  const scale = unit === 'pt' ? 4 / 3 : 1;
  const max = unit === 'pt' ? 4000 : 5333.33;
  let min = unit === 'pt' ? 1 : 1.34;

  for (const run of runs(targets, range)) {
    const spacing = pixels(style(run.element, 'letter-spacing'), pixels(style(run.element, 'font-size')) || 16);

    if (spacing >= 0) {
      continue;
    }
    min = firstAllowed(min, max, n => sdkLimits([run.element], { fontSize: n * scale, text: run.text }).min <= spacing);
  }

  return { min: Math.min(min, max), max };
}

function clamp(value: ElementEditorValue, spacing: boolean, targets: Targets) {
  const match = String(value)
    .trim()
    .match(/^([+-]?(?:\d+\.?\d*|\.\d+))(px|pt)?$/i);

  if (!match || (spacing && match[2] === 'pt')) {
    return value;
  }
  const n = Number(match[1]);
  const unit = match[2] ?? '';
  const { min, max } = spacing ? getPPTLetterSpacingLimits(targets) : getPPTFontSizeLimits(targets, unit);
  const safe = Math.max(min, Math.min(max, n));

  return n === safe ? value : typeof value === 'number' ? safe : `${safe}${unit}`;
}

export function clampPPTLetterSpacing(targets: Targets, value: ElementEditorValue) {
  return clamp(value, true, targets);
}

export function clampPPTFontSize(targets: Targets, value: ElementEditorValue) {
  return clamp(value, false, targets);
}
