import type { HtmlQuickEditValues } from '@galacean/design-system-ui';
import { ElementEditorFieldControl } from '@galacean/design-system-ui';
import type {
  ElementEditorField,
  ElementEditorFieldState,
  ElementEditorValue,
} from '@galacean/design-system/element-editor';
import { isValidElement } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { Select } from 'antd';
import { validatePPTLink } from '../element-editing/field-handlers';
import type { LayerOrder, MirrorState } from '../element-editing/geometry/transforms';
import {
  controlField,
  displayShapeNumber,
  usesPixelLength,
  validateFontSizeInput,
} from './ppt-svg-inspector-resources';
import type { PPTSvgInspectorTextAreaProps } from './ppt-svg-inspector-types';
import { PPTSvgTextField } from './ppt-svg-text-field';

type ControlFieldPresentation = Parameters<typeof controlField>[3];
type QuickEditControlField = ReturnType<typeof controlField>;

export function PPTSvgGeometryPairField({
  primaryKey,
  secondaryKey,
  primaryLabel,
  secondaryLabel,
  allFieldsByKey,
  element,
  readOnly,
  presentation,
  errors,
  inspectField,
  onChange,
  onInteractionEnd,
  onClearError,
}: {
  primaryKey: 'x' | 'width';
  secondaryKey: 'y' | 'height';
  primaryLabel: string;
  secondaryLabel: string;
  allFieldsByKey: Map<string, ElementEditorField>;
  element: Element;
  readOnly: boolean;
  presentation: ControlFieldPresentation;
  errors: Record<string, string>;
  inspectField: (key: string) => ElementEditorFieldState;
  onChange: (field: ElementEditorField, value: ElementEditorValue) => boolean | undefined;
  onInteractionEnd: () => void;
  onClearError: (key: string) => void;
}) {
  const primary = allFieldsByKey.get(primaryKey);
  const secondary = allFieldsByKey.get(secondaryKey);

  if (!primary || !secondary) {
    throw new Error(`Missing geometry pair: ${primaryKey}/${secondaryKey}`);
  }
  const primaryState = inspectField(primaryKey);
  const secondaryState = inspectField(secondaryKey);
  const primaryError = errors[primaryKey];
  const secondaryError = errors[secondaryKey];
  const renderInput = (field: ElementEditorField, state: ElementEditorFieldState, label: string) => {
    const numeric = Number(state.value);
    const value =
      String(state.value ?? '').trim() !== '' && Number.isFinite(numeric)
        ? usesPixelLength(field)
          ? `${Math.round(numeric)}px`
          : Math.round(numeric)
        : state.value;

    return (
      <ElementEditorFieldControl
        compact
        field={{ ...controlField(field, element, undefined, presentation), label }}
        value={value}
        placeholder={state.mixed === true ? '混合值' : '未设置'}
        onChange={next => onChange(field, next)}
        onInteractionEnd={onInteractionEnd}
        onCancel={() => {
          onClearError(primaryKey);
          onClearError(secondaryKey);
        }}
      />
    );
  };

  return (
    <fieldset
      data-ppt-field-key={`${primaryKey}+${secondaryKey}`}
      disabled={readOnly || Boolean(primaryState.disabledReason) || Boolean(secondaryState.disabledReason)}
      title={primaryState.disabledReason ?? secondaryState.disabledReason}
      style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
    >
      <div className="artis-ds-ui-html-box-model" data-spacing-sides>
        {renderInput(primary, primaryState, primaryLabel)}
        {renderInput(secondary, secondaryState, secondaryLabel)}
      </div>
      {(primaryError || secondaryError) && (
        <div className="artis-value-context artis-value-notice" role="alert">
          {primaryError || secondaryError}
        </div>
      )}
    </fieldset>
  );
}

function isShellControl(node: ReactNode): boolean {
  return (
    isValidElement(node) &&
    typeof node.props === 'object' &&
    node.props !== null &&
    (node.props as Record<string, unknown>)['data-ppt-shell-control'] === 'true'
  );
}

function getPopupContainer(node: HTMLElement): HTMLElement {
  return node.closest<HTMLElement>('[data-artis-element-targeting-scroll-container]') ?? node.parentElement ?? document.body;
}

function strokeDasharrayPreview(value: string): {
  dasharray?: string;
  linecap: 'butt' | 'round';
} {
  if (value === 'none') {
    return { linecap: 'butt' };
  }
  if (value === '8 4') {
    return { dasharray: '7 3.5', linecap: 'butt' };
  }
  if (value === '4 4') {
    return { dasharray: '4 3', linecap: 'butt' };
  }
  if (value === '2 4') {
    return { dasharray: '1.5 4', linecap: 'round' };
  }
  if (value === '8 4 2 4') {
    return { dasharray: '7 3 1.5 3', linecap: 'butt' };
  }

  return { dasharray: value, linecap: 'butt' };
}

function renderStrokeDasharrayOption(option: { label: string; value: string }) {
  const preview = strokeDasharrayPreview(option.value);

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      <svg
        aria-hidden="true"
        width="28"
        height="12"
        viewBox="0 0 28 12"
        style={{ flex: 'none', color: 'currentColor' }}
      >
        <line
          x1="1"
          y1="6"
          x2="27"
          y2="6"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray={preview.dasharray}
          strokeLinecap={preview.linecap}
        />
      </svg>
      <span>{option.label}</span>
    </span>
  );
}

export function PPTSvgInspectorField({
  field,
  target,
  control,
  element,
  state,
  error,
  revision,
  readOnly,
  presentation,
  panelValues,
  mirrorValue,
  layerValue,
  TextArea,
  onChange,
  onMirrorChange,
  onLayerSelect,
  onInteractionEnd,
  onClearError,
  onBumpRevision,
}: {
  field: QuickEditControlField;
  target: ElementEditorField;
  control: ReactNode;
  element: Element;
  state: ElementEditorFieldState;
  error?: string;
  revision: number;
  readOnly: boolean;
  presentation: ControlFieldPresentation;
  panelValues: HtmlQuickEditValues;
  mirrorValue?: MirrorState;
  layerValue?: LayerOrder;
  TextArea?: ComponentType<PPTSvgInspectorTextAreaProps>;
  onChange: (field: ElementEditorField, value: ElementEditorValue) => boolean | undefined;
  onMirrorChange?: (value: MirrorState) => void;
  onLayerSelect?: (value: LayerOrder) => void;
  onInteractionEnd: () => void;
  onClearError: (key: string) => void;
  onBumpRevision: (key: string) => void;
}) {
  const stopOpacity = /^(?:fill|stroke)Stop(\d+)Opacity$/.exec(target.key);
  const shellProvided = isShellControl(control);

  return (
    <fieldset
      key={revision}
      disabled={readOnly || Boolean(state.disabledReason)}
      title={state.disabledReason}
      data-ppt-field-key={target.key}
      data-artis-style-draft={error ? 'pending' : undefined}
      style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
    >
      {shellProvided ? (
        control
      ) : target.key === 'textHint' ? (
        <div className="artis-value-context">当前文字排版暂不支持内容编辑</div>
      ) : target.key === 'text' || target.key === 'multilineText' ? (
        <PPTSvgTextField
          TextArea={TextArea}
          value={String(state.value ?? '')}
          disabled={readOnly}
          invalid={Boolean(error)}
          commitOnBlur={target.key === 'multilineText'}
          onChange={next => onChange(target, next)}
          onInteractionEnd={onInteractionEnd}
          onCancel={() => onClearError(target.key)}
        />
      ) : target.key === 'fontWeight' ? (
        <ElementEditorFieldControl
          field={{
            ...controlField(target, element, undefined, presentation),
            options: target.options,
          }}
          dropdown={{
            disabled: readOnly || Boolean(state.disabledReason),
          }}
          value={state.value}
          placeholder={state.mixed === true ? '混合值' : '未设置'}
          onChange={value => onChange(target, value)}
          onInteractionEnd={onInteractionEnd}
          onCancel={() => onClearError(target.key)}
        />
      ) : target.key === 'fontSize' ? (
        <ElementEditorFieldControl
          field={field}
          value={state.value}
          placeholder={state.mixed === true ? '混合值' : '未设置'}
          validate={validateFontSizeInput}
          onChange={value => onChange(target, value)}
          onInteractionEnd={onInteractionEnd}
          onCancel={() => onClearError(target.key)}
        />
      ) : ['fill-opacity', 'stroke-opacity', 'effectOpacity'].includes(target.key) || stopOpacity ? (
        <ElementEditorFieldControl
          field={{
            ...field,
            label: field.accessibleLabel ?? field.label,
            property: 'opacity',
          }}
          value={state.value}
          placeholder={state.mixed === true ? '混合值' : '未设置'}
          onChange={value => onChange(target, value)}
          onInteractionEnd={onInteractionEnd}
          onCancel={() => onClearError(target.key)}
        />
      ) : target.key === 'groupMirror' ? (
        <ElementEditorFieldControl
          field={{
            ...field,
            label: field.accessibleLabel ?? field.label,
          }}
          dropdown={{
            disabled: readOnly || Boolean(state.disabledReason),
          }}
          value={mirrorValue ?? 'keep'}
          placeholder={state.mixed === true ? '混合值' : '未设置'}
          onChange={value => {
            if (typeof value === 'string') {
              onMirrorChange?.(value as MirrorState);
            }
          }}
          onInteractionEnd={onInteractionEnd}
        />
      ) : target.key === 'groupLayerOrder' ? (
        <div className="artis-ds-ui-html-length-field-control" data-length-mode="preset">
          <Select
            aria-label={field.accessibleLabel ?? field.label}
            disabled={readOnly || Boolean(state.disabledReason)}
            getPopupContainer={getPopupContainer}
            options={field.options ?? []}
            placeholder={state.mixed === true ? '混合值' : '未设置'}
            value={layerValue ?? 'keep'}
            virtual={false}
            onSelect={next => {
              onLayerSelect?.(String(next) as LayerOrder);
              onInteractionEnd();
            }}
          />
        </div>
      ) : target.key === 'stroke-dasharray' ? (
        <div className="artis-ds-ui-html-length-field-control" data-length-mode="preset">
          <Select
            aria-label={field.accessibleLabel ?? field.label}
            disabled={readOnly || Boolean(state.disabledReason)}
            getPopupContainer={getPopupContainer}
            options={(field.options ?? []).map(option => ({
              value: option.value,
              title: option.label,
              label: renderStrokeDasharrayOption(option),
            }))}
            placeholder={state.mixed === true ? '混合值' : '未设置'}
            value={panelValues[target.key as keyof HtmlQuickEditValues]}
            virtual={false}
            onChange={next => {
              onChange(target, String(next));
              onInteractionEnd();
            }}
          />
        </div>
      ) : field.control === 'select' && !['fontWeight', 'textAnchor', 'imageFitMode'].includes(target.key) ? (
        <ElementEditorFieldControl
          field={{
            ...field,
            label: field.accessibleLabel ?? field.label,
          }}
          dropdown={{
            disabled: readOnly || Boolean(state.disabledReason),
          }}
          value={panelValues[target.key as keyof HtmlQuickEditValues]}
          placeholder={state.mixed === true ? '混合值' : '未设置'}
          onChange={value => onChange(target, value)}
          onInteractionEnd={onInteractionEnd}
        />
      ) : ['imageCropX', 'imageCropY', 'imageCropWidth', 'imageCropHeight'].includes(target.key) ? (
        <ElementEditorFieldControl
          field={{
            ...field,
            unit: '%',
            min: field.min === undefined ? undefined : field.min * 100,
            max: field.max === undefined ? undefined : field.max * 100,
            step: field.step === undefined ? undefined : field.step * 100,
          }}
          value={
            typeof panelValues[target.key as keyof HtmlQuickEditValues] === 'number'
              ? Number((Number(panelValues[target.key as keyof HtmlQuickEditValues]) * 100).toPrecision(14))
              : panelValues[target.key as keyof HtmlQuickEditValues]
          }
          placeholder={state.mixed === true ? '混合值' : '未设置'}
          onChange={value => onChange(target, typeof value === 'number' ? value / 100 : value)}
          onInteractionEnd={onInteractionEnd}
          onCancel={() => onClearError(target.key)}
        />
      ) : target.key === 'link' ? (
        <ElementEditorFieldControl
          field={field}
          value={state.value}
          validate={validatePPTLink}
          onChange={value => onChange(target, value)}
          onInteractionEnd={onInteractionEnd}
          onCancel={() => onClearError(target.key)}
        />
      ) : target.binding.kind === 'handler' &&
        target.binding.name === 'ppt.shape-attribute' &&
        target.control === 'number' ? (
        <ElementEditorFieldControl
          field={field}
          value={state.mixed === true ? null : displayShapeNumber(state.value)}
          placeholder={state.mixed === true ? '混合值' : '未设置'}
          onChange={value => {
            if (
              onChange(target, value) === true &&
              displayShapeNumber(value) === displayShapeNumber(state.value)
            ) {
              onBumpRevision(target.key);
            }
          }}
          onInteractionEnd={onInteractionEnd}
          onCancel={() => onClearError(target.key)}
        />
      ) : target.binding.kind === 'handler' && target.binding.name === 'ppt.raw-attribute' ? (
        <ElementEditorFieldControl
          field={field}
          value={state.value}
          validate={() => undefined}
          onChange={value => onChange(target, value)}
          onInteractionEnd={onInteractionEnd}
          onCancel={() => onClearError(target.key)}
        />
      ) : ['d', 'points', 'clipPathData', 'clipPoints'].includes(target.key) ? (
        <PPTSvgTextField
          TextArea={TextArea}
          label={field.label}
          value={String(state.value ?? '')}
          placeholder={state.mixed === true ? '混合值' : '未设置'}
          disabled={readOnly || Boolean(state.disabledReason)}
          invalid={Boolean(error)}
          commitOnBlur
          onChange={value => onChange(target, value)}
          onInteractionEnd={onInteractionEnd}
          onCancel={() => onClearError(target.key)}
        />
      ) : (
        control
      )}
      {state.mixed === true && (target.control === 'font-family' || target.key === 'textAnchor') && (
        <small className="artis-value-context">混合值</small>
      )}
      {error && (
        <div className="artis-value-context artis-value-notice" role="alert">
          {error}
        </div>
      )}
    </fieldset>
  );
}
