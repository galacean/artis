const ROUNDED_CLIP = 'data-ppt-editor-rounded-clip';
const LENGTH = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:px)?$/i;

export type RoundedClipGeometry = {
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  ry: number;
};

function format(value: number): string {
  if (!Number.isFinite(value)) {throw new Error('裁剪轮廓数值无效');}
  const text = value.toFixed(15).replace(/\.?0+$/, '') || '0';

  if (/e/i.test(text) || (value !== 0 && Number(text) === 0)) {throw new Error('裁剪轮廓超出可保存的数值范围');}

  return text;
}

function length(shape: Element, name: string): number | undefined {
  const raw = (shape as SVGElement).style?.getPropertyValue(name) || shape.getAttribute(name);

  if (raw === null || raw === '') {return undefined;}
  const match = LENGTH.exec(raw.trim());
  const value = match ? Number(match[1]) : NaN;

  return Number.isFinite(value) ? value : undefined;
}

function valid(geometry: RoundedClipGeometry): boolean {
  return Object.values(geometry).every(Number.isFinite) &&
    geometry.width > 0 && geometry.height > 0 && geometry.rx >= 0 && geometry.ry >= 0;
}

export function roundedClipPathData(geometry: RoundedClipGeometry): string {
  if (!valid(geometry)) {throw new Error('裁剪轮廓数值无效');}
  const { x, y, width, height } = geometry;
  const rx = Math.min(geometry.rx, width / 2);
  const ry = Math.min(geometry.ry, height / 2);
  const f = format;

  if (rx === 0 || ry === 0) {return `M ${f(x)} ${f(y)} H ${f(x + width)} V ${f(y + height)} H ${f(x)} Z`;}

  return `M ${f(x + rx)} ${f(y)} H ${f(x + width - rx)} A ${f(rx)} ${f(ry)} 0 0 1 ${f(x + width)} ${f(y + ry)} V ${f(y + height - ry)} A ${f(rx)} ${f(ry)} 0 0 1 ${f(x + width - rx)} ${f(y + height)} H ${f(x + rx)} A ${f(rx)} ${f(ry)} 0 0 1 ${f(x)} ${f(y + height - ry)} V ${f(y + ry)} A ${f(rx)} ${f(ry)} 0 0 1 ${f(x + rx)} ${f(y)} Z`;
}

export function roundedClipGeometry(shape: Element): RoundedClipGeometry | undefined {
  if (shape.localName === 'path') {
    if ((shape as SVGElement).style?.getPropertyValue('d')) {return undefined;}
    try {
      const value = JSON.parse(shape.getAttribute(ROUNDED_CLIP) ?? 'null') as RoundedClipGeometry | null;

      if (!value || !valid(value) || shape.getAttribute('d') !== roundedClipPathData(value)) {return undefined;}

      return value;
    } catch {
      return undefined;
    }
  }
  if (shape.localName !== 'rect' || shape.hasAttribute('class')) {return undefined;}
  for (const name of ['x', 'y', 'width', 'height', 'rx', 'ry']) {
    const raw = (shape as SVGElement).style?.getPropertyValue(name) || shape.getAttribute(name);

    if (raw !== null && raw !== '' && length(shape, name) === undefined) {return undefined;}
  }
  const x = length(shape, 'x') ?? 0;
  const y = length(shape, 'y') ?? 0;
  const width = length(shape, 'width');
  const height = length(shape, 'height');
  const rawX = length(shape, 'rx');
  const rawY = length(shape, 'ry');

  if (width === undefined || height === undefined || (rawX === undefined && rawY === undefined)) {return undefined;}
  const geometry = { x, y, width, height, rx: rawX ?? rawY ?? 0, ry: rawY ?? rawX ?? 0 };

  return valid(geometry) ? geometry : undefined;
}

export function updateRoundedClipPath(shape: Element, geometry: RoundedClipGeometry): void {
  const path = roundedClipPathData(geometry);

  shape.setAttribute('d', path);
  shape.setAttribute(ROUNDED_CLIP, JSON.stringify(geometry));
}

export function replaceRoundedClipRect(shape: Element): Element | undefined {
  const geometry = roundedClipGeometry(shape);

  if (shape.localName !== 'rect' || !geometry || geometry.rx === 0 || geometry.ry === 0) {return undefined;}
  const path = shape.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');

  for (const { name, namespaceURI, value } of Array.from(shape.attributes)) {
    if (['x', 'y', 'width', 'height', 'rx', 'ry'].includes(name)) {continue;}
    if (namespaceURI !== null && namespaceURI !== '') {path.setAttributeNS(namespaceURI, name, value);} else {path.setAttribute(name, value);}
  }
  for (const name of ['x', 'y', 'width', 'height', 'rx', 'ry']) {path.style.removeProperty(name);}
  if (!path.style.length) {path.removeAttribute('style');}
  updateRoundedClipPath(path, geometry);
  while (shape.firstChild) {path.append(shape.firstChild);}
  shape.replaceWith(path);

  return path;
}
