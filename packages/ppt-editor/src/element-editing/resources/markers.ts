const NON_VISUAL_TAGS = new Set(['defs', 'desc', 'metadata', 'style', 'title']);
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const SVG_NS = 'http://www.w3.org/2000/svg';

type Point = { x: number; y: number };

function pointsFromNumbers(numbers: readonly string[]): Point[] | undefined {
  if (numbers.length % 2 !== 0 || numbers.some(value => !NUMBER.test(value) || !Number.isFinite(Number(value)))) {
    return undefined;
  }

  return Array.from({ length: numbers.length / 2 }, (_, index) => ({
    x: Number(numbers[index * 2]),
    y: Number(numbers[index * 2 + 1]),
  }));
}

function polygonPoints(value: string): Point[] | undefined {
  const numbers = value
    .trim()
    .split(/\s*,\s*|\s+/)
    .filter(Boolean);

  return pointsFromNumbers(numbers);
}

function pathPoints(value: string): { points: Point[]; closed: boolean } | undefined {
  const compact = value.replace(/[\t\r\n]+/g, ' ').trim();
  const commands = compact.match(/[A-Za-z]/g);

  if (!commands?.length || commands.some(command => !['M', 'L', 'Z'].includes(command.toUpperCase()))) {
    return undefined;
  }
  if (commands.filter(command => command.toUpperCase() === 'M').length !== 1) {
    return undefined;
  }
  const lines = commands.filter(command => command.toUpperCase() === 'L').length;
  const closed = commands.at(-1)?.toUpperCase() === 'Z';

  if (![2, 3].includes(lines) || commands.filter(command => command.toUpperCase() === 'Z').length > 1) {
    return undefined;
  }
  const numbers = compact
    .replace(/[A-Za-z]/g, ' ')
    .trim()
    .split(/\s*,\s*|\s+/)
    .filter(Boolean);
  const points = pointsFromNumbers(numbers);

  if (!points || points.length !== lines + 1) {
    return undefined;
  }

  return { points, closed };
}

function cross(first: Point, second: Point, third: Point) {
  return (second.x - first.x) * (third.y - second.y) - (second.y - first.y) * (third.x - second.x);
}

function segmentsCross(firstStart: Point, firstEnd: Point, secondStart: Point, secondEnd: Point) {
  const firstA = cross(secondStart, secondEnd, firstStart);
  const firstB = cross(secondStart, secondEnd, firstEnd);
  const secondA = cross(firstStart, firstEnd, secondStart);
  const secondB = cross(firstStart, firstEnd, secondEnd);

  return firstA * firstB < 0 && secondA * secondB < 0;
}

function quadrilateralType(points: readonly Point[]): 'diamond' | 'stealth' | undefined {
  if (points.length !== 4) {
    return undefined;
  }
  if (
    segmentsCross(points[0], points[1], points[2], points[3]) ||
    segmentsCross(points[1], points[2], points[3], points[0])
  ) {
    return undefined;
  }
  const turns = [0, 1, 2, 3].map(index => cross(points[index], points[(index + 1) % 4], points[(index + 2) % 4]));

  if (turns.some(turn => Math.abs(turn) <= 1e-12)) {
    return undefined;
  }

  return new Set(turns.map(turn => turn > 0)).size === 1 ? 'diamond' : 'stealth';
}

export type MarkerShape = 'triangle' | 'stealth' | 'arrow' | 'diamond' | 'oval';

/** Classify the single visual child allowed by the PPT marker contract. */
export function markerShapeType(marker: Element): MarkerShape | undefined {
  const children = Array.from(marker.children).filter(child => !NON_VISUAL_TAGS.has(child.localName));

  if (children.length !== 1) {
    return undefined;
  }
  const shape = children[0];

  if (shape.localName === 'circle' || shape.localName === 'ellipse') {
    return 'oval';
  }
  if (shape.localName === 'polygon') {
    const points = polygonPoints(shape.getAttribute('points') ?? '');

    if (!points) {return undefined;}
    if (points.length === 3) {return 'triangle';}

    return quadrilateralType(points);
  }
  if (shape.localName !== 'path') {
    return undefined;
  }
  const parsed = pathPoints(shape.getAttribute('d') ?? '');

  if (!parsed) {
    return undefined;
  }
  if (parsed.points.length === 3) {
    return parsed.closed ? 'triangle' : 'arrow';
  }

  return parsed.closed ? quadrilateralType(parsed.points) : undefined;
}

function markerPaintElement(marker: Element): Element | undefined {
  return Array.from(marker.children).find(child => !NON_VISUAL_TAGS.has(child.localName));
}

function paintValue(element: Element, name: 'fill' | 'stroke'): string {
  const style = element.getAttribute('style') ?? '';
  const match = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(style);

  return (match?.[1] ?? element.getAttribute(name) ?? '').trim().toLowerCase();
}

export function markerPaint(marker: Element): { fill: string; stroke: string } {
  const shape = markerPaintElement(marker);

  return {
    fill: shape ? paintValue(shape, 'fill') : '',
    stroke: shape ? paintValue(shape, 'stroke') : '',
  };
}

export function markerStrokeColor(element: Element): string {
  const color = (
    element.getAttribute('stroke') ||
    element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue('stroke') ||
    ''
  )
    .trim()
    .toLowerCase();

  if (!color || color === 'none' || color.startsWith('url(')) {throw new Error('箭头所在对象必须使用纯色描边');}

  return color;
}

function setShapePaint(child: Element, shape: MarkerShape, color: string): void {
  if (shape === 'arrow') {
    child.setAttribute('fill', 'none');
    child.setAttribute('stroke', color);
    child.setAttribute('stroke-width', '1');
    child.setAttribute('stroke-linecap', 'butt');
    child.setAttribute('stroke-linejoin', 'miter');
  } else {
    child.setAttribute('fill', color);
    child.setAttribute('stroke', 'none');
  }
  const style = child.getAttribute('style');

  if (style) {
    child.setAttribute(
      'style',
      style
        .split(';')
        .filter(part => !/^\s*(?:fill|stroke|stroke-width|stroke-linecap|stroke-linejoin)\s*:/i.test(part))
        .join(';'),
    );
    if (!child.getAttribute('style')?.trim()) {child.removeAttribute('style');}
  }
}

export function setMarkerPaint(marker: Element, shape: MarkerShape, color: string): void {
  const child = markerPaintElement(marker);

  if (child) {setShapePaint(child, shape, color);}
}

export function createMarkerShape(document: Document, shape: MarkerShape, color: string): Element {
  let child: Element;

  if (shape === 'oval') {
    child = document.createElementNS(SVG_NS, 'circle');
    child.setAttribute('cx', '5');
    child.setAttribute('cy', '5');
    child.setAttribute('r', '5');
  } else if (shape === 'arrow') {
    child = document.createElementNS(SVG_NS, 'path');
    child.setAttribute('d', 'M0 0L10 5L0 10');
  } else {
    child = document.createElementNS(SVG_NS, 'polygon');
    child.setAttribute(
      'points',
      shape === 'triangle' ? '0,0 10,5 0,10' : shape === 'stealth' ? '0,0 10,5 0,10 3,5' : '0,5 5,0 10,5 5,10',
    );
  }
  setShapePaint(child, shape, color);

  return child;
}

export function createMarker(document: Document, id: string, shape: MarkerShape, color: string): Element {
  const marker = document.createElementNS(SVG_NS, 'marker');

  marker.id = id;
  marker.setAttribute('viewBox', '0 0 10 10');
  marker.setAttribute('refX', '10');
  marker.setAttribute('refY', '5');
  marker.setAttribute('markerWidth', '3');
  marker.setAttribute('markerHeight', '3');
  marker.setAttribute('orient', 'auto');
  marker.setAttribute('markerUnits', 'strokeWidth');
  const child = createMarkerShape(document, shape, color);

  marker.append(child);

  return marker;
}

export function replaceMarkerShape(marker: Element, shape: MarkerShape, color: string): void {
  for (const child of Array.from(marker.children)) {
    if (!NON_VISUAL_TAGS.has(child.localName)) {child.remove();}
  }
  marker.append(createMarkerShape(marker.ownerDocument, shape, color));
}

function numberAttribute(element: Element, name: string): number | undefined {
  const raw = element.getAttribute(name);

  if (raw === null || raw.trim() === '') {return undefined;}

  return NUMBER.test(raw.trim()) && Number.isFinite(Number(raw)) ? Number(raw) : undefined;
}

export function markerContractReason(marker: Element, strokeElement?: Element): string | undefined {
  if (marker.localName !== 'marker') {
    return '资源不是箭头定义';
  }
  const units = marker.getAttribute('markerUnits') ?? 'strokeWidth';

  if (!['strokeWidth', 'userSpaceOnUse'].includes(units)) {
    return '箭头 markerUnits 不受支持';
  }
  const orient = marker.getAttribute('orient');

  if (orient !== null && orient !== '' && orient !== 'auto' && orient !== 'auto-start-reverse') {
    return '箭头方向必须是 auto 或 auto-start-reverse';
  }
  if (!markerShapeType(marker)) {
    return '箭头形状不是受支持的三角形、箭头、菱形或椭圆';
  }
  for (const name of ['markerWidth', 'markerHeight']) {
    const value = numberAttribute(marker, name);

    if (value !== undefined && value <= 0) {return `箭头 ${name} 必须大于零`;}
  }
  if (strokeElement) {
    let stroke: string;

    try {
      stroke = markerStrokeColor(strokeElement);
    } catch (error) {
      return error instanceof Error ? error.message : '箭头描边无效';
    }
    const shape = markerShapeType(marker)!;
    const paint = markerPaint(marker);
    const actual = shape === 'arrow' ? paint.stroke : paint.fill;

    if (actual !== stroke) {return '箭头颜色必须与所在对象描边一致';}
  }

  return undefined;
}
