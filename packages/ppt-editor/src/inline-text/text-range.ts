import type {
  ElementEditorMutation,
  ElementEditorValue,
  ElementMutationOptions,
} from '@galacean/design-system/element-editor';
import { readPPTPaint, readPPTStyleValue } from '../element-editing/style-value';
import {
  applyRangeStyle as applyStyle,
  lineHeightRuns,
  properties,
  replaceRangeText as replaceText,
  selectedLeaves,
  textLeaves,
} from '../element-editing/text/editing';
import type { StyleRun, TextEdit, TextRange } from '../element-editing/text/editing';
import { diffTextEdit } from './text-input';
export { textLeaves } from '../element-editing/text/editing';
export type { StyleRun, TextRange } from '../element-editing/text/editing';

/** Replace text within a specified range, preserving other content. */
export function replaceRangeText(
  root: Element,
  before: string,
  next: string,
  edits?: readonly TextEdit[],
  options?: ElementMutationOptions,
) {
  if (before === next) {
    return;
  }

  return replaceText(root, before, next, edits ?? [diffTextEdit(before, next)], options);
}

/** Apply text styles to a specified range, preserving the character styles outside the range (lineHeight is handled for the selected line). */
export function applyRangeStyle(
  root: Element,
  text: string,
  range: TextRange,
  key: string,
  value: ElementEditorValue,
  restore?: readonly StyleRun[],
  options?: ElementMutationOptions,
) {
  return applyStyle(root, text, range, key, value, restore, options);
}

/** Read the styles used in the given text range. */
export function readRangeStyles(root: Element, text: string, range: TextRange) {
  const leaves = selectedLeaves(textLeaves(root, text), range);
  const values: Record<string, ElementEditorValue> = {};
  const mixed = new Set<string>();
  const runs: Record<string, StyleRun[]> = {};
  const add = (key: string, parts: StyleRun[]) => {
    const first = parts[0]?.value ?? null;

    if (parts.some(part => part.value !== first)) {
      mixed.add(key);
    }
    values[key] = mixed.has(key) ? null : first;
    runs[key] = parts;
  };

  for (const [key, property] of properties) {
    const parts: StyleRun[] = [];

    for (const leaf of leaves) {
      const target = leaf.node.parentElement!;
      let value = property === 'fill' ? readPPTPaint(target, property) : readPPTStyleValue(target, property);

      if (key === 'fontSize') {
        value = value.replace(/px$/, '');
      }
      if (key === 'letterSpacing' && value === 'normal') {
        value = '';
      }
      const start = Math.max(range.start, leaf.start);
      const end = Math.min(range.end, leaf.end);
      const last = parts[parts.length - 1];

      if (last?.end === start && last.value === value) {
        last.end = end;
      } else {
        parts.push({ start, end, value });
      }
    }
    add(key, parts);
  }
  const heights = lineHeightRuns(root, text, range);

  if (heights.length) {
    add('lineHeight', heights);
  }

  return { values, mixed, runs };
}

/** Range information for selecting the range of text during inline editing. */
export interface InlineSelection {
  range: TextRange;
  scope: string;
  lineScope: string;
  initial?: ReturnType<typeof readRangeStyles>;
  styles: ReturnType<typeof readRangeStyles>;
  apply: (
    key: string,
    value: ElementEditorValue,
    restore?: boolean,
  ) => ElementEditorMutation | undefined;
}

/** Share the selection between the iframe's canvas and the host panel when editing the same text object. @hidden */
export const inlineSelections = new WeakMap<Element, InlineSelection>();
/** @hidden */
export const selectionEvent = 'ppt-text-range-change';
/** @hidden */
export function publishSelection(element: Element, selection?: InlineSelection): void {
  if (selection) {
    inlineSelections.set(element, selection);
  } else {
    inlineSelections.delete(element);
  }
  element.dispatchEvent(new Event(selectionEvent));
}
