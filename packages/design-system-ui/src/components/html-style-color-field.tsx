import type { ElementStyleInspection } from '@galacean/design-system/element-editor';
import { ColorPicker } from 'antd';
import { useMemo } from 'react';
import { HtmlStyleDraftInput } from './html-style-draft-input';
import { colorWithAlpha, readColorChannels, validateCssInput, validateNumericInput } from './html-style-input-validation';
import { HtmlStyleValueInfo } from './html-style-value-info';
import { isContextualColor } from './html-style-value-description';

export function HtmlStyleColorField ({ label, value, onChange, onInteractionEnd, getPopupContainer, inspection, commitUnchanged, onCancel, placeholder, opacityInputReadOnly }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onInteractionEnd: () => void;
  getPopupContainer: (node: HTMLElement) => HTMLElement;
  inspection?: ElementStyleInspection;
  commitUnchanged?: boolean;
  onCancel?: () => void;
  placeholder?: string;
  opacityInputReadOnly?: boolean;
}) {
  // Variables and currentColor must be resolved in the selected element's document,
  // not the property panel's document. Reading the result never writes a new color.
  const resolvedColor = inspection?.resolved ? inspection.computedValue : undefined;
  const channels = useMemo(() => readColorChannels(value) ?? (resolvedColor ? readColorChannels(resolvedColor) : undefined), [value, resolvedColor]);
  const contextual = isContextualColor(value);

  return (
    <div className="artis-color-with-info">
      <div className="artis-ds-ui-html-style-color-control">
        <ColorPicker
          allowClear
          getPopupContainer={getPopupContainer}
          value={channels ? colorWithAlpha(channels.hex, channels.alpha) : undefined}
          onChange={color => {
            onChange(color.toRgbString());
          }}
          onClear={() => {
            onChange('');
          }}
          onOpenChange={open => {
            if (!open) {
              onInteractionEnd();
            }
          }}
        >
          <button className="artis-ds-ui-html-color-trigger" aria-label={`设置${label}`} type="button">
            <i><b style={{ backgroundColor: (contextual ? resolvedColor : value) || 'transparent' }} /></i>
          </button>
        </ColorPicker>
        <HtmlStyleDraftInput
          label={`${label}色值`}
          value={channels?.hex ?? value}
          placeholder={placeholder ?? '未设置'}
          commitUnchanged={commitUnchanged}
          onCancel={onCancel}
          validate={text => validateCssInput('color', text)}
          onCommit={text => {
            const trimmed = text.trim();

            onChange(/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(trimmed) && channels
              ? colorWithAlpha(readColorChannels(trimmed)?.hex ?? trimmed, channels.alpha)
              : trimmed);
          }}
          onInteractionEnd={onInteractionEnd}
        />
        <HtmlStyleDraftInput
          label={`${label}不透明度`}
          value={channels ? String(Number((channels.alpha * 100).toFixed(1))) : ''}
          placeholder={opacityInputReadOnly || value ? '—' : '100'}
          suffix="%"
          min={0}
          max={100}
          step={1}
          readOnly={Boolean(opacityInputReadOnly || (value && !channels))}
          commitUnchanged={commitUnchanged}
          onCancel={onCancel}
          validate={text => !text.trim() ? '请输入 0～100' : validateNumericInput(text, 0, 100) ?? (!channels ? '请先设置具体颜色' : undefined)}
          onCommit={text => {
            if (channels) {
              onChange(colorWithAlpha(channels.hex, Number(text) / 100));
            }
          }}
          onInteractionEnd={onInteractionEnd}
        />
      </div>
      {!inspection?.token && value && (contextual || /(?:color-mix|color\(|oklch|oklab)/i.test(value)) ? <HtmlStyleValueInfo label={label} value={value} inspection={inspection} color /> : null}
    </div>
  );
}
