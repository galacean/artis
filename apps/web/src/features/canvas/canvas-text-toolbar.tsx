/**
 * Text item toolbar: follows the selection and edits font / size / weight / alignment / color / stroke.
 */
import { useCallback, useEffect, useState } from 'react';
import type { RichTextItemSchema, RichTextOptions, TextItemSchema, spec } from '@galacean/artis';
import { ToolbarSelect } from '../../components/ui';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { TEXT_FONTS, findFont, preloadFont } from './text-fonts';
import { SubToolMenu } from './canvas-sub-tool-menu';
import { CanvasColorPicker } from './canvas-color-picker';
import { CanvasTextSizeSelect } from './canvas-text-size-select';
import { useCanvasEscapeVersion } from './canvas-escape-manager';
import { CanvasRichTextSettings } from './canvas-rich-text-settings';
import { HORIZONTAL_ALIGN_OPTIONS } from './canvas-rich-text-options';
import { SettingsOptionIcon } from './canvas-rich-text-option-icon';
import { colorToAlpha, colorToHex, hexToColorTuple } from './canvas-text-style-utils';
import { CanvasTextOutlineMenu } from './rich-text/canvas-text-outline-menu';
import { FONT_WEIGHT_OPTIONS, resolveTextToolbarViewModel } from './rich-text/text-toolbar-model';

/** Text toolbar props; updates go through the external bridge. */
export type CanvasTextToolbarProps = {
  schema: TextItemSchema | RichTextItemSchema;
  richTextRuns?: RichTextOptions[];
  hasRichTextSelection?: boolean;
  richTextUnderlineFollowsFont?: boolean;
  onSetFontFamily: (fontFamily: string, fontURL?: string) => void;
  onUpdateProperty: (key: string, value: unknown) => void;
}

export function CanvasTextToolbar (props: CanvasTextToolbarProps): React.JSX.Element {
  useLocale();
  const { schema, richTextRuns = [], hasRichTextSelection = false, onSetFontFamily, onUpdateProperty } = props;
  const [fontLoading, setFontLoading] = useState(false);
  const dismissSignal = useCanvasEscapeVersion();

  const {
    isRichText,
    fontFamily,
    fontWeight,
    allowedFontWeights,
    fontSize,
    textAlign,
    baseColor,
    isColorMixed,
    textColor,
    outlineEnabled,
    outlineColor,
    outlineWidth,
  } = resolveTextToolbarViewModel(schema, richTextRuns, hasRichTextSelection);

  const selectedFontInfo = findFont(fontFamily);

  // Load the previewed font into the browser to avoid layout collapse during font switching.
  useEffect(() => {
    if (!selectedFontInfo?.fontURL) {
      return;
    }
    void preloadFont(selectedFontInfo);
  }, [selectedFontInfo]);

  const handleFontFamilySelect = useCallback(async (nextFamily: string) => {
    const info = findFont(nextFamily);
    const fontURL = info?.fontURL || '';

    if (info?.fontURL) {
      setFontLoading(true);
      await preloadFont(info);
    }
    setFontLoading(false);
    onSetFontFamily(nextFamily, fontURL || undefined);
  }, [onSetFontFamily]);

  const handleFontWeightSelect = useCallback((value: spec.TextWeight) => {
    onUpdateProperty('fontWeight', value);
  }, [onUpdateProperty]);

  const handleFontSizeCommit = useCallback((nextValue: number | null) => {
    if (nextValue === null) {
      return;
    }
    const clampedValue = Math.max(1, Math.min(1000, Math.round(nextValue)));

    onUpdateProperty('fontSize', clampedValue);
  }, [onUpdateProperty]);

  const handleTextAlignSelect = useCallback((value: spec.TextAlignment) => {
    onUpdateProperty('textAlign', value);
  }, [onUpdateProperty]);

  const handleTextColorChange = useCallback((hex: string) => {
    const alpha = colorToAlpha(hasRichTextSelection ? textColor : baseColor);

    onUpdateProperty('color', hexToColorTuple(hex, alpha));
  }, [baseColor, hasRichTextSelection, textColor, onUpdateProperty]);

  const handleOutlineColorChange = useCallback((hex: string) => {
    const alpha = colorToAlpha(outlineColor);

    onUpdateProperty('outlineEnabled', true);
    onUpdateProperty('outlineWidth', outlineWidth || 2);
    onUpdateProperty('outlineColor', hexToColorTuple(hex, alpha));
  }, [outlineColor, outlineWidth, onUpdateProperty]);

  const handleOutlineWidthCommit = useCallback((nextValue: number | null) => {
    if (nextValue === null) {
      return;
    }
    const clamped = Math.max(0, Math.min(15, Math.round(nextValue)));

    onUpdateProperty('outlineWidth', clamped);
    if (clamped === 0) {
      onUpdateProperty('outlineEnabled', false);
    }
  }, [onUpdateProperty]);

  const fontFamilyOptions = TEXT_FONTS.map(font => ({ value: font.fontFamily, label: t(font.labelKey) }));

  // This component does not render an outer container; CanvasElementToolbar provides the .canvas-element-toolbar parent flex box.
  // Mount contents directly under .canvas-element-toolbar to preserve its flex layout.
  return (
    <>
      <ToolbarSelect
        className='canvas-text-font-select'
        value={fontFamily}
        options={fontFamilyOptions}
        disabled={fontLoading || hasRichTextSelection}
        dismissSignal={dismissSignal}
        title={t('canvas:canvasTextToolbar.font')}
        ariaLabel={t('canvas:canvasTextToolbar.font')}
        onChange={value => { void handleFontFamilySelect(value); }}
      />

      <span className='canvas-text-sep' />

      <div className='canvas-text-weight-select'>
        <SubToolMenu label={t('canvas:canvasTextToolbar.fontWeight')} trigger={<span>{fontWeight === 'mixed' ? t('canvas:canvasRichText.mixed') : t(FONT_WEIGHT_OPTIONS.find(option => option.value === fontWeight)?.labelKey ?? 'canvas:canvasTextToolbar.conventional')}</span>} openMode='click' closeOnSelect>
          <div className='canvas-rich-text-icon-group canvas-text-option-group' role='group' aria-label={t('canvas:canvasTextToolbar.fontWeight')}>
            {FONT_WEIGHT_OPTIONS.map(option => (
              <button
                key={option.value}
                type='button'
                className='canvas-rich-text-icon-button'
                aria-label={t(option.labelKey)}
                aria-pressed={fontWeight === option.value}
                data-tooltip={t(option.labelKey)}
                data-tooltip-pos='top'
                disabled={hasRichTextSelection && !allowedFontWeights?.includes(option.value)}
                onClick={() => handleFontWeightSelect(option.value)}
              >
                <span className='canvas-text-weight-glyph' aria-hidden='true' style={{ fontWeight: option.cssWeight }}>A</span>
              </button>
            ))}
          </div>
        </SubToolMenu>
      </div>

      <span className='canvas-text-sep' />

      <div className='canvas-text-size-wrap'>
        <CanvasTextSizeSelect value={fontSize} onChange={handleFontSizeCommit} />
      </div>

      <span className='canvas-text-sep' />

      <CanvasColorPicker
        value={isColorMixed ? 'mixed' : colorToHex(textColor)}
        title={t('canvas:canvasTextToolbar.textColor')}
        ariaLabel={t('canvas:canvasTextToolbar.textColor')}
        onChange={handleTextColorChange}
      />

      {isRichText ? (
        <CanvasRichTextSettings
          property={schema.property}
          runs={richTextRuns}
          hasSelection={hasRichTextSelection}
          underlineFollowsFont={props.richTextUnderlineFollowsFont}
          onUpdate={onUpdateProperty}
        />
      ) : (
        <CanvasTextOutlineMenu
          outlineEnabled={outlineEnabled}
          outlineColor={outlineColor}
          outlineWidth={outlineWidth}
          onOutlineColorChange={handleOutlineColorChange}
          onOutlineWidthCommit={handleOutlineWidthCommit}
        />
      )}

      <span className='canvas-text-sep' />

      <SubToolMenu
        label={t('canvas:canvasSelectionToolbar.alignment')}
        trigger={<SettingsOptionIcon name={(HORIZONTAL_ALIGN_OPTIONS.find(([value]) => value === textAlign) ?? HORIZONTAL_ALIGN_OPTIONS[0])[2]} />}
        disabled={hasRichTextSelection}
        openMode='click'
      >
        <div className='canvas-rich-text-icon-group canvas-text-option-group' role='group' aria-label={t('canvas:canvasSelectionToolbar.alignment')}>
          {HORIZONTAL_ALIGN_OPTIONS.map(([value, labelKey, icon]) => (
            <button
              key={value}
              type='button'
              className='canvas-rich-text-icon-button'
              data-tooltip={t(labelKey)}
              data-tooltip-pos='top'
              aria-label={t(labelKey)}
              aria-pressed={textAlign === value}
              disabled={hasRichTextSelection}
              onClick={() => {
                handleTextAlignSelect(value);
              }}
            >
              <SettingsOptionIcon name={icon} />
            </button>
          ))}
        </div>
      </SubToolMenu>
    </>
  );
}
