/**
 * Color picker: reuse the SubToolMenu shell and canvas-text-color-swatch trigger,
 * matching the stroke/alignment toolbar appearance and interaction (a centered flyout opens on hover).
 * Panel contents: preset palette + HEX input + native color picker.
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { SubToolMenu } from './canvas-sub-tool-menu';
import { Icon } from '../../components/icon';

/** Common preset colors. */
const PRESET_COLORS = [
  '#000000', '#ffffff', '#374151', '#ef4444',
  '#f97316', '#f59e0b', '#84cc16', '#22c55e',
  '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899',
] as const;

/** Normalize CSS colors (#hex3 / #hex6 / rgb() / rgba()) to the #hex6 format required by native input[type=color]. */
function normalizeColorForPicker (value: string): string {
  const trimmed = value.trim();

  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) {
    if (trimmed.length === 4) {
      const r = trimmed[1], g = trimmed[2], b = trimmed[3];

      return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
    }

    return trimmed.toLowerCase();
  }
  const match = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);

  if (match) {
    const toHex = (n: string): string => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');

    return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`;
  }

  return '#000000';
}

export type CanvasColorPickerProps = {
  /** Current color, #hex6 or mixed. */
  value: string;
  onChange: (hex: string) => void;
  /** Stroke mode: display an empty dashed swatch with an outer ring icon. */
  outline?: boolean;
  /** Active trigger state (for example, an enabled stroke); fill the swatch with the actual color instead of transparency. */
  active?: boolean;
  /** Accessible trigger label / tooltip; also names the panel's HEX input. */
  title?: string;
  ariaLabel?: string;
  /** Display the palette outside the scroll container. */
  floating?: boolean;
}

export function CanvasColorPicker (props: CanvasColorPickerProps): React.JSX.Element {
  useLocale();
  const { value, onChange, outline = false, active = false, title, ariaLabel, floating } = props;
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const label = ariaLabel ?? title ?? t('canvas:canvasColorPicker.colorPicking');
  const mixed = value === 'mixed';
  const swatchBackground = outline ? (active ? value : 'transparent') : (value || 'transparent');

  const trigger: ReactNode = mixed ? <span className='canvas-color-mixed'>{t('canvas:canvasRichText.mixed')}</span> : (
    <>
      <span
        className={`canvas-text-color-swatch${outline ? ' canvas-text-color-swatch-outline' : ''}`}
        style={{ background: swatchBackground }}
        aria-hidden
      />
      {outline && (
        <span className='canvas-text-color-ring' aria-hidden>
          <Icon name='color-ring' size={12} stroke={2.4} />
        </span>
      )}
    </>
  );

  const commitHex = (): void => {
    const trimmed = draft.trim().toLowerCase();

    if (trimmed === value.toLowerCase()) {
      return;
    }

    if (/^#([0-9a-f]{6})$/i.test(trimmed)) {
      onChange(trimmed);

      return;
    }
    const m = /^#?([0-9a-f]{3})$/i.exec(trimmed);

    if (m) {
      const r = m[1][0], g = m[1][1], b = m[1][2];

      const hex = `#${r}${r}${g}${g}${b}${b}`;

      if (hex !== value.toLowerCase()) {
        onChange(hex);
      }
      setDraft(hex);

      return;
    }
    setDraft(value);
  };

  return (
    <SubToolMenu label={label} trigger={trigger} openMode='click' floating={floating}>
      <div className='canvas-color-panel-body'>
        <div className='canvas-color-grid'>
          {PRESET_COLORS.map(hex => (
            <button
              key={hex}
              type='button'
              className={`canvas-color-tile${value?.toLowerCase() === hex.toLowerCase() ? ' is-selected' : ''}`}
              style={{ background: hex }}
              aria-label={hex}
              onClick={() => {
                onChange(hex);
              }}
            />
          ))}
        </div>
        <div className='canvas-color-input-row'>
          <input
            className='canvas-color-hex'
            value={draft === 'mixed' ? '' : draft}
            placeholder={mixed ? t('canvas:canvasRichText.mixed') : undefined}
            spellCheck={false}
            aria-label={`${label} HEX`}
            onChange={e => {
              setDraft(e.target.value);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.blur();
              }
            }}
            onBlur={commitHex}
          />
          <label className='canvas-color-native-wrap' title={t('canvas:artisCanvas.customColor')} aria-label={t('canvas:artisCanvas.customColor')}>
            <span className='canvas-color-native-swatch' style={{ background: mixed ? 'transparent' : value || 'transparent' }} aria-hidden />
            <input
              type='color'
              className='canvas-color-native'
              value={normalizeColorForPicker(value)}
              onChange={e => {
                onChange(e.currentTarget.value);
              }}
            />
          </label>
        </div>
      </div>
    </SubToolMenu>
  );
}
