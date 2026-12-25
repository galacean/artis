import { restoreAttributes } from '../svg-elements';

/**
 * SVG Text Structure Analysis: Read-only DOM, Identify Paragraph Structure, Spacing, and Exporter Segmentation.
 *
 * Classification rules mirror the local Python exporter `svg_finalize/flatten_tspan.py`'s
 * `_classify_paragraph_block`: The paragraph block uses the minimum positive `dy` value, with an offset of `±DY_TOLERANCE_PX`.
 * Consider the same line distance; if the distance exceeds `MAX_DY_MULTIPLIER` times the `base`, consider it a gap and reject the entire block.
 * The multiplier conversion is effective in the browser, while the element's own declaration is used for export categorization, with a default size of 16.
 */

export const DY_TOLERANCE_PX = 0.5;
export const MAX_DY_MULTIPLIER = 3.0;
const NUMBER_HEAD = /^[\s,]*([+-]?(?:\d+\.?\d*|\d*\.\d+))/;
// Keep consistent with the EXPORTER_LIST_MARKER_RE (removed the \S+ tail of the Python end expression).
const LIST_MARKER_RE = /^\s*(?:[•·・]\s*|[-–—*]\s+|\d+[.)、]\s+|[（(]\d+[）)]\s*)\S/;
const SOFT_BREAK_ATTR = 'data-paragraph-soft-break';

export type SvgTextLineStyleError = { reason: string };

export type SvgTextLine = {
  /** Get the first element of the line; null if the first line is just text. */
  starter: Element | null;
  /** The first line of the element's child node index relative to the <text> element; the first line contains null text. */
  starterPath: number[] | null;
  /** Inline style fragment (tspan without a defined position, with text node). */
  runs: (Element | Text)[];
  dy: number | null;
  x: number | null;
  y: number | null;
  /** Line font size for export classification: declared on the line start, otherwise on <text>, otherwise 16. */
  classifierFontSize: number;
  /** first: The first line; line(soft): Soft wrap line; paragraph: New paragraph. */
  breakKind: 'first' | 'line' | 'paragraph';
  /** Add extra space above baseline relative to the baseline offset. */
  extraBefore: number;
};

export type SvgTextLayout = {
  owner: Element;
  lines: SvgTextLine[];
  /** Minimum positive dy; null for single-line text. */
  baseLineHeight: number | null;
};

export type LineLayoutDecision = {
  base: number;
  tests: { dy: number; extraBefore: number; breakKind: 'line' | 'paragraph' }[];
};

/** Parse the first number from SVG numeric attribute, following the rules of the export function `parse_first_number`. */
export function parseFirstNumber(value: string | null | undefined): number | null {
  if (value == null) {
    return null;
  }
  const match = NUMBER_HEAD.exec(value);

  if (!match) {
    return null;
  }
  const number = Number.parseFloat(match[1]);

  return Number.isFinite(number) ? number : null;
}

/** Output the decimal format exactly as the exporter `format_number` does, allowing the exporter to accept it directly. */
export function formatSvgNumber(value: number): string {
  if (Math.abs(value - Math.round(value)) < 1e-6) {
    return String(Math.round(value));
  }
  const trimmed = value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');

  return trimmed;
}

function ownFontSize(element: Element): number | null {
  const attribute = parseFirstNumber(element.getAttribute('font-size'));

  if (attribute !== null) {
    return attribute;
  }
  const inline = (element as SVGElement).style?.getPropertyValue('font-size');

  return parseFirstNumber(inline);
}

/** Export category font size: read-only own declaration, not inherited from ancestors; separate records for browser-defined font size. */
export function classifierFontSizeOf(
  owner: Element,
  starter: Element | null,
): number {
  if (starter) {
    const own = ownFontSize(starter);

    if (own !== null) {
      return own;
    }
  }
  const parent = ownFontSize(owner);

  return parent !== null ? parent : 16;
}

/** The browser applies the font size (including inherited from ancestors) and uses the `em` factor for multiples; it does not parse values less than 16. */
export function effectiveFontSize(owner: Element): number {
  const computed = owner.ownerDocument.defaultView?.getComputedStyle(owner).getPropertyValue('font-size');
  const computedSize = parseFirstNumber(computed);

  if (computedSize !== null && computedSize > 0) {
    return computedSize;
  }
  let current: Element | null = owner;

  while (current) {
    const size = ownFontSize(current);

    if (size !== null && size > 0) {
      return size;
    }
    current = current.parentElement;
  }

  return 16;
}

function lineTextContent(line: { runs: (Element | Text)[] }): string {
  return line.runs.map(run => run.textContent ?? '').join('');
}

function isInlineTextSpan(element: Element): boolean {
  if (!['tspan', 'a'].includes(element.localName)) {
    return false;
  }
  if (
    ['x', 'y', 'rotate', 'textLength', 'transform'].some(name => element.hasAttribute(name)) ||
    ['x', 'y', 'dx', 'dy', 'line-height'].some(name => (element as SVGElement).style.getPropertyValue(name))
  ) {
    return false;
  }
  const dy = parseFirstNumber(element.getAttribute('dy'));

  if (dy !== null && Math.abs(dy) > 1e-6) {
    return false;
  }

  return Array.from(element.children).every(isInlineTextSpan);
}

function normalizeSignatureNumber(value: number): number {
  const normalized = Number(value.toPrecision(15));

  return normalized === 0 ? 0 : normalized; // Normalize -0 to 0.
}

/**
 * The signature record takes effect on the font size and positioning of each row. If the structure or classification changes, the row height metadata becomes invalid.
 */
export function computeLineLayoutSignature(layout: SvgTextLayout): string {
  const ownerFontSize = normalizeSignatureNumber(effectiveFontSize(layout.owner));
  const lines = layout.lines.map(line => [
    line.starterPath,
    line.x === null ? null : normalizeSignatureNumber(line.x),
    null,
    line.dy === null ? null : normalizeSignatureNumber(line.dy),
    normalizeSignatureNumber(line.classifierFontSize),
    line.breakKind,
  ]);

  return JSON.stringify([1, ownerFontSize, lines]);
}

export type StoredLineLayout = {
  ownerFontSize: number | null;
  lines: Array<[unknown, unknown, unknown, unknown, unknown, unknown]>;
};

/** Parse the stored layout signature; the signature is generated by this module and is a synchronous JSON that can be directly restored. */
export function parseLayoutSignature(signature: string): StoredLineLayout | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(signature);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed[0] !== 1 || !Array.isArray(parsed[2])) {
    return null;
  }
  const lines = (parsed[2] as unknown[]).filter(entry => Array.isArray(entry)) as StoredLineLayout['lines'];

  if (lines.length !== (parsed[2] as unknown[]).length) {
    return null;
  }

  return { ownerFontSize: typeof parsed[1] === 'number' ? parsed[1] : null, lines };
}

/**
 * Compare the signature of the function (elementPath, x, dy; ignoring font size and derived breakKind).
 * The font size of the editor itself is a known legitimate change that affects the classification of the first line/paragraph; the font size is linked to the previous one.
 * Confirm that nodes and positions are not modified.
 * Read and display the signature with the full signature, not allowing external modifications to override the structure.
 */
export function structuralMatchesSignature(signature: string, layout: SvgTextLayout): boolean {
  if (signature === computeLineLayoutSignature(layout)) {
    return true;
  }
  const stored = parseLayoutSignature(signature);
  const current = parseLayoutSignature(computeLineLayoutSignature(layout));

  if (!stored || !current || stored.lines.length !== current.lines.length) {
    return false;
  }

  return stored.lines.every((line, index) => {
    const next = current.lines[index];

    // elementPath is an array; compare serialized values rather than references.
    return (
      JSON.stringify(line[0]) === JSON.stringify(next[0]) &&
      line[1] === next[1] &&
      line[3] === next[3]
    );
  });
}

function isZeroOrAbsentOffset(raw: string | null): boolean {
  if (raw === null || raw.trim() === '') {
    return true;
  }
  const parts = raw.trim().split(/[\s,]+/).filter(Boolean);

  if (parts.length !== 1) {
    return false;
  }
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:px)?$/i.exec(parts[0]);

  return Boolean(match && Number(match[1]) === 0);
}

/**
 * Analyze the editable text block structure. Return null if the current implementation or export cannot safely handle it.
 * Reads access DOM only, without creating or modifying nodes.
 */
function hasNonXmlWhitespace(value: string | null | undefined): boolean {
  return Boolean(value && value.replace(/[ \t\r\n]+/g, ''));
}

export function analyzeSvgTextLayout(element: Element): SvgTextLayout | null {
  if (element.localName !== 'text') {
    return null;
  }
  // Inline formula markers own both their LaTeX source and preview text. A
  // general text edit must never rewrite that preview or detach the source.
  if (element.querySelector('[data-pptx-inline-formula]')) {
    return null;
  }
  let x = parseFirstNumber(element.getAttribute('x'));
  let y = parseFirstNumber(element.getAttribute('y'));

  // Allow <text> with missing x/y by falling back to first positioned <tspan>.
  // Only proceed if there's no bare non-whitespace text before the first <tspan>.
  if (x === null || y === null) {
    const children = Array.from(element.childNodes);
    let foundFirstTspan = false;

    for (const node of children) {
      if (node.nodeType === 3 && hasNonXmlWhitespace(node.textContent)) {
        // Bare text before any tspan — cannot resolve coordinates.
        return null;
      }
      if (node.nodeType === 1 && (node as Element).localName === 'tspan') {
        foundFirstTspan = true;
        const tspanX = parseFirstNumber((node as Element).getAttribute('x'));
        const tspanY = parseFirstNumber((node as Element).getAttribute('y'));

        if (x === null) { x = tspanX; }
        if (y === null) { y = tspanY; }

        break;
      }
      // Any non-tspan, non-whitespace child before a tspan makes this unresolvable.
      if (node.nodeType === 1) {
        return null;
      }
    }
    if (!foundFirstTspan || x === null || y === null) {
      return null;
    }
  }
  // Reject non-zero or invalid/multi-value dx/dy on <text>; allow zero-valued dx="0"/dy="0".
  // CSS line-height on <text> is a no-op in SVG and is allowed.
  if (
    ['rotate', 'textLength', 'data-paragraph-line-height'].some(name => element.hasAttribute(name)) ||
    ['x', 'y'].some(name => (element as SVGElement).style.getPropertyValue(name)) ||
    !isZeroOrAbsentOffset(element.getAttribute('dx')) ||
    !isZeroOrAbsentOffset(element.getAttribute('dy')) ||
    !isZeroOrAbsentOffset((element as SVGElement).style.getPropertyValue('dx')) ||
    !isZeroOrAbsentOffset((element as SVGElement).style.getPropertyValue('dy'))
  ) {
    return null;
  }

  type PendingLine = {
    starter: Element | null;
    runs: (Element | Text)[];
    dy: number | null;
    x: number | null;
    y: number | null;
  };
  const lines: PendingLine[] = [];
  let currentY = y;
  const hasFirstLineContent = () => lines.length > 0 && (lines[0].starter !== null || lines[0].runs.length > 0);

  const pushRun = (node: Element | Text) => {
    if (!lines.length) {
      lines.push({ starter: null, runs: [], dy: null, x: null, y });
    }
    lines[lines.length - 1].runs.push(node);
  };

  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === 8 || node.nodeType === 7) {
      continue;
    }
    if (node.nodeType === 3) {
      if (!hasNonXmlWhitespace(node.textContent)) {
        continue;
      }
      // Direct first-line text may follow the first positioned line as an inline fragment, for example <text><tspan x="..." dy="0" font-weight="700">Key:</tspan>Body text.
      // From the second line onward, separate lines with positioning tspan elements.
      if (lines.length > 1) {
        return null;
      }
      pushRun(node as Text);
      continue;
    }
    if (node.nodeType !== 1) {
      continue;
    }
    const span = node as Element;

    if (span.localName === 'a') {
      if (
        !isInlineTextSpan(span) ||
        span.querySelector('a') ||
        Array.from(span.attributes).some(attribute => attribute.name.startsWith('data-paragraph-'))
      ) {
        return null;
      }
      if (!lines.length) {
        lines.push({ starter: null, runs: [], dy: null, x: null, y });
      }
      lines[lines.length - 1].runs.push(span);
      continue;
    }

    if (
      span.localName !== 'tspan' ||
      ['dx', 'rotate', 'textLength', 'transform'].some(name => span.hasAttribute(name)) ||
      Array.from(span.attributes).some(attribute => attribute.name.startsWith('data-paragraph-')) ||
      ['x', 'y', 'dx', 'dy', 'line-height'].some(name => (span as SVGElement).style.getPropertyValue(name))
    ) {
      return null;
    }
    if (!Array.from(span.children).every(isInlineTextSpan)) {
      return null;
    }

    const hasY = span.hasAttribute('y');
    const hasDy = span.hasAttribute('dy');
    const hasX = span.hasAttribute('x');
    const spanX = hasX ? parseFirstNumber(span.getAttribute('x')) : null;

    if (hasY && hasDy) {
      return null;
    }
    if (hasX && (spanX === null || Math.abs(spanX - x) > 1e-6)) {
      return null;
    }

    if (hasY) {
      const spanY = parseFirstNumber(span.getAttribute('y'));

      if (spanY === null) {
        return null;
      }
      // tspan with y but no x: inherit x from <text> when available.
      const effectiveSpanX = hasX ? spanX : x;

      if (effectiveSpanX === null) {
        return null;
      }
      if (!hasFirstLineContent()) {
        if (Math.abs(spanY - y) > 1e-6) {
          return null;
        }
        currentY = spanY;
        lines.push({ starter: span, runs: [span], dy: 0, x: effectiveSpanX, y: spanY });
        continue;
      }
      const computedDy = spanY - currentY;

      if (computedDy <= 0 || !hasNonXmlWhitespace(span.textContent)) {
        return null;
      }
      currentY = spanY;
      lines.push({ starter: span, runs: [span], dy: computedDy, x: effectiveSpanX, y: spanY });
      continue;
    }

    const dy = hasDy ? parseFirstNumber(span.getAttribute('dy')) : 0;

    if (dy === null || dy < 0) {
      return null;
    }

    if (dy > 0) {
      // Subsequent line of code: Explicit x (consistent with <text>) and the first line already has content.
      if (!hasX || !hasFirstLineContent() || !hasNonXmlWhitespace(span.textContent)) {
        return null;
      }
      currentY += dy;
      lines.push({ starter: span, runs: [span], dy, x: spanX, y: currentY });
      continue;
    }
    if (hasX) {
      // dy=0 AND x: Only allow x as the first positioned row (tspan format).
      if (hasFirstLineContent()) {
        return null;
      }
      lines.push({ starter: span, runs: [span], dy, x: spanX, y: currentY });
      continue;
    }
    // The x and y values are not provided (or dy=0 and x is not specified). This rule applies to inline style fragments, placing them on the current line.
    if (!lines.length) {
      return null;
    }
    pushRun(span);
  }

  if (!lines.length) {
    return null;
  }

  const rawLines: SvgTextLine[] = lines.map(line => {
    if (line.starter) {
      const path = [Array.from(element.children).indexOf(line.starter)];

      return {
        starter: line.starter,
        starterPath: path,
        runs: line.runs,
        dy: line.dy,
        x: line.x,
        y: line.y,
        classifierFontSize: classifierFontSizeOf(element, line.starter),
        breakKind: 'first' as const,
        extraBefore: 0,
      };
    }

    return {
      starter: null,
      starterPath: null,
      runs: line.runs,
      dy: null,
      x: null,
      y: line.y,
      classifierFontSize: classifierFontSizeOf(element, null),
      breakKind: 'first' as const,
      extraBefore: 0,
    };
  });
  const positiveDys = rawLines
    .slice(1)
    .map(line => line.dy!)
    .filter(dy => dy > 0);

  if (!positiveDys.length) {
    // Multi-line (or inline style fragment): records the intention of line height, but no dy is writable.
    return { owner: element, lines: rawLines, baseLineHeight: null };
  }

  const base = Math.min(...positiveDys);
  const ownerFontSize = ownFontSize(element);

  if (ownerFontSize !== null && base > ownerFontSize * MAX_DY_MULTIPLIER + DY_TOLERANCE_PX) {
    return null;
  }

  for (let index = 1; index < rawLines.length; index++) {
    const line = rawLines[index];
    const dy = line.dy!;

    if (dy + DY_TOLERANCE_PX < base || dy > base * MAX_DY_MULTIPLIER + DY_TOLERANCE_PX) {
      return null;
    }
  }

  for (let index = 1; index < rawLines.length; index++) {
    const line = rawLines[index];
    const extra = Math.max(0, line.dy! - base);
    const reflowCandidate =
      Math.abs(extra) <= DY_TOLERANCE_PX &&
      !LIST_MARKER_RE.test(lineTextContent(line)) &&
      Math.abs(rawLines[index].classifierFontSize - rawLines[index - 1].classifierFontSize) <= 1e-6;
    const explicit = line.starter?.getAttribute(SOFT_BREAK_ATTR);
    const breakKind: 'line' | 'paragraph' =
      explicit === '0' ? 'paragraph' : explicit === '1' || reflowCandidate ? 'line' : 'paragraph';

    line.breakKind = breakKind;
    line.extraBefore = breakKind === 'paragraph' ? extra : 0;
  }

  return { owner: element, lines: rawLines, baseLineHeight: base };
}

/**
 * Use the given row dy sequence to reclassify. Use the same group as analyzeSvgTextLayout.
 * The rule is that dys corresponds to lines[1..] (with the first line of a file having dys=0 or no text in the first line not participating in the base).
 * Convert to write first, then call the pre-check to ensure that the number of lines, paragraph types, and additional spacing are not altered.
 */
export function decideLineLayout(owner: Element, lines: SvgTextLine[], dys: number[]): LineLayoutDecision {
  const base = Math.min(...dys);
  const ownerFontSize = ownFontSize(owner);

  if (ownerFontSize !== null && base > ownerFontSize * MAX_DY_MULTIPLIER + DY_TOLERANCE_PX) {
    throw new Error('行距超出导出器允许的字号倍数上限');
  }
  const tests = dys.map((dy, index) => {
    if (dy + DY_TOLERANCE_PX < base || dy > base * MAX_DY_MULTIPLIER + DY_TOLERANCE_PX) {
      throw new Error('换算后的行距会改变导出器的换行识别');
    }
    const line = lines[index + 1];
    const previous = lines[index];
    const extra = Math.max(0, dy - base);
    const reflowCandidate =
      Math.abs(extra) <= DY_TOLERANCE_PX &&
      !LIST_MARKER_RE.test(lineTextContent(line)) &&
      Math.abs(line.classifierFontSize - previous.classifierFontSize) <= 1e-6;
    const explicit = line.starter?.getAttribute(SOFT_BREAK_ATTR);
    const breakKind: 'line' | 'paragraph' =
      explicit === '0' ? 'paragraph' : explicit === '1' || reflowCandidate ? 'line' : 'paragraph';

    return { dy, extraBefore: breakKind === 'paragraph' ? extra : 0, breakKind };
  });

  return { base, tests };
}

/** Restore the properties of a set of elements to their current values; conform to the undo convention of an edit session. */
export function snapshotAttributes(elements: readonly Element[], names: readonly string[]): () => void {
  const restores = elements.map(element => restoreAttributes(element, [...names]));

  return () => restores.forEach(restore => restore());
}
