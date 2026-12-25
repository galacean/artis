export type ScrubModifier = 'normal' | 'fine' | 'coarse';

export type ScrubTarget = {
  initial: number;
  step: number;
  fineStep: number;
  suffix: string;
};

export type ScrubState = {
  pointerId: number;
  startX: number;
  startY: number;
  initial: number;
  current: number;
  lastX: number;
  pendingPixels: number;
  modifier: ScrubModifier;
  suffix: string;
  value: string;
  dragging: boolean;
  cancelled: boolean;
};

export type ScrubParseOptions = {
  scrubStep: number;
  scrubPercentStep?: number;
  scrubFineStep?: number;
  scrubFallback?: string | number;
};

export type ScrubAdvanceOptions = {
  clientX: number;
  shiftKey: boolean;
  altKey: boolean;
  step: number;
  fineStep: number;
  pixelsPerStep: number;
  min?: number;
  max?: number;
};

const SCRUB_VALUE = /^\s*(-?(?:\d+(?:\.\d*)?|\.\d+))\s*(%|px)?\s*$/;

export const DRAG_THRESHOLD_PX = 3;

export function parseScrubTarget (
  displayedValue: string,
  options: ScrubParseOptions,
): ScrubTarget | undefined {
  const { scrubStep, scrubPercentStep, scrubFineStep, scrubFallback } = options;
  const source = displayedValue.toLowerCase() === 'auto' && scrubFallback !== undefined
    ? String(scrubFallback)
    : displayedValue;
  const match = SCRUB_VALUE.exec(source);

  if (!match) {
    return undefined;
  }
  const initial = Number(match[1]);
  const suffix = match[2] ?? '';
  const step = suffix === '%' ? (scrubPercentStep ?? scrubStep) : scrubStep;
  const fineStep = scrubFineStep ?? step / 10;

  if (!Number.isFinite(initial) || !Number.isFinite(step) || step <= 0 || !Number.isFinite(fineStep) || fineStep <= 0) {
    return undefined;
  }

  return { initial, step, fineStep, suffix };
}

export function createScrubState (
  pointerId: number,
  clientX: number,
  clientY: number,
  displayedValue: string,
  target: ScrubTarget,
): ScrubState {
  return {
    pointerId,
    startX: clientX,
    startY: clientY,
    initial: target.initial,
    current: target.initial,
    lastX: clientX,
    pendingPixels: 0,
    modifier: 'normal',
    suffix: target.suffix,
    value: displayedValue,
    dragging: false,
    cancelled: false,
  };
}

export function shouldStartScrubDrag (drag: ScrubState, clientX: number, clientY: number): boolean {
  const deltaX = clientX - drag.startX;

  return Math.abs(deltaX) >= DRAG_THRESHOLD_PX && Math.abs(clientY - drag.startY) <= Math.abs(deltaX);
}

export function advanceScrubState (drag: ScrubState, options: ScrubAdvanceOptions): string {
  const { clientX, shiftKey, altKey, step, fineStep, pixelsPerStep, min, max } = options;
  const modifier: ScrubModifier = shiftKey ? 'coarse' : altKey ? 'fine' : 'normal';

  if (modifier !== drag.modifier) {
    drag.pendingPixels = 0;
    drag.modifier = modifier;
  }
  drag.pendingPixels += clientX - drag.lastX;
  drag.lastX = clientX;
  const effectivePixelsPerStep = modifier === 'fine' && fineStep >= step ? pixelsPerStep * 10 : pixelsPerStep;
  const steps = Math.trunc(drag.pendingPixels / effectivePixelsPerStep);
  const increment = modifier === 'coarse' ? step * 10 : modifier === 'fine' ? fineStep : step;

  drag.pendingPixels -= steps * effectivePixelsPerStep;
  drag.current = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, drag.current + steps * increment));
  drag.value = `${Number(drag.current.toFixed(10))}${drag.suffix}`;

  return drag.value;
}
