import type { InputHTMLAttributes } from 'react';
import { useScrubDrag } from './use-scrub-drag';

export type ScrubInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & {
  value: string | number;
  onScrub: (value: string) => void;
  scrubStep?: number;
  scrubPercentStep?: number;
  scrubPixelsPerStep?: number;
  scrubFineStep?: number;
  scrubMin?: number;
  scrubMax?: number;
  scrubFallback?: string | number;
};

export function ScrubInput ({
  value,
  onScrub,
  scrubStep = 1,
  scrubPercentStep,
  scrubPixelsPerStep = 2,
  scrubFineStep,
  scrubMin,
  scrubMax,
  scrubFallback,
  className = '',
  onPointerDown,
  onClickCapture,
  ...props
}: ScrubInputProps): React.JSX.Element {
  const { displayValue, handlePointerDown, handleClickCapture } = useScrubDrag({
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
  });

  return (
    <input
      {...props}
      className={`ui-scrub-input${className ? ` ${className}` : ''}`}
      value={displayValue}
      onClickCapture={handleClickCapture}
      onPointerDown={handlePointerDown}
    />
  );
}
