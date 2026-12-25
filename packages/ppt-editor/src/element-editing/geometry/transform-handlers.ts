import { captureElementEditorSnapshot } from '@galacean/design-system/element-editor';
import type { ElementEditorFieldHandler } from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../../types';
import { validateElementAttribute } from '../svg-attributes';
import { assertEditable } from '../svg-elements';
import {
  applyMirror,
  applyRotation,
  moveLayer,
  readRotation,
} from './transforms';
import type { LayerOrder, MirrorState } from './transforms';
import { cropGeometryCarrier } from '../image/image-crop';

const field = (property: string | undefined) => (property ?? '').replace(/^transform\./, '');
const TRANSFORM_TAGS = new Set([
  'g',
  'rect',
  'circle',
  'ellipse',
  'line',
  'path',
  'polygon',
  'polyline',
  'image',
  'use',
]);

export const PPT_TRANSFORM_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: (element, binding) => {
    const key = field(binding.property);
    const carrier = cropGeometryCarrier(element);

    if (key === 'layer') {return carrier.parentElement ? [carrier.parentElement] : [];}

    return [carrier];
  },
  read: (element, binding) => {
    try {
      assertEditable(element);
      if (!TRANSFORM_TAGS.has(element.localName)) {return { value: null, disabledReason: '当前对象不支持独立变换' };}
      const key = field(binding.property);

      if (key === 'rotation') {return { value: readRotation(element) };}
      if (key === 'mirror') {return { value: 'keep' };}
      if (key === 'layer') {return { value: 'keep' };}

      return { value: null, disabledReason: '未知组合变换字段' };
    } catch (error) {
      return {
        value: null,
        disabledReason: error instanceof Error ? error.message : '组合变换不可编辑',
      };
    }
  },
  validate: (element, value, binding) => {
    try {
      assertEditable(element);
      if (!TRANSFORM_TAGS.has(element.localName)) {return '当前对象不支持独立变换';}
      const key = field(binding.property);

      if (key === 'rotation') {
        const number = Number(value);

        return Number.isFinite(number) && Math.abs(number) <= 36000 ? undefined : '旋转角度必须是有效数值';
      }
      if (key === 'mirror') {return ['keep', 'horizontal', 'vertical', 'both'].includes(String(value)) ? undefined : '镜像方向无效';}
      if (key === 'layer') {return ['keep', 'forward', 'backward', 'front', 'back'].includes(String(value)) ? undefined : '层级操作无效';}

      return '未知组合变换字段';
    } catch (error) {
      return error instanceof Error ? error.message : '组合变换值无效';
    }
  },
  apply: (element, value, binding, context) => {
    assertEditable(element);
    if (!TRANSFORM_TAGS.has(element.localName)) {throw new PPTElementEditError('TARGET', '当前对象不支持独立变换');}
    const carrier = cropGeometryCarrier(element);
    const key = field(binding.property);

    if (key === 'layer') {
      const parent = carrier.parentElement;

      if (!parent) {throw new PPTElementEditError('TARGET', '当前组合没有父级');}
      const undo = captureElementEditorSnapshot([parent], context);

      try {
        moveLayer(carrier, String(value) as LayerOrder);

        return {
          undo,
          redo: captureElementEditorSnapshot([parent], context),
        };
      } catch (error) {
        undo();
        throw error;
      }
    }

    const undo = captureElementEditorSnapshot([carrier], context);

    try {
      if (key === 'rotation') {
        applyRotation(carrier, Number(value));
      } else if (key === 'mirror') {
        applyMirror(carrier, String(value) as MirrorState);
      } else {
        throw new PPTElementEditError('ATTRIBUTE', '未知组合变换字段');
      }
      validateElementAttribute(carrier, 'transform', carrier.getAttribute('transform'));

      return {
        undo,
        redo: captureElementEditorSnapshot([carrier], context),
      };
    } catch (error) {
      undo();
      throw error;
    }
  },
};
