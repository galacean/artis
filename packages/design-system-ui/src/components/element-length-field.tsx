import { DownOutlined } from '@ant-design/icons';
import { Button, Dropdown, Input, Select, Tooltip } from 'antd';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ElementEditorControlSchema } from '@galacean/design-system/element-editor';
import type { ElementStyleInspection, ElementStyleEditOptions } from '@galacean/design-system/element-editor';
import type { TailwindTokenCandidate } from '@galacean/design-system/html-style-authoring';
import { ElementValueSuggestions } from './element-value-suggestions';
import { DesignSpecStatus } from './element-design-spec';
import { HtmlStyleDraftInput } from './html-style-draft-input';
import { validateNumericInput } from './html-style-input-validation';
import { getTargetingPopupContainer } from './element-editor-popup';
import { HtmlStyleValueInfo } from './html-style-value-info';
import { describeStyleValue } from './html-style-value-description';

const CUSTOM = '__custom';
const EXPRESSION = '__expression';
const TOKEN = '__token';
const DEFAULT_UNITS = ['px', '%', 'rem', 'em', 'vw', 'vh'].map(value => ({ label: value, value }));

export function ElementLengthField ({
  field,
  value,
  compact,
  placeholder,
  onChange,
  onInteractionEnd,
  validate,
  inspection,
  onTokenChange,
  prefix,
  tokenOptions,
  showSpecPicker,
  onCancel,
}: {
  field: ElementEditorControlSchema & { property?: string };
  value: string;
  compact: boolean;
  placeholder: string;
  onChange: (value: string, options?: ElementStyleEditOptions) => void;
  onInteractionEnd: () => void;
  validate: (value: string) => string | undefined;
  inspection?: ElementStyleInspection;
  onTokenChange?: (token:TailwindTokenCandidate)=>void;
  prefix?: ReactNode;
  tokenOptions?: TailwindTokenCandidate[];
  showSpecPicker: boolean;
  onCancel?: () => void;
}) {
  const units = field.units?.length ? field.units : DEFAULT_UNITS;
  const defaultUnit = units.find(option=>option.value===field.defaultUnit)?.value ?? units[0]?.value ?? 'px';
  const presets = field.presets ?? [];
  const [menuOpen,setMenuOpen] = useState(false);
  const parseNumeric = (text: string) => {
    const match = /^(-?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i.exec(text.trim());
    const parsedUnit = match?.[2] === '' && Number(match[1]) === 0 && !units.some(option => option.value === '') ? defaultUnit : match?.[2];

    return match && units.some(option => option.value === parsedUnit) ? { number: match[1], unit: parsedUnit ?? '' } : undefined;
  };
  const bound = inspection?.token;
  const literalNumeric = parseNumeric(value);
  const numeric = literalNumeric ?? (bound ? parseNumeric(bound.value) ?? (inspection.resolved ? parseNumeric(inspection.computedValue ?? '') : undefined) : undefined);
  const preset = presets.find(option => option.value === value);
  const expression = Boolean(value && !literalNumeric && !preset);
  const identity=bound?.classToken;
  const [draft, setDraft] = useState<{ base: string; custom: boolean; unit: string; identity?:string; number?:string }>({
    base: value,
    identity,
    custom: false,
    unit: defaultUnit,
  });

  if (draft.base !== value||draft.identity!==identity) {
    setDraft({ base: value, identity, custom: false, unit: defaultUnit });
  }
  const dynamic=Boolean(bound)||expression;
  const pending = draft.custom && (!literalNumeric||Boolean(bound));
  const seed = inspection?.resolved ? parseNumeric(inspection.computedValue ?? '') ?? numeric : bound && !expression ? numeric : undefined;
  const unit = pending?draft.unit:numeric?.unit ?? draft.unit;
  const mode = draft.custom ? CUSTOM : preset ? preset.value : expression ? bound ? TOKEN : EXPRESSION : CUSTOM;
  const numericValue =
    pending ? draft.number ?? (field.customDefault !== undefined ? String(field.customDefault) : '') : numeric?.number ?? '';
  const modeOptions = [
    ...presets,
    { label: dynamic ? '使用固定值' : '输入数值', value: CUSTOM },
    ...(bound ? [{label:`已关联规范 · ${bound.token}`,value:TOKEN}] : []),
    ...(expression && !bound ? [{ label: '沿用页面设置', value: EXPRESSION }] : []),
  ];
  const selectMode = (next: string) => {
    setMenuOpen(false);
    onInteractionEnd();
    if (next === CUSTOM) {
      // Entering custom mode is always a local draft, including linked values.
      setDraft({ ...draft, custom: true, number:dynamic?seed?.number:undefined, unit: dynamic?seed?.unit??defaultUnit:numeric?.unit??defaultUnit });
    } else if (next === EXPRESSION||next===TOKEN) {
      setDraft({ ...draft, custom: false });
    } else {
      setDraft({ ...draft, custom: false });
      onChange(next,{detachToken:true});
    }
  };
  const validateNumber = (text: string, nextUnit = unit) => {
    if (pending && !text.trim()) {
      return '请输入数值';
    }

    return validateNumericInput(text, field.min, field.max) ?? validate(text.trim() ? `${text.trim()}${nextUnit}` : '');
  };
  const modeButton =
    presets.length || dynamic ? (
      <Dropdown
        open={menuOpen}
        onOpenChange={setMenuOpen}
        getPopupContainer={getTargetingPopupContainer}
        trigger={['click']}
        menu={{
          selectedKeys: [bound && !draft.custom ? TOKEN : mode],
          items: modeOptions.map(option => ({ key: option.value, label: <span title={describeStyleValue(option.value, field.property)}>{option.label}</span> })),
          onClick: ({ key }) => {
            selectMode(key);
          },
        }}
      >
        <Tooltip title="选择设置方式；使用固定值后不再跟随原设置">
          <Button aria-label={`${field.label}模式`} type="text" icon={<DownOutlined />} />
        </Tooltip>
      </Dropdown>
    ) : null;
  const specStatus = !pending && inspection && (bound || mode === CUSTOM) ? <DesignSpecStatus
    inspection={draft.custom ? { ...inspection, token: undefined } : inspection}
    property={field.property}
    options={tokenOptions ?? inspection.matchingTokens}
    onChoose={onTokenChange ? option => {
      onInteractionEnd();
      onTokenChange(option);
      onInteractionEnd();
    } : undefined}
    onCustomize={() => {
      selectMode(CUSTOM);
    }}
  /> : null;
  const valueInfo = (dynamic || preset || /(?:rem|em|vw|vh|%)$/.test(value)) && !pending ? <HtmlStyleValueInfo value={value} property={field.property} label={field.label} inspection={inspection} source={bound ? specStatus : undefined} /> : null;

  if (mode !== CUSTOM) {
    return (
      <div>
        <div className="artis-ds-ui-html-length-field-control" data-length-mode={mode === TOKEN?'token':mode === EXPRESSION ? 'expression' : 'preset'}>
          {mode === EXPRESSION||mode===TOKEN ? (
            <Input aria-label={`${field.label}当前显示`} value={inspection?.resolved && inspection.computedValue ? inspection.computedValue : inspection?.resolved === false ? '无法读取设置' : '使用页面设置'} prefix={prefix} readOnly />
          ) : (
            <Select
              aria-label={`${field.label}模式`}
              getPopupContainer={getTargetingPopupContainer}
              options={modeOptions}
              optionRender={option => <span title={describeStyleValue(String(option.value), field.property)}>{option.label}</span>}
              value={mode}
              onChange={selectMode}
            />
          )}
          {mode === EXPRESSION||mode===TOKEN ? modeButton : null}
          {valueInfo}
        </div>
        {!valueInfo ? specStatus : null}
      </div>
    );
  }
  const input = (
    <HtmlStyleDraftInput
      key={identity ?? CUSTOM}
      label={field.label}
      prefix={prefix}
      placeholder={placeholder}
      value={numericValue}
      min={field.min}
      max={field.max}
      step={field.step ?? (unit === 'rem' || unit === 'em' ? 0.125 : unit === '' ? 0.1 : 1)}
      commitUnchanged={pending}
      onCancel={() => {
        setDraft({ ...draft, custom: false });
        onCancel?.();
      }}
      validate={validateNumber}
      onCommit={text => {
        onChange(text.trim() ? `${text.trim()}${unit}` : '',{detachToken:true});
      }}
      onInteractionEnd={onInteractionEnd}
    />
  );
  const control = <div className="artis-ds-ui-html-length-field-control" data-length-mode="custom">
    <div className="artis-ds-ui-html-style-unit-control" data-style-unit-control data-compact={compact}>
      {input}
      <Select
        aria-label={`${field.label}单位`}
        getPopupContainer={getTargetingPopupContainer}
        options={units}
        suffixIcon={null}
        popupMatchSelectWidth={false}
        value={unit}
        onChange={nextUnit => {
          // Unit changes during a pending mode change remain local until a number is committed.
          if (numeric && !pending && !validateNumber(numeric.number, nextUnit)) {
            onChange(`${numeric.number}${nextUnit}`,{detachToken:true});
          } else {
            setDraft({ ...draft, unit: nextUnit });
          }
          onInteractionEnd();
        }}
      />
    </div>
    {modeButton}
    {valueInfo}
  </div>;
  const picker = showSpecPicker && !pending && !bound && inspection && onTokenChange ? <ElementValueSuggestions tokens={tokenOptions ?? inspection.matchingTokens} label={field.label} property={field.property} onChoose={token => {
    onInteractionEnd(); onTokenChange(token); onInteractionEnd();
  }} /> : null;

  return (
    <div>
      {picker ? <div className="artis-ds-ui-html-field-control">
        <div className="artis-ds-ui-html-control-main">{control}</div>
        <div className="artis-html-field-actions">{picker}</div>
      </div> : control}
      {!valueInfo ? specStatus : null}
      {pending&&dynamic?<small className="artis-value-context artis-value-notice">确认后使用固定值{bound ? '并解除规范关联' : '，不再跟随原设置'}。按回车确认，Esc 取消；修改数值后移开焦点也会应用。</small>:null}
    </div>
  );
}
