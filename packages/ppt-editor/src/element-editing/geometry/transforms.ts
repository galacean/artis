import { PPTElementEditError } from '../../types';
import { readGeometry } from './geometry';
import { cropGeometryCarrier } from '../image/image-crop';

type Matrix = readonly [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const NON_VISUAL = new Set(['defs', 'desc', 'metadata', 'style', 'title']);

function fail(message: string): never {
  throw new PPTElementEditError('GEOMETRY', message);
}

function multiply(left: Matrix, right: Matrix): Matrix {
  const [a, b, c, d, e, f] = left;
  const [g, h, i, j, k, l] = right;

  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

function inverse(value: Matrix): Matrix {
  const [a, b, c, d, e, f] = value;
  const determinant = a * d - b * c;

  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) {fail('当前组合变换不可逆');}

  return [
    d / determinant,
    -b / determinant,
    -c / determinant,
    a / determinant,
    (c * f - d * e) / determinant,
    (b * e - a * f) / determinant,
  ];
}

function domMatrix(element: Element): Matrix {
  const matrix = (element as SVGGraphicsElement).getCTM?.();

  if (!matrix) {fail('无法读取组合变换，请等待页面加载后重试');}
  const value: Matrix = [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f];

  if (!value.every(Number.isFinite)) {fail('组合变换包含无效数值');}

  return value;
}

function coordinateSpace(element: Element) {
  let root = (element as SVGElement).ownerSVGElement;

  if (!root) {fail('当前对象不属于 SVG 页面');}
  while (root.ownerSVGElement) {root = root.ownerSVGElement;}
  const rootInverse = inverse(domMatrix(root));
  const localToRoot = multiply(rootInverse, domMatrix(element));
  const parent = element.parentElement;
  const parentToRoot =
    !parent || parent === (root as unknown as Element) ? IDENTITY : multiply(rootInverse, domMatrix(parent));

  return {
    localToRoot,
    parentToRoot,
    own: multiply(inverse(parentToRoot), localToRoot),
  };
}

function orthogonal(matrix: Matrix): boolean {
  const [a, b, c, d] = matrix;
  const scaleX = Math.hypot(a, b);
  const scaleY = Math.hypot(c, d);

  // Columns of R · scale are transformed local coordinate axes; with nonuniform scaling, its rows need not be orthogonal.
  // tolerate the formatMatrix to maintain six decimal places of precision, but not to allow degradation or shear transformations.
  const tolerance = Math.min(1e-6 * (scaleX + scaleY), 1e-4 * scaleX * scaleY);

  return scaleX > 0 && scaleY > 0 && Math.abs(a * c + b * d) <= tolerance;
}

function isIdentityMatrix(matrix: Matrix): boolean {
  const [a, b, c, d, e, f] = matrix;

  return (
    Math.abs(a - 1) <= 1e-6 &&
    Math.abs(b) <= 1e-6 &&
    Math.abs(c) <= 1e-6 &&
    Math.abs(d - 1) <= 1e-6 &&
    Math.abs(e) <= 1e-6 &&
    Math.abs(f) <= 1e-6
  );
}

function writeMatrixOrClear(element: Element, matrix: Matrix): void {
  if (isIdentityMatrix(matrix)) {
    element.removeAttribute('transform');
  } else {
    element.setAttribute('transform', formatMatrix(matrix));
  }
}

function formatMatrix(matrix: Matrix): string {
  if (!matrix.every(Number.isFinite)) {fail('组合变换结果无效');}

  return `matrix(${matrix.map(value => Number(value.toFixed(6))).join(',')})`;
}

function renderCenterInParent(element: Element): { x: number; y: number } {
  const box = readGeometry(element);
  const rootPoint = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const inverseParent = inverse(coordinateSpace(element).parentToRoot);
  const [a, b, c, d, e, f] = inverseParent;

  return {
    x: a * rootPoint.x + c * rootPoint.y + e,
    y: b * rootPoint.x + d * rootPoint.y + f,
  };
}

function rotationMatrix(degrees: number, pivot: { x: number; y: number }): Matrix {
  const radians = (degrees * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);

  return [
    cosine,
    sine,
    -sine,
    cosine,
    pivot.x - cosine * pivot.x + sine * pivot.y,
    pivot.y - sine * pivot.x - cosine * pivot.y,
  ];
}

function reflectionMatrix(axis: 'horizontal' | 'vertical' | 'both', pivot: { x: number; y: number }): Matrix {
  const x = axis === 'horizontal' || axis === 'both' ? -1 : 1;
  const y = axis === 'vertical' || axis === 'both' ? -1 : 1;

  return [x, 0, 0, y, pivot.x * (1 - x), pivot.y * (1 - y)];
}

export function containsText(element: Element): boolean {
  return element.localName === 'text' || Boolean(element.querySelector('text,tspan'));
}

export function ownTransformMatrix(element: Element): Matrix {
  return coordinateSpace(cropGeometryCarrier(element)).own;
}

export function readRotation(element: Element): number {
  const matrix = ownTransformMatrix(element);

  if (!orthogonal(matrix)) {fail('当前组合包含剪切变换，不能单独编辑旋转');}
  const angle = ((Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI + 360) % 360;
  // Prevent six-decimal matrix reads from yielding 5.999973° and affecting the next whole-degree drag.
  const nearest = Math.round(angle);

  return Math.abs(angle - nearest) < 1e-4 ? nearest % 360 : Number(angle.toFixed(6));
}

export function applyRotation(element: Element, value: number): void {
  const target = cropGeometryCarrier(element);

  if (!Number.isFinite(value)) {fail('旋转角度必须是有效数值');}
  const matrix = ownTransformMatrix(target);

  if (!orthogonal(matrix)) {fail('当前组合包含剪切变换，不能单独编辑旋转');}
  const current = (Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI;
  const delta = value - current;
  const center = renderCenterInParent(target);
  const next = multiply(rotationMatrix(delta, center), matrix);
  const roundedRect =
    target.localName === 'rect' && ['rx', 'ry'].some(name => Number(target.getAttribute(name) ?? 0) > 0);

  if (containsText(target) || roundedRect) {
    const scaleX = Math.hypot(matrix[0], matrix[1]);
    const scaleY = Math.hypot(matrix[2], matrix[3]);

    if (
      Math.abs(scaleX - 1) > 1e-6 ||
      Math.abs(scaleY - 1) > 1e-6 ||
      matrix[0] * matrix[3] - matrix[1] * matrix[2] <= 0
    ) {fail('含文字或圆角的组合只支持平移和旋转，不能混用缩放或镜像');}
    const [a, b, , , e, f] = next;
    const textAngle = (Math.atan2(b, a) * 180) / Math.PI;
    const translate =
      Math.abs(e) > 1e-6 || Math.abs(f) > 1e-6
        ? `translate(${Number(e.toFixed(6))} ${Number(f.toFixed(6))}) `
        : '';

    target.setAttribute(
      'transform',
      `${translate}rotate(${Number(textAngle.toFixed(6))})`,
    );
  } else {
    writeMatrixOrClear(target, next);
  }
}

export type MirrorState = 'keep' | 'horizontal' | 'vertical' | 'both';

export function readMirror(element: Element): MirrorState {
  const matrix = ownTransformMatrix(element);

  if (!orthogonal(matrix)) {fail('当前组合包含剪切变换，不能单独编辑镜像');}
  if (Math.abs(matrix[1]) > 1e-6 || Math.abs(matrix[2]) > 1e-6) {fail('已旋转的组合暂不支持读取镜像方向，请先恢复旋转');}
  const horizontal = matrix[0] < 0;
  const vertical = matrix[3] < 0;

  return horizontal && vertical ? 'both' : horizontal ? 'horizontal' : vertical ? 'vertical' : 'keep';
}

export function applyMirror(element: Element, target: MirrorState): void {
  const carrier = cropGeometryCarrier(element);

  if (target === 'keep') {return;}
  if (containsText(carrier)) {fail('含文字的对象不能镜像，请分别调整子对象');}
  const roundedRect =
    carrier.localName === 'rect' && ['rx', 'ry'].some(name => Number(carrier.getAttribute(name) ?? 0) > 0);

  if (roundedRect) {
    const existing = carrier.getAttribute('transform')?.trim() ?? '';
    const mirrorMatch =
      /^translate\(([-\d.]+)\s+([-\d.]+)\)\s+scale\((-?1)\s+(-?1)\)\s+translate\(([-\d.]+)\s+([-\d.]+)\)$/.exec(
        existing,
      );

    if (existing && !mirrorMatch) {fail('已有变换的圆角矩形不能继续镜像，请先恢复原变换');}
    const center = mirrorMatch
      ? { x: Number(mirrorMatch[1]), y: Number(mirrorMatch[2]) }
      : renderCenterInParent(carrier);
    const currentX = mirrorMatch ? Number(mirrorMatch[3]) : 1;
    const currentY = mirrorMatch ? Number(mirrorMatch[4]) : 1;
    const x = currentX * (target === 'horizontal' || target === 'both' ? -1 : 1);
    const y = currentY * (target === 'vertical' || target === 'both' ? -1 : 1);

    if (x === 1 && y === 1) {
      carrier.removeAttribute('transform');
    } else {
      carrier.setAttribute(
        'transform',
        `translate(${Number(center.x.toFixed(6))} ${Number(center.y.toFixed(6))}) scale(${x} ${y}) translate(${Number((-center.x).toFixed(6))} ${Number((-center.y).toFixed(6))})`,
      );
    }

    return;
  }
  const toggle = (axis: 'horizontal' | 'vertical') => {
    const matrix = ownTransformMatrix(carrier);
    const center = renderCenterInParent(carrier);

    writeMatrixOrClear(carrier, multiply(reflectionMatrix(axis, center), matrix));
  };
  const targetHorizontal = target === 'horizontal' || target === 'both';
  const targetVertical = target === 'vertical' || target === 'both';

  if (targetHorizontal) {toggle('horizontal');}
  if (targetVertical) {toggle('vertical');}
}

export type LayerOrder = 'keep' | 'forward' | 'backward' | 'front' | 'back';

function visualSiblings(element: Element): Element[] {
  return Array.from(element.parentElement?.children ?? []).filter(sibling => !NON_VISUAL.has(sibling.localName));
}

export function moveLayer(element: Element, order: LayerOrder): void {
  element = cropGeometryCarrier(element);
  if (order === 'keep') {return;}
  const parent = element.parentElement;

  if (!parent) {fail('当前对象没有可调整层级的父级');}
  const siblings = visualSiblings(element);
  const index = siblings.indexOf(element);

  if (index < 0) {fail('当前对象不在可调整的层级中');}
  if (order === 'front') {
    parent.append(element);
  } else if (order === 'back') {
    parent.insertBefore(element, siblings[0]);
  } else if (order === 'forward') {
    const next = siblings[index + 1];

    if (next) {parent.insertBefore(next, element);}
  } else {
    const previous = siblings[index - 1];

    if (previous) {parent.insertBefore(element, previous);}
  }
}
