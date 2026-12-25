import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

type OutsideEvent = MouseEvent | PointerEvent
type EscapeTarget = 'document' | 'window' | false

export type UIDismissibleOptions = {
  open: boolean;
  onDismiss: () => void;
  insideRefs?: readonly RefObject<HTMLElement | null>[];
  outsideEvent?: 'mousedown' | 'pointerdown' | false;
  outsideCapture?: boolean;
  allowOutsideDismiss?: (event: OutsideEvent) => boolean;
  escapeTarget?: EscapeTarget;
  escapeCapture?: boolean;
  preventEscapeDefault?: boolean;
  stopEscapePropagation?: boolean | 'immediate';
  returnFocusRef?: RefObject<HTMLElement | null>;
}

/** Share UI dismissal handling for outside interactions; configure event policies separately for menus, dialogs, or popovers. */
export function useUIDismissible (options: UIDismissibleOptions): void {
  const optionsRef = useRef(options);

  optionsRef.current = options;

  useEffect(() => {
    if (!options.open) {
      return;
    }

    const onOutside = (event: OutsideEvent): void => {
      const current = optionsRef.current;
      const target = event.target as Node;
      const isInside = current.insideRefs?.some(ref => ref.current?.contains(target)) ?? false;

      if (!isInside && (current.allowOutsideDismiss?.(event) ?? true)) {
        current.onDismiss();
      }
    };
    const onEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') {
        return;
      }

      const current = optionsRef.current;

      if (current.preventEscapeDefault ?? true) {
        event.preventDefault();
      }
      if (current.stopEscapePropagation === 'immediate') {
        event.stopImmediatePropagation();
      } else if (current.stopEscapePropagation) {
        event.stopPropagation();
      }

      current.onDismiss();
      current.returnFocusRef?.current?.focus();
    };

    const outsideEvent = options.outsideEvent ?? 'pointerdown';
    const escapeTarget = options.escapeTarget === undefined ? 'document' : options.escapeTarget;
    const outsideCapture = options.outsideCapture ?? true;
    const escapeCapture = options.escapeCapture ?? true;

    if (outsideEvent === 'pointerdown') {
      document.addEventListener('pointerdown', onOutside as EventListener, outsideCapture);
    } else if (outsideEvent === 'mousedown') {
      document.addEventListener('mousedown', onOutside as EventListener, outsideCapture);
    }
    if (escapeTarget === 'window') {
      window.addEventListener('keydown', onEscape, escapeCapture);
    } else if (escapeTarget === 'document') {
      document.addEventListener('keydown', onEscape, escapeCapture);
    }

    return () => {
      if (outsideEvent === 'pointerdown') {
        document.removeEventListener('pointerdown', onOutside as EventListener, outsideCapture);
      } else if (outsideEvent === 'mousedown') {
        document.removeEventListener('mousedown', onOutside as EventListener, outsideCapture);
      }
      if (escapeTarget === 'window') {
        window.removeEventListener('keydown', onEscape, escapeCapture);
      } else if (escapeTarget === 'document') {
        document.removeEventListener('keydown', onEscape, escapeCapture);
      }
    };
  }, [options.open, options.outsideEvent, options.outsideCapture, options.escapeTarget, options.escapeCapture]);
}
