import svgpath from 'svgpath';
import { PPTElementEditError } from '../../../types';
import { validateElementAttribute } from '../../svg-attributes';
import { clipShape } from './clips';
import { assertEditable } from '../../svg-elements';
import type { ImageCropRect } from '../../image/image-crop';
import { parseProjectPoints, validateProjectPath } from '../../geometry/path';

/** Move an arbitrary clip together with its visible crop frame. */
export function transformCustomClip(clip: Element, before: ImageCropRect, after: ImageCropRect): void {
  const shape = clipShape(clip);

  if (!shape || !['path', 'polygon'].includes(shape.localName)) {
    throw new PPTElementEditError('VALUE', '当前裁剪轮廓无法随图片适配调整');
  }
  assertEditable(shape);
  const style = shape.style;
  const clipStyle = (clip as SVGElement).style;

  if (clipStyle?.getPropertyValue('transform') || style?.getPropertyValue('transform') || style?.getPropertyValue('d') ||
      Array.from(shape.children).some(child => !['title', 'desc', 'metadata'].includes(child.localName))) {
    throw new PPTElementEditError('VALUE', '当前裁剪轮廓包含无法同步调整的样式或内容');
  }
  const sx = after.width / before.width;
  const sy = after.height / before.height;
  const tx = after.x - before.x * sx;
  const ty = after.y - before.y * sy;

  if (![sx, sy, tx, ty].every(Number.isFinite) || sx <= 0 || sy <= 0) {
    throw new PPTElementEditError('VALUE', '图片裁剪范围无法映射');
  }
  if (shape.localName === 'path') {
    const path = shape.getAttribute('d') ?? '';

    validateProjectPath(path);
    const next = svgpath(path).matrix([sx, 0, 0, sy, tx, ty]).toString();

    validateElementAttribute(shape, 'd', next);
    validateProjectPath(next);
    shape.setAttribute('d', next);

    return;
  }
  const raw = (shape.getAttribute('points') ?? '').trim();
  const values = parseProjectPoints(raw);
  const next = values.map((value, index) => index % 2 ? value * sy + ty : value * sx + tx);

  if (next.some(value => !Number.isFinite(value))) {throw new PPTElementEditError('VALUE', '裁剪多边形顶点无效');}
  const points = Array.from({ length: next.length / 2 }, (_, index) => `${next[index * 2]},${next[index * 2 + 1]}`).join(' ');

  validateElementAttribute(shape, 'points', points);
  shape.setAttribute('points', points);
}
