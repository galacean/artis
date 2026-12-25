import { useRef } from 'react';
import type { InputHTMLAttributes } from 'react';
import { ScrubInput } from './scrub-input';

export type CommitNumberInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'onBlur' | 'onKeyDown'> & {
  value: string | number;
  onChange: (value: string) => void;
  /** Commit on blur; pressing Enter also triggers blur first. */
  onCommit?: (value: string) => void;
  scrubFineStep?: number;
  scrubPixelsPerStep?: number;
}

function finiteNumber (value: string | number | undefined): number | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Unify numeric input editing, blur commits, and Enter commits. */
export function CommitNumberInput ({ value, onChange, onCommit, scrubFineStep, scrubPixelsPerStep, ...inputProps }: CommitNumberInputProps): React.JSX.Element {
  const skipBlurCommit = useRef(false);

  return (
    <ScrubInput
      {...inputProps}
      type='number'
      dir='ltr'
      value={value}
      scrubMin={finiteNumber(inputProps.min)}
      scrubMax={finiteNumber(inputProps.max)}
      scrubStep={finiteNumber(inputProps.step) ?? 1}
      scrubFineStep={scrubFineStep}
      scrubPixelsPerStep={scrubPixelsPerStep}
      onScrub={next => {
        skipBlurCommit.current = true;
        onChange(next);
        onCommit?.(next);
      }}
      onChange={event => {
        skipBlurCommit.current = false;
        onChange(event.currentTarget.value);
      }}
      onBlur={event => {
        if (skipBlurCommit.current) {
          skipBlurCommit.current = false;

          return;
        }
        onCommit?.(event.currentTarget.value);
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}
