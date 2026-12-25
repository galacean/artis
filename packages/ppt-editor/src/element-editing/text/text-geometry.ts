import { PPTElementEditError } from '../../types';
import { writeAttribute } from '../svg-attributes';
import { restoreAttributes } from '../svg-elements';

type TextRun = SVGTextContentElement & SVGElement
const PRESERVED_STYLES = ['fill', 'stroke', 'stroke-width', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'word-spacing', 'dominant-baseline', 'text-decoration', 'opacity'];

export function textGeometryReason (element: Element): string | undefined {
  if (element.localName !== 'tspan') {
    return undefined;
  }
  const text = element.parentElement;

  if (text?.localName !== 'text') {
    return '嵌套文本片段请先调整原始位置属性，当前不提供几何变换';
  }
  if (Array.from(text.childNodes).some(node => node.nodeType === 3 ? !!node.textContent?.trim() : node.nodeType === 1 && ((node as Element).localName !== 'tspan' || (node as Element).children.length > 0))) {
    return '混合或嵌套文字布局暂不提供几何变换，文字和字体仍可编辑';
  }
  if ([text, ...Array.from(text.children)].some(node => node.hasAttribute('textLength') || ['x', 'y', 'dx', 'dy', 'rotate'].some(name => (node.getAttribute(name)?.trim().split(/[\s,]+/).length ?? 0) > 1) || !!node.getAttribute('rotate')?.match(/[1-9]/))) {
    return '逐字定位或旋转文字暂不提供几何变换';
  }
  if (typeof (element as TextRun).getStartPositionOfChar !== 'function') {
    return '当前环境不能读取文字基线';
  }

  return undefined;
}

/** Retain the original tspan object inside a separate text element so selection and other-line positions remain valid. */
export function prepareTextGeometry (element: SVGElement): { target: SVGElement; undo: () => void } {
  if (element.localName !== 'tspan') {
    return { target: element, undo: () => undefined };
  }
  const reason = textGeometryReason(element);

  if (reason) {
    throw new PPTElementEditError('GEOMETRY', reason);
  }
  const text = element.parentElement as unknown as SVGTextElement;
  const children = Array.from(text.childNodes);
  const spans = Array.from(text.children) as TextRun[];

  if (spans.length === 1) {
    return { target: text, undo: () => undefined };
  }
  const restores = spans.map(span => restoreAttributes(span, ['x', 'y', 'dx', 'dy', 'text-anchor', 'style']));
  const points = spans.map(span => {
    const point = span.getStartPositionOfChar(0);

    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw new PPTElementEditError('GEOMETRY', '无法读取文字基线');
    }

    return { x: point.x, y: point.y };
  });
  const view = element.ownerDocument.defaultView;
  const appearances = spans.map(span => PRESERVED_STYLES.map(name => [name, view?.getComputedStyle(span).getPropertyValue(name) ?? ''] as const));

  const wrapper = text.cloneNode(false) as SVGTextElement;

  for (const name of Array.from(wrapper.attributes, attribute => attribute.name)) {
    if (name === 'id' || name === 'data-edit-id' || name.startsWith('data-')) {
      wrapper.removeAttribute(name);
    }
  }
  const authoringId = `${element.id || 'ppt-text'}-object`;
  let id = authoringId;
  let index = 1;

  while (element.ownerDocument.getElementById(id)) {
    id = `${authoringId}-${index++}`;
  }
  wrapper.id = id;
  const className = wrapper.getAttribute('class')?.split(/\s+/).filter(name => !name.startsWith('artis-')).join(' ');

  if (className) {
    wrapper.setAttribute('class', className);
  } else {
    wrapper.removeAttribute('class');
  }
  const undo = () => {
    text.replaceChildren(...children);
    wrapper.remove();
    restores.forEach(restore => {
      restore();
    });
  };

  try {
    spans.forEach((span, index) => {
      const anchor = view?.getComputedStyle(span).getPropertyValue('text-anchor') || text.getAttribute('text-anchor') || 'start';
      const length = span.getComputedTextLength?.() ?? 0;

      span.setAttribute('x', String(points[index].x + (anchor === 'end' ? length : anchor === 'middle' ? length / 2 : 0)));
      span.setAttribute('y', String(points[index].y));
      span.style.removeProperty('x');
      span.style.removeProperty('y');
      span.removeAttribute('dx');
      span.removeAttribute('dy');
    });
    text.after(wrapper);
    wrapper.appendChild(element);
    spans.forEach((span, index) => {
      appearances[index].forEach(([name, value]) => {
        if (value && view?.getComputedStyle(span).getPropertyValue(name) !== value) {
          writeAttribute(span, name, value);
        }
      });
    });

    return { target: wrapper, undo };
  } catch (error) {
    undo();
    throw error;
  }
}
