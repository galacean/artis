import { captureElementEditorSnapshot } from '@galacean/design-system/element-editor';
import type {
  ElementEditorFieldHandler,
  ElementEditorHandlerBinding,
  ElementEditorValue,
} from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../../types';
import { validateElementAttribute } from '../svg-attributes';
import { assertEditable, SVG_NAMESPACE } from '../svg-elements';
import { effectFieldReason, filterContractReason, readFilterEffect, updateFilterEffect } from './filters';
import type { FilterEffect } from './filters';
import { resolvePaintColor } from './paint/pattern-preview';
import { ensureEditableLocalDefinition, localDefinition } from './resource-definitions';

function currentFilter(element: Element): Element | undefined {
  return localDefinition(element, 'filter', ['filter']);
}

function requireFilter(element: Element): Element {
  const filter = currentFilter(element);

  if (!filter) {throw new PPTElementEditError('TARGET', '当前对象没有可编辑效果');}
  const reason = filterContractReason(filter);

  if (reason) {throw new PPTElementEditError('VALUE', reason);}

  return filter;
}

function requireEffect(element: Element): FilterEffect {
  const effect = readFilterEffect(requireFilter(element));

  if (!effect) {throw new PPTElementEditError('VALUE', '当前效果参数无法安全读取');}

  return effect;
}

function numberValue(value: ElementEditorValue, label: string, min = -Infinity, max = Infinity): number {
  const number = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(number) || number < min || number > max) {throw new PPTElementEditError('VALUE', `${label}必须是有效数值`);}

  return number;
}

function colorValue(element: Element, value: ElementEditorValue): string {
  const color = String(value ?? '').trim();
  const stop = element.ownerDocument.createElementNS(SVG_NAMESPACE, 'stop');

  validateElementAttribute(stop, 'stop-color', color);

  return color;
}

const property = (binding: ElementEditorHandlerBinding) => (binding.property ?? '').replace(/^effect\./, '');

const readEffect: ElementEditorFieldHandler['read'] = (element, binding) => {
  try {
    const effect = requireEffect(element);
    const key = property(binding);
    const reason = effectFieldReason(requireFilter(element), key);

    if (key === 'color') {
      const color = resolvePaintColor(element, effect.color);

      if (color) {
        const alpha = Number((color.alpha * effect.opacity).toFixed(6));

        return {
          value: alpha === 1
            ? effect.color
            : `rgba(${color.red}, ${color.green}, ${color.blue}, ${alpha})`,
          ...(reason ? { disabledReason: reason } : {}),
        };
      }
    }

    return {
      value:
        key === 'kind' ? effect.kind : key === 'color' ? effect.color : (effect[key as keyof FilterEffect]),
      ...(reason ? { disabledReason: reason } : {}),
    };
  } catch (error) {
    return {
      value: null,
      disabledReason: error instanceof Error ? error.message : '效果不可编辑',
    };
  }
};

const validateEffect: NonNullable<ElementEditorFieldHandler['validate']> = (element, value, binding) => {
  try {
    const filter = requireFilter(element);
    const key = property(binding);
    const reason = effectFieldReason(filter, key);

    if (reason) {return reason;}
    if (key === 'kind') {return ['shadow', 'glow'].includes(String(value)) ? undefined : '效果类型只支持阴影或发光';}
    if (key === 'color') {
      colorValue(element, value);

      return undefined;
    }
    if (key === 'opacity') {
      numberValue(value, '效果透明度', 0, 1);

      return undefined;
    }
    if (key === 'stdDeviation') {
      numberValue(value, '模糊半径', Number.MIN_VALUE);

      return undefined;
    }
    if (key === 'dx' || key === 'dy') {
      numberValue(value, '效果偏移');

      return undefined;
    }

    return '未知效果字段';
  } catch (error) {
    return error instanceof Error ? error.message : '效果值无效';
  }
};

const applyEffect: ElementEditorFieldHandler['apply'] = (element, value, binding, context) => {
  assertEditable(element);
  const root = (element).ownerSVGElement;
  const original = currentFilter(element);
  const parent = original?.parentElement ?? root;

  if (!parent) {throw new PPTElementEditError('TARGET', '当前页面没有可编辑效果定义');}
  const undo = captureElementEditorSnapshot([element, parent], context);

  try {
    const editable = ensureEditableLocalDefinition(element, 'filter', ['filter']);
    const filter = editable?.definition ?? requireFilter(element);
    const effect = readFilterEffect(filter);

    if (!effect) {throw new PPTElementEditError('VALUE', '当前效果参数无法安全读取');}
    const next = { ...effect };
    const key = property(binding);
    const fieldReason = effectFieldReason(filter, key);

    if (fieldReason) {throw new PPTElementEditError('VALUE', fieldReason);}
    const changed: ('color' | 'opacity' | 'dx' | 'dy' | 'stdDeviation')[] = [];

    if (key === 'kind') {
      const kind = String(value) as FilterEffect['kind'];

      if (!['shadow', 'glow'].includes(kind)) {throw new PPTElementEditError('VALUE', '效果类型只支持阴影或发光');}
      next.kind = kind;
      if (kind === 'glow') {
        next.dx = 0;
        next.dy = 0;
      } else if (next.dx === 0 && next.dy === 0) {
        next.dy = 6;
      }
      changed.push('dx', 'dy');
    } else if (key === 'color') {
      next.color = colorValue(element, value);
      const color = resolvePaintColor(element, next.color);

      if (color) {
        next.color = `#${[color.red, color.green, color.blue]
          .map(channel => channel.toString(16).padStart(2, '0'))
          .join('').toUpperCase()}`;
        next.opacity = color.alpha;
        changed.push('opacity');
      }
      changed.push('color');
    } else if (key === 'opacity') {
      next.opacity = numberValue(value, '效果透明度', 0, 1);
      changed.push('opacity');
    } else if (key === 'stdDeviation') {
      next.stdDeviation = numberValue(value, '模糊半径', Number.MIN_VALUE);
      changed.push('stdDeviation');
    } else if (key === 'dx' || key === 'dy') {
      next[key] = numberValue(value, '效果偏移');
      next.kind = Math.abs(next.dx) < 1e-9 && Math.abs(next.dy) < 1e-9 ? 'glow' : 'shadow';
      changed.push(key);
    } else {
      throw new PPTElementEditError('ATTRIBUTE', '未知效果字段');
    }
    updateFilterEffect(filter, next, changed);
    const reason = filterContractReason(filter);

    if (reason) {throw new PPTElementEditError('VALUE', reason);}

    return { undo, redo: captureElementEditorSnapshot([element, parent], context) };
  } catch (error) {
    undo();
    throw error;
  }
};

export const PPT_EFFECT_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: element => {
    const filter = currentFilter(element);

    return filter ? [filter] : [];
  },
  read: readEffect,
  validate: validateEffect,
  apply: applyEffect,
};
