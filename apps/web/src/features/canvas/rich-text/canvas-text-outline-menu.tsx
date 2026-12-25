/**
 * Plain-text stroke submenu: configure stroke color and width, including drag adjustment.
 */
import { Icon } from '../../../components/icon';
import { ScrubInput } from '../../../components/ui';
import { translate as t } from '../../../shared/i18n/react';
import { SubToolMenu } from '../canvas-sub-tool-menu';
import { colorToCss, colorToHex } from '../canvas-text-style-utils';
import type { RgbaColor } from '../canvas-text-style-utils';

export type CanvasTextOutlineMenuProps = {
  outlineEnabled: boolean;
  outlineColor: RgbaColor;
  outlineWidth: number;
  onOutlineColorChange: (hex: string) => void;
  onOutlineWidthCommit: (nextValue: number | null) => void;
};

export function CanvasTextOutlineMenu ({
  outlineEnabled,
  outlineColor,
  outlineWidth,
  onOutlineColorChange,
  onOutlineWidthCommit,
}: CanvasTextOutlineMenuProps): React.JSX.Element {
  return (
    <SubToolMenu
      label={t('canvas:canvasTextToolbar.stroke')}
      openMode='click'
      trigger={
        <>
          <span
            className='canvas-text-color-swatch canvas-text-color-swatch-outline'
            style={{ background: outlineEnabled ? colorToCss(outlineColor) : 'transparent' }}
          />
          <span className='canvas-text-color-ring' aria-hidden>
            <Icon name='color-ring' size={12} stroke={2.4} />
          </span>
        </>
      }
    >
      <label
        className={`canvas-text-color-label${outlineEnabled ? ' is-active' : ''}`}
        title={t('canvas:canvasTextToolbar.strokeColor')}
        aria-label={t('canvas:canvasTextToolbar.strokeColor')}
      >
        <input
          type='color'
          className='canvas-text-color-input'
          value={colorToHex(outlineColor)}
          onChange={e => {
            onOutlineColorChange(e.target.value);
          }}
        />
        <span
          className='canvas-text-color-swatch canvas-text-color-swatch-outline'
          style={{ background: outlineEnabled ? colorToCss(outlineColor) : 'transparent' }}
        />
      </label>
      <div className='canvas-text-outline-width-input'>
        <ScrubInput
          type='number'
          className='canvas-text-outline-input'
          value={outlineWidth}
          min={0}
          max={15}
          step={1}
          scrubMin={0}
          scrubMax={15}
          scrubFineStep={1}
          onScrub={value => onOutlineWidthCommit(Number.parseFloat(value))}
          aria-label={t('canvas:canvasTextToolbar.strokeWidth')}
          onChange={e => {
            onOutlineWidthCommit(Number.parseFloat(e.target.value));
          }}
        />
        <span className='canvas-text-input-suffix'>px</span>
      </div>
    </SubToolMenu>
  );
}
