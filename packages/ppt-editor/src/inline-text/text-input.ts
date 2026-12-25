import type { TextEdit, TextRange } from '../element-editing/text/editing';
export type { TextEdit } from '../element-editing/text/editing';

type InputRange = TextRange & { inputType: string };

function inputRange(proxy: HTMLElement, event: InputEvent): InputRange | undefined {
  const doc = proxy.ownerDocument;
  const selection = doc.getSelection();
  const target = event.getTargetRanges?.()[0] ?? (selection?.rangeCount ? selection.getRangeAt(0) : undefined);

  if (!target || !proxy.contains(target.startContainer) || !proxy.contains(target.endContainer)) {
    return;
  }
  const prefix = doc.createRange();

  prefix.selectNodeContents(proxy);
  prefix.setEnd(target.startContainer, target.startOffset);
  const start = prefix.toString().length;

  prefix.setStart(target.startContainer, target.startOffset);
  prefix.setEnd(target.endContainer, target.endOffset);

  return {
    start,
    end: start + prefix.toString().length,
    inputType: event.inputType,
  };
}

function editAt(before: string, next: string, range: InputRange): TextEdit | undefined {
  let { start, end } = range;
  const removed = before.length - next.length;

  if (start === end && removed > 0) {
    if (range.inputType.endsWith('Backward')) {
      start -= removed;
    }
    if (range.inputType.endsWith('Forward')) {
      end += removed;
    }
  }
  const tail = end - removed;

  if (
    start < 0 ||
    tail < start ||
    end > before.length ||
    !next.startsWith(before.slice(0, start)) ||
    !next.endsWith(before.slice(end))
  ) {
    return;
  }

  return { start, end, text: next.slice(start, tail) };
}

/** Without beforeinput, compare only adjacent inputs so multiple edits cannot collapse into one segment. @hidden */
export function diffTextEdit(before: string, next: string, range?: TextRange): TextEdit {
  if (range) {
    const edit = editAt(before, next, { ...range, inputType: '' });

    if (edit) {
      return edit;
    }
  }
  let start = 0;

  while (start < before.length && before[start] === next[start]) {
    start++;
  }
  let end = before.length;
  let tail = next.length;

  while (end > start && tail > start && before[end - 1] === next[tail - 1]) {
    end--;
    tail--;
  }
  // Two supplementary-plane characters, such as emoji, may share a high surrogate; never split within a surrogate pair.
  if (/[\uDC00-\uDFFF]/.test(before.charAt(start))) {
    start--;
  }
  if (/[\uDC00-\uDFFF]/.test(before.charAt(end))) {
    end++;
    tail++;
  }

  return { start, end, text: next.slice(start, tail) };
}

/** Remove the cursor placeholder at the end of the `plaintext-only` text, which could be a nested `<br>` element or a standalone line break text node. @hidden */
export function readInputText(proxy: HTMLElement): string {
  const text = (proxy.innerText ?? proxy.textContent ?? '').replace(/\r\n?/g, '\n');

  if (!text.endsWith('\n')) {
    return text;
  }
  let tail: Node = proxy;

  while (tail.lastChild) {
    tail = tail.lastChild;
  }
  const placeholder = tail.nodeName === 'BR' || tail.nodeValue === '\n';

  return placeholder ? text.slice(0, -1) : text;
}

/** @hidden */
export function createTextInputTracker(proxy: HTMLElement, initial: string) {
  let original = initial;
  let previous = initial;
  let edits: TextEdit[] = [];
  let pending: InputRange | undefined;
  const onBeforeInput = (event: InputEvent) => {
    pending = inputRange(proxy, event);
  };

  proxy.addEventListener('beforeinput', onBeforeInput);

  return {
    record(next: string): TextEdit[] {
      const range = pending;

      pending = undefined;
      if (next === previous) {
        return edits;
      }
      if (next === original) {
        edits = [];
      } else {
        const edit = (range && editAt(previous, next, range)) ?? diffTextEdit(previous, next);

        edits.push(edit);
      }
      previous = next;

      return edits;
    },
    reset(text: string) {
      original = text;
      previous = text;
      pending = undefined;
      edits = [];
    },
    dispose() {
      proxy.removeEventListener('beforeinput', onBeforeInput);
    },
  };
}
