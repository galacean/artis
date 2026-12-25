import { captureElementEditorSnapshot, readElementEditState } from '@galacean/design-system/element-editor';
import type {
  ElementEditorMutation,
  ElementEditorValue,
  ElementMutationOptions,
} from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../../types';
import { PPT_FIELD_HANDLERS } from '../field-handlers';
import { readPPTMultilineText } from './multiline-text';
import { normalizePPTTextSpacing } from './text-advance';
import { clampPPTFontSize, clampPPTLetterSpacing } from './spacing-limits';
import { textLeaves } from './text-leaves';
import type { TextLeaf, TextRange } from './text-leaves';
import { applyRangeLineHeight, preventLineOverlap, selectedTextLines } from './range-line-height';
import { reflowText } from './reflow-text';

export const properties: ReadonlyMap<string, string> = new Map([
  ['textFill', 'fill'],
  ['fontSize', 'font-size'],
  ['fontWeight', 'font-weight'],
  ['fontFamily', 'font-family'],
  ['letterSpacing', 'letter-spacing'],
  ['fontStyle', 'font-style'],
  ['textDecoration', 'text-decoration'],
]);

export function selectedLeaves(leaves: TextLeaf[], range: TextRange) {
  return leaves.filter(({ start, end }) => start < range.end && end > range.start);
}

/** A block of text with the same style. */
export type StyleRun = TextRange & { value: string };

function isolate({ node, start, end }: TextLeaf, range: TextRange) {
  const parent = node.parentElement!;

  if (range.start <= start && range.end >= end && parent.localName === 'tspan' && parent.childNodes.length === 1) {
    return parent;
  }
  if (range.end < end) {
    node.splitText(range.end - start);
  }
  const text = range.start > start ? node.splitText(range.start - start) : node;
  const span = node.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'tspan');

  text.replaceWith(span);
  span.append(text);

  return span;
}

// Do not merge nodes that have positioning, links, IDs, classes, or business attributes.
const mergeable = new Set([...properties.values(), 'fill-opacity']);

function mergeNeighbors(span: Element) {
  if (
    span.childElementCount ||
    !span
      .getAttributeNames()
      .every(name =>
        name === 'style'
          ? Array.from((span as SVGElement).style).every(key => mergeable.has(key))
          : mergeable.has(name),
      )
  ) {
    return;
  }
  for (const sibling of [span.previousSibling, span.nextSibling]) {
    if (sibling?.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }
    const other = sibling as Element;

    if (other.childElementCount || !span.cloneNode(false).isEqualNode(other.cloneNode(false))) {
      continue;
    }
    if (other === span.previousSibling) {
      span.prepend(...Array.from(other.childNodes));
    } else {
      span.append(...Array.from(other.childNodes));
    }
    other.remove();
    span.normalize();
  }
}

function changeText(
  root: Element,
  label: string,
  snapshotOptions: ElementMutationOptions,
  change: () => void,
): ElementEditorMutation | undefined {
  const before = readElementEditState(root, snapshotOptions);
  const undo = captureElementEditorSnapshot([root], snapshotOptions);

  try {
    change();
    normalizePPTTextSpacing(root);
    if (before.content === readElementEditState(root, snapshotOptions).content) {
      return;
    }

    return {
      element: root,
      elements: [root],
      label,
      beforeStates: new Map([[root, before]]),
      undo,
      redo: captureElementEditorSnapshot([root], snapshotOptions),
    };
  } catch (error) {
    undo();
    throw error;
  }
}

/** Perform a single replacement operation on the text. */
export type TextEdit = TextRange & { text: string };

export function replaceRangeText(
  root: Element,
  before: string,
  next: string,
  edits: readonly TextEdit[],
  snapshotOptions: ElementMutationOptions = {},
) {
  if (before === next) {
    return;
  }
  if (next.length > 5000) {
    throw new PPTElementEditError('TEXT', '文字内容不能超过 5000 个字符');
  }
  const leaves = textLeaves(root, before);

  if (!leaves.length && before.replace(/\n/g, '')) {
    return;
  }

  return changeText(root, '文字内容', snapshotOptions, () => writeEdits(root, leaves, before, next, edits));
}

export function previewRangeText(root: Element, before: string, next: string, edits: readonly TextEdit[]) {
  const leaves = textLeaves(root, before);

  if (!leaves.length && before.replace(/\n/g, '')) {
    return false;
  }
  writeEdits(root, leaves, before, next, edits);
  normalizePPTTextSpacing(root);

  return true;
}

function changesLines(before: string, next: string, edits: readonly TextEdit[]) {
  const blankLine = /(^|\n)(\n|$)/;

  if (blankLine.test(before) || blankLine.test(next)) {
    return true;
  }
  if (!before.includes('\n')) {
    return edits.some(edit => edit.text.includes('\n'));
  }
  let value = before;

  for (const { start, end, text } of edits) {
    if (text.includes('\n') || value.slice(start, end).includes('\n')) {
      return true;
    }
    value = value.slice(0, start) + text + value.slice(end);
  }

  return false;
}

function writeEdits(root: Element, leaves: TextLeaf[], before: string, next: string, edits: readonly TextEdit[]) {
  if (root.localName === 'text' && changesLines(before, next, edits)) {
    reflowText(root, leaves, before, next, edits);

    return;
  }
  let deleted: TextLeaf | undefined;

  // Each input record locates relative to the previous input. Retain the cleared terminal nodes to display the input field.
  for (const { start, end, text } of edits) {
    let offset = 0;
    let inserted = false;
    const preferred = deleted && start >= deleted.start && start <= deleted.end ? deleted : undefined;

    deleted = undefined;

    for (const leaf of leaves) {
      const from = Math.max(0, start - leaf.start);
      const to = Math.min(leaf.node.length, end - leaf.start);
      const hit = start === end ? !inserted && from === to && (!preferred || preferred === leaf) : from < to;

      leaf.start += offset;
      if (hit) {
        const insert = inserted ? '' : text;

        if (!inserted && !text) {
          deleted = leaf;
        }
        leaf.node.replaceData(from, to - from, insert);
        inserted = true;
        offset += insert.length - (to - from);
      }
      leaf.end += offset;
    }
  }
  if ((root.childElementCount ? readPPTMultilineText(root) : root.textContent) !== next) {
    throw new PPTElementEditError('TEXT', '当前排版不支持此文字修改');
  }
}

export function applyRangeStyle(
  root: Element,
  text: string,
  selection: TextRange,
  key: string,
  value: ElementEditorValue,
  restore?: readonly StyleRun[],
  snapshotOptions: ElementMutationOptions = {},
) {
  if (selection.start >= selection.end || selection.start < 0 || selection.end > text.length) {
    return;
  }
  if (key === 'lineHeight') {
    return changeText(root, '选中行:行高', snapshotOptions, () => {
      for (const part of restore ?? [{ ...selection, value }]) {
        applyRangeLineHeight(root, text, part, part.value);
      }
    });
  }
  const property = properties.get(key);

  if (!property) {
    return;
  }
  if (key === 'fontSize' && value !== null && Number.parseFloat(String(value)) <= 0) {
    throw new RangeError('字号必须大于零');
  }
  // DOM offset can be placed between the proxy pairs of emoji, and half a character cannot be written into XML individually.
  const range = {
    start: selection.start - Number(/[\uDC00-\uDFFF]/.test(text.charAt(selection.start))),
    end: selection.end + Number(/[\uDC00-\uDFFF]/.test(text.charAt(selection.end))),
  };
  const binding = {
    kind: 'handler',
    name: 'ppt.text-style',
    property,
  } as const;
  const handler = PPT_FIELD_HANDLERS[binding.name];

  return changeText(root, `选中文字:${key}`, snapshotOptions, () => {
    const before =
      key === 'fontSize' && text.includes('\n')
        ? selectedTextLines(root, text, { start: 0, end: text.length })
        : undefined;
    const touched: Element[] = [];

    for (const part of restore ?? [{ ...range, value }]) {
      const leaves = selectedLeaves(textLeaves(root, text), part);

      if (!leaves.length) {
        continue;
      }
      const targets =
        part.start === 0 && part.end === text.length && key !== 'textDecoration'
          ? [root]
          : leaves.map(leaf => isolate(leaf, part));
      const next = part.value === '' ? null : part.value;
      const safeValue =
        key === 'letterSpacing'
          ? clampPPTLetterSpacing(targets, next)
          : key === 'fontSize'
            ? clampPPTFontSize(targets, next)
            : next;

      for (const target of targets) {
        const reason = handler.validate?.(target, safeValue, binding);

        if (reason) {
          throw new PPTElementEditError('VALUE', reason);
        }
        // The entire frame decoration is applied to the root element; fragment editing is applied to the tspan that has been split.
        if (key === 'textDecoration') {
          (target as SVGElement).style.removeProperty('text-decoration');
          target.setAttribute(property, String(safeValue || 'none'));
        } else {
          handler.apply(target, safeValue, binding, snapshotOptions);
        }
      }
      touched.push(...targets);
    }
    if (before) {
      preventLineOverlap(root, text, range, before);
    }
    for (const target of touched) {
      if (target !== root && root.contains(target)) {
        mergeNeighbors(target);
      }
    }
    if (root.childElementCount && readPPTMultilineText(root) !== text) {
      throw new PPTElementEditError('TEXT', '当前文字排版不支持局部调整');
    }
  });
}
