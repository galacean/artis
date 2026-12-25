import { PPT_FIELD_HANDLERS } from '../field-handlers';
import { readPPTMultilineText } from './multiline-text';
import type { TextRange } from './text-leaves';

type Line = {
  index: number;
  starter: Element | null;
  y: number;
  gap: number;
  ratio?: number;
  fontSize: number;
  ascent: number;
  descent: number;
  start: number;
  end: number;
};

type GapChange = { gap: number; ratio?: number; auto?: string };

const META = 'data-ppt-editor-line-height';
const RATIO = 'data-ppt-editor-line-ratio';
const AUTO_GAP = 'data-ppt-editor-auto-gap';
const round = (number: number) => Number(number.toFixed(6));

function sizeOf(element: Element) {
  const computed = element.ownerDocument.defaultView?.getComputedStyle(element).fontSize;

  if (computed?.endsWith('px')) {
    return parseFloat(computed);
  }
  for (let node: Element | null = element; node; node = node.parentElement) {
    const size = parseFloat((node as SVGElement).style?.fontSize || node.getAttribute('font-size') || '');

    if (size > 0) {
      return size;
    }
  }

  return 16;
}

function position(element: Element, name: string) {
  const raw = element.getAttribute(name)?.trim();

  if (!raw) {
    return 0;
  }

  return Number(raw.replace(/px$/, ''));
}

// Validate the relationship between line breaks and their leading characters, supporting different x values (for row alignment) and larger line spacing after scaling.
export function layout(root: Element, text: string) {
  if (
    !text.includes('\n') ||
    readPPTMultilineText(root) !== text ||
    root.matches('[rotate], [textLength], [data-pptx-inline-formula]') ||
    root.querySelector(
      'tspan :is([x],[y],[dy]), [rotate], [textLength], [transform], [data-pptx-inline-formula], [data-pptx-native-ref], [data-pptx-ref]',
    )
  ) {
    return;
  }
  const values = text.split('\n');
  const lines: Line[] = [];
  let y = position(root, 'y');
  let start = 0;

  if (!Number.isFinite(y) || position(root, 'dy') !== 0) {
    return;
  }
  for (const node of Array.from(root.childNodes)) {
    if (node.nodeType === 3 && !node.textContent?.trim()) {
      continue;
    }
    if (node.nodeType !== 3 && node.nodeType !== 1) {
      continue;
    }
    const span = node.nodeType === 1 ? (node as Element) : null;
    const dy = span ? position(span, 'dy') : 0;
    const absolute = span?.hasAttribute('y');
    const nextY = span && absolute ? position(span, 'y') : y + dy;

    if (!Number.isFinite(nextY) || (absolute && dy !== 0) || (lines.length && nextY < y)) {
      return;
    }
    if (!lines.length || nextY !== y) {
      const index = lines.length;

      if (index >= values.length) {
        return;
      }
      const end = start + values[index].length;

      lines.push({
        index,
        starter: span,
        y: nextY,
        gap: index ? round(nextY - y) : 0,
        fontSize: 0,
        ascent: 0,
        descent: 0,
        start,
        end,
      });
      start = end + 1;
      y = nextY;
    }
    const line = lines[lines.length - 1];

    for (const part of span ? [span, ...Array.from(span.querySelectorAll('tspan,a'))] : [root]) {
      if (
        !part.childElementCount ||
        Array.from(part.childNodes).some(child => child.nodeType === 3 && child.textContent?.trim())
      ) {
        line.fontSize = Math.max(line.fontSize, sizeOf(part));
      }
    }
    // SVG coordinates are baseline. Use the top/bottom of the actual text box to start the next line, not assuming baseline alignment.
    const box = span?.isConnected ? (span as SVGGraphicsElement).getBBox?.() : undefined;

    if (box && box.height > 0) {
      line.ascent = Math.max(line.ascent, y - box.y);
      line.descent = Math.max(line.descent, box.y + box.height - y);
    }
  }
  if (lines.length !== values.length || lines.some(line => !line.fontSize)) {
    return;
  }
  const global = globalRatio(root);

  for (const line of lines) {
    const ratio = global ?? Number(line.starter?.getAttribute(RATIO));

    // After whole-box editing, scaling, or external changes, reuse old multipliers only while they still match the actual baseline.
    if (ratio > 0 && round(ratio * line.fontSize) === line.gap) {
      line.ratio = ratio;
    }
  }

  return lines;
}

function selected(lines: Line[], range: TextRange) {
  if (range.start < 0 || range.start >= range.end || range.end > lines[lines.length - 1].end) {
    return [];
  }

  return lines.filter(line => line.end > range.start && line.start < range.end);
}

export function selectedTextLines(root: Element, text: string, range: TextRange) {
  const lines = layout(root, text);

  return lines && selected(lines, range);
}

function gaps(lines: Line[], range: TextRange) {
  // The first line has no space before it, and shares the same first line spacing with the second line. It applies the second line's style only once when crossing lines.
  return new Set(selected(lines, range).map(line => Math.max(1, line.index)));
}

function globalRatio(root: Element) {
  if (!root.hasAttribute(META)) {
    return;
  }
  const { value } = PPT_FIELD_HANDLERS['ppt.line-height'].read(root, {
    kind: 'handler',
    name: 'ppt.line-height',
    property: 'dy',
  });
  const n = Number(value);

  if (Number.isFinite(n) && n > 0) {
    return n;
  }
}

export function lineHeightRuns(root: Element, text: string, range: TextRange) {
  const lines = layout(root, text);

  if (!lines) {
    return [];
  }

  return Array.from(gaps(lines, range), i => {
    const line = lines[i];

    return { start: line.start, end: line.end, value: String(line.ratio ?? `${line.gap}px`) };
  });
}

function write(root: Element, lines: Line[], changes: Map<number, GapChange>) {
  if (!changes.size) {
    return;
  }
  root.removeAttribute(META);
  let y = lines[0].y;

  for (const line of lines.slice(1)) {
    const span = line.starter!;
    const change = changes.get(line.index);
    const gap = change?.gap ?? line.gap;

    y = round(y + gap);
    if (span.hasAttribute('y')) {
      if (y !== line.y) {
        span.setAttribute('y', String(y));
      }
    } else if (gap !== line.gap) {
      span.setAttribute('dy', String(gap));
    }
    const ratio = change ? change.ratio : line.ratio;

    if (ratio) {
      span.setAttribute(RATIO, String(ratio));
    } else {
      span.removeAttribute(RATIO);
    }
    if (change) {
      if (change.auto) {
        span.setAttribute(AUTO_GAP, change.auto);
      } else {
        span.removeAttribute(AUTO_GAP);
      }
    }
  }
}

function safeGap(prev: Line, line: Line) {
  const ascent = Math.max(line.ascent, 0.9 * line.fontSize);
  const descent = Math.max(prev.descent, 0.25 * prev.fontSize);

  return Math.ceil(Math.max(line.fontSize, ascent + descent));
}

export function rangeLineHeightLimits(lines: Line[], range: TextRange, unit: string) {
  const indices = Array.from(gaps(lines, range));
  const fontSize = lines[indices[0]]?.fontSize ?? lines[0].fontSize;
  let min = unit === 'px' ? 1 : 0.1;
  let max = Infinity;

  for (const i of indices) {
    const line = lines[i];
    const divisor = unit === 'px' ? 1 : line.fontSize;

    min = Math.max(min, Math.min(line.gap, safeGap(lines[i - 1], line)) / divisor);
    max = Math.min(max, Math.max(line.gap, line.fontSize * 3) / divisor);
  }
  min = Math.ceil(min * 1e6) / 1e6;

  // If one px value cannot satisfy mixed font sizes, prioritize preventing large text from crowding neighboring lines.
  return { min, max: Math.max(min, Math.floor(max * 1e6) / 1e6), fontSize };
}

export function applyRangeLineHeight(root: Element, text: string, range: TextRange, value: string | number | null) {
  const lines = layout(root, text);

  if (!lines) {
    throw new RangeError('当前文字不支持逐行调整行高');
  }
  const raw = String(value ?? '').trim();
  const keepGap = !raw || raw === 'normal' || raw === 'convert:px' || raw === 'convert:ratio';
  const px = raw.endsWith('px');
  const amount = Number(raw.replace(/px$/, ''));

  if (!keepGap && !Number.isFinite(amount)) {
    throw new RangeError('请使用倍数或 px 设置行高');
  }
  const changes = new Map<number, GapChange>();
  const { min, max } = rangeLineHeightLimits(lines, range, px ? 'px' : '');
  const safe = Math.max(min, Math.min(max, amount));

  for (const i of gaps(lines, range)) {
    const line = lines[i];

    // Changing units changes representation only; mixed-size lines cannot share the first line's conversion or clamp.
    if (keepGap) {
      changes.set(i, {
        gap: line.gap,
        ratio: raw === 'convert:ratio' ? (line.ratio ?? line.gap / line.fontSize) : undefined,
      });
      continue;
    }
    changes.set(i, {
      gap: round(px ? safe : safe * line.fontSize),
      ratio: px ? undefined : safe,
    });
  }
  write(root, lines, changes);
}

// Undo line starts with the SVG snapshot. Accept only proportional font-size/spacing changes on both sides, not manual dy edits as page scaling.
function originalGap(line: Line, oldPrev?: Line, old?: Line) {
  const raw = line.starter?.getAttribute(AUTO_GAP);

  if (!raw?.startsWith('v1 ')) {
    return;
  }
  const values = raw.slice(3).split(' ').map(Number);

  if (values.length !== 7 || !values.every(n => Number.isFinite(n) && n >= 0)) {
    return;
  }
  const [gap, prevSize, size, ratio, applied, appliedPrevSize, appliedSize] = values;

  if (!gap || !applied || !appliedPrevSize || !appliedSize || (ratio ? round(ratio * appliedSize) : gap) >= applied) {
    return;
  }
  const scale = line.gap / applied;

  if (oldPrev && old) {
    if (
      old.gap !== line.gap ||
      old.ratio ||
      Math.abs(appliedPrevSize * scale - oldPrev.fontSize) > 1e-5 ||
      Math.abs(appliedSize * scale - old.fontSize) > 1e-5
    ) {
      return;
    }
  } else if (scale !== 1) {
    return;
  }

  return {
    gap: round(gap * scale),
    prevSize: round(prevSize * scale),
    size: round(size * scale),
    ratio: ratio || undefined,
  };
}

export function preventLineOverlap(root: Element, text: string, range?: TextRange, before?: Line[]) {
  const lines = layout(root, text);

  if (!lines) {
    return;
  }
  const affected = new Set((range ? selected(lines, range) : lines).map(line => line.index));
  const changes = new Map<number, GapChange>();

  for (const line of lines.slice(1)) {
    const prev = lines[line.index - 1];

    if (!affected.has(line.index) && !affected.has(prev.index)) {
      continue;
    }
    const old = before?.[line.index];
    const oldPrev = before?.[prev.index];
    const base = originalGap(line, oldPrev, old);
    const prevSize = base?.prevSize ?? oldPrev?.fontSize ?? 0;
    const size = base?.size ?? old?.fontSize ?? 0;
    const ratio = base?.ratio ?? old?.ratio;
    const original = base?.gap ?? (ratio ? old?.gap : undefined) ?? line.gap;
    const intended = ratio ? round(ratio * line.fontSize) : original;
    // Original artwork may be tightly spaced. Before enlargement or after restoration, conservative estimates must not expand the original layout.
    const grew = prev.fontSize > prevSize || line.fontSize > size;
    const minimum = safeGap(prev, line);
    const gap = Math.max(intended, grew ? minimum : Math.min(original, minimum));

    if (gap !== line.gap || line.starter?.hasAttribute(AUTO_GAP) || (ratio && !line.ratio)) {
      changes.set(line.index, {
        gap,
        ratio: gap === intended ? ratio : undefined,
        auto:
          gap > intended
            ? ['v1', original, prevSize, size, ratio ?? 0, gap, prev.fontSize, line.fontSize].join(' ')
            : undefined,
      });
    }
  }
  write(root, lines, changes);
}
