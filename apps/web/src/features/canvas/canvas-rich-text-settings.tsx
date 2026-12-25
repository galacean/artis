/**
 * Rich-text advanced settings panel (font style, layout, and underline details).
 */
import { useMemo, useState } from 'react';
import { getRichTextSelectionOptions, spec } from '@galacean/artis';
import type { RichTextItemSchema, RichTextOptions } from '@galacean/artis';
import { Icon } from '../../components/icon';
import { Checkbox } from '../../components/ui';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { SubToolMenu } from './canvas-sub-tool-menu';
import {
  FONT_STYLE_OPTIONS,
  HORIZONTAL_ALIGN_OPTIONS,
  OVERFLOW_OPTIONS,
  SIZE_MODE_OPTIONS,
  VERTICAL_ALIGN_OPTIONS,
} from './canvas-rich-text-options';
import type { OptionDef } from './canvas-rich-text-options';
import { DEFAULT_RICH_TEXT_LINE_HEIGHT } from './canvas-text-style-utils';
import { RichTextPreview } from './rich-text/rich-text-preview';
import { CommitScrubField, SettingsIconRow } from './rich-text/rich-text-setting-controls';
import {
  aggregateRichTextSettings,
  buildRichTextPreviewModel,
  parseNumericPropertyInput,
} from './rich-text/rich-text-settings-model';
import type { PreviewOption, PreviewOptionMap } from './rich-text/rich-text-settings-model';
import { RichTextUnderlineSection } from './rich-text/rich-text-underline-section';

export type CanvasRichTextSettingsProps = {
  property: RichTextItemSchema['property'];
  runs: RichTextOptions[];
  hasSelection: boolean;
  underlineFollowsFont?: boolean;
  onUpdate: (key: string, value: unknown) => void;
};

export function CanvasRichTextSettings (props: CanvasRichTextSettingsProps): React.JSX.Element {
  useLocale();

  return (
    <SubToolMenu label={t('canvas:canvasRichText.settings')} trigger={<Icon name='text-settings' />} openMode='click' placement='top' fitViewport>
      <CanvasRichTextSettingsPanel {...props} />
    </SubToolMenu>
  );
}

function CanvasRichTextSettingsPanel ({
  property,
  runs,
  hasSelection,
  underlineFollowsFont,
  onUpdate,
}: CanvasRichTextSettingsProps): React.JSX.Element {
  const [hoverPreview, setHoverPreview] = useState<PreviewOption>();
  const [focusPreview, setFocusPreview] = useState<PreviewOption>();
  const preview = hoverPreview ?? focusPreview;
  const mixedLabel = t('canvas:canvasRichText.mixed');
  const allowedFontStyles = hasSelection ? getRichTextSelectionOptions(property, 'fontStyle') : undefined;

  const aggregated = useMemo(() => aggregateRichTextSettings(property, runs), [property, runs]);
  const underlineEnabled = !property.useLegacyRichText && aggregated.underline === true;
  const previewModel = useMemo(
    () => buildRichTextPreviewModel(aggregated, property, preview, underlineEnabled),
    [aggregated, property, preview, underlineEnabled],
  );

  const renderIconRow = <K extends keyof PreviewOptionMap>(
    label: string,
    key: K,
    value: PreviewOptionMap[K] | 'mixed',
    options: readonly OptionDef<PreviewOptionMap[K]>[],
    optionsConfig?: { disabled?: boolean; allowedValues?: readonly string[] },
  ): React.JSX.Element => (
    <SettingsIconRow
      label={label}
      value={value}
      options={options}
      disabled={optionsConfig?.disabled}
      allowedValues={optionsConfig?.allowedValues}
      onHover={next => setHoverPreview(next === undefined ? undefined : { key, value: next } as PreviewOption)}
      onFocusPreview={next => setFocusPreview(next === undefined ? undefined : { key, value: next } as PreviewOption)}
      onChange={next => onUpdate(key, next)}
    />
  );

  const renderNumberRow = (label: string, key: 'lineHeight' | 'letterSpacing', fallback: number): React.JSX.Element => (
    <label>
      {label}
      <CommitScrubField
        value={String(property[key] ?? fallback)}
        scrubStep={key === 'letterSpacing' ? 0.1 : 1}
        scrubMin={key === 'lineHeight' ? 0 : undefined}
        onCommit={raw => {
          const amount = parseNumericPropertyInput(raw, key);

          if (amount === undefined) {
            return false;
          }
          onUpdate(key, amount);

          return true;
        }}
      />
    </label>
  );

  return (
    <div className='canvas-rich-text-settings'>
      <RichTextPreview model={previewModel} mixedLabel={mixedLabel} />
      {renderIconRow(t('canvas:canvasRichText.fontStyle'), 'fontStyle', aggregated.fontStyle, FONT_STYLE_OPTIONS, {
        allowedValues: hasSelection ? (allowedFontStyles ?? []) : undefined,
      })}
      <fieldset className='canvas-rich-text-layout' disabled={hasSelection}>
        {renderIconRow(
          t('canvas:canvasSelectionToolbar.alignment'),
          'textAlign',
          property.textAlign ?? spec.TextAlignment.left,
          HORIZONTAL_ALIGN_OPTIONS,
          { disabled: hasSelection },
        )}
        {renderIconRow(
          t('canvas:canvasRichText.verticalAlign'),
          'textVerticalAlign',
          property.textVerticalAlign ?? spec.TextVerticalAlign.middle,
          VERTICAL_ALIGN_OPTIONS,
          { disabled: hasSelection },
        )}
        {renderNumberRow(t('canvas:canvasRichText.lineHeight'), 'lineHeight', DEFAULT_RICH_TEXT_LINE_HEIGHT)}
        {renderNumberRow(t('canvas:canvasRichText.letterSpacing'), 'letterSpacing', 0)}
        {renderIconRow(
          t('canvas:canvasRichText.overflow'),
          'textOverflow',
          property.textOverflow ?? spec.TextOverflow.clip,
          OVERFLOW_OPTIONS,
          { disabled: hasSelection },
        )}
        {renderIconRow(
          t('canvas:canvasRichText.sizeMode'),
          'autoResize',
          property.autoResize ?? spec.TextSizeMode.autoHeight,
          SIZE_MODE_OPTIONS,
          { disabled: hasSelection },
        )}
        <label>
          {t('canvas:canvasRichText.wrap')}
          <Checkbox checked={property.wrapEnabled ?? true} onChange={event => onUpdate('wrapEnabled', event.target.checked)} />
        </label>
      </fieldset>
      <RichTextUnderlineSection
        property={property}
        aggregated={aggregated}
        hasSelection={hasSelection}
        underlineEnabled={underlineEnabled}
        underlineFollowsFont={underlineFollowsFont}
        mixedLabel={mixedLabel}
        onHoverPreview={setHoverPreview}
        onFocusPreview={setFocusPreview}
        onUpdate={onUpdate}
      />
    </div>
  );
}
