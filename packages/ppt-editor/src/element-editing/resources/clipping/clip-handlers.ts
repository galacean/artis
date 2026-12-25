import type { ElementEditorFieldHandler, ElementEditorValue } from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../../../types';
import { validateElementAttribute } from '../../svg-attributes';
import { assertEditable } from '../../svg-elements';
import {
  clipPathContractReason,
  clipRectRadii,
  clipRectRadiusScale,
  clipShape,
  clipShapeType,
  createClipShape,
  fitClipPathToImage,
  isMappedCircleClip,
  setClipRectPhysicalRadius,
  updateMappedCircleMarker,
} from './clips';
import type { ClipShapeType } from './clips';
import { ensureEditableLocalDefinition, localDefinition } from '../resource-definitions';
import { readImageCrop } from '../../image/image-crop';
import { capturePPTImageMutation } from '../../image/image-mutation';
import { parseProjectPoints, validateProjectPath } from '../../geometry/path';
import { replaceRoundedClipRect } from './rounded-clip-path';
import { roundedClipNeedsPath } from './rounded-clip-resize';

function currentClip(element: Element): Element | undefined {
  return localDefinition(element, 'clip-path', ['clipPath']);
}

function requireClip(element: Element): Element {
  const clip = currentClip(element);

  if (!clip) {throw new PPTElementEditError('TARGET', '当前图片没有可编辑裁剪路径');}
  const reason = clipPathContractReason(clip, element);

  if (reason !== undefined) {throw new PPTElementEditError('VALUE', reason);}

  return clip;
}

function property(value: string | undefined): string {
  const key = (value ?? '').replace(/^clip\./, '');

  return (
    {
      clipShapeType: 'shapeType',
      clipX: 'x',
      clipY: 'y',
      clipWidth: 'width',
      clipHeight: 'height',
      clipRx: 'rx',
      clipRy: 'ry',
      clipCx: 'cx',
      clipCy: 'cy',
      clipR: 'r',
      clipRadiusX: 'rx',
      clipRadiusY: 'ry',
      clipPathData: 'd',
      clipPoints: 'points',
    }[key] ?? key
  );
}

function numeric(value: ElementEditorValue, label: string, positive = false): number {
  const number = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(number) || (positive && number <= 0)) {throw new PPTElementEditError('VALUE', `${label}必须是有效${positive ? '正' : ''}数值`);}

  return number;
}

function clipNumber(value: ElementEditorValue, key: string, rect: boolean): number {
  if (key === 'radius' && !rect) {throw new PPTElementEditError('TARGET', '只有矩形裁剪可以调整圆角');}
  const rectRadius = rect && ['rx', 'ry', 'radius'].includes(key);
  const result = numeric(value, key, !rectRadius && ['width', 'height', 'r', 'rx', 'ry'].includes(key));

  if (rectRadius && result < 0) {throw new PPTElementEditError('VALUE', '裁剪圆角不能为负数');}

  return result;
}

function validateClipGeometry(shape: Element, key: 'd' | 'points', value: string): void {
  validateElementAttribute(shape, key, value);
  if (key === 'd') {validateProjectPath(value);} else {parseProjectPoints(value);}
}

const readClip: ElementEditorFieldHandler['read'] = (element, binding) => {
  try {
    const clip = requireClip(element);
    const shape = clipShape(clip);

    if (!shape) {throw new PPTElementEditError('VALUE', '裁剪轮廓不存在');}
    const key = property(binding.property);

    if (key === 'shapeType') {return { value: clipShapeType(clip) ?? null };}
    if (key === 'd' || key === 'points') {return { value: shape.getAttribute(key) ?? '' };}
    if (key === 'radius') {
      if (clipShapeType(clip) !== 'rect') {throw new PPTElementEditError('TARGET', '只有矩形裁剪可以调整圆角');}
      const radii = clipRectRadii(clip, element);

      return { value: radii ? Number((radii.x * radii.scaleX).toPrecision(14)) : 0 };
    }
    if (clipShapeType(clip) === 'rect' && (key === 'rx' || key === 'ry')) {
      const radii = clipRectRadii(clip, element);

      return { value: radii ? radii[key === 'rx' ? 'x' : 'y'] : 0 };
    }
    if (key === 'r' && isMappedCircleClip(shape)) {
      const crop = readImageCrop(element);

      return { value: Number(shape.getAttribute('rx')) / crop.width };
    }
    const raw = shape.getAttribute(key);
    const number = raw === null || raw.trim() === '' ? 0 : Number.parseFloat(raw);

    return Number.isFinite(number) ? { value: number } : { value: null, disabledReason: '当前裁剪轮廓不是绝对数值' };
  } catch (error) {
    return {
      value: null,
      disabledReason: error instanceof Error ? error.message : '裁剪路径不可编辑',
    };
  }
};

const validateClip: NonNullable<ElementEditorFieldHandler['validate']> = (element, value, binding) => {
  try {
    const clip = requireClip(element);
    const shape = clipShape(clip);

    if (!shape) {return '裁剪轮廓不存在';}
    const key = property(binding.property);

    if (key === 'shapeType') {return ['rect', 'circle', 'ellipse', 'path', 'polygon'].includes(String(value)) ? undefined : '不支持的裁剪轮廓';}
    if (key === 'd' || key === 'points') {
      validateClipGeometry(shape, key, String(value ?? '').trim());

      return undefined;
    }
    clipNumber(value, key, clipShapeType(clip) === 'rect');

    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : '裁剪路径值无效';
  }
};

const applyClip: ElementEditorFieldHandler['apply'] = (element, value, binding, context) => {
  assertEditable(element);
  const root = (element).ownerSVGElement;
  const original = currentClip(element);
  const parent = original?.parentElement ?? root;

  if (!parent) {throw new PPTElementEditError('TARGET', '当前页面没有可编辑裁剪路径');}
  const transaction = capturePPTImageMutation(element, context);

  try {
    const editable = ensureEditableLocalDefinition(element, 'clip-path', ['clipPath']);
    const clip = editable?.definition ?? requireClip(element);
    const key = property(binding.property);

    if (key === 'shapeType') {
      const nextType = String(value) as ClipShapeType;

      if (!['rect', 'circle', 'ellipse', 'path', 'polygon'].includes(nextType)) {throw new PPTElementEditError('VALUE', '不支持的裁剪轮廓');}
      const existing = clipShape(clip);

      if (clipShapeType(clip) !== nextType) {
        const shape = createClipShape(element.ownerDocument, nextType);

        if (clip.getAttribute('clipPathUnits') !== 'objectBoundingBox') {
          const width = Number(element.getAttribute('width') ?? 0);
          const height = Number(element.getAttribute('height') ?? 0);
          const x = Number(element.getAttribute('x') ?? 0);
          const y = Number(element.getAttribute('y') ?? 0);

          if (nextType === 'rect') {
            shape.setAttribute('x', String(x));
            shape.setAttribute('y', String(y));
            shape.setAttribute('width', String(width));
            shape.setAttribute('height', String(height));
          } else if (nextType === 'circle') {
            shape.setAttribute('cx', String(x + width / 2));
            shape.setAttribute('cy', String(y + height / 2));
            shape.setAttribute('r', String(Math.min(width, height) / 2));
          } else if (nextType === 'ellipse') {
            shape.setAttribute('cx', String(x + width / 2));
            shape.setAttribute('cy', String(y + height / 2));
            shape.setAttribute('rx', String(width / 2));
            shape.setAttribute('ry', String(height / 2));
          } else if (nextType === 'path') {
            shape.setAttribute('d', `M${x} ${y}L${x + width} ${y}L${x + width} ${y + height}L${x} ${y + height}Z`);
          } else {
            shape.setAttribute('points', `${x},${y} ${x + width},${y} ${x + width},${y + height} ${x},${y + height}`);
          }
        }
        existing?.replaceWith(shape);
        fitClipPathToImage(clip, element);
      }
    } else {
      const shape = clipShape(clip);

      if (!shape) {throw new PPTElementEditError('VALUE', '裁剪轮廓不存在');}
      if (key === 'd' || key === 'points') {
        const text = String(value ?? '').trim();

        validateClipGeometry(shape, key, text);
        shape.setAttribute(key, text);
      } else {
        const rect = clipShapeType(clip) === 'rect';
        const number = clipNumber(value, key, rect);

        if (key === 'r' && isMappedCircleClip(shape)) {
          const crop = readImageCrop(element);

          shape.setAttribute('rx', String(number * crop.width));
          shape.setAttribute('ry', String(number * crop.height));
          updateMappedCircleMarker(shape);
        } else if (rect && key === 'radius') {
          setClipRectPhysicalRadius(clip, element, number);
        } else if (rect && (key === 'rx' || key === 'ry')) {
          const scale = clipRectRadiusScale(clip, element);

          if (!scale) {throw new PPTElementEditError('VALUE', '无法读取图片画框');}
          setClipRectPhysicalRadius(clip, element, number * scale[key === 'rx' ? 'x' : 'y']);
        } else {
          shape.setAttribute(key, String(Number(number.toFixed(6))));
        }
        if (rect && ['radius', 'rx', 'ry'].includes(key) && roundedClipNeedsPath(element, clip)) {replaceRoundedClipRect(shape);}
      }
    }
    const reason = clipPathContractReason(requireClip(element), element);

    if (reason !== undefined) {throw new PPTElementEditError('VALUE', reason);}

    return transaction.finish();
  } catch (error) {
    transaction.rollback();
    throw error;
  }
};

export const PPT_CLIP_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: element => {
    const clip = currentClip(element);

    return clip ? [clip] : [];
  },
  read: readClip,
  validate: validateClip,
  apply: applyClip,
};
