import { PPTElementEditError } from '../../types';
import { readPPTMultilineText } from './multiline-text';
import { layout } from './range-line-height';
import type { TextLeaf } from './text-leaves';
import type { TextEdit } from './text-range';

type Source = { node: Node; line: number };

function unsupported(): never {
  throw new PPTElementEditError('TEXT', '当前文字排版不支持此修改');
}

// Preserve provenance for every UTF-16 position. Newlines define segments; new lines must not inherit old styles by ordinal index.
export function reflowText(root: Element, leaves: TextLeaf[], before: string, next: string, edits: readonly TextEdit[]) {
  const lines = layout(root, before);

  if (
    (before.includes('\n') && !lines) ||
    root.matches('[rotate],[textLength]') ||
    root.querySelector(
      '[rotate],[textLength],[transform],tspan :is([x],[y],[dy]),[data-pptx-inline-formula],[data-pptx-native-ref],[data-pptx-ref]',
    )
  ) {
    unsupported();
  }
  const first = lines?.[0]?.starter ?? (root.firstChild?.nodeType === 1 ? root.firstElementChild : null) ?? root;
  const sources: Source[] = [];
  let index = 0;

  for (const leaf of leaves) {
    while (lines?.[index + 1] && lines[index + 1].start <= leaf.start) {
      index++;
    }
    const source = { node: leaf.node, line: index };

    for (let i = leaf.start; i < leaf.end; i++) {
      sources[i] = source;
    }
  }
  for (const line of lines ?? []) {
    if (line.index) {
      sources[line.start - 1] = { node: line.starter ?? root, line: line.index };
    }
  }
  let value = before;
  let removed: Source | undefined;
  let lastStart = -1;

  for (const { start, end, text } of edits) {
    if (start < 0 || end < start || end > value.length || text.length > 5000) {
      unsupported();
    }
    const replacement = start < end && value[start] !== '\n' ? sources[start] : undefined;
    const left = value[start - 1] !== '\n' ? sources[start - 1] : undefined;
    const right = value[start] !== '\n' ? sources[start] : undefined;
    const source = replacement ?? (start === lastStart ? removed : undefined) ?? left ?? right ??
      sources[start - 1] ?? { node: first, line: 0 };

    sources.splice(start, end - start, ...Array<Source>(text.length).fill(source));
    value = value.slice(0, start) + text + value.slice(end);
    removed = !text ? replacement : undefined;
    lastStart = start;
  }
  if (value !== next) {
    unsupported();
  }
  const document = root.ownerDocument;
  const output = document.createDocumentFragment();
  const used = new Set<Node>();
  const x = lines?.[0]?.starter?.getAttribute('x') ?? root.getAttribute('x') ?? '0';
  const size = parseFloat(document.defaultView?.getComputedStyle(root).fontSize ?? '') ||
    parseFloat(root.getAttribute('font-size') ?? '') || 16;
  const span = () => document.createElementNS(root.namespaceURI, 'tspan');
  const makeRun = (source: Source, text: string) => {
    let run: Node = document.createTextNode(text);
    let parent = source.node.nodeType === 3 ? source.node.parentElement : source.node as Element;

    while (parent && parent !== root) {
      if (!['tspan', 'a'].includes(parent.localName)) {
        unsupported();
      }
      const copy = parent.cloneNode(false) as Element;

      if (used.has(parent)) {
        copy.removeAttribute('id');
      }
      used.add(parent);
      for (const name of ['x', 'y', 'dy', 'data-ppt-editor-auto-gap', 'data-ppt-editor-line-ratio']) {
        copy.removeAttribute(name);
      }
      copy.append(run);
      run = copy;
      parent = parent.parentElement;
    }

    return run;
  };
  let start = 0;

  for (const line of next.split('\n')) {
    const origin = line ? sources[start] : sources[start - 1] ?? { node: first, line: 0 };
    const original = lines?.[origin.line];
    let pos = start;

    do {
      const source = line ? sources[pos] : origin;
      let end = pos + 1;

      while (end < start + line.length && sources[end] === source) {
        end++;
      }
      let run = makeRun(source, line ? next.slice(pos, end) : '\u00a0');

      if (pos === start) {
        if ((run as Element).localName !== 'tspan') {
          const wrapper = span();

          wrapper.append(run);
          run = wrapper;
        }
        const head = run as Element;

        if (start) {
          const gap = original && original.gap > 0 ? original.gap : lines?.[1]?.gap ?? size * 1.2;

          head.setAttribute('x', original?.starter?.getAttribute('x') ?? x);
          head.setAttribute('dy', String(Number(gap.toFixed(4))));
        } else {
          const starter = lines ? lines[0].starter : first === root ? null : first;

          for (const key of ['x', 'y', 'dy']) {
            const coordinate = starter?.getAttribute(key);

            if (typeof coordinate === 'string') {
              head.setAttribute(key, coordinate);
            }
          }
        }
      }
      output.append(run);
      pos = end;
    } while (pos < start + line.length);
    start += line.length + 1;
  }
  root.replaceChildren(output);
  if (readPPTMultilineText(root) !== next) {
    unsupported();
  }
}
