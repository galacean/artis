import { PPTElementEditError } from '../../types';
import { assertEditable, readOnlyReason } from '../svg-elements';
import {
  analyzeSvgTextLayout,
  classifierFontSizeOf,
  formatSvgNumber,
  parseFirstNumber,
} from './svg-text-layout';
import type { SvgTextLine } from './svg-text-layout';

const unsupported = '当前多行文字包含复杂排版，暂不支持整体编辑';
const BLANK_LINE_TEXT = '\u00A0';

type TextLine = { line: SvgTextLine; value: string };

function hasNonXmlWhitespace(value: string | null | undefined): boolean {
  return Boolean(value && value.replace(/[ \t\r\n]+/g, ''));
}

function lineText(line: SvgTextLine): string {
  const raw = line.runs.map(run => run.textContent ?? '').join('');

  return raw === BLANK_LINE_TEXT || !raw.replace(/\u00A0/g, '') ? '' : raw;
}

function extractFallbackTextLines(element: Element): SvgTextLine[] | undefined {
  if (element.localName !== 'text' || element.childElementCount === 0) {return undefined;}
  if (
    readOnlyReason(element) !== undefined ||
    element.hasAttribute('data-pptx-inline-formula') ||
    element.querySelector('[data-pptx-inline-formula], [data-pptx-native-ref], [data-pptx-ref]')
  ) {
    return undefined;
  }
  const descendants = Array.from(element.querySelectorAll('*'));

  if (descendants.some(child => !['tspan', 'a'].includes(child.localName) || readOnlyReason(child) !== undefined)) {
    return undefined;
  }

  const rootX = parseFirstNumber(element.getAttribute('x'));
  let currentY = parseFirstNumber(element.getAttribute('y'));
  const lines: SvgTextLine[] = [];

  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === 8 || node.nodeType === 7) {
      continue;
    }
    if (node.nodeType === 3) {
      if (!hasNonXmlWhitespace(node.textContent)) {
        continue;
      }
      if (!lines.length) {
        lines.push({
          starter: null,
          starterPath: null,
          runs: [node as Text],
          dy: null,
          x: rootX,
          y: currentY,
          classifierFontSize: classifierFontSizeOf(element, null),
          breakKind: 'first',
          extraBefore: 0,
        });
      } else {
        lines[lines.length - 1].runs.push(node as Text);
      }
      continue;
    }
    if (node.nodeType !== 1) {
      continue;
    }
    const child = node as Element;

    if (child.localName === 'a') {
      if (!lines.length) {
        lines.push({
          starter: null,
          starterPath: null,
          runs: [child],
          dy: null,
          x: rootX,
          y: currentY,
          classifierFontSize: classifierFontSizeOf(element, null),
          breakKind: 'first',
          extraBefore: 0,
        });
      } else {
        lines[lines.length - 1].runs.push(child);
      }
      continue;
    }

    const hasY = child.hasAttribute('y');
    const spanY = hasY ? parseFirstNumber(child.getAttribute('y')) : null;
    const hasDy = child.hasAttribute('dy');
    const spanDy = hasDy ? parseFirstNumber(child.getAttribute('dy')) : null;
    const spanX = parseFirstNumber(child.getAttribute('x'));

    // Preserve exporter compatibility for imported empty positioned break-only tspans.
    if ((hasY || (spanDy !== null && Math.abs(spanDy) > 1e-6)) && !hasNonXmlWhitespace(child.textContent)) {
      return undefined;
    }

    const movesVertically =
      (spanY !== null && (currentY === null || Math.abs(spanY - currentY) > 1e-6)) ||
      (spanDy !== null && Math.abs(spanDy) > 1e-6);

    if (!lines.length) {
      const nextY = spanY ?? (spanDy !== null && currentY !== null ? currentY + spanDy : currentY);

      currentY = nextY;
      lines.push({
        starter: child,
        starterPath: [Array.from(element.children).indexOf(child)],
        runs: [child],
        dy: spanDy ?? 0,
        x: spanX ?? rootX,
        y: currentY,
        classifierFontSize: classifierFontSizeOf(element, child),
        breakKind: 'first',
        extraBefore: 0,
      });
    } else if (movesVertically) {
      const computedDy = spanY !== null && currentY !== null ? spanY - currentY : spanDy;

      if (spanY !== null) {
        currentY = spanY;
      } else if (spanDy !== null && currentY !== null) {
        currentY += spanDy;
      }
      lines.push({
        starter: child,
        starterPath: [Array.from(element.children).indexOf(child)],
        runs: [child],
        dy: computedDy,
        x: spanX ?? rootX,
        y: currentY,
        classifierFontSize: classifierFontSizeOf(element, child),
        breakKind: 'paragraph',
        extraBefore: 0,
      });
    } else {
      lines[lines.length - 1].runs.push(child);
    }
  }

  return lines.length ? lines : undefined;
}

function textLines(element: Element): TextLine[] | undefined {
  const layout = analyzeSvgTextLayout(element);
  const rawLines =
    layout && (layout.lines.length >= 2 || element.childElementCount > 0)
      ? layout.lines
      : extractFallbackTextLines(element);

  return rawLines?.map(line => ({ line, value: lineText(line) }));
}

/** Read SVG text containing multiple text segments or multi-line layouts. */
export function readPPTMultilineText(element: Element): string | undefined {
  return textLines(element)
    ?.map(line => line.value)
    .join('\n');
}

export function inspectMultilineText(element: Element): { value: string | null; disabledReason?: string } {
  const reason = readOnlyReason(element);
  const value = readPPTMultilineText(element);

  return reason !== undefined || value === undefined
    ? { value: null, disabledReason: reason ?? unsupported }
    : { value };
}

function textLeaves(element: Element): Text[] {
  const leaves: Text[] = [];

  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === 3) {leaves.push(node as Text);} else if (node.nodeType === 1 && ['tspan', 'a'].includes((node as Element).localName)) {leaves.push(...textLeaves(node as Element));} else {throw new PPTElementEditError('TEXT', unsupported);}
  }

  return leaves;
}

function writeRunText(run: Element | Text, value: string): void {
  if (run.nodeType === 3) {
    (run as Text).data = value;

    return;
  }
  const element = run as Element;

  if (!['tspan', 'a'].includes(element.localName)) {
    throw new PPTElementEditError('TEXT', unsupported);
  }
  const leaves = textLeaves(element);

  if (!leaves.length) {
    element.appendChild(element.ownerDocument.createTextNode(value));

    return;
  }
  const characters = Array.from(value);
  let offset = 0;

  leaves.forEach(leaf => {
    const length = Array.from(leaf.data).length;

    leaf.data = characters.slice(offset, offset + length).join('');
    offset += length;
  });
  if (offset < characters.length) {
    leaves[leaves.length - 1].data += characters.slice(offset).join('');
  }
}

function writeLineText(line: SvgTextLine, value: string): void {
  const characters = Array.from(value);
  const runs = line.runs;

  if (runs.length === 1) {
    writeRunText(runs[0], value);

    return;
  }
  let offset = 0;

  runs.forEach(run => {
    const length = Array.from(run.textContent ?? '').length;
    const chunk = characters.slice(offset, offset + length).join('');

    writeRunText(run, chunk);
    offset += length;
  });
  const remainder = characters.slice(offset).join('');

  if (remainder) {writeRunText(runs[runs.length - 1], (runs[runs.length - 1].textContent ?? '') + remainder);}
}

function cloneLineStarter(
  line: SvgTextLine,
  value: string,
  nextY?: number,
  fallbackStep?: number,
  fallbackX?: number,
): Element {
  const starter = line.starter;

  if (!starter || starter.localName !== 'tspan') {
    throw new PPTElementEditError('TEXT', '当前文字没有可确定的多行行距，不能新增行');
  }
  const clone = starter.cloneNode(true) as Element;

  clone.removeAttribute('id');
  ['data-paragraph-soft-break', 'data-paragraph-line-break', 'data-paragraph-space-before'].forEach(name =>
    clone.removeAttribute(name),
  );
  if (clone.hasAttribute('y')) {
    if (nextY === undefined || !Number.isFinite(nextY)) {
      throw new PPTElementEditError('TEXT', '当前文字没有可确定的多行行距，不能新增行');
    }
    clone.setAttribute('y', formatSvgNumber(nextY));
  } else {
    const existingDy = Number.parseFloat(clone.getAttribute('dy') ?? '');

    if (!Number.isFinite(existingDy) || existingDy <= 0) {
      if (fallbackStep === undefined || !Number.isFinite(fallbackStep) || fallbackStep <= 0) {
        throw new PPTElementEditError('TEXT', '当前文字没有可确定的多行行距，不能新增行');
      }
      clone.setAttribute('dy', formatSvgNumber(fallbackStep));
    }
    if (!clone.hasAttribute('x') && fallbackX !== undefined && Number.isFinite(fallbackX)) {
      clone.setAttribute('x', formatSvgNumber(fallbackX));
    }
  }
  writeRunText(clone, value);

  return clone;
}

function createFallbackLineStarter(element: Element, value: string, x: number | undefined, dy: number): Element {
  const span = element.ownerDocument.createElementNS(element.namespaceURI, 'tspan');

  if (x !== undefined && Number.isFinite(x)) {
    span.setAttribute('x', formatSvgNumber(x));
  }
  span.setAttribute('dy', formatSvgNumber(dy));
  span.textContent = value;

  return span;
}

export function applyMultilineText(element: Element, value: string | number | null): void {
  assertEditable(element);
  const lines = textLines(element);

  if (!lines) {throw new PPTElementEditError('TEXT', unsupported);}
  const text = typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : '';
  const next = text.split('\n');

  if (text.length > 5000) {throw new PPTElementEditError('TEXT', '文字内容不能超过 5000 个字符');}
  if (!next.length || next.every(line => !line.replace(/\u00A0/g, '').trim())) {
    const removals = lines.slice(1);

    if (removals.some(line => !line.line.starter)) {
      throw new PPTElementEditError('TEXT', '只能删除末尾的定位行，首行内容不能直接删除');
    }
    // Keep a non-breaking space when a <tspan> starter or multi-run line is cleared
    // so the element preserves its layout, bounding box, and editability while rendering blank.
    writeLineText(lines[0].line, lines[0].line.starter || lines[0].line.runs.length > 1 ? BLANK_LINE_TEXT : '');
    removals.forEach(line => line.line.runs.forEach(run => run.parentNode?.removeChild(run)));

    return;
  }
  const encoded = next.map(line => (line.trim() ? line : BLANK_LINE_TEXT));

  if (encoded.length === lines.length) {
    lines.forEach((line, index) => writeLineText(line.line, encoded[index]));

    return;
  }
  if (encoded.length < lines.length) {
    if (encoded.length < 1) {throw new PPTElementEditError('TEXT', '至少需要保留一行文字');}
    const removals = lines.slice(encoded.length);

    if (removals.some(line => !line.line.starter)) {
      throw new PPTElementEditError('TEXT', '只能删除末尾的定位行，首行内容不能直接删除');
    }
    lines.slice(0, encoded.length).forEach((line, index) => writeLineText(line.line, encoded[index]));
    removals.forEach(line => line.line.runs.forEach(run => run.parentNode?.removeChild(run)));

    return;
  }

  const last = lines.at(-1);

  if (!last) {throw new PPTElementEditError('TEXT', '当前文字没有可确定的多行行距，不能新增行');}
  const lastNode = last.line.runs.at(-1);

  if (!lastNode) {throw new PPTElementEditError('TEXT', '当前文字没有可确定的多行行距，不能新增行');}
  lines.forEach((line, index) => writeLineText(line.line, encoded[index]));
  let anchor: Node = lastNode;
  let cursorY = last.line.y;
  const fallbackStep = Math.round((last.line.classifierFontSize || 16) * 1.4 * 100) / 100;
  const step = last.line.dy !== null && last.line.dy > 0 ? last.line.dy : fallbackStep;
  const fallbackX = last.line.x ?? lines[0]?.line.x ?? parseFirstNumber(element.getAttribute('x')) ?? undefined;

  encoded.slice(lines.length).forEach(line => {
    const nextY = cursorY !== null ? cursorY + step : undefined;
    const clone = last.line.starter
      ? cloneLineStarter(last.line, line, nextY, step, fallbackX)
      : createFallbackLineStarter(element, line, fallbackX, step);

    if (nextY !== undefined) {
      cursorY = nextY;
    }
    anchor.parentNode?.insertBefore(clone, anchor.nextSibling);
    anchor = clone;
  });
}
