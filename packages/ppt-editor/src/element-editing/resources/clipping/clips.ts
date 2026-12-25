import { imageCropWrapper, readImageCrop } from '../../image/image-crop';
import { roundedClipGeometry, updateRoundedClipPath } from './rounded-clip-path';

const SUPPORTED_SHAPES = new Set(['circle', 'ellipse', 'rect', 'path', 'polygon']);
const NON_VISUAL_TAGS = new Set(['desc', 'metadata', 'style', 'title']);
const NUMBER = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:px)?$/;
const CIRCLE_MARKER = 'data-ppt-editor-circle-clip';

export type ClipShapeType = 'rect' | 'circle' | 'ellipse' | 'path' | 'polygon';

export function clipShape(clip: Element): Element | undefined {
  const shapes = Array.from(clip.children).filter(child => !NON_VISUAL_TAGS.has(child.localName));

  return shapes.length === 1 && SUPPORTED_SHAPES.has(shapes[0].localName) ? shapes[0] : undefined;
}

export function clipShapeType(clip: Element): ClipShapeType | undefined {
  const shape = clipShape(clip);

  if (shape && isMappedCircleClip(shape)) {return 'circle';}

  return shape?.localName === 'path' && roundedClipGeometry(shape)
    ? 'rect'
    : shape?.localName as ClipShapeType | undefined;
}

function numeric(value: string | null, fallback = 0): number | undefined {
  if (value === null || value.trim() === '') {return fallback;}
  const match = NUMBER.exec(value.trim());

  return match && Number.isFinite(Number(match[1])) ? Number(match[1]) : undefined;
}

function clipUnits(clip: Element): 'userSpaceOnUse' | 'objectBoundingBox' {
  return clip.getAttribute('clipPathUnits') === 'objectBoundingBox' ? 'objectBoundingBox' : 'userSpaceOnUse';
}

function close(left: number, right: number): boolean {
  return Math.abs(left - right) <= 1e-6;
}

export function isMappedCircleClip(shape: Element): boolean {
  if (shape.localName !== 'ellipse') {return false;}
  try {
    const values: unknown = JSON.parse(shape.getAttribute(CIRCLE_MARKER) ?? 'null');

    if (!Array.isArray(values) || values.length !== 4) {return false;}
    const numbers: unknown[] = values;
    const names = ['cx', 'cy', 'rx', 'ry'];

    return names.every((name, index) => {
      const raw = shape.getAttribute(name);
      const value = numbers[index];

      return raw !== null && !(shape as SVGElement).style?.getPropertyValue(name) &&
        typeof value === 'number' && Number.isFinite(value) &&
        Number.isFinite(Number(raw)) && close(Number(raw), value);
    });
  } catch {
    return false;
  }
}

export function updateMappedCircleMarker(shape: Element): void {
  const values = ['cx', 'cy', 'rx', 'ry'].map(name => Number(shape.getAttribute(name)));

  shape.setAttribute(CIRCLE_MARKER, JSON.stringify(values));
}

function replaceMappedCircle(shape: Element, tag: 'circle' | 'ellipse'): Element {
  if (Array.from(shape.children).some(child => !NON_VISUAL_TAGS.has(child.localName)) ||
      ['cx', 'cy', 'r', 'rx', 'ry'].some(name => (shape as SVGElement).style?.getPropertyValue(name))) {throw new Error('当前圆形裁剪包含无法等比转换的样式或内容');}
  const replacement = shape.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag);

  for (const attribute of Array.from(shape.attributes)) {
    if (['cx', 'cy', 'r', 'rx', 'ry', CIRCLE_MARKER].includes(attribute.name)) {continue;}
    if (attribute.namespaceURI !== null && attribute.namespaceURI !== '') {replacement.setAttributeNS(attribute.namespaceURI, attribute.name, attribute.value);} else {replacement.setAttribute(attribute.name, attribute.value);}
  }
  replacement.append(...Array.from(shape.childNodes));
  shape.replaceWith(replacement);

  return replacement;
}

export function clipRectRadiusScale(clip: Element, image: Element): { x: number; y: number } | undefined {
  const wrapper = imageCropWrapper(image);
  const frame = wrapper ?? image;
  const width = numeric(frame.getAttribute('width'));
  const height = numeric(frame.getAttribute('height'));

  if (width === undefined || height === undefined || width <= 0 || height <= 0) {return undefined;}
  if (wrapper) {
    const crop = readImageCrop(image);

    return { x: width / crop.width, y: height / crop.height };
  }

  return clipUnits(clip) === 'objectBoundingBox' ? { x: width, y: height } : { x: 1, y: 1 };
}

function radiusValue(shape: Element, name: 'rx' | 'ry'): string | null {
  return (shape as SVGElement).style?.getPropertyValue(name) || shape.getAttribute(name);
}

export function clipRectRadii(clip: Element, image: Element): { x: number; y: number; scaleX: number; scaleY: number } | undefined {
  const shape = clipShape(clip);

  if (!shape || clipShapeType(clip) !== 'rect') {return undefined;}
  if (shape.localName === 'path') {
    const geometry = roundedClipGeometry(shape);
    const scale = clipRectRadiusScale(clip, image);

    if (!geometry || !scale) {throw new Error('无法读取裁剪圆角或图片画框');}

    return { x: geometry.rx, y: geometry.ry, scaleX: scale.x, scaleY: scale.y };
  }
  const rawX = radiusValue(shape, 'rx');
  const rawY = radiusValue(shape, 'ry');

  if (rawX === null && rawY === null) {return undefined;}
  const rx = rawX === null ? undefined : numeric(rawX);
  const ry = rawY === null ? undefined : numeric(rawY);
  const scale = clipRectRadiusScale(clip, image);

  if ((rawX !== null && rx === undefined) || (rawY !== null && ry === undefined) || !scale) {throw new Error('无法读取裁剪圆角或图片画框');}

  return { x: rx ?? ry ?? 0, y: ry ?? rx ?? 0, scaleX: scale.x, scaleY: scale.y };
}

export function setClipRectPhysicalRadius(clip: Element, image: Element, radius: number): void {
  const shape = clipShape(clip);
  const scale = clipRectRadiusScale(clip, image);

  if (!shape || clipShapeType(clip) !== 'rect' || !scale || !Number.isFinite(radius) || radius < 0) {throw new Error('无法更新裁剪圆角或图片画框');}
  const frame = imageCropWrapper(image) ?? image;
  const width = numeric(frame.getAttribute('width'));
  const height = numeric(frame.getAttribute('height'));

  if (width === undefined || height === undefined || radius > Math.min(width, height) / 2 + 1e-6) {throw new Error('裁剪圆角不能超过画框短边的一半');}
  const updates = ([['rx', radius / scale.x], ['ry', radius / scale.y]] as const).map(([name, value]) => {
    const formatted = value.toFixed(15).replace(/\.?0+$/, '') || '0';

    if (/e/i.test(formatted) || (value > 0 && formatted === '0')) {throw new Error('裁剪圆角超出可保存的数值范围');}

    return [name, formatted] as const;
  });

  if (shape.localName === 'path') {
    const geometry = roundedClipGeometry(shape);

    if (!geometry) {throw new Error('无法读取裁剪轮廓');}
    updateRoundedClipPath(shape, { ...geometry, rx: Number(updates[0][1]), ry: Number(updates[1][1]) });

    return;
  }
  for (const [name, formatted] of updates) {
    const style = (shape as SVGElement).style;

    shape.setAttribute(name, formatted);
    if (style?.getPropertyValue(name)) {style.setProperty(name, `${formatted}px`, style.getPropertyPriority(name));}
  }
}

function presetGeometryReason(clip: Element, target?: Element): string | undefined {
  const shape = clipShape(clip);
  const shapeType = shape?.localName === 'ellipse' && isMappedCircleClip(shape) ? 'ellipse' : clipShapeType(clip);

  if (!shape || !shapeType || !['circle', 'ellipse', 'rect'].includes(shapeType) || !target) {
    return undefined;
  }
  if (target.localName !== 'image') {return undefined;}
  const cropWrapper = imageCropWrapper(target);

  if (cropWrapper && clipUnits(clip) !== 'userSpaceOnUse') {return '裁剪容器内的图片必须使用 userSpaceOnUse 裁剪路径';}
  const crop = cropWrapper ? readImageCrop(target) : undefined;
  const targetX = crop?.x ?? numeric(target.getAttribute('x'), 0);
  const targetY = crop?.y ?? numeric(target.getAttribute('y'), 0);
  const targetWidth = crop?.width ?? numeric(target.getAttribute('width'));
  const targetHeight = crop?.height ?? numeric(target.getAttribute('height'));

  if (
    targetX === undefined ||
    targetY === undefined ||
    targetWidth === undefined ||
    targetHeight === undefined ||
    targetWidth <= 0 ||
    targetHeight <= 0
  ) {return '无法校验裁剪路径与图片画框';}
  const objectBoundingBox = !cropWrapper && clipUnits(clip) === 'objectBoundingBox';
  const expectedX = objectBoundingBox ? 0 : targetX;
  const expectedY = objectBoundingBox ? 0 : targetY;
  const expectedWidth = objectBoundingBox ? 1 : targetWidth;
  const expectedHeight = objectBoundingBox ? 1 : targetHeight;
  let fits = false;

  if (shapeType === 'circle') {
    const cx = numeric(shape.getAttribute('cx'), 0);
    const cy = numeric(shape.getAttribute('cy'), 0);
    const radius = numeric(shape.getAttribute('r'));

    fits =
      close(expectedWidth, expectedHeight) &&
      cx !== undefined &&
      cy !== undefined &&
      radius !== undefined &&
      close(cx, expectedX + expectedWidth / 2) &&
      close(cy, expectedY + expectedHeight / 2) &&
      close(radius, expectedWidth / 2);
  } else if (shapeType === 'ellipse') {
    const cx = numeric(shape.getAttribute('cx'), 0);
    const cy = numeric(shape.getAttribute('cy'), 0);
    const rx = numeric(shape.getAttribute('rx'));
    const ry = numeric(shape.getAttribute('ry'));

    fits =
      cx !== undefined &&
      cy !== undefined &&
      rx !== undefined &&
      ry !== undefined &&
      close(cx, expectedX + expectedWidth / 2) &&
      close(cy, expectedY + expectedHeight / 2) &&
      close(rx, expectedWidth / 2) &&
      close(ry, expectedHeight / 2);
  } else {
    const geometry = shape.localName === 'path' ? roundedClipGeometry(shape) : undefined;
    const x = geometry?.x ?? numeric(shape.getAttribute('x'), 0);
    const y = geometry?.y ?? numeric(shape.getAttribute('y'), 0);
    const width = geometry?.width ?? numeric(shape.getAttribute('width'));
    const height = geometry?.height ?? numeric(shape.getAttribute('height'));

    fits =
      x !== undefined &&
      y !== undefined &&
      width !== undefined &&
      height !== undefined &&
      close(x, expectedX) &&
      close(y, expectedY) &&
      close(width, expectedWidth) &&
      close(height, expectedHeight);
    if (fits) {
      try {
        const radii = clipRectRadii(clip, target);

        if (radii && (radii.x > 0 || radii.y > 0)) {
          const tolerance = cropWrapper ? 1e-3 : 1e-6;

          fits = Math.abs(radii.x * radii.scaleX - radii.y * radii.scaleY) <= tolerance;
        }
      } catch {
        fits = false;
      }
    }
  }

  return fits ? undefined : '圆形、椭圆或矩形裁剪必须覆盖图片完整画框；局部裁剪请使用路径或多边形';
}

export function fitClipPathToImage(clip: Element, image: Element): void {
  const wrapper = imageCropWrapper(image);

  if (!wrapper) {return;}
  const crop = readImageCrop(image);

  wrapper.setAttribute('data-pptx-crop', '1');
  clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
  let shape = clipShape(clip);

  if (!shape) {return;}
  const mappedCircle = isMappedCircleClip(shape);

  if (shape.localName === 'circle' && !close(crop.width, crop.height)) {
    shape = replaceMappedCircle(shape, 'ellipse');
    shape.setAttribute(CIRCLE_MARKER, '[]');
  } else if (mappedCircle && close(crop.width, crop.height)) {
    shape = replaceMappedCircle(shape, 'circle');
  }
  if (clipShapeType(clip) === 'rect') {
    if (shape.localName === 'path') {
      const geometry = roundedClipGeometry(shape);

      if (!geometry) {throw new Error('无法读取裁剪轮廓');}
      updateRoundedClipPath(shape, { ...geometry, ...crop });
    } else {
      shape.setAttribute('x', String(crop.x));
      shape.setAttribute('y', String(crop.y));
      shape.setAttribute('width', String(crop.width));
      shape.setAttribute('height', String(crop.height));
    }
  } else if (shape.localName === 'circle') {
    shape.setAttribute('cx', String(crop.x + crop.width / 2));
    shape.setAttribute('cy', String(crop.y + crop.height / 2));
    shape.setAttribute('r', String(Math.min(crop.width, crop.height) / 2));
  } else if (shape.localName === 'ellipse') {
    shape.setAttribute('cx', String(crop.x + crop.width / 2));
    shape.setAttribute('cy', String(crop.y + crop.height / 2));
    shape.setAttribute('rx', String(crop.width / 2));
    shape.setAttribute('ry', String(crop.height / 2));
    if (mappedCircle || shape.hasAttribute(CIRCLE_MARKER)) {updateMappedCircleMarker(shape);}
  } else if (shape.localName === 'path') {
    shape.setAttribute(
      'd',
      `M${crop.x} ${crop.y}L${crop.x + crop.width} ${crop.y}L${crop.x + crop.width} ${crop.y + crop.height}L${crop.x} ${crop.y + crop.height}Z`,
    );
  } else {
    shape.setAttribute(
      'points',
      `${crop.x},${crop.y} ${crop.x + crop.width},${crop.y} ${crop.x + crop.width},${crop.y + crop.height} ${crop.x},${crop.y + crop.height}`,
    );
  }
}

export function createClipPath(document: Document, id: string, shapeType: 'rect' | 'ellipse' | 'path'): Element {
  const clip = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath');

  clip.id = id;
  clip.setAttribute('clipPathUnits', 'objectBoundingBox');
  clip.append(createClipShape(document, shapeType));

  return clip;
}

export function createClipShape(document: Document, shapeType: ClipShapeType): Element {
  const shape = document.createElementNS('http://www.w3.org/2000/svg', shapeType);

  if (shapeType === 'rect') {
    shape.setAttribute('x', '0');
    shape.setAttribute('y', '0');
    shape.setAttribute('width', '1');
    shape.setAttribute('height', '1');
  } else if (shapeType === 'ellipse') {
    shape.setAttribute('cx', '0.5');
    shape.setAttribute('cy', '0.5');
    shape.setAttribute('rx', '0.5');
    shape.setAttribute('ry', '0.5');
  } else if (shapeType === 'circle') {
    shape.setAttribute('cx', '0.5');
    shape.setAttribute('cy', '0.5');
    shape.setAttribute('r', '0.5');
  } else if (shapeType === 'polygon') {
    shape.setAttribute('points', '0,0 1,0 1,1 0,1');
  } else if (shapeType === 'path') {
    shape.setAttribute('d', 'M0 0L1 0L1 1L0 1Z');
  }

  return shape;
}

export function clipPathContractReason(clip: Element, target?: Element): string | undefined {
  if (clip.localName !== 'clipPath') {
    return '资源不是裁剪路径定义';
  }
  if (clip.hasAttribute('transform')) {return '裁剪路径定义不能使用 transform';}
  const units = clip.getAttribute('clipPathUnits') ?? 'userSpaceOnUse';

  if (!['userSpaceOnUse', 'objectBoundingBox'].includes(units)) {
    return '裁剪路径 clipPathUnits 不受支持';
  }
  const shapes = Array.from(clip.children).filter(child => !NON_VISUAL_TAGS.has(child.localName));

  if (shapes.length !== 1 || !SUPPORTED_SHAPES.has(shapes[0].localName)) {
    return '裁剪路径必须只包含一个圆、椭圆、矩形、路径或多边形';
  }
  if (shapes[0].hasAttribute('transform')) {return '裁剪轮廓不能使用 transform';}
  if (
    shapes[0].hasAttribute('clip-rule') ||
    shapes[0].hasAttribute('fill-rule') ||
    /(?:^|;)\s*(?:clip-rule|fill-rule)\s*:/i.test(shapes[0].getAttribute('style') ?? '')
  ) {
    return '裁剪轮廓不能依赖填充规则';
  }

  return presetGeometryReason(clip, target);
}
