import { PPTElementEditError } from '../types';

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const NATIVE_SELECTOR = [
  '[data-pptx-source-ref]',
  '[data-pptx-source-proxy]',
  '[data-pptx-native-ref]',
  '[data-pptx-ref]',
  '[data-pptx-replace-with]',
  '[data-pptx-native]:not(metadata)',
  '[data-pptx-native-authority]',
  '[data-pptx-part="geometry"]',
  '[data-pptx-part="geometry-detail"]',
  '[data-pptx-part="geometry-preview"]',
  '[data-pptx-part="txbody"]',
].join(',');

export function hasPPTNativeProtection(element: Element): boolean {
  return Boolean(element.closest(NATIVE_SELECTOR) || element.querySelector(NATIVE_SELECTOR));
}

export function assertSVGElement(element: Element): asserts element is SVGElement {
  if (element.namespaceURI !== SVG_NAMESPACE) {
    throw new PPTElementEditError('TARGET', '只能编辑 SVG 元素');
  }
}

export function rootSVG(element: Element): SVGSVGElement | undefined {
  let root = (element as SVGElement).ownerSVGElement;

  if (element.localName === 'svg' && !root) {return element as SVGSVGElement;}
  while (root?.ownerSVGElement) {root = root.ownerSVGElement;}

  return root ?? undefined;
}

export function readOnlyReason(element: Element): string | undefined {
  if (element.closest('[data-icon]')) {
    return '图标资源由资源流程管理，不能在普通对象面板中编辑';
  }
  if (!element.isConnected) {
    return '当前元素已不在文档中，请重新选择';
  }
  if (hasPPTNativeProtection(element)) {
    return '原生 PPT 对象需要使用原生编辑流程';
  }
  if (['svg', 'defs', 'style', 'script', 'metadata', 'foreignObject'].includes(element.localName)) {
    return '请选择页面内可编辑的 SVG 对象';
  }

  return undefined;
}

export function assertEditable(element: Element): asserts element is SVGElement {
  assertSVGElement(element);
  const reason = readOnlyReason(element);

  if (reason) {
    throw new PPTElementEditError('TARGET', reason);
  }
}

export function restoreAttributes(element: Element, names: readonly string[]): () => void {
  const previous = names.map(name => [name, element.getAttribute(name)] as const);

  return () => {
    for (const [name, value] of previous) {
      if (value === null) {
        if (name === 'style') {
          (element as SVGElement).style.cssText = '';
          // SVG style synchronization is deferred; read before deleting so empty attributes are not left behind.
          element.getAttribute('style');
        }
        element.removeAttribute(name);
      } else {
        element.setAttribute(name, value);
      }
    }
  };
}
