import { PPT_FIELD_HANDLERS } from '../element-editing/field-handlers';
import { readPPTMultilineText } from '../element-editing/text/multiline-text';
import { normalizePPTTextSpacing, previewRangeText, textLeaves } from '../element-editing/text/editing';
import type { TextEdit } from '../element-editing/text/editing';

/** Only move the draft preview layer without altering the original SVG coordinates. @hidden */
export function fitTextPreview(copy: SVGTextElement, caretOffset: number): boolean {
  const svg = copy.ownerSVGElement;
  const doc = copy.ownerDocument;
  const width = doc.documentElement.clientWidth;

  if (!svg || !width) {
    return false;
  }
  const shift = parseFloat(svg.style.left) || 0;
  const box = copy.getBoundingClientRect();
  const overflow = box.right - shift > width || box.left - shift < 0;

  if (!overflow && !shift) {
    return false;
  }
  if (overflow && !svg.nextElementSibling) {
    const notice = doc.createElement('span');

    notice.textContent = '文字超出页面，可按 Enter 换行';
    notice.setAttribute('role', 'status');
    Object.assign(notice.style, {
      position: 'absolute',
      right: '12px',
      bottom: '12px',
      padding: '6px 10px',
      borderRadius: '6px',
      background: '#332813',
      color: 'white',
      font: '14px/20px sans-serif',
    });
    svg.after(notice);
  }
  const value = readPPTMultilineText(copy) ?? copy.textContent ?? '';
  const leaf = textLeaves(copy, value).find(({ start, end }) => start <= caretOffset && end >= caretOffset);

  if (!leaf) {
    return false;
  }
  const range = doc.createRange();
  const i = Math.max(0, caretOffset - leaf.start - 1);

  range.setStart(leaf.node, i);
  range.setEnd(leaf.node, i + 1);
  const rect = range.getBoundingClientRect?.();

  if (!rect?.height) {
    return false;
  }
  const x = caretOffset === leaf.start ? rect.left : rect.right;
  const delta = Math.min(width - 12, Math.max(12, x)) - x;

  if (!delta) {
    return false;
  }
  svg.style.position = 'relative';
  svg.style.left = `${shift + delta}px`;
  svg.style.overflow = 'visible';

  return true;
}

/** @hidden */
export function renderTextPreview(
  preview: HTMLElement,
  element: SVGGraphicsElement,
  matrix: DOMMatrix,
  original: string,
  next: string,
  edits?: readonly TextEdit[],
  transientClasses?: Iterable<string>,
): SVGTextElement {
  const document = element.ownerDocument;
  const computed = document.defaultView?.getComputedStyle(element);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  // The draft uses page coordinates. When the page style only covers `body > svg`, the nested SVG will default to a size of 300x150.
  Object.assign(svg.style, {
    display: 'block',
    width: '100%',
    height: '100%',
  });
  const copy = element.cloneNode(true) as SVGTextElement;

  copy.classList.remove('artis-html-inline-text-editing', 'artis-html-element-target-selected');
  if (transientClasses) {
    for (const cls of transientClasses) {
      copy.classList.remove(cls);
    }
  }
  for (const part of [copy, ...Array.from(copy.querySelectorAll('[id]'))]) {
    part.removeAttribute('id');
  }
  copy.setAttribute('transform', `matrix(${matrix.a} 0 0 ${matrix.d} ${matrix.e} ${matrix.f})`);
  for (const property of [
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'fill',
    'fill-opacity',
    'letter-spacing',
    'text-anchor',
    'text-decoration-line',
  ]) {
    const inherited = computed?.getPropertyValue(property);

    if (inherited) {
      svg.style.setProperty(property, inherited);
    }
  }
  svg.append(copy);
  preview.append(svg);
  if (original === next) {
    return copy;
  }
  if (!edits || !previewRangeText(copy, original, next, edits)) {
    PPT_FIELD_HANDLERS['ppt.multiline-text'].apply(
      copy,
      next,
      { kind: 'handler', name: 'ppt.multiline-text', property: 'text' },
      {},
    );
    normalizePPTTextSpacing(copy);
  }

  return copy;
}
