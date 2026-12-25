import { captureElementEditorSnapshot } from '@galacean/design-system/element-editor';
import type {
  ElementEditorFieldHandler,
  ElementEditorHandlerBinding,
  ElementEditorValue,
} from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../../types';
import { assertEditable } from '../svg-elements';
import {
  markerContractReason,
  markerShapeType,
  markerStrokeColor,
  replaceMarkerShape,
} from './markers';
import type { MarkerShape } from './markers';
import { ensureEditableLocalDefinition, localDefinition } from './resource-definitions';

const MARKER_SHAPES: MarkerShape[] = ['triangle', 'stealth', 'arrow', 'diamond', 'oval'];

function markerProperty(binding: ElementEditorHandlerBinding): 'marker-start' | 'marker-end' {
  const [side] = (binding.property ?? '').split('.');

  return side === 'end' ? 'marker-end' : 'marker-start';
}

function getMarkerField(binding: ElementEditorHandlerBinding): string {
  return (binding.property ?? '').split('.').slice(1).join('.');
}

function currentMarker(element: Element, property: string): Element | undefined {
  return localDefinition(element, property, ['marker']);
}

function requireMarker(element: Element, property: string): Element {
  const marker = currentMarker(element, property);

  if (!marker) {throw new PPTElementEditError('TARGET', '当前端点没有可编辑箭头');}
  const reason = markerContractReason(marker, element);

  if (reason) {throw new PPTElementEditError('VALUE', reason);}

  return marker;
}

function numeric(value: ElementEditorValue, label: string, positive = false): number {
  const number = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(number) || (positive && number <= 0)) {throw new PPTElementEditError('VALUE', `${label}必须是有效${positive ? '正' : ''}数值`);}

  return number;
}

const readMarker: ElementEditorFieldHandler['read'] = (element, binding) => {
  try {
    const property = markerProperty(binding);
    const marker = requireMarker(element, property);
    const key = getMarkerField(binding);

    if (key === 'shape') {return { value: markerShapeType(marker) ?? null };}
    if (key === 'orient') {return { value: marker.getAttribute('orient') ?? 'auto' };}
    if (key === 'units') {return { value: marker.getAttribute('markerUnits') ?? 'strokeWidth' };}
    const raw = marker.getAttribute(key === 'width' ? 'markerWidth' : 'markerHeight');
    const value = raw === null || raw.trim() === '' ? 3 : Number(raw);

    return Number.isFinite(value) ? { value } : { value: null, disabledReason: '箭头尺寸不是有效数值' };
  } catch (error) {
    return {
      value: null,
      disabledReason: error instanceof Error ? error.message : '箭头不可编辑',
    };
  }
};

const validateMarker: NonNullable<ElementEditorFieldHandler['validate']> = (element, value, binding) => {
  try {
    requireMarker(element, markerProperty(binding));
    const key = getMarkerField(binding);

    if (key === 'shape') {
return MARKER_SHAPES.includes(String(value) as MarkerShape)
        ? undefined
        : '箭头形状必须是 triangle、stealth、arrow、diamond 或 oval';
}
    if (key === 'orient') {
return ['auto', 'auto-start-reverse'].includes(String(value))
        ? undefined
        : '箭头方向必须是 auto 或 auto-start-reverse';
}
    if (key === 'units') {
return ['strokeWidth', 'userSpaceOnUse'].includes(String(value))
        ? undefined
        : '箭头单位必须是 strokeWidth 或 userSpaceOnUse';
}
    if (key === 'width' || key === 'height') {
      numeric(value, '箭头尺寸', true);

      return undefined;
    }

    return '未知箭头字段';
  } catch (error) {
    return error instanceof Error ? error.message : '箭头值无效';
  }
};

const applyMarker: ElementEditorFieldHandler['apply'] = (element, value, binding, context) => {
  assertEditable(element);
  const property = markerProperty(binding);
  const root = (element).ownerSVGElement;
  const original = currentMarker(element, property);
  const parent = original?.parentElement ?? root;

  if (!parent) {throw new PPTElementEditError('TARGET', '当前页面没有可编辑箭头');}
  const undo = captureElementEditorSnapshot([element, parent], context);

  try {
    const editable = ensureEditableLocalDefinition(element, property, ['marker']);
    const marker = editable?.definition ?? requireMarker(element, property);
    const key = getMarkerField(binding);

    if (key === 'shape') {
      const shape = String(value) as MarkerShape;

      if (!MARKER_SHAPES.includes(shape)) {throw new PPTElementEditError('VALUE', '箭头形状不受支持');}
      try {
        replaceMarkerShape(marker, shape, markerStrokeColor(element));
      } catch (error) {
        throw new PPTElementEditError('VALUE', error instanceof Error ? error.message : '箭头描边无效');
      }
    } else if (key === 'orient') {
      marker.setAttribute('orient', String(value));
    } else if (key === 'units') {
      marker.setAttribute('markerUnits', String(value));
    } else if (key === 'width' || key === 'height') {
      marker.setAttribute(
        key === 'width' ? 'markerWidth' : 'markerHeight',
        String(Number(numeric(value, '箭头尺寸', true).toFixed(6))),
      );
    } else {
      throw new PPTElementEditError('ATTRIBUTE', '未知箭头字段');
    }
    const reason = markerContractReason(marker, element);

    if (reason) {throw new PPTElementEditError('VALUE', reason);}

    return { undo, redo: captureElementEditorSnapshot([element, parent], context) };
  } catch (error) {
    undo();
    throw error;
  }
};

export const PPT_MARKER_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: (element, binding) => {
    const marker = currentMarker(element, markerProperty(binding));

    return marker ? [marker] : [];
  },
  read: readMarker,
  validate: validateMarker,
  apply: applyMarker,
};
