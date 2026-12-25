import { ElementEditorFieldControl } from '@galacean/design-system-ui';
import type { HtmlElementQuickEditPanelProps, HtmlStyleFieldSchema } from '@galacean/design-system-ui';
import type { ElementEditorValue } from '@galacean/design-system/element-editor';
import { Select } from 'antd';
import { useState } from 'react';
import type { ComponentType, ReactElement } from 'react';
import { PPT_FIELD_HANDLERS } from '../element-editing/field-handlers';
import { getPPTLetterSpacingLimits, getPPTLineHeightLimits } from '../element-editing/text/editing';
import type { TextRange } from '../element-editing/text/editing';

const LINE_HEIGHT_UNITS = [
  { label: 'px', value: 'px' },
  { label: '倍数', value: '' },
];

function defaultLineHeight(original?: Element) {
  if (!original?.querySelector('tspan')) {
    return 'normal';
  }
  const doc = original.ownerDocument.implementation.createDocument(original.namespaceURI, 'svg');
  const layout = doc.documentElement.appendChild(doc.importNode(original, true));

  layout.removeAttribute('data-ppt-editor-line-height');
  const { value } = PPT_FIELD_HANDLERS['ppt.line-height'].read(layout, {
    kind: 'handler',
    name: 'ppt.line-height',
    property: 'dy',
  });

  return value ?? 'normal';
}

function spacingNumber(raw: string, lineHeight: boolean, fontSize: string) {
  const number = Number.parseFloat(raw);

  if (!Number.isFinite(number)) {
    return null;
  }
  if (lineHeight) {
    return raw.endsWith('%') ? number / 100 : number;
  }
  if (raw.endsWith('pt')) {
    return (number * 96) / 72;
  }
  if (raw.endsWith('em')) {
    const size = Number.parseFloat(fontSize);

    return Number.isFinite(size) ? number * size : null;
  }

  return number;
}

/** Interface for the component that replaces the gap selection control. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PPTSpacingSelectComponent = ComponentType<any>;

function PPTSpacingField({
  field,
  panel,
  original,
  element,
  range,
  SelectComponent = Select,
}: {
  field: HtmlStyleFieldSchema;
  panel: HtmlElementQuickEditPanelProps;
  original?: Element;
  element?: Element;
  range?: TextRange;
  SelectComponent?: PPTSpacingSelectComponent;
}) {
  const lineHeight = field.property === 'line-height';
  const options = panel.getFieldOptions?.(field);
  const raw = String(panel.values[field.key] ?? '');
  const [fallbackUnit, setFallbackUnit] = useState('px');
  const [revision, setRevision] = useState(0);
  const value = spacingNumber(raw, lineHeight, panel.values.fontSize);
  const unit = !lineHeight || raw.endsWith('px') ? 'px' : '';
  const selectedUnit = lineHeight && value === null ? fallbackUnit : unit;

  const discardDraft = () => {
    setRevision(current => current + 1);
    options?.onCancel?.();
  };

  const restoreDefault = () => {
    setFallbackUnit('px');
    if (range) {
      panel.onStyleReset(field);
      setRevision(current => current + 1);

      return;
    }
    const next = lineHeight ? defaultLineHeight(original) : null;

    if (next === raw) {
      return discardDraft();
    }
    panel.onStyleChange(field, next);
  };

  const changeValue = (next: ElementEditorValue) => {
    if (next === null) {
      return restoreDefault();
    }
    let safe = Number(next);

    if (element) {
      const { min, max } = lineHeight
        ? getPPTLineHeightLimits(element, selectedUnit, range)
        : getPPTLetterSpacingLimits(element, range);

      safe = Math.min(max, Math.max(min, safe));
    }
    if (safe === value && safe !== next) {
      return discardDraft();
    }
    panel.onStyleChange(field, `${safe}${selectedUnit}`);
  };

  const changeUnit = (next: string) => {
    // The font sizes of the rows may differ, but the values may still display a mix.
    if (range || value === null) {
      setFallbackUnit(next);
    }
    if (range) {
      panel.onStyleChange(field, next === 'px' ? 'convert:px' : 'convert:ratio');
    } else if (value !== null) {
      const px = element
        ? getPPTLineHeightLimits(element, next).fontSize
        : Number.parseFloat(String(panel.values.fontSize)) || 16;
      const converted = next === 'px' ? value * px : value / px;

      panel.onStyleChange(field, `${Number(converted.toFixed(6))}${next}`);
    }
    panel.onInteractionEnd();
  };

  return (
    <div
      className="artis-ds-ui-html-style-unit-control"
      data-style-unit-control
      data-ppt-spacing-unit={selectedUnit}
    >
      <ElementEditorFieldControl
        key={revision}
        field={{
          ...field,
          control: 'number',
          min: undefined,
          max: undefined,
          step: selectedUnit === '' ? 0.1 : 1,
        }}
        value={value}
        placeholder={options?.placeholder}
        onChange={changeValue}
        onCancel={() => {
          setFallbackUnit('px');
          options?.onCancel?.();
        }}
        onInteractionEnd={panel.onInteractionEnd}
      />
      {lineHeight ? (
        <SelectComponent
          aria-label="行高单位"
          disabled={panel.disabled}
          options={LINE_HEIGHT_UNITS}
          prefixCls="ant-select"
          virtual={false}
          popupMatchSelectWidth={false}
          getPopupContainer={(node: HTMLElement) =>
            node.closest<HTMLElement>('[data-artis-element-targeting-scroll-container]') ?? node.parentElement!
          }
          value={selectedUnit}
          onChange={changeUnit}
        />
      ) : (
        <span className="artis-html-fixed-unit">px</span>
      )}
    </div>
  );
}

/** Render the spacing editing field in the custom panel. */
export function renderPPTSpacingField(
  field: HtmlStyleFieldSchema,
  control: ReactElement,
  props: HtmlElementQuickEditPanelProps,
  original?: Element,
  element?: Element,
  range?: TextRange,
  SelectComponent?: PPTSpacingSelectComponent,
) {
  const content =
    field.property === 'line-height' || field.property === 'letter-spacing' ? (
      <PPTSpacingField
        field={field}
        panel={props}
        original={original}
        element={element}
        range={range}
        SelectComponent={SelectComponent}
      />
    ) : (
      control
    );

  return props.renderField?.(field, content) ?? content;
}
