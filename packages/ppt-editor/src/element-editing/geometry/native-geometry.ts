import { PPTElementEditError } from '../../types';
import type { PPTElementChange } from '../../types';
import {
  readRenderGeometry,
  renderGeometryDelta,
  renderGeometryTransform,
  renderOwnMatrix,
} from './geometry';
import { cropGeometryCarrier } from '../image/image-crop';
import { referenceValue } from '../resources/resource-definitions';

type GeometryChange = Extract<PPTElementChange, { kind: 'move' | 'resize' }>;
type Attrs = Record<string, string | null>;

export type AttributeEdit = {
  target: SVGElement;
  name: string;
  value: string | null;
};

function splitNumberUnit(value: string | null) {
  const match = String(value ?? '')
    .trim()
    .match(/^(-?\d+(?:\.\d+)?)([A-Za-z%]*)$/);

  if (!match) {return undefined;}

  return { number: Number(match[1]), unit: match[2] || '' };
}

function shiftedAttrValue(
  element: Element,
  name: string,
  delta: number,
  defaultZero = false,
) {
  const raw = element.getAttribute(name);

  if (raw === null) {
    if (!defaultZero) {return undefined;}
    if ((element as SVGElement).style?.getPropertyValue(name)) {return undefined;}

    return `${Math.round(delta * 1000) / 1000}`;
  }
  const parsed = splitNumberUnit(raw);

  if (!parsed || !Number.isFinite(parsed.number)) {return undefined;}

  return `${Math.round((parsed.number + delta) * 1000) / 1000}${parsed.unit}`;
}

function canUseRawGeometry(element: Element) {
  const own = renderOwnMatrix(element);
  const close = (left: number, right: number) => Math.abs(left - right) < 1e-6;

  if (close(own[1], 0) && close(own[2], 0)) {
    if (close(own[0], 1) && close(own[3], 1)) {return 'translate';}
    if (element.localName === 'use') {return 'use-transform';}
    if (['rect', 'image'].includes(element.localName)) {return 'box-transform';}
  }

  return '';
}

function canBakeScaledBox(element: Element, scaleX: number, scaleY: number): boolean {
  if (scaleX <= 0 || scaleY <= 0) {return false;}
  if (hasRelevantStylesheet(element) || hasReferencedAncestor(element) ||
      Array.from(element.children).some(child => !['title', 'desc', 'metadata'].includes(child.localName))) {return false;}
  const style = (element as SVGElement).style;

  if (['x', 'y', 'width', 'height'].some(property => style?.getPropertyValue(property))) {return false;}
  for (const property of ['filter', 'clip-path', 'mask']) {
    const value = style?.getPropertyValue(property) || element.getAttribute(property);

    if (value !== null && value !== '' && value !== 'none') {return false;}
  }
  if (element.localName === 'image') {
    const authored = element.getAttribute('preserveAspectRatio');
    const aspect = (authored === null || authored === '' ? 'xMidYMid meet' : authored).trim().replace(/^defer\s+/, '');

    return aspect === 'none' || Math.abs(scaleX - scaleY) < 1e-6;
  }
  if (element.localName !== 'rect') {return true;}
  for (const property of ['rx', 'ry']) {
    const value = style?.getPropertyValue(property) || element.getAttribute(property);

    if (value !== null && value !== '' && (Number.parseFloat(value) > 0 || !Number.isFinite(Number.parseFloat(value)))) {return false;}
  }
  const fill = referenceValue(element, 'fill');
  const stroke = referenceValue(element, 'stroke').trim().toLowerCase();

  return !/url\s*\(/i.test(fill) && (!stroke || stroke === 'none');
}

function hasRelevantStylesheet(element: Element): boolean {
  const geometry = ['x', 'y', 'width', 'height', 'rx', 'ry'];
  const ancestorProperties = [
    'transform', 'transform-origin', 'transform-box', 'translate', 'rotate', 'scale',
    'filter', 'clip-path', 'mask', 'fill', 'stroke', 'all',
  ];
  const affectsAncestor = (style: CSSStyleDeclaration) =>
    ancestorProperties.some(property => style.getPropertyValue(property)) ||
    Array.from(style).some(property => /^(?:animation|transition)(?:-|$)/.test(property));
  const matches = (rules: CSSRuleList): boolean => Array.from(rules).some(rule => {
    const candidate = rule as CSSRule & { selectorText?: string; style?: CSSStyleDeclaration; cssRules?: CSSRuleList; styleSheet?: CSSStyleSheet };

    if (candidate.selectorText !== undefined && candidate.selectorText !== '' && candidate.style) {
      try {
        const selector = candidate.selectorText.replace(/:(?:hover|active|focus(?:-within|-visible)?|target|visited|link|checked|disabled|enabled)\b/gi, '');

        if (geometry.some(property => candidate.style!.getPropertyValue(property)) && element.matches(selector)) {return true;}
        if (affectsAncestor(candidate.style)) {
          for (let node: Element | null = element; node; node = node.parentElement) {
            if (node.matches(selector)) {return true;}
          }
        }
      } catch {
        return true;
      }
    }
    if (candidate.cssRules && matches(candidate.cssRules)) {return true;}
    if (candidate.styleSheet) {
      try {
        return matches(candidate.styleSheet.cssRules);
      } catch {
        return true;
      }
    }

    return false;
  });

  for (const sheet of Array.from(element.ownerDocument.styleSheets)) {
    if (sheet.disabled) {continue;}
    try {
      if (matches(sheet.cssRules)) {return true;}
    } catch {
      return true;
    }
  }

  return false;
}

function hasReferencedAncestor(element: Element): boolean {
  const ids = new Set<string>();

  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.id) {ids.add(node.id);}
  }
  if (!ids.size) {return false;}
  const root = element.getRootNode() as Document | DocumentFragment | Element;

  if (typeof root.querySelectorAll !== 'function') {return true;}

  return Array.from(root.querySelectorAll('use')).some(use => {
    const href = (use.getAttribute('href') ?? use.getAttributeNS('http://www.w3.org/1999/xlink', 'href'))?.trim();

    if (href === undefined || !href.startsWith('#')) {return false;}
    try {
      return ids.has(decodeURIComponent(href.slice(1)));
    } catch {
      return true;
    }
  });
}

function textTspanMoveEdits(element: Element, dx: number, dy: number): AttributeEdit[] | undefined {
  const edits: AttributeEdit[] = [];

  for (const span of Array.from(element.querySelectorAll('tspan')) as SVGElement[]) {
    if (
      span.hasAttribute('transform') ||
      span.style?.getPropertyValue('x') ||
      span.style?.getPropertyValue('y')
    ) {
      return undefined;
    }
    if (span.hasAttribute('x')) {
      const nextX = shiftedAttrValue(span, 'x', dx);

      if (nextX === undefined) {return undefined;}
      edits.push({ target: span, name: 'x', value: nextX });
    }
    if (span.hasAttribute('y')) {
      const nextY = shiftedAttrValue(span, 'y', dy);

      if (nextY === undefined) {return undefined;}
      edits.push({ target: span, name: 'y', value: nextY });
    }
  }

  return edits;
}

function rawMoveEdits(element: SVGElement, dx: number, dy: number): AttributeEdit[] | undefined {
  const rawMode = canUseRawGeometry(element);

  if (!rawMode) {return undefined;}
  const delta = renderGeometryDelta(element, dx, dy);
  const own = renderOwnMatrix(element);
  const tag = element.localName;
  const attrs: Attrs = {};
  const format = (value: number) => String(Math.round(value * 1000) / 1000);
  const bakeTranslate = (xName: string, yName: string, allowMissing = false) => {
    if (!allowMissing && (!element.hasAttribute(xName) || !element.hasAttribute(yName))) {return false;}
    if (rawMode === 'use-transform') {
      if (!element.hasAttribute(xName) || !element.hasAttribute(yName)) {return false;}
      attrs[xName] = format(own[4] + delta.x);
      attrs[yName] = format(own[5] + delta.y);
      attrs.transform = null;

      return true;
    }
    const x = shiftedAttrValue(element, xName, own[4] + delta.x, allowMissing);
    const y = shiftedAttrValue(element, yName, own[5] + delta.y, allowMissing);

    if (x === undefined || y === undefined) {return false;}
    attrs[xName] = x;
    attrs[yName] = y;
    if (element.hasAttribute('transform')) {attrs.transform = null;}

    return true;
  };

  if (rawMode === 'box-transform') {
    if (!canBakeScaledBox(element, own[0], own[3])) {return undefined;}
    const x = splitNumberUnit(element.getAttribute('x'));
    const y = splitNumberUnit(element.getAttribute('y'));
    const width = splitNumberUnit(element.getAttribute('width'));
    const height = splitNumberUnit(element.getAttribute('height'));

    if (
      !x ||
      !y ||
      !width ||
      !height ||
      x.unit !== y.unit ||
      x.unit !== width.unit ||
      x.unit !== height.unit
    ) {return undefined;}
    attrs.x = format(own[0] * x.number + own[4] + delta.x) + x.unit;
    attrs.y = format(own[3] * y.number + own[5] + delta.y) + y.unit;
    attrs.width = format(Math.abs(own[0]) * width.number) + width.unit;
    attrs.height = format(Math.abs(own[3]) * height.number) + height.unit;
    attrs.transform = null;

    return toEdits(element, attrs);
  }

  if (tag === 'text') {
    if (!bakeTranslate('x', 'y')) {return undefined;}
    const spanEdits = textTspanMoveEdits(element, own[4] + delta.x, own[5] + delta.y);

    return spanEdits ? [...toEdits(element, attrs), ...spanEdits] : undefined;
  }
  if (['rect', 'image', 'use'].includes(tag)) {return bakeTranslate('x', 'y', tag !== 'use') ? toEdits(element, attrs) : undefined;}
  if (['circle', 'ellipse'].includes(tag)) {return bakeTranslate('cx', 'cy', true) ? toEdits(element, attrs) : undefined;}
  if (tag === 'line') {
    const x1 = shiftedAttrValue(element, 'x1', own[4] + delta.x, true);
    const x2 = shiftedAttrValue(element, 'x2', own[4] + delta.x, true);
    const y1 = shiftedAttrValue(element, 'y1', own[5] + delta.y, true);
    const y2 = shiftedAttrValue(element, 'y2', own[5] + delta.y, true);

    if (x1 !== undefined && x2 !== undefined && y1 !== undefined && y2 !== undefined) {
      attrs.x1 = x1;
      attrs.x2 = x2;
      attrs.y1 = y1;
      attrs.y2 = y2;
      if (element.hasAttribute('transform')) {attrs.transform = null;}

      return toEdits(element, attrs);
    }
  }

  return undefined;
}

function toEdits(element: SVGElement, attrs: Attrs): AttributeEdit[] {
  return Object.entries(attrs).map(([name, value]) => ({
    target: element,
    name,
    value,
  }));
}

export function resizeDisabledReason(_element: Element): string | undefined {
  return undefined;
}

function isAxisAlignedParent(element: Element): boolean {
  const dx = renderGeometryDelta(element, 1, 0);
  const dy = renderGeometryDelta(element, 0, 1);

  return dx.x > 1e-6 && dy.y > 1e-6 && Math.abs(dx.y) < 1e-6 && Math.abs(dy.x) < 1e-6;
}

function rawResizeEdits(
  element: SVGElement,
  change: Extract<GeometryChange, { kind: 'resize' }>,
): AttributeEdit[] | undefined {
  if (canUseRawGeometry(element) !== 'translate') {return undefined;}
  if (!isAxisAlignedParent(element)) {return undefined;}
  const rendered = readRenderGeometry(element);
  const own = renderOwnMatrix(element);
  const format = (value: number) => String(Math.round(value * 1000) / 1000);
  const tag = element.localName;

  if (tag === 'line') {
    if (
      ![change.width, change.height].every(value => Number.isFinite(value) && value >= 0) ||
      (change.width <= 0 && change.height <= 0)
    ) {
      return undefined;
    }
    const readCoord = (name: string) => {
      const raw = element.getAttribute(name);

      if (raw === null) {return { number: 0, unit: '' };}

      return splitNumberUnit(raw);
    };
    const x1 = readCoord('x1');
    const y1 = readCoord('y1');
    const x2 = readCoord('x2');
    const y2 = readCoord('y2');

    if (!x1 || !y1 || !x2 || !y2 || x1.unit !== x2.unit || y1.unit !== y2.unit) {
      return undefined;
    }
    let nextX1 = x1.number;
    let nextX2 = x2.number;
    let nextY1 = y1.number;
    let nextY2 = y2.number;

    if (rendered.width > 0) {
      if (change.width <= 0) {return undefined;}
      const sx = change.width / rendered.width;
      const minX = Math.min(x1.number, x2.number);

      nextX1 = minX + (x1.number - minX) * sx;
      nextX2 = minX + (x2.number - minX) * sx;
    } else if (change.width > 0) {
      const delta = renderGeometryDelta(element, change.width, 0);

      nextX2 = x2.number + delta.x;
    }

    if (rendered.height > 0) {
      if (change.height <= 0) {return undefined;}
      const sy = change.height / rendered.height;
      const minY = Math.min(y1.number, y2.number);

      nextY1 = minY + (y1.number - minY) * sy;
      nextY2 = minY + (y2.number - minY) * sy;
    } else if (change.height > 0) {
      const delta = renderGeometryDelta(element, 0, change.height);

      nextY2 = y2.number + delta.y;
    }

    const attrs: Attrs = {
      x1: `${format(nextX1 + own[4])}${x1.unit}`,
      x2: `${format(nextX2 + own[4])}${x2.unit}`,
      y1: `${format(nextY1 + own[5])}${y1.unit}`,
      y2: `${format(nextY2 + own[5])}${y2.unit}`,
    };

    if (element.hasAttribute('transform')) {attrs.transform = null;}

    return toEdits(element, attrs);
  }

  if (
    !['rect', 'image'].includes(tag) ||
    rendered.width <= 0 ||
    rendered.height <= 0 ||
    change.width <= 0 ||
    change.height <= 0
  ) {
    return undefined;
  }
  const sx = change.width / rendered.width;
  const sy = change.height / rendered.height;

  if (!canBakeScaledBox(element, sx, sy)) {return undefined;}
  const width = splitNumberUnit(element.getAttribute('width'));
  const height = splitNumberUnit(element.getAttribute('height'));

  if (!width || !height || width.number <= 0 || height.number <= 0) {return undefined;}
  const attrs: Attrs = {
    width: `${format(width.number * sx)}${width.unit}`,
    height: `${format(height.number * sy)}${height.unit}`,
  };

  if (element.hasAttribute('transform')) {
    const x = shiftedAttrValue(element, 'x', own[4], true);
    const y = shiftedAttrValue(element, 'y', own[5], true);

    if (x === undefined || y === undefined) {return undefined;}
    attrs.x = x;
    attrs.y = y;
    attrs.transform = null;
  }

  return toEdits(element, attrs);
}

export function nativeGeometryEdits(
  element: SVGElement,
  change: GeometryChange,
): AttributeEdit[] {
  const carrier = cropGeometryCarrier(element);
  const target = carrier as SVGElement;
  const rendered = readRenderGeometry(target);

  if (change.kind === 'move') {
    if (![change.x, change.y].every(Number.isFinite)) {
      throw new PPTElementEditError('VALUE', '位置必须是有效数字');
    }
    const edits = rawMoveEdits(
      target,
      change.x - rendered.x,
      change.y - rendered.y,
    );

    if (edits) {return edits;}
  } else {
    const resizeEdits = rawResizeEdits(target, change);

    if (resizeEdits) {return resizeEdits;}
    if (
      ![change.width, change.height].every(
        value => Number.isFinite(value) && value > 0,
      ) ||
      rendered.width <= 0 ||
      rendered.height <= 0
    ) {
      throw new PPTElementEditError('VALUE', '宽高必须大于零');
    }
  }

  return [
    {
      target,
      name: 'transform',
      value: renderGeometryTransform(target, change),
    },
  ];
}
