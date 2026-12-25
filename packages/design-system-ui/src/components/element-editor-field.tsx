import type { ReactNode } from 'react';
import { Select } from 'antd';
import type { WebFontLoadPlan } from '@galacean/design-system/fonts';
import type { ElementEditorControlSchema } from '@galacean/design-system/element-editor';
import type { ElementStyleInspection, ElementStyleEditOptions } from '@galacean/design-system/element-editor';
import type { TailwindTokenCandidate } from '@galacean/design-system/html-style-authoring';
import { ElementIconRadio } from './element-icon-radio';
import { ElementStyleOptionIcon } from './element-style-option-icon';
import { ElementLengthField } from './element-length-field';
import { HtmlStyleColorField } from './html-style-color-field';
import { HtmlStyleDraftInput } from './html-style-draft-input';
import { validateCssInput, validateNumericInput } from './html-style-input-validation';
import { getTargetingPopupContainer } from './element-editor-popup';
import { FontFamilyPicker } from './font-family-picker';

/** Render a single edit control based on field configuration, intended for use in a custom element panel. */
export function ElementEditorFieldControl({
  compact = false,
  placeholder = '未设置',
  field,
  onChange,
  onInteractionEnd,
  value,
  validate,
  inspection,
  onTokenChange,
  prefix,
  tokenOptions,
  showSpecPicker = true,
  renderStyleOptionIcon,
  commitUnchanged,
  onCancel,
  resolveFontStylesheetUrls,
  dropdown,
  opacityInputReadOnly,
}: {
  compact?: boolean;
  placeholder?: string;
  field: ElementEditorControlSchema & { property?: string };
  onChange: (value: string | number | null, options?: ElementStyleEditOptions) => void;
  onInteractionEnd: () => void;
  value: string | number | null | undefined;
  validate?: (value: string) => string | undefined;
  inspection?: ElementStyleInspection;
  onTokenChange?: (token: TailwindTokenCandidate) => void;
  prefix?: ReactNode;
  tokenOptions?: TailwindTokenCandidate[];
  /** When providing a unified entry point for the outer layer, close the entry point inside the field. */
  showSpecPicker?: boolean;
  renderStyleOptionIcon?: (property: string, value: string) => ReactNode;
  commitUnchanged?: boolean;
  onCancel?: () => void;
  resolveFontStylesheetUrls?: (plan: WebFontLoadPlan) => readonly string[];
  dropdown?: { disabled?: boolean };
  opacityInputReadOnly?: boolean;
}) {
  const property = field.property ?? '';
  const validateStyle = (text: string) =>
    validate ? validate(text) : property ? validateCssInput(property, text) : undefined;

  if (field.control === 'color') {
    return (
      <HtmlStyleColorField
        label={field.label}
        getPopupContainer={getTargetingPopupContainer}
        value={typeof value === 'string' ? value : ''}
        inspection={inspection}
        commitUnchanged={commitUnchanged}
        onCancel={onCancel}
        placeholder={placeholder}
        opacityInputReadOnly={opacityInputReadOnly}
        onChange={onChange}
        onInteractionEnd={onInteractionEnd}
      />
    );
  }
  if (field.control === 'number') {
    const isPercentage = property === 'opacity';
    const numberValue = typeof value === 'number' ? value : null;

    return (
      <HtmlStyleDraftInput
        commitUnchanged={commitUnchanged}
        onCancel={onCancel}
        label={field.label}
        max={isPercentage ? 100 : field.max}
        min={isPercentage ? 0 : field.min}
        step={isPercentage ? 1 : field.step}
        suffix={isPercentage ? '%' : typeof value === 'string' ? undefined : field.unit}
        value={
          typeof value === 'string'
            ? value
            : numberValue === null
              ? ''
              : String(Number((numberValue * (isPercentage ? 100 : 1)).toFixed(6)))
        }
        placeholder={placeholder}
        validate={text =>
          text === value
            ? undefined
            : validateNumericInput(text, isPercentage ? 0 : field.min, isPercentage ? 100 : field.max)
        }
        onCommit={text => {
          onChange(text.trim() ? Number(text) / (isPercentage ? 100 : 1) : null);
        }}
        onInteractionEnd={onInteractionEnd}
      />
    );
  }
  if (field.control === 'length') {
    return (
      <ElementLengthField
        field={field}
        value={typeof value === 'string' ? value : ''}
        compact={compact}
        placeholder={placeholder}
        onChange={onChange}
        onInteractionEnd={onInteractionEnd}
        validate={validateStyle}
        inspection={inspection}
        onTokenChange={onTokenChange}
        prefix={prefix}
        tokenOptions={tokenOptions}
        showSpecPicker={showSpecPicker}
        onCancel={onCancel}
      />
    );
  }
  if (field.control === 'font-family') {
    return (
      <FontFamilyPicker
        includeSystem
        label={field.label}
        resolveFontStylesheetUrls={resolveFontStylesheetUrls}
        previewValue={inspection?.resolved ? inspection.computedValue : undefined}
        value={typeof value === 'string' ? value : ''}
        onChange={onChange}
        onInteractionEnd={onInteractionEnd}
      />
    );
  }
  if (field.control === 'select') {
    if (dropdown) {
      return (
        <div className="artis-ds-ui-html-length-field-control" data-length-mode="preset">
          <Select
            aria-label={field.label}
            disabled={dropdown.disabled}
            getPopupContainer={getTargetingPopupContainer}
            options={field.options ?? []}
            placeholder={placeholder}
            value={value ?? undefined}
            virtual={false}
            onChange={next => {
              onChange(next);
              onInteractionEnd();
            }}
          />
        </div>
      );
    }

    return (
      <ElementIconRadio
        label={field.label}
        property={property}
        options={field.options ?? []}
        value={value}
        renderIcon={option =>
          renderStyleOptionIcon?.(property, option) ?? <ElementStyleOptionIcon property={property} value={option} />
        }
        onChange={onChange}
        onInteractionEnd={onInteractionEnd}
      />
    );
  }

  return (
    <HtmlStyleDraftInput
      commitUnchanged={commitUnchanged}
      onCancel={onCancel}
      label={field.label}
      value={typeof value === 'string' ? value : ''}
      placeholder={placeholder}
      multiline={field.control === 'textarea'}
      validate={validateStyle}
      onCommit={onChange}
      onInteractionEnd={onInteractionEnd}
    />
  );
}
