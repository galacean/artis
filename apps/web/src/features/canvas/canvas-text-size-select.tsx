/**
 * Text size selector: [−] font size [+], plus a preset size list opened on click.
 * Presets range from 16…224 in steps of 16; click the input area to open the preset dropdown.
 * Commit presets or typed values on Enter; ± buttons adjust by ±1. Outside clicks or Esc close the dropdown.
 */
import { useEffect, useRef, useState } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ScrubInput, useUIDismissible } from '../../components/ui';
import { useCanvasEscapeVersion } from './canvas-escape-manager';

/** Preset font sizes (16 → 224 in steps of 16). */
const FONT_SIZE_PRESETS = [16, 32, 48, 64, 80, 96, 112, 128, 144, 160, 176, 192, 208, 224] as const;

export type CanvasTextSizeSelectProps = {
  value: number | 'mixed';
  min?: number;
  max?: number;
  onChange: (size: number) => void;
  ariaLabel?: string;
}

export function CanvasTextSizeSelect (props: CanvasTextSizeSelectProps): React.JSX.Element {
  useLocale();
  const { value, min = 1, max = 1000, onChange, ariaLabel = t('canvas:canvasTextSizeSelect.fontSize') } = props;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const escapeVersion = useCanvasEscapeVersion();

  const commit = (next: number): void => {
    if (Number.isFinite(next)) {
      onChange(Math.max(min, Math.min(max, Math.round(next))));
    }
  };

  useUIDismissible({ open, onDismiss: () => setOpen(false), insideRefs: [ref], outsideEvent: 'mousedown', escapeTarget: false });

  useEffect(() => {
    setOpen(false);
  }, [escapeVersion]);

  return (
    <span ref={ref} className='canvas-text-size-wrap'>
      <button
        type='button'
        className='canvas-text-size-step'
        aria-label={t('canvas:canvasTextSizeSelect.fontSizeIsReduced')}
        data-tooltip={t('canvas:canvasTextSizeSelect.fontSizeIsReduced')}
        disabled={value === 'mixed'}
        onClick={() => {
          if (value !== 'mixed') { commit(value - 1); }
        }}
      >
        <Icon name='minus' />
      </button>
      <span className='canvas-text-size-field' onClick={() => {
        if (!open) {
          setOpen(true);
        }
      }}>
        <ScrubInput
          type='number'
          className='canvas-text-size-input'
          value={value === 'mixed' ? '' : value}
          placeholder={value === 'mixed' ? t('canvas:canvasRichText.mixed') : undefined}
          min={min}
          max={max}
          step={1}
          scrubMin={min}
          scrubMax={max}
          scrubFineStep={1}
          onScrub={next => commit(Number.parseFloat(next))}
          aria-label={ariaLabel}
          onChange={e => {
            commit(Number.parseFloat(e.target.value));
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              commit(Number.parseFloat((e.target as HTMLInputElement).value)); (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <span className='canvas-text-size-caret' aria-hidden>
          <Icon name='chevron-down' size={12} />
        </span>
        {open && (
          <div className='canvas-text-size-menu canvas-sub-tool-panel' role='menu' aria-label={ariaLabel} onPointerDown={event => {
            event.stopPropagation();
          }}>
            {FONT_SIZE_PRESETS.map(n => (
              <button
                key={n}
                type='button'
                className={`canvas-text-size-item${value === n ? ' is-selected' : ''}`}
                onClick={() => {
                  commit(n); setOpen(false);
                }}
              >
                {n}
              </button>
            ))}
          </div>
        )}
      </span>
      <button
        type='button'
        className='canvas-text-size-step'
        aria-label={t('canvas:canvasTextSizeSelect.fontSizeIncreases')}
        data-tooltip={t('canvas:canvasTextSizeSelect.fontSizeIncreases')}
        disabled={value === 'mixed'}
        onClick={() => {
          if (value !== 'mixed') { commit(value + 1); }
        }}
      >
        <Icon name='plus' />
      </button>
    </span>
  );
}
