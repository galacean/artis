import { SVG_NAMESPACE } from '../element-editing/svg-elements';
import { readPPTNativeObject } from '../element-editing/native-object';
import { localDefinition, readUrlReference, referenceValue, uniqueDefinitionId } from '../element-editing/resources/resource-definitions';
import { paintWithOpacity } from '../element-editing/resources/paint/solid-paint';

const NON_VISUAL_TAGS = new Set(['defs', 'desc', 'metadata', 'style', 'title']);
const createdBackgrounds = new WeakSet<Element>();
const NON_BACKGROUND_ATTRIBUTES = [
  'data-pptx-object',
  'data-pptx-prst',
  'data-pptx-frame',
  'data-pptx-geometry-status',
];

export type PageViewBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function readPageViewBox(root: Element): PageViewBox | undefined {
  const values = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);

  if (values.length !== 4 || values.some(value => !Number.isFinite(value)) || values[2] <= 0 || values[3] <= 0) {return undefined;}

  return { x: values[0], y: values[1], width: values[2], height: values[3] };
}

function pageFill(rect: Element): string {
  return referenceValue(rect, 'fill') || 'black';
}

function inheritedValue(element: Element, property: string, fallback: string): string {
  for (let current: Element | null = element; current; current = current.parentElement) {
    const value = ((current as SVGElement).style?.getPropertyValue(property) ?? '') || (current.getAttribute(property) ?? '');

    if (value && value !== 'inherit') {return value.trim();}
  }

  return fallback;
}

function hasEffectOrTransform(element: Element): boolean {
  return ['transform', 'filter', 'clip-path', 'mask'].some(name => {
    const value = ((element as SVGElement).style?.getPropertyValue(name) ?? '') || (element.getAttribute(name) ?? '');

    return value !== '' && value.trim().toLowerCase() !== 'none';
  });
}

function isProtectedBackground(element: Element): boolean {
  return Boolean(readPPTNativeObject(element)) || NON_BACKGROUND_ATTRIBUTES.some(name => element.hasAttribute(name));
}

export function findPageBackground(root: Element): Element | undefined {
  const viewBox = readPageViewBox(root);

  if (!viewBox) {return undefined;}
  const initial = Array.from(root.children).find(child => !NON_VISUAL_TAGS.has(child.localName));

  if (!initial) {return undefined;}
  let candidate: Element = initial;
  // Multi-level <g> unwrap: max depth 8, skip any <g> with clip-path/mask/filter/non-identity transform/opacity.
  let depth = 0;

  while (depth < 8 && candidate.localName === 'g') {
    if (hasEffectOrTransform(candidate) || isProtectedBackground(candidate)) {return undefined;}
    const groupOpacity = ((candidate as SVGElement).style?.getPropertyValue('opacity') ?? '') || (candidate.getAttribute('opacity') ?? '');

    if (groupOpacity !== '' && groupOpacity !== '1') {return undefined;}
    const children: Element[] = Array.from(candidate.children).filter(child => !NON_VISUAL_TAGS.has(child.localName));

    if (children.length !== 1) {return undefined;}
    candidate = children[0];
    depth++;
  }
  if (
    candidate.localName !== 'rect' ||
    hasEffectOrTransform(candidate) ||
    isProtectedBackground(candidate)
  ) {return undefined;}
  const fill = pageFill(candidate);

  if (
    !fill ||
    fill.toLowerCase() === 'none' ||
    (!/^#[0-9a-f]{3,8}$/i.test(fill) &&
      !/^(?:rgb|hsl)a?\(/i.test(fill) &&
      !/^[a-z]+$/i.test(fill) &&
      readUrlReference(fill) === undefined)
  ) {return undefined;}
  const stroke = (referenceValue(candidate, 'stroke') || 'none').trim().toLowerCase();
  const strokeWidth = Number.parseFloat(inheritedValue(candidate, 'stroke-width', '1'));
  const strokeOpacity = Number.parseFloat(inheritedValue(candidate, 'stroke-opacity', '1'));

  if (
    !['none', 'transparent', 'rgba(0, 0, 0, 0)', '#00000000'].includes(stroke) &&
    strokeWidth !== 0 &&
    strokeOpacity !== 0
  ) {return undefined;}
  const geometry = (name: string, fallback: number) => {
    const value = ((candidate as SVGElement).style?.getPropertyValue(name) ?? '') || (candidate.getAttribute(name) ?? '');

    if (!value) {return fallback;}

    return /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:px)?$/i.test(value.trim()) ? Number.parseFloat(value) : NaN;
  };

  return geometry('x', 0) === viewBox.x &&
    geometry('y', 0) === viewBox.y &&
    geometry('width', NaN) === viewBox.width &&
    geometry('height', NaN) === viewBox.height &&
    !(geometry('rx', 0) > 0) &&
    !(geometry('ry', 0) > 0)
    ? candidate
    : undefined;
}

export function createPageBackground(root: Element, fill: string): Element {
  const viewBox = readPageViewBox(root);

  if (!viewBox) {throw new Error('页面 viewBox 无效');}
  const rect = root.ownerDocument.createElementNS(SVG_NAMESPACE, 'rect');

  rect.setAttribute('id', uniqueDefinitionId(root, 'ppt-page-background'));
  rect.setAttribute('x', String(viewBox.x));
  rect.setAttribute('y', String(viewBox.y));
  rect.setAttribute('width', String(viewBox.width));
  rect.setAttribute('height', String(viewBox.height));
  rect.setAttribute('fill', fill);
  rect.setAttribute('data-pptx-role', 'background');
  root.insertBefore(rect, Array.from(root.children).find(child => child.localName !== 'defs') ?? null);
  createdBackgrounds.add(rect);

  return rect;
}

export function isCreatedPageBackground(element: Element): boolean {
  return createdBackgrounds.has(element);
}

export function pageBackgroundKind(
  rect: Element | undefined,
): 'none' | 'solid' | 'linearGradient' | 'radialGradient' | 'pattern' | 'unavailable' {
  if (!rect) {return 'none';}
  const fill = pageFill(rect);

  if (readUrlReference(fill) !== undefined) {
    const definition = localDefinition(rect, 'fill', ['linearGradient', 'radialGradient', 'pattern']);

    if (definition?.localName === 'linearGradient') {return 'linearGradient';}
    if (definition?.localName === 'radialGradient') {return 'radialGradient';}
    if (definition?.localName === 'pattern') {return 'pattern';}

    return 'unavailable';
  }

  return 'solid';
}

export function pageBackgroundColor(rect: Element | undefined): string {
  const fill = rect ? pageFill(rect) : '#FFFFFF';

  return !rect || readUrlReference(fill) !== undefined ? '#FFFFFF' : paintWithOpacity(rect, 'fill', fill);
}
