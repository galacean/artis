/// <reference lib="es2022.intl" />
import { textLeaves } from '../element-editing/text/editing';
import type { TextRange } from '../element-editing/text/editing';

/** Start the text editor with viewport coordinates and click count. */
export interface TextPoint {
  clientX: number;
  clientY: number;
  detail: number;
}

/** @hidden */
export function currentLine(text: string, index: number): TextRange {
  const end = text.indexOf('\n', index);

  return {
    start: text.slice(0, index).lastIndexOf('\n') + 1,
    end: end < 0 ? text.length : end,
  };
}

const words = Intl.Segmenter && new Intl.Segmenter('zh', { granularity: 'word' });
const graphemes = Intl.Segmenter && new Intl.Segmenter('zh', { granularity: 'grapheme' });

/** @hidden */
export function countTextGraphemes(text: string): number {
  if (!graphemes) {
    return Array.from(text.replace(/\n/g, '')).length;
  }
  let count = 0;

  for (const { segment } of graphemes.segment(text)) {
    if (segment !== '\n') {
      count++;
    }
  }

  return count;
}

type Cell = TextRange & { box: DOMRect };

/** Measure SVG glyph positions with DOM Range, avoiding average-width estimates and logical newlines in node offsets. @hidden */
export function createTextHitMap(root: Element, text: string) {
  const doc = root.ownerDocument;
  const measure = doc.createRange();
  const cells: Cell[] = [];

  if (!graphemes || !measure.getBoundingClientRect) {
    return;
  }
  const leaves = textLeaves(root, text);

  for (const { node, start } of leaves) {
    for (const { segment, index } of graphemes.segment(node.data)) {
      measure.setStart(node, index);
      measure.setEnd(node, index + segment.length);
      const box = measure.getBoundingClientRect?.();

      if (!box?.height) {
        continue;
      }
      cells.push({
        start: start + index,
        end: start + index + segment.length,
        box,
      });
    }
  }
  // Empty lines use standalone NBSP placeholders excluded from logical text; carets still require their actual glyph bounds.
  const emptyLines = Array.from(text.matchAll(/^$/gm), match => match.index);

  if (emptyLines.length) {
    const content = new Set(leaves.map(({ node }) => node));
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let index = 0;

    while (index < emptyLines.length && walker.nextNode()) {
      const node = walker.currentNode as Text;

      if (node.data !== '\u00a0' || content.has(node)) {
        continue;
      }
      const start = emptyLines[index++];

      measure.selectNodeContents(node);
      const box = measure.getBoundingClientRect();

      if (box.height) {
        cells.push({ start, end: start, box });
      }
    }
    cells.sort((a, b) => a.start - b.start);
  }
  if (!cells.length) {
    return;
  }
  const distance = (cell: Cell, x: number, y: number) => {
    const { left, right, top, bottom } = cell.box;
    const dx = Math.max(left - x, 0, x - right);
    const dy = Math.max(top - y, 0, y - bottom);

    // Blank lines at the end of a line are considered to be part of the same line; vertical matching is prioritized, followed by finding the closest insertion point.
    return dy * 10000 + dx;
  };

  return {
    hit({ clientX: x, clientY: y, detail }: TextPoint) {
      const cell = cells.reduce((best, item) => (distance(item, x, y) < distance(best, x, y) ? item : best));

      if (cell.start === cell.end) {
        return { start: cell.start, end: cell.end };
      }
      if (detail >= 3) {
        return currentLine(text, cell.start);
      }
      if (detail === 2) {
        const word = words.segment(text).containing(cell.start);

        if (word) {
          return { start: word.index, end: word.index + word.segment.length };
        }
      }
      const i = x < (cell.box.left + cell.box.right) / 2 ? cell.start : cell.end;

      return { start: i, end: i };
    },
    paint(layer: HTMLElement, range: TextRange) {
      const origin = layer.getBoundingClientRect();
      const caret = range.start === range.end;
      const selected = caret
        ? [
            cells.find(c => c.start === range.start) ??
              cells.find(c => c.end >= range.start) ??
              cells[cells.length - 1],
          ]
        : cells.filter(c => c.start !== c.end && c.start < range.end && c.end > range.start);
      const marks: HTMLElement[] = [];

      for (const cell of selected) {
        const { box } = cell;
        const mark = doc.createElement('span');

        mark.className = caret ? 'ppt-text-caret' : 'ppt-text-highlight';
        Object.assign(mark.style, {
          position: 'absolute',
          left: `${(caret && range.start > cell.start ? box.right : box.left) - origin.left}px`,
          top: `${box.top - origin.top}px`,
          width: caret ? '1.5px' : `${box.width}px`,
          height: `${box.height}px`,
        });
        marks.push(mark);
      }
      layer.replaceChildren(...marks);
    },
  };
}

/** @hidden */
export function setTextSelection(proxy: HTMLElement, anchor: number, focus: number): void {
  const doc = proxy.ownerDocument;
  const point = (position: number): [Node, number] => {
    const walker = doc.createTreeWalker(proxy, NodeFilter.SHOW_TEXT);
    let offset = 0;

    while (walker.nextNode()) {
      const text = walker.currentNode as Text;

      if (position <= offset + text.length) {
        return [text, position - offset];
      }
      offset += text.length;
    }

    return [proxy, proxy.childNodes.length];
  };

  doc.getSelection()?.setBaseAndExtent(...point(anchor), ...point(focus));
}
