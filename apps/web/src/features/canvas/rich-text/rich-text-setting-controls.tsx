/**
 * Rich-text settings controls: icon radio rows with hover/focus previews and inputs committed on blur/Enter/drag.
 */
import { useEffect, useRef, useState } from 'react';
import { ScrubInput } from '../../../components/ui';
import { translate as t } from '../../../shared/i18n/react';
import type { OptionDef } from '../canvas-rich-text-options';
import { SettingsOptionIcon } from '../canvas-rich-text-option-icon';

export type SettingsIconRowProps<T extends string | number> = {
  label: string;
  value: T | 'mixed';
  options: readonly OptionDef<T>[];
  onChange: (value: T) => void;
  onHover?: (value: T | undefined) => void;
  onFocusPreview?: (value: T | undefined) => void;
  disabled?: boolean;
  allowedValues?: readonly string[];
};

export function SettingsIconRow<T extends string | number> ({
  label,
  value,
  options,
  onChange,
  onHover,
  onFocusPreview,
  disabled,
  allowedValues,
}: SettingsIconRowProps<T>): React.JSX.Element {
  return (
    <div className='canvas-rich-text-row'>
      <span>{label}</span>
      <div className='canvas-rich-text-icon-group' role='group' aria-label={value === 'mixed' ? `${label} · ${t('canvas:canvasRichText.mixed')}` : label}>
        {options.map(([option, labelKey, icon]) => {
          const optionLabel = t(labelKey);

          return (
            <button
              key={option}
              type='button'
              className='canvas-rich-text-icon-button'
              aria-label={optionLabel}
              data-tooltip={optionLabel}
              data-tooltip-pos='top'
              aria-pressed={value === option}
              disabled={disabled || (allowedValues !== undefined && !allowedValues.includes(String(option)))}
              onMouseEnter={event => {
                if (!event.currentTarget.matches(':disabled')) {
                  onHover?.(option);
                }
              }}
              onMouseLeave={() => onHover?.(undefined)}
              onFocus={event => {
                if (event.currentTarget.matches(':focus-visible')) {
                  onFocusPreview?.(option);
                }
              }}
              onBlur={() => onFocusPreview?.(undefined)}
              onClick={() => onChange(option)}
            >
              <SettingsOptionIcon name={icon} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type CommitScrubFieldProps = {
  value: string;
  onCommit: (value: string) => boolean;
  scrubStep: number;
  scrubPercentStep?: number;
  scrubMin?: number;
  scrubFallback?: string | number;
  allowAuto?: boolean;
};

export function CommitScrubField ({
  value,
  onCommit,
  scrubStep,
  scrubPercentStep,
  scrubMin,
  scrubFallback,
  allowAuto,
}: CommitScrubFieldProps): React.JSX.Element {
  const inputValue = value === 'mixed' ? '' : value;
  const [draft, setDraft] = useState(inputValue);
  const cancelled = useRef(false);
  const scrubCommitted = useRef(false);

  useEffect(() => { setDraft(inputValue); }, [inputValue]);

  return (
    <ScrubInput
      value={draft}
      scrubStep={scrubStep}
      scrubPercentStep={scrubPercentStep}
      scrubMin={scrubMin}
      scrubFallback={scrubFallback}
      onScrub={next => {
        scrubCommitted.current = onCommit(next);
        setDraft(scrubCommitted.current ? next : inputValue);
      }}
      onChange={event => {
        scrubCommitted.current = false;
        setDraft(event.currentTarget.value);
      }}
      placeholder={value === 'mixed' ? t('canvas:canvasRichText.mixed') : undefined}
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          cancelled.current = true;
          setDraft(inputValue);
          event.currentTarget.blur();

          return;
        }
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.blur();
        }
      }}
      onBlur={event => {
        const next = event.currentTarget.value.trim();

        if (cancelled.current) {
          cancelled.current = false;
          setDraft(inputValue);

          return;
        }
        if (scrubCommitted.current) {
          scrubCommitted.current = false;

          return;
        }
        setDraft(next !== inputValue && onCommit(next) ? (allowAuto && (!next || next.toLowerCase() === 'auto') ? 'Auto' : next) : inputValue);
      }}
    />
  );
}
