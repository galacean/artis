import type { HtmlElementQuickEditPanelProps, HtmlStyleFieldSchema } from '@galacean/design-system-ui';
import type { ElementEditorSession } from '@galacean/design-system/element-editor';
import { useEffect, useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { applyColorAlpha } from '../element-editing/style-value';
import {
  getPPTFontSizeLimits,
  getPPTLetterSpacingLimits,
  getPPTLineHeightLimits,
} from '../element-editing/text/editing';
import type { TextRange } from '../element-editing/text/editing';

const NUMBER = 'input[role="spinbutton"]:enabled:not([readonly])';
const PENDING = '[data-artis-style-draft="pending"]';

function scrubTarget(target: Element) {
  const row = target.closest<HTMLElement>('[data-style-property]');

  if (!row) {
    return;
  }
  const color = row.querySelector('.artis-ds-ui-html-style-color-control');
  const inputs = row.querySelectorAll<HTMLInputElement>(NUMBER);
  let input = target.closest<HTMLInputElement>(NUMBER);

  if (!input && color?.contains(target)) {
    input = target.closest('.artis-ds-ui-html-style-input-group')?.querySelector<HTMLInputElement>(NUMBER) ?? null;
  }
  if (!input && inputs.length === 1 && target.closest('.artis-html-field-label')) {
    input = inputs[0];
  }
  if (!input || (input === target && input.matches(':focus')) || input.closest(PENDING)) {
    return;
  }

  // Commit color alpha together with current RGB without modifying object opacity.
  const hex = color?.querySelector<HTMLInputElement>('input:not([role="spinbutton"])')?.value;

  if (
    color &&
    (!color.contains(input) || !hex || !/^#[a-f\d]{6}$/i.test(hex) || color.querySelector(PENDING))
  ) {
    return;
  }

  return {
    input,
    first: input === inputs[0],
    property: row.dataset.styleProperty,
    hex,
  };
}

function scrubUnit(field: HtmlStyleFieldSchema, raw: string, input: HTMLInputElement) {
  const spacing = input.closest<HTMLElement>('[data-ppt-spacing-unit]');

  if (spacing) {
    return spacing.dataset.pptSpacingUnit ?? '';
  }
  if (field.control === 'length' || field.property === 'font-size') {
    return raw.match(/[a-z%]+$/i)?.[0] || field.defaultUnit || 'px';
  }

  return '';
}

function scrubLimits(
  property: string,
  unit: string,
  element?: Element,
  elements?: readonly Element[],
  range?: TextRange,
) {
  if (property === 'line-height' && element) {
    return getPPTLineHeightLimits(element, unit, range);
  }
  const targets = elements ?? element;

  if (property === 'letter-spacing' && targets) {
    return getPPTLetterSpacingLimits(targets, range);
  }
  if (property === 'font-size' && ['px', 'pt', ''].includes(unit)) {
    return getPPTFontSizeLimits(targets ?? [], unit, range);
  }

  return undefined;
}

/** Add drag-and-drop functionality to the numeric input box, inheriting the submission and cancellation workflow from the panel. */
export function usePPTNumberScrub(
  panel: HtmlElementQuickEditPanelProps,
  session: RefObject<ElementEditorSession | null> | null,
  range?: TextRange,
  elements?: readonly Element[],
  onError?: (text: string) => void,
) {
  const cleanup = useRef<(() => void) | null>(null);
  const draggedInput = useRef<HTMLInputElement | null>(null);
  const latest = useRef(panel);
  const latestError = useRef(onError);

  latest.current = panel;
  latestError.current = onError;
  useEffect(() => () => cleanup.current?.(), [panel.disabled]);

  const onPointerDownCapture = (event: ReactPointerEvent<HTMLDivElement>) => {
    draggedInput.current = null;
    const target = event.target;

    if (panel.disabled || event.button !== 0 || !(target instanceof Element) || cleanup.current) {
      return;
    }
    const control = scrubTarget(target);

    if (!control) {
      return;
    }
    const { input, first, property, hex } = control;
    const field = panel.schema?.commonSections
      .flatMap(section => section.fields)
      .find(item => item.property === property);

    if (!field) {
      return;
    }
    const key = input.closest<HTMLElement>('[data-ppt-field-key]')?.dataset.pptFieldKey ?? String(field.key);
    const axis = key === 'x+y' || key === 'width+height' ? key.split('+')[first ? 0 : 1] : undefined;
    const raw = String(panel.values[field.key] ?? '');
    const unit = scrubUnit(field, raw, input);
    const original = input.value;
    const fallback = property === 'line-height' && !unit ? 1 : 0;
    const start = Number(original.trim() || fallback);

    if (!Number.isFinite(start)) {
      return;
    }
    const element = session?.current?.element;
    const limits = scrubLimits(field.property, unit, element, elements, range);
    const min = limits?.min ?? Number(input.getAttribute('aria-valuemin') ?? -Infinity);
    const max = limits?.max ?? Number(input.getAttribute('aria-valuemax') ?? Infinity);
    const step = axis || (property === 'font-size' && unit === 'px') ? 1 : Number(input.step) || 1;
    const percent = key.startsWith('imageCrop') || /opacity$/i.test(key);
    const deferred =
      key === 'pageWidth' ||
      key === 'pageHeight' ||
      (key === 'groupRotation' && element?.getAttribute('transform')?.includes('matrix')) ||
      panel.schema?.id === 'ppt-multi-selection';
    const apply = (value: number) => {
      if (hex) {
        latest.current.onStyleChange(field, value === 100 ? hex : applyColorAlpha(hex, value / 100));

        return;
      }
      if (axis) {
        try {
          session?.current?.apply([{ key: axis, value }]);
        } catch (error) {
          cleanup.current?.();
          latestError.current?.(error instanceof Error ? error.message : '无法调整位置或尺寸');
        }

        return;
      }
      const next = unit || property === 'line-height' ? `${value}${unit}` : value;

      latest.current.onStyleChange(field, percent ? value / 100 : next);
    };

    const { clientX, pointerId } = event;

    event.preventDefault();
    input.setPointerCapture?.(pointerId);
    let changed = false;
    let last = start;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId || !input.isConnected || input.matches(':disabled')) {
        return;
      }
      const dx = e.clientX - clientX;

      if (!changed && Math.abs(dx) < 4) {
        return;
      }
      const delta = Math.trunc(dx / 4) * step * (e.shiftKey ? 10 : 1);
      const next = Math.min(max, Math.max(min, Number((start + delta).toFixed(6))));

      changed = true;
      if (next === last) {
        return;
      }
      last = next;
      if (deferred) {
        input.value = String(next);
      } else {
        apply(next);
      }
    };
    const stop = (e?: PointerEvent) => {
      if (e && e.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', stop, true);
      window.removeEventListener('pointercancel', stop, true);
      window.removeEventListener('blur', cancel);
      cleanup.current = null;
      if (input.hasPointerCapture?.(pointerId)) {
        input.releasePointerCapture(pointerId);
      }
      const released = e?.type === 'pointerup';

      if (!changed) {
        if (!released) {
          return;
        }
        input.focus();
        input.select();

        return;
      }
      if (released) {
        draggedInput.current = input;
      }
      if (deferred) {
        input.value = original;
        if (released && last !== start && input.isConnected && !latest.current.disabled) {
          apply(last);
        }
      }
      latest.current.onInteractionEnd();
    };
    const cancel = () => stop();

    cleanup.current = cancel;
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', stop, true);
    window.addEventListener('pointercancel', stop, true);
    window.addEventListener('blur', cancel);
  };

  // Drag completion also dispatches click. Intercept only that click so focusing the numeric control cannot make the next drag select text.
  const onClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.detail && event.target === draggedInput.current) {
      event.preventDefault();
      event.stopPropagation();
    }
    draggedInput.current = null;
  };

  return { onPointerDownCapture, onClickCapture };
}
