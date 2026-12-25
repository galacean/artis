import { useEffect, useRef, useState } from 'react';
import type { MouseEventHandler, PointerEventHandler } from 'react';
import {
  advanceScrubState,
  createScrubState,
  parseScrubTarget,
  shouldStartScrubDrag,
} from './scrub-drag-model';
import type { ScrubState } from './scrub-drag-model';

export type UseScrubDragOptions = {
  value: string | number;
  onScrub: (value: string) => void;
  scrubStep: number;
  scrubPercentStep?: number;
  scrubPixelsPerStep: number;
  scrubFineStep?: number;
  scrubMin?: number;
  scrubMax?: number;
  scrubFallback?: string | number;
  onPointerDown?: PointerEventHandler<HTMLInputElement>;
  onClickCapture?: MouseEventHandler<HTMLInputElement>;
};

export type UseScrubDragResult = {
  displayValue: string | number;
  handlePointerDown: PointerEventHandler<HTMLInputElement>;
  handleClickCapture: MouseEventHandler<HTMLInputElement>;
};

export function useScrubDrag ({
  value,
  onScrub,
  scrubStep,
  scrubPercentStep,
  scrubPixelsPerStep,
  scrubFineStep,
  scrubMin,
  scrubMax,
  scrubFallback,
  onPointerDown,
  onClickCapture,
}: UseScrubDragOptions): UseScrubDragResult {
  const [preview, setPreview] = useState<string>();
  const dragRef = useRef<ScrubState | undefined>(undefined);
  const suppressClickRef = useRef(false);
  const dragCleanupRef = useRef<() => void>(() => {});
  const suppressCleanupRef = useRef<() => void>(() => {});

  useEffect(() => () => {
    dragCleanupRef.current();
    suppressCleanupRef.current();
  }, []);

  const scheduleClickSuppression = (input: HTMLInputElement): void => {
    suppressCleanupRef.current();
    suppressClickRef.current = true;
    const clearSuppression = (): void => {
      window.removeEventListener('click', suppressDragClick, true);
      window.clearTimeout(timerId);
      suppressClickRef.current = false;
      suppressCleanupRef.current = () => {};
    };
    const suppressDragClick = (click: MouseEvent): void => {
      if (click.target instanceof Node && (input.contains(click.target) || click.target.contains(input))) {
        click.preventDefault();
        click.stopImmediatePropagation();
      }
      clearSuppression();
    };

    window.addEventListener('click', suppressDragClick, true);
    const timerId = window.setTimeout(clearSuppression, 0);

    suppressCleanupRef.current = clearSuppression;
  };

  const handleClickCapture: MouseEventHandler<HTMLInputElement> = event => {
    if (suppressClickRef.current) {
      suppressCleanupRef.current();
      event.preventDefault();
      event.stopPropagation();

      return;
    }
    onClickCapture?.(event);
  };

  const handlePointerDown: PointerEventHandler<HTMLInputElement> = event => {
    onPointerDown?.(event);
    if (
      event.defaultPrevented
      || event.button !== 0
      || (event.pointerType && event.pointerType !== 'mouse')
      || event.currentTarget.matches(':disabled')
      || event.currentTarget.readOnly
      || !Number.isFinite(scrubPixelsPerStep)
      || scrubPixelsPerStep <= 0
    ) {
      return;
    }

    const target = parseScrubTarget(event.currentTarget.value, {
      scrubStep,
      scrubPercentStep,
      scrubFineStep,
      scrubFallback,
    });

    if (!target) {
      return;
    }

    const input = event.currentTarget;

    dragCleanupRef.current();
    dragRef.current = createScrubState(event.pointerId, event.clientX, event.clientY, input.value, target);

    const move = (pointer: PointerEvent): void => {
      const drag = dragRef.current;

      if (!drag || drag.cancelled || pointer.pointerId !== drag.pointerId) {
        return;
      }
      if (!drag.dragging && !shouldStartScrubDrag(drag, pointer.clientX, pointer.clientY)) {
        return;
      }
      drag.dragging = true;
      pointer.preventDefault();
      pointer.stopPropagation();
      window.getSelection()?.removeAllRanges();
      setPreview(advanceScrubState(drag, {
        clientX: pointer.clientX,
        shiftKey: pointer.shiftKey,
        altKey: pointer.altKey,
        step: target.step,
        fineStep: target.fineStep,
        pixelsPerStep: scrubPixelsPerStep,
        min: scrubMin,
        max: scrubMax,
      }));
    };

    const finish = (pointer: PointerEvent): void => {
      const drag = dragRef.current;

      if (!drag || pointer.pointerId !== drag.pointerId) {
        return;
      }
      dragCleanupRef.current();
      dragRef.current = undefined;
      setPreview(undefined);
      if (drag.dragging) {
        pointer.preventDefault();
        pointer.stopPropagation();
        scheduleClickSuppression(input);
        if (!drag.cancelled && pointer.type === 'pointerup' && drag.current !== drag.initial) {
          onScrub(drag.value);
        }
      }
    };

    const cancel = (keyboard: KeyboardEvent): void => {
      if (keyboard.key !== 'Escape' || !dragRef.current) {
        return;
      }
      keyboard.preventDefault();
      keyboard.stopPropagation();
      dragRef.current.cancelled = true;
      setPreview(undefined);
    };

    window.addEventListener('pointermove', move, { capture: true, passive: false });
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
    window.addEventListener('keydown', cancel, true);
    dragCleanupRef.current = () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      window.removeEventListener('keydown', cancel, true);
      dragCleanupRef.current = () => {};
    };
  };

  return {
    displayValue: preview ?? value,
    handlePointerDown,
    handleClickCapture,
  };
}
