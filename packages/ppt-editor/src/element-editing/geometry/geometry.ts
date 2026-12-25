import { PPTElementEditError } from '../../types';
import type { PPTGeometry } from '../../types';
import { cropGeometryCarrier, imageCropViewBox, imageCropWrapper } from '../image/image-crop';

type Matrix = readonly [number, number, number, number, number, number];
type Graphics = Element & {
  getBBox: () => { x: number; y: number; width: number; height: number };
  getCTM: () => { a: number; b: number; c: number; d: number; e: number; f: number } | null;
};
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const BASELINE_GEOMETRY_TAGS = new Set(['text', 'tspan', 'rect', 'path', 'circle', 'ellipse', 'image', 'line', 'polyline', 'polygon', 'use', 'g']);
const baselineGeometry = new WeakMap<Element, { root: SVGSVGElement; box: PPTGeometry; localToRoot: Matrix }>();

function fail(): never {
  throw new PPTElementEditError('GEOMETRY', '无法读取 SVG 几何或变换，请等待页面加载后重新选择');
}
function multiply(left: Matrix, right: Matrix): Matrix {
  const [a, b, c, d, e, f] = left;
  const [g, h, i, j, k, l] = right;

  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}
function inverse(m: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const determinant = a * d - b * c;

  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) {
    fail();
  }

  return [
    d / determinant,
    -b / determinant,
    -c / determinant,
    a / determinant,
    (c * f - d * e) / determinant,
    (b * e - a * f) / determinant,
  ];
}
function matrix(element: Element): Matrix {
  const m = (element as Graphics).getCTM?.();

  if (!m) {
    fail();
  }
  const values: Matrix = [m.a, m.b, m.c, m.d, m.e, m.f];

  if (!values.every(Number.isFinite)) {
    fail();
  }

  return values;
}

function cropViewport(element: Element): { box: PPTGeometry; matrix: Matrix } | undefined {
  const image = element.firstElementChild;

  if (!image || imageCropWrapper(image) !== element) {return undefined;}
  const viewBox = imageCropViewBox(element);
  const length = (name: 'x' | 'y' | 'width' | 'height', fallback: number) => {
    const resolved = (element as SVGSVGElement)[name]?.baseVal?.value;

    if (typeof resolved === 'number' && Number.isFinite(resolved)) {return resolved;}
    const raw = element.getAttribute(name);

    if (raw === null) {return fallback;}
    const value = raw.trim().replace(/px$/i, '');

    return value ? Number(value) : NaN;
  };
  const x = length('x', 0);
  const y = length('y', 0);
  const width = length('width', NaN);
  const height = length('height', NaN);

  if (!viewBox || ![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {fail();}
  let sx = width / viewBox.width;
  let sy = height / viewBox.height;
  let offsetX = 0;
  let offsetY = 0;
  const aspect = (element.getAttribute('preserveAspectRatio') || 'xMidYMid meet')
    .trim()
    .replace(/^defer\s+/, '');

  if (aspect !== 'none') {
    const match = /^x(Min|Mid|Max)Y(Min|Mid|Max)(?:\s+(meet|slice))?$/.exec(aspect);

    if (!match) {fail();}
    const scale = match[3] === 'slice' ? Math.max(sx, sy) : Math.min(sx, sy);

    sx = scale;
    sy = scale;
    const fraction = (value: string) => value === 'Min' ? 0 : value === 'Mid' ? 0.5 : 1;

    offsetX = (width - viewBox.width * sx) * fraction(match[1]);
    offsetY = (height - viewBox.height * sy) * fraction(match[2]);
  }
  const tx = x + offsetX - viewBox.x * sx;
  const ty = y + offsetY - viewBox.y * sy;

  return {
    box: { x: (x - tx) / sx, y: (y - ty) / sy, width: width / sx, height: height / sy },
    matrix: [sx, 0, 0, sy, tx, ty],
  };
}

function projectBox(box: PPTGeometry, [a, b, c, d, e, f]: Matrix): PPTGeometry {
  const points = [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]
    .map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);

  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function useLength(use: Element, name: 'x' | 'y' | 'width' | 'height', fallback?: number): number | undefined {
  if ((use as SVGElement).style?.getPropertyValue(name)) {return undefined;}
  const raw = use.getAttribute(name);

  if (raw === null) {return fallback;}
  const match = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(?:px)?\s*$/.exec(raw);
  const value = match ? Number(match[1]) : NaN;

  return Number.isFinite(value) ? value : undefined;
}

function symbolViewport(symbol: Element, use: Element): Matrix | undefined {
  if (symbol.hasAttribute('refX') || symbol.hasAttribute('refY')) {return undefined;}
  const viewBox = (symbol.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const width = useLength(use, 'width');
  const height = useLength(use, 'height');

  if (viewBox.length !== 4 || viewBox.some(value => !Number.isFinite(value)) ||
      viewBox[2] <= 0 || viewBox[3] <= 0 || width === undefined || height === undefined || width <= 0 || height <= 0) {return undefined;}
  const [x, y, viewWidth, viewHeight] = viewBox;
  const aspect = (symbol.getAttribute('preserveAspectRatio') || 'xMidYMid meet').trim().replace(/^defer\s+/, '');

  if (aspect === 'none') {return [width / viewWidth, 0, 0, height / viewHeight, -x * width / viewWidth, -y * height / viewHeight];}
  const match = /^x(Min|Mid|Max)Y(Min|Mid|Max)(?:\s+(meet))?$/.exec(aspect);

  if (!match) {return undefined;}
  const scale = Math.min(width / viewWidth, height / viewHeight);
  const fraction = (value: string) => value === 'Min' ? 0 : value === 'Mid' ? 0.5 : 1;

  return [scale, 0, 0, scale,
    (width - viewWidth * scale) * fraction(match[1]) - x * scale,
    (height - viewHeight * scale) * fraction(match[2]) - y * scale];
}

function visibleCropBox(element: Element): PPTGeometry | undefined {
  if (element.localName !== 'use' && (element.localName !== 'g' || !element.querySelector('svg,use'))) {return undefined;}
  try {
    const hasVisualChild = (container: Element): boolean => Array.from(container.children).some(child => {
      if (['defs', 'desc', 'metadata', 'style', 'title'].includes(child.localName)) {return false;}
      if (child.ownerDocument.defaultView?.getComputedStyle(child).display === 'none') {return false;}

      return ['g', 'a', 'svg'].includes(child.localName)
        ? hasVisualChild(child)
        : ['rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'image', 'use', 'text', 'foreignObject'].includes(child.localName) ||
          typeof (child as Graphics).getBBox === 'function';
    });

    type Measurement = { box?: PPTGeometry; hasCrop: boolean };
    let useCount = 0;

    function measureUse(use: Element, seen: Set<Element>): Measurement | undefined {
      useCount++;
      if (useCount > 10_000 || seen.size > 64) {return undefined;}
      const direct = use.getAttribute('href')?.trim() || '';
      const legacy = use.getAttributeNS('http://www.w3.org/1999/xlink', 'href')?.trim() || '';

      if (direct && legacy && direct !== legacy) {return undefined;}
      const reference = direct || legacy;

      if (!/^#[\w:.-]+$/.test(reference)) {return undefined;}
      let root = (use as SVGElement).ownerSVGElement;

      while (root?.ownerSVGElement) {root = root.ownerSVGElement;}
      if (!root) {return undefined;}
      const matches = [root, ...Array.from(root.querySelectorAll('[id]'))].filter(candidate => candidate.id === reference.slice(1));

      if (matches.length !== 1 || seen.has(matches[0]) ||
          (root.isConnected && root.ownerDocument.getElementById(reference.slice(1)) !== matches[0])) {return undefined;}
      const target = matches[0];

      if (!['g', 'symbol', 'use'].includes(target.localName)) {return { hasCrop: false };}
      if (target.localName !== 'use' && !target.querySelector('svg,use')) {return { hasCrop: false };}
      const nextSeen = new Set(seen).add(target);
      const content = target.localName === 'use' ? measureUse(target, nextSeen) : measure(target, nextSeen);

      if (!content || !content.hasCrop) {return content;}
      if (!content.box) {return undefined;}
      const targetScreen = (target as SVGGraphicsElement).getScreenCTM?.();
      const parentScreen = (target.parentElement as SVGGraphicsElement | null)?.getScreenCTM?.();
      const x = useLength(use, 'x', 0);
      const y = useLength(use, 'y', 0);

      if (!targetScreen || !parentScreen || x === undefined || y === undefined) {return undefined;}
      const own = multiply(inverse([parentScreen.a, parentScreen.b, parentScreen.c, parentScreen.d, parentScreen.e, parentScreen.f]),
        [targetScreen.a, targetScreen.b, targetScreen.c, targetScreen.d, targetScreen.e, targetScreen.f]);
      let transform = multiply([1, 0, 0, 1, x, y], own);

      if (target.localName === 'symbol') {
        const viewport = symbolViewport(target, use);

        if (!viewport) {return undefined;}
        transform = multiply(transform, viewport);
      }

      return { box: projectBox(content.box, transform), hasCrop: true };
    }
    function measure(container: Element, seen: Set<Element>): Measurement | undefined {
      const screen = (container as SVGGraphicsElement).getScreenCTM?.();

      if (!screen) {return undefined;}
      const toContainer = inverse([screen.a, screen.b, screen.c, screen.d, screen.e, screen.f]);
      const points: number[][] = [];
      let hasCrop = false;

      for (const child of Array.from(container.children)) {
        if (['defs', 'desc', 'metadata', 'style', 'title'].includes(child.localName)) {continue;}
        if (child.ownerDocument.defaultView?.getComputedStyle(child).display === 'none') {continue;}
        if (['g', 'a'].includes(child.localName) && !hasVisualChild(child)) {continue;}
        const viewport = child.localName === 'svg' ? cropViewport(child) : undefined;
        const referenced = child.localName === 'use' ? measureUse(child, seen) : undefined;

        if (child.localName === 'use' && !referenced) {return undefined;}
        const nested = !viewport && ['g', 'a'].includes(child.localName) && child.querySelector('svg,use')
          ? measure(child, seen)
          : undefined;

        if (!viewport && ['g', 'a'].includes(child.localName) && child.querySelector('svg,use') && !nested) {return undefined;}
        const box = viewport?.box ?? (referenced?.hasCrop ? referenced.box : nested?.hasCrop ? nested.box : (child as Graphics).getBBox?.());

        if (!box && ['g', 'a'].includes(child.localName) && !child.children.length) {continue;}
        const transform = (child as SVGGraphicsElement).getScreenCTM?.();

        if (!box || !transform || ![box.x, box.y, box.width, box.height].every(Number.isFinite)) {return undefined;}
        if (viewport || nested?.hasCrop || referenced?.hasCrop) {hasCrop = true;}
        const [a, b, c, d, e, f] = multiply(toContainer, [transform.a, transform.b, transform.c, transform.d, transform.e, transform.f]);

        for (const [x, y] of [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]) {points.push([a * x + c * y + e, b * x + d * y + f]);}
      }
      if (!points.length) {return { hasCrop };}
      if (points.some(point => point.some(value => !Number.isFinite(value)))) {return undefined;}
      const xs = points.map(([x]) => x);
      const ys = points.map(([, y]) => y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);

      return { box: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }, hasCrop };
    }
    const result = element.localName === 'use'
      ? measureUse(element, new Set([element]))
      : measure(element, new Set([element]));

    return result?.hasCrop ? result.box : undefined;
  } catch {
    return undefined;
  }
}

function boxFromBBox(element: Element): PPTGeometry | undefined {
  try {
    return (element as Graphics).getBBox?.();
  } catch {
    return undefined;
  }
}

function geometryBox(element: Element): PPTGeometry | undefined {
  return cropViewport(element)?.box ?? visibleCropBox(element) ?? boxFromBBox(element);
}

/** Calculate the bounding box of the currently selected element. */
export function readPPTSelectionBounds(element: Element): DOMRect {
  try {
    const carrier = cropGeometryCarrier(element);
    const viewport = cropViewport(carrier);
    const box = viewport?.box ?? visibleCropBox(carrier);
    const matrix = (carrier as SVGGraphicsElement).getScreenCTM?.();

    if (!box || !matrix) {return element.getBoundingClientRect();}
    const { x, y, width, height } = box;
    const points = [
      [x, y], [x + width, y], [x, y + height], [x + width, y + height],
    ].map(([px, py]) => [matrix.a * px + matrix.c * py + matrix.e, matrix.b * px + matrix.d * py + matrix.f]);

    if (points.some(point => point.some(value => !Number.isFinite(value)))) {return element.getBoundingClientRect();}
    const xs = points.map(([px]) => px);
    const ys = points.map(([, py]) => py);
    const left = Math.min(...xs);
    const top = Math.min(...ys);

    return new DOMRect(left, top, Math.max(...xs) - left, Math.max(...ys) - top);
  } catch {
    return element.getBoundingClientRect();
  }
}
function coordinateSpace(element: Element) {
  let root = (element as SVGElement).ownerSVGElement;

  if (!root) {
    fail();
  }
  while (root.ownerSVGElement) {
    root = root.ownerSVGElement;
  }
  const rootInverse = inverse(matrix(root));
  const localToRoot = multiply(rootInverse, matrix(element));
  const parent = element.parentElement as Element | null;

  if (!parent) {
    fail();
  }
  const parentToRoot = parent === root ? IDENTITY : multiply(rootInverse, matrix(parent));

  return { localToRoot, parentToRoot };
}

/** Store the initial geometric information to be compared and restored later. */
export function capturePPTBaselineGeometry(source: Element, baseline: Element): void {
  baselineGeometry.delete(baseline);
  if (!source.isConnected || !BASELINE_GEOMETRY_TAGS.has(source.localName) ||
      source.closest('defs,clipPath,mask,pattern,symbol')) {return;}
  try {
    const carrier = cropGeometryCarrier(source);
    let root = (carrier as SVGElement).ownerSVGElement;

    while (root?.ownerSVGElement) {root = root.ownerSVGElement;}
    const box = geometryBox(carrier);

    if (!root || !box || ![box.x, box.y, box.width, box.height].every(Number.isFinite)) {return;}
    baselineGeometry.set(baseline, {
      root,
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      localToRoot: coordinateSpace(carrier).localToRoot,
    });
  } catch {
    // Some SVG nodes are not rendered and do not have a measurable box.
  }
}

/** Read the element geometric reference from the previous record. */
export function readPPTBaselineGeometry(baseline: Element): PPTGeometry | undefined {
  const saved = baselineGeometry.get(baseline);

  if (!saved?.root.isConnected) {return undefined;}
  try {
    const [a, b, c, d, e, f] = multiply(matrix(saved.root), saved.localToRoot);
    const { x, y, width, height } = saved.box;
    const points = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]]
      .map(([px, py]) => [a * px + c * py + e, b * px + d * py + f]);
    const xs = points.map(([px]) => px);
    const ys = points.map(([, py]) => py);
    const left = Math.min(...xs);
    const top = Math.min(...ys);

    return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  } catch {
    return undefined;
  }
}

/** Return the aligned boundary of the outer SVG in user coordinates, not using pixel values as element coordinates. */
export function readGeometry(element: Element): PPTGeometry {
  const carrier = cropGeometryCarrier(element);

  if (carrier !== element) {
    return readGeometry(carrier);
  }
  const box = geometryBox(element);

  if (
    box === undefined ||
    ![box.x, box.y, box.width, box.height].every(Number.isFinite)
  ) {
    fail();
  }
  const {
    localToRoot: [a, b, c, d, e, f],
  } = coordinateSpace(element);

  if (element.localName === 'circle' || element.localName === 'ellipse') {
    // Project the ellipse itself, not the corners of its local bounding box.
    const width = Math.hypot(a * box.width, c * box.height);
    const height = Math.hypot(b * box.width, d * box.height);
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    return { x: a * cx + c * cy + e - width / 2, y: b * cx + d * cy + f - height / 2, width, height };
  }
  const points = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);

  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function geometryTransform(
  element: Element,
  change: { kind: 'move'; x: number; y: number } | { kind: 'resize'; width: number; height: number },
): string {
  const box = readGeometry(element);
  const { localToRoot, parentToRoot } = coordinateSpace(element);
  const rootToParent = inverse(parentToRoot);
  const own = multiply(rootToParent, localToRoot);
  let operation: Matrix;

  if (change.kind === 'move') {
    if (![change.x, change.y].every(Number.isFinite)) {
      throw new PPTElementEditError('VALUE', '位置必须是有效数字');
    }
    operation = [1, 0, 0, 1, change.x - box.x, change.y - box.y];
  } else {
    if (
      ![change.width, change.height].every(value => Number.isFinite(value) && value > 0) ||
      box.width <= 0 ||
      box.height <= 0
    ) {
      throw new PPTElementEditError('VALUE', '当前对象无法缩放，宽高必须大于零');
    }
    const sx = change.width / box.width;
    const sy = change.height / box.height;

    operation = [sx, 0, 0, sy, box.x * (1 - sx), box.y * (1 - sy)];
  }
  // Convert the slide-space edit to parent coordinates before composing it
  // with the object's transform. This keeps edits aligned within rotated groups.
  const next = multiply(multiply(rootToParent, multiply(operation, parentToRoot)), own);

  if (!next.every(Number.isFinite)) {
    fail();
  }

  return `matrix(${next.map(value => Number(value.toFixed(6))).join(',')})`;
}

export function parentGeometry(element: Element) {
  const { localToRoot, parentToRoot } = coordinateSpace(element);

  return multiply(inverse(parentToRoot), localToRoot);
}

export function geometryDelta(element: Element, dx: number, dy: number, parent = false): { x: number; y: number } {
  const space = coordinateSpace(element);
  const [a, b, c, d] = inverse(parent ? space.parentToRoot : space.localToRoot);

  return { x: a * dx + c * dy, y: b * dx + d * dy };
}

export function localGeometry(element: Element) {
  const box = geometryBox(element);

  if (box === undefined) {
    fail();
  }

  return { box, matrix: coordinateSpace(element).localToRoot };
}

function renderMatrix(element: Element): Matrix {
  const m = (element as Graphics).getCTM?.();

  if (!m) {fail();}
  const values: Matrix = [
    m.a,
    m.b,
    m.c,
    m.d,
    m.e,
    m.f,
  ];

  if (!values.every(Number.isFinite)) {fail();}

  return values;
}

/** Get the position and size of an element in the current rendering state. */
export function readRenderGeometry(element: Element): PPTGeometry {
  const carrier = cropGeometryCarrier(element);

  if (carrier !== element) {return readRenderGeometry(carrier);}
  const box = geometryBox(element);

  if (
    box === undefined ||
    ![box.x, box.y, box.width, box.height].every(Number.isFinite)
  ) {
    fail();
  }
  const [a, b, c, d, e, f] = renderMatrix(element);
  const points = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x, box.y + box.height],
    [box.x + box.width, box.y + box.height],
  ].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);

  return {
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
  };
}

export function renderParentMatrix(element: Element): Matrix {
  const parent = element.parentElement;

  if (!parent) {fail();}
  const m = (parent as unknown as Graphics).getCTM?.();

  if (!m) {return IDENTITY;}
  const values: Matrix = [
    m.a,
    m.b,
    m.c,
    m.d,
    m.e,
    m.f,
  ];

  if (!values.every(Number.isFinite)) {fail();}

  return values;
}

export function renderOwnMatrix(element: Element): Matrix {
  const own = multiply(inverse(renderParentMatrix(element)), renderMatrix(element));
  const viewport = cropViewport(element);

  return viewport ? multiply(own, inverse(viewport.matrix)) : own;
}

export function renderGeometryDelta(
  element: Element,
  dx: number,
  dy: number,
): { x: number; y: number } {
  const [a, b, c, d] = inverse(renderParentMatrix(element));

  return { x: a * dx + c * dy, y: b * dx + d * dy };
}

export function renderGeometryTransform(
  element: Element,
  change:
    | { kind: 'move'; x: number; y: number }
    | { kind: 'resize'; width: number; height: number },
): string {
  const box = readRenderGeometry(element);
  const parent = renderParentMatrix(element);
  const own = renderOwnMatrix(element);
  let operation: Matrix;

  if (change.kind === 'move') {
    if (![change.x, change.y].every(Number.isFinite)) {
      throw new PPTElementEditError('VALUE', '位置必须是有效数字');
    }
    const dx = change.x - box.x;
    const dy = change.y - box.y;
    const [a, b, c, d] = inverse(parent);

    operation = [1, 0, 0, 1, a * dx + c * dy, b * dx + d * dy];
  } else {
    if (
      ![change.width, change.height].every(
        value => Number.isFinite(value) && value > 0,
      ) ||
      box.width <= 0 ||
      box.height <= 0
    ) {
      throw new PPTElementEditError('VALUE', '宽高必须大于零');
    }
    const inverseParent = inverse(parent);
    const sx = change.width / box.width;
    const sy = change.height / box.height;
    const renderOp: Matrix = [
      sx,
      0,
      0,
      sy,
      box.x * (1 - sx),
      box.y * (1 - sy),
    ];

    operation = multiply(inverseParent, multiply(renderOp, parent));
  }
  const next = multiply(operation, own);

  if (!next.every(Number.isFinite)) {fail();}

  return `matrix(${next.map(value => Number(value.toFixed(6))).join(',')})`;
}
