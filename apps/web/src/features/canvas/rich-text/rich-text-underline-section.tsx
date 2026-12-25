/**
 * Rich-text underline details: collapse/expand, toggle, style, thickness, offset, inherited color, and skip descenders.
 */
import { useState } from 'react';
import type { RichTextItemSchema, spec } from '@galacean/artis';
import { Icon } from '../../../components/icon';
import { Checkbox, Switch } from '../../../components/ui';
import { translate as t } from '../../../shared/i18n/react';
import { CanvasColorPicker } from '../canvas-color-picker';
import { LINE_STYLE_OPTIONS } from '../canvas-rich-text-options';
import { colorToAlpha, colorToHex, hexToColorTuple, parseUnderlineMeasure } from '../canvas-text-style-utils';
import { CommitScrubField, SettingsIconRow } from './rich-text-setting-controls';
import type { AggregatedRichTextSettings, PreviewOption } from './rich-text-settings-model';

export type RichTextUnderlineSectionProps = {
  property: RichTextItemSchema['property'];
  aggregated: AggregatedRichTextSettings;
  hasSelection: boolean;
  underlineEnabled: boolean;
  underlineFollowsFont?: boolean;
  mixedLabel: string;
  onHoverPreview: (preview: PreviewOption | undefined) => void;
  onFocusPreview: (preview: PreviewOption | undefined) => void;
  onUpdate: (key: string, value: unknown) => void;
};

export function RichTextUnderlineSection ({
  property,
  aggregated,
  hasSelection,
  underlineEnabled,
  underlineFollowsFont,
  mixedLabel,
  onHoverPreview,
  onFocusPreview,
  onUpdate,
}: RichTextUnderlineSectionProps): React.JSX.Element {
  const [underlineExpanded, setUnderlineExpanded] = useState(true);
  const {
    underline,
    lineStyle,
    isUnderlineColorMixed,
    currentUnderlineColor,
    skipInk,
    thickness,
    offset,
  } = aggregated;

  const underlineStyle = property.underlineStyle;
  const showUnderlineStyle = !property.useLegacyRichText && (underlineEnabled || (!hasSelection && underline === 'mixed'));
  const underlineLabel = t('canvas:canvasRichText.underline');

  const updateUnderlineStyle = <K extends keyof spec.RichTextUnderlineStyle>(
    key: K,
    value: spec.RichTextUnderlineStyle[K],
  ): void => {
    onUpdate('underlineStyle', { [key]: value });
  };

  const renderMeasureRow = (label: string, key: 'thickness' | 'offset'): React.JSX.Element => {
    const current = key === 'thickness' ? thickness : offset;

    return (
      <label>
        {label}
        <CommitScrubField
          value={current === 'auto' ? 'Auto' : current}
          scrubStep={0.1}
          scrubPercentStep={1}
          scrubMin={key === 'thickness' ? 0 : undefined}
          scrubFallback={current === 'auto' ? (key === 'thickness' ? '5%' : '8%') : undefined}
          allowAuto
          onCommit={raw => {
            const parsed = parseUnderlineMeasure(raw, key);

            if (parsed.valid) {
              updateUnderlineStyle(key, parsed.value);

              return true;
            }

            return false;
          }}
        />
      </label>
    );
  };

  return (
    <fieldset className='canvas-rich-text-underline' disabled={property.useLegacyRichText}>
      <div className='canvas-rich-text-underline-heading'>
        <button
          type='button'
          className='canvas-rich-text-underline-disclosure'
          aria-expanded={showUnderlineStyle && underlineExpanded}
          disabled={!showUnderlineStyle}
          onClick={() => setUnderlineExpanded(expanded => !expanded)}
        >
          <Icon name={showUnderlineStyle && underlineExpanded ? 'chevron-down' : 'chevron-right'} size={14} />
          <span>{underlineLabel}{underline === 'mixed' && ` · ${mixedLabel}`}</span>
        </button>
        <Switch
          size='sm'
          checked={underlineEnabled}
          ariaLabel={underlineLabel}
          disabled={property.useLegacyRichText}
          onChange={value => {
            if (value) {
              setUnderlineExpanded(true);
            }
            onUpdate('underline', value);
          }}
        />
      </div>
      {showUnderlineStyle && underlineExpanded && (
        <div className='canvas-rich-text-underline-options'>
          <SettingsIconRow
            label={t('canvas:canvasRichText.lineStyle')}
            value={lineStyle}
            options={LINE_STYLE_OPTIONS}
            onHover={next => onHoverPreview(next === undefined ? undefined : { key: 'lineStyle', value: next })}
            onFocusPreview={next => onFocusPreview(next === undefined ? undefined : { key: 'lineStyle', value: next })}
            onChange={value => updateUnderlineStyle('style', value)}
          />
          {renderMeasureRow(t('canvas:canvasRichText.thickness'), 'thickness')}
          {renderMeasureRow(t('canvas:canvasRichText.offset'), 'offset')}
          <div className='canvas-rich-text-underline-color'>
            <span>{t('canvas:canvasRichText.color')}</span>
            <div className='canvas-rich-text-underline-color-control'>
              <CanvasColorPicker
                floating
                value={isUnderlineColorMixed ? 'mixed' : colorToHex(currentUnderlineColor)}
                ariaLabel={t('canvas:canvasRichText.color')}
                onChange={hex => updateUnderlineStyle('color', hexToColorTuple(hex, colorToAlpha(currentUnderlineColor)))}
              />
              <label className='canvas-rich-text-underline-color-follow'>
                <Checkbox
                  checked={underlineFollowsFont ?? (underlineStyle?.color === undefined)}
                  onChange={event => updateUnderlineStyle('color', event.target.checked ? undefined : currentUnderlineColor)}
                />
                {t('canvas:canvasRichText.inheritColor')}
              </label>
            </div>
          </div>
          <label>
            {t('canvas:canvasRichText.skipInk')}
            <span>
              <Checkbox
                checked={skipInk === true}
                indeterminate={skipInk === 'mixed'}
                onChange={event => updateUnderlineStyle('skipInk', event.target.checked)}
              />
              {skipInk === 'mixed' && ` · ${mixedLabel}`}
            </span>
          </label>
        </div>
      )}
    </fieldset>
  );
}
