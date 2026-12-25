import {
  RadiusUpleftOutlined,
  RadiusUprightOutlined,
  RadiusBottomleftOutlined,
  RadiusBottomrightOutlined,
  BorderOutlined,
  AppstoreOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import {
  Button,
  ConfigProvider,
  Input,
  Segmented,
  Tooltip,
} from 'antd';
import { expandHtmlBorderRadius, parseTailwindV3ClassToken } from '@galacean/design-system/html-style-authoring';
import type { TailwindClassDiff } from '@galacean/design-system/html-style-authoring';
import { useContext, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement, ReactNode } from 'react';
import type { ElementStyleInspection, ElementStyleEditOptions } from '@galacean/design-system/element-editor';
import { getFontStackWeights } from '@galacean/design-system/fonts';
import type { WebFontLoadPlan } from '@galacean/design-system/fonts';
import { ElementEditorFieldControl } from './element-editor-field';
import { htmlLengthFieldOptions } from './html-length-field-schema';
import { HtmlStyleValueContext } from './html-style-value-context';
import { ElementValueSuggestions } from './element-value-suggestions';
import { DesignSpecStatus } from './element-design-spec';
import {
  COMPOSITE_LINE_STYLE_OPTIONS,
  IMAGE_STYLE_FIELDS,
} from './html-element-quick-edit-schema';
import { DEFAULT_HTML_QUICK_EDIT_SCHEMA } from './html-dom-editor-schema';
import type { HtmlQuickEditSchema } from './html-dom-editor-schema';
import type {
  HtmlCompositeStyleKind,
  HtmlCompositeStyleValues,
  HtmlQuickEditValueKey,
  HtmlQuickEditValues,
  HtmlStyleFieldSchema,
  HtmlStyleSectionSchema,
  HtmlTargetKind,
} from './html-element-quick-edit-types';
import { validateCssInput } from './html-style-input-validation';
import { HtmlStyleValueInfo } from './html-style-value-info';
import { isContextualColor, isStyleExpression } from './html-style-value-description';

function StyleField (props: Omit<Parameters<typeof ElementEditorFieldControl>[0],'field'> & {field:HtmlStyleFieldSchema}) {
  const context=useContext(HtmlStyleValueContext);
  const inspection=context.getStyleInspection?.(props.field.property,String(props.value??''));
  const onTokenChange=props.onTokenChange??(context.onStyleTokenChange?(token:StyleTokenOption)=>context.onStyleTokenChange?.(props.field,token):undefined);
  const tokenOptions = context.getStyleTokenOptions?.(props.field.property);
  const rawValue = String(props.value ?? '');
  const dynamic = isStyleExpression(rawValue) || (props.field.control === 'color' && isContextualColor(rawValue));
  const identity = inspection?.token?.classToken;
  const [customRevision, setCustomRevision] = useState(0);
  const [customDraft, setCustomDraft] = useState({ value: props.value, identity, active: false });
  const fieldOptions = context.getFieldOptions?.(props.field);

  if (customDraft.value !== props.value || customDraft.identity !== identity) {
    setCustomDraft({ value: props.value, identity, active: false });
  }
  const resolved = !['length', 'color', 'font-family'].includes(props.field.control) && inspection?.token && dynamic && inspection.resolved ? inspection.computedValue : props.value;
  const displayValue = props.field.control === 'number' && typeof resolved === 'string' && resolved.trim() && Number.isFinite(Number(resolved)) ? Number(resolved) : resolved;
  const customValue = dynamic || (props.field.control === 'color' && inspection?.token) ? inspection?.resolved ? inspection.computedValue : undefined : props.value;
  const cancelCustom = () => {
    setCustomDraft({ value: props.value, identity, active: false });
  };
  const discardCustom = () => {
    cancelCustom();
    setCustomRevision(current => current + 1);
    props.onInteractionEnd();
  };
  const commitCustom = () => {
    if (customValue === undefined || customValue === null) {
      return;
    }
    props.onInteractionEnd();
    props.onChange(props.field.control === 'number' ? Number(customValue) : customValue, { detachToken: true });
    cancelCustom();
    props.onInteractionEnd();
  };
  const control=<ElementEditorFieldControl {...props}
    key={customRevision}
    renderStyleOptionIcon={context.renderStyleOptionIcon}
    resolveFontStylesheetUrls={context.resolveFontStylesheetUrls}
    showSpecPicker={false}
    value={displayValue}
    inspection={inspection}
    onTokenChange={onTokenChange}
    tokenOptions={tokenOptions}
    commitUnchanged={customDraft.active}
    onCancel={props.field.control === 'length' && !fieldOptions?.onCancel ? undefined : () => {
      discardCustom();
      fieldOptions?.onCancel?.();
    }}
    onChange={(value,editOptions)=>{
      props.onChange(value,editOptions??{detachToken:true});
      cancelCustom();
    }}
    placeholder={fieldOptions?.placeholder ?? props.placeholder}
    opacityInputReadOnly={fieldOptions?.opacityInputReadOnly ?? props.opacityInputReadOnly}
    field={{...(props.field.control === 'length' ? htmlLengthFieldOptions(props.field.property) : {}),...props.field, label: props.field.accessibleLabel ?? props.field.label}}/>;

  if(props.field.control==='length') {
    return control;
  }
  const status = inspection?.token ? <DesignSpecStatus inspection={inspection} property={props.field.property} options={tokenOptions ?? inspection.matchingTokens} onChoose={onTokenChange ? option => {
    cancelCustom();
    props.onInteractionEnd();
    onTokenChange(option);
    props.onInteractionEnd();
  } : undefined} customizeDisabled={customValue === undefined || customValue === null} onCustomize={() => {
    setCustomDraft({ value: props.value, identity, active: true });
  }} /> : null;

  return <div><div className="artis-control-with-info">{control}{!customDraft.active && status ? <HtmlStyleValueInfo label={props.field.label} property={props.field.property} value={rawValue} inspection={inspection} source={status} color={props.field.control === 'color'} /> : null}</div>{customDraft.active ? <div className="artis-value-custom-draft">
    <small className="artis-value-context artis-value-notice">确认后仅修改当前节点，并解除规范关联。编辑具体值后，按回车或移开焦点也会应用。</small>
    <Button size="small" onClick={commitCustom}>确认使用当前值</Button><Button type="text" size="small" onMouseDown={event => {
      event.preventDefault();
    }} onClick={discardCustom}>取消</Button>
  </div> : null}</div>;
}

const BREAKPOINT_LABELS = {
  base: 'Base',
  sm: 'sm',
  md: 'md',
  lg: 'lg',
  xl: 'xl',
  '2xl': '2xl',
} as const;

const STATE_LABELS = {
  default: '默认',
  hover: 'Hover',
  focus: 'Focus',
  active: 'Active',
  disabled: '禁用',
} as const;

function groupClassDiff (
  classDiff: NonNullable<HtmlElementQuickEditPanelProps['classDiff']>,
  activeContext: NonNullable<HtmlElementQuickEditPanelProps['authoringContext']>,
) {
  const groups = new Map<string, {
    added: string[];
    active: boolean;
    label: string;
    removed: string[];
  }>();
  const append = (kind: 'added' | 'removed', token: string) => {
    const descriptor = parseTailwindV3ClassToken(token);
    const key = `${descriptor.breakpoint}:${descriptor.state}`;
    const group = groups.get(key) ?? {
      added: [],
      active: descriptor.breakpoint === activeContext.breakpoint &&
        descriptor.state === activeContext.state,
      label: `${BREAKPOINT_LABELS[descriptor.breakpoint]} · ${STATE_LABELS[descriptor.state]}`,
      removed: [],
    };

    group[kind].push(token);
    groups.set(key, group);
  };

  classDiff.removed.forEach(token => {
    append('removed', token);
  });
  classDiff.added.forEach(token => {
    append('added', token);
  });

  return Array.from(groups.values()).sort((left, right) => Number(right.active) - Number(left.active));
}

/** Define the target, fields, and write callback for quick editing. */
export type HtmlElementQuickEditPanelProps = {
  resolveFontStylesheetUrls?: (plan: WebFontLoadPlan) => readonly string[];
  /** Use the host-provided icon; fall back to the panel's default icon if not provided. */
  renderIcon?: (name: HtmlQuickEditIconName) => ReactNode;
  /** The host can access its own icon library; otherwise, it uses the default SVG. */
  renderStyleOptionIcon?: (property: string, value: string) => ReactNode;
  /** Replace the controls within a style row, preserving the field labels and resetting operations. */
  renderField?: (field: HtmlStyleFieldSchema, control: ReactElement) => ReactElement;
  getFieldOptions?: (field: HtmlStyleFieldSchema) => { placeholder?: string; opacityInputReadOnly?: boolean; onCancel?: () => void } | undefined;
  getStyleInspection?: (property:string,value:string)=>ElementStyleInspection;
  disabled?: boolean;
  schema?: HtmlQuickEditSchema;
  onStyleBatchChange: (changes: { field: HtmlStyleFieldSchema; value: string | number | null; classToken?: string; detachToken?: boolean }[]) => void;
  onStyleBatchReset: (fields: HtmlStyleFieldSchema[]) => void;
  showAuthoringControls?: boolean;
  authoringContext?: {
    breakpoint: 'base' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
    state: 'default' | 'hover' | 'focus' | 'active' | 'disabled';
  };
  classDiff?: TailwindClassDiff;
  tailwindConfig?: unknown;
  getStyleTokenOptions?: (
    property: string,
  ) => { classToken: string; token: string; value: string }[];
  getStyleSource?: (
    property: string,
  ) => 'computed' | 'inline' | 'tailwind' | undefined;
  getStyleBinding?: (
    property: string,
  ) => { classToken?: string; source: 'computed' | 'inline' | 'tailwind' } | undefined;
  imageUploading: boolean;
  isCompositeStyleModified: (kind: HtmlCompositeStyleKind) => boolean;
  isStyleModified: (property: string) => boolean;
  kind: HtmlTargetKind;
  onAttributeChange: (
    name: 'alt',
    value: string,
    key: HtmlQuickEditValueKey,
  ) => void;
  onImageFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onInteractionEnd: () => void;
  onCompositeStyleChange: (
    kind: HtmlCompositeStyleKind,
    value: HtmlCompositeStyleValues,
  ) => void;
  onCompositeStyleReset: (kind: HtmlCompositeStyleKind) => void;
  onAuthoringContextChange?: (context: {
    breakpoint: 'base' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
    state: 'default' | 'hover' | 'focus' | 'active' | 'disabled';
  }) => void;
  onStyleChange: (
    field: HtmlStyleFieldSchema,
    value: string | number | null,
    options?: ElementStyleEditOptions,
  ) => void;
  onStyleReset: (field: HtmlStyleFieldSchema) => void;
  onStyleTokenChange?: (
    field: HtmlStyleFieldSchema,
    option: { classToken: string; token: string; value: string },
  ) => void;
  onTextChange: (value: string) => void;
  values: HtmlQuickEditValues;
};

type StyleTokenOption = {
  classToken: string;
  token: string;
  value: string;
};

/** Quickly edit the names of the available control icons. */
export type HtmlQuickEditIconName = 'width' | 'height' | 'corners' | 'cornerTopLeft' | 'cornerTopRight' | 'cornerBottomRight' | 'cornerBottomLeft';

function QuickEditIcon ({name, fallback}: {name: HtmlQuickEditIconName; fallback: ReactNode}) {
  const {renderIcon} = useContext(HtmlStyleValueContext);

  return <>{renderIcon?.(name) ?? fallback}</>;
}

function StyleTokenPicker ({
  field,
  onChange,
  options,
  value,
}: {
  field: HtmlStyleFieldSchema;
  onChange?: (field: HtmlStyleFieldSchema, option: StyleTokenOption) => void;
  options?: StyleTokenOption[];
  value?: string | number | null;
}) {
  const context = useContext(HtmlStyleValueContext);
  const inspection = context.getStyleInspection?.(field.property, String(value ?? ''));

  // The linked name already opens the specification menu below the control.
  // Keep a single specification entry for each field.
  if (inspection?.token) {
    return null;
  }
  const choices = Array.from(new Map([
    ...(options ?? context.getStyleTokenOptions?.(field.property) ?? []),
    ...(inspection?.matchingTokens ?? []),
  ].map(option => [option.classToken, option])).values());
  const choose = onChange ?? context.onStyleTokenChange;

  return (
    <ElementValueSuggestions label={field.label} property={field.property} tokens={choices} onChoose={choose ? option => {
      choose(field, option);
    } : undefined} />
  );
}

function CompositeLineField ({
  kind,
  modified,
  onChange,
  onInteractionEnd,
  onReset,
  onStyleBatchChange,
  value,
}: {
  kind: HtmlCompositeStyleKind;
  modified: boolean;
  onChange: (value: HtmlCompositeStyleValues) => void;
  onInteractionEnd: () => void;
  onReset: () => void;
  onStyleBatchChange: HtmlElementQuickEditPanelProps['onStyleBatchChange'];
  value: HtmlCompositeStyleValues;
}) {
  const { renderStyleOptionIcon } = useContext(HtmlStyleValueContext);
  const widthProperty = `${kind}-width`;
  const widthField: HtmlStyleFieldSchema = {
    control: 'length', key: `${kind}Width`, label: kind === 'border' ? '描边宽度' : '轮廓宽度', property: widthProperty, min: 0,
    presets: [{ label: '细', value: 'thin' }, { label: '中', value: 'medium' }, { label: '粗', value: 'thick' }],
  };
  const colorField: HtmlStyleFieldSchema = {
    control: 'color', key: `${kind}Color`, label: '颜色', property: `${kind}-color`,
  };
  const width = value.width && !validateCssInput(widthProperty, value.width) ? value.width : '1px';
  const visibleWidth = Number.parseFloat(width) === 0 ? '1px' : width;
  const visibleStyle =
    value.style && value.style !== 'none' ? value.style : 'solid';
  const visibleColor =
    value.color &&
    value.color !== 'transparent' &&
    value.color !== 'rgba(0, 0, 0, 0)'
      ? value.color
      : '#19182a';
  const commit = (next: Partial<HtmlCompositeStyleValues>, editedPart?: keyof HtmlCompositeStyleValues, options?: ElementStyleEditOptions) => {
    const result = {
      color: visibleColor,
      style: visibleStyle,
      width: visibleWidth,
      ...next,
    };

    if (options?.detachToken && editedPart) {
      onStyleBatchChange([{
        field: { control: 'text', key: `${kind}${editedPart[0].toUpperCase()}${editedPart.slice(1)}` as HtmlQuickEditValueKey, label: editedPart, property: `${kind}-${editedPart}` },
        value: result[editedPart],
        detachToken: true,
      }]);
    } else {
      onChange(result);
    }
  };

  return (
    <>
      <div className="artis-ds-ui-html-field" data-style-composite={kind}>
        <span className="artis-html-field-label">{kind === 'border' ? '描边' : '轮廓'}</span>
        <div className="artis-ds-ui-html-composite-control">
          <div data-composite-line-style>
            <ElementEditorFieldControl
              renderStyleOptionIcon={renderStyleOptionIcon}
              field={{ control: 'select', key: `${kind}Style`, label: kind === 'border' ? '描边线型' : '轮廓线型', property: `${kind}-style`, options: COMPOSITE_LINE_STYLE_OPTIONS }}
              value={value.style || 'none'}
              onChange={style => {
                commit({ style: String(style), width: style === 'none' ? '0px' : visibleWidth });
              }}
              onInteractionEnd={onInteractionEnd}
            />
          </div>
          <Tooltip title={`还原本次${kind === 'border' ? '描边' : '轮廓'}调整`}>
            <Button
              disabled={!modified}
              aria-label={`还原本次${kind === 'border' ? '描边' : '轮廓'}调整`}
              icon={<ReloadOutlined />}
              type="text"
              onClick={onReset}
            />
          </Tooltip>
        </div>
      </div>
      <div className="artis-ds-ui-html-field" data-style-composite={`${kind}-width`}>
        <span className="artis-html-field-label">宽度</span>
        <div className="artis-ds-ui-html-field-control">
          <div className="artis-ds-ui-html-control-main">
            <StyleField
              field={widthField}
              value={value.width}
              onChange={(next, options) => {
                commit({ width: typeof next === 'string' && next ? next : '0px' }, 'width', options);
              }}
              onInteractionEnd={onInteractionEnd}
            />
          </div>
          <div className="artis-html-field-actions">
            <StyleTokenPicker field={widthField} value={value.width} />
          </div>
        </div>
      </div>
      <div className="artis-ds-ui-html-field" data-style-composite={`${kind}-color`}>
        <span className="artis-html-field-label">{kind === 'border' ? '描边色' : '轮廓色'}</span>
        <div className="artis-ds-ui-html-field-control">
          <div className="artis-ds-ui-html-control-main">
            <StyleField
              field={colorField}
              value={value.color}
              onChange={(color, options) => {
                commit({ color: typeof color === 'string' ? color : '' }, 'color', options);
              }}
              onInteractionEnd={onInteractionEnd}
            />
          </div>
          <div className="artis-html-field-actions">
            <StyleTokenPicker field={colorField} value={value.color} />
          </div>
        </div>
      </div>
    </>
  );
}

function CollapsibleStyleSection ({
  children,
  section,
}: {
  children: ReactNode;
  section: HtmlStyleSectionSchema;
}) {
  const [open, setOpen] = useState(!section.defaultCollapsed);
  const [hasOpened, setHasOpened] = useState(!section.defaultCollapsed);

  return (
    <details
      className="artis-ds-ui-html-collapsible-section"
      data-artis-style-section={section.title}
      open={open}
      onToggle={event => {
        setOpen(event.currentTarget.open);
        if (event.currentTarget.open) {
          setHasOpened(true);
        }
      }}
    >
      <summary>{section.title}</summary>
      <div>{hasOpened ? children : null}</div>
    </details>
  );
}

const BOX_MODEL_FIELDS = {
  padding: [
    { control: 'length', key: 'paddingTop', label: '上', property: 'padding-top', min: 0 },
    { control: 'length', key: 'paddingRight', label: '右', property: 'padding-right', min: 0 },
    { control: 'length', key: 'paddingBottom', label: '下', property: 'padding-bottom', min: 0 },
    { control: 'length', key: 'paddingLeft', label: '左', property: 'padding-left', min: 0 },
  ],
  margin: [
    { control: 'length', key: 'marginTop', label: '上', property: 'margin-top' },
    { control: 'length', key: 'marginRight', label: '右', property: 'margin-right' },
    { control: 'length', key: 'marginBottom', label: '下', property: 'margin-bottom' },
    { control: 'length', key: 'marginLeft', label: '左', property: 'margin-left' },
  ],
} satisfies Record<'margin' | 'padding', HtmlStyleFieldSchema[]>;

function BoxModelField ({
  getStyleTokenOptions,
  kind,
  onInteractionEnd,
  onStyleChange,
  onStyleTokenChange,
  values,
}: {
  getStyleTokenOptions: HtmlElementQuickEditPanelProps['getStyleTokenOptions'];
  kind: 'margin' | 'padding';
  onInteractionEnd: () => void;
  onStyleChange: HtmlElementQuickEditPanelProps['onStyleChange'];
  onStyleBatchChange: HtmlElementQuickEditPanelProps['onStyleBatchChange'];
  onStyleTokenChange: HtmlElementQuickEditPanelProps['onStyleTokenChange'];
  values: HtmlQuickEditValues;
}) {
  const fields = BOX_MODEL_FIELDS[kind];
  const equal = fields.every(field => values[field.key] === values[fields[0].key]);
  const [unified, setUnified] = useState(equal);
  const uniformField: HtmlStyleFieldSchema = {
    control: 'length', key: kind, label: kind === 'padding' ? '内边距' : '外边距', property: kind,
    ...(kind === 'padding' ? { min: 0 } : {}),
  };
  const [activeField, setActiveField] = useState<HtmlStyleFieldSchema>(fields[0]);
  const tokenField = unified ? uniformField : activeField;
  const tokenOptions = getStyleTokenOptions?.(tokenField.property) ?? [];

  return (
    <div className="artis-ds-ui-html-field" data-style-box-model={kind}>
      <span className="artis-html-field-label">{kind === 'padding' ? '内边距' : '外边距'}</span>
      <div className="artis-html-spacing-controls">
        {unified ? <div className="artis-ds-ui-html-control-main">
          <StyleField
            field={uniformField}
            value={equal ? values[fields[0].key] : ''}
            placeholder={equal ? '未设置' : '混合'}
            onChange={(value, editOptions) => {
              onStyleChange(uniformField, value, editOptions);
            }}
            onInteractionEnd={onInteractionEnd}
          />
        </div> : <div className="artis-ds-ui-html-box-model" data-spacing-sides>
          {fields.map(field => (
            <label key={field.property} onFocus={() => {
              setActiveField(field);
            }}>
              <StyleField
                compact
                prefix={<Tooltip title={field.label}><span className="artis-html-input-icon"><QuickEditIcon name={field.property.endsWith('top') || field.property.endsWith('bottom') ? 'height' : 'width'} fallback={field.label} /></span></Tooltip>}
                field={field}
                value={values[field.key]}
                onChange={(value, editOptions) => {
                  onStyleChange(field, value, editOptions);
                }}
                onInteractionEnd={onInteractionEnd}
              />
            </label>
          ))}
        </div>}
        <div className="artis-html-field-actions">
          <Tooltip title={unified ? '分别修改四边' : '统一修改四边'}>
            <Button
              aria-label={`${kind === 'padding' ? '内边距' : '外边距'}编辑模式`}
              aria-pressed={!unified}
              icon={<QuickEditIcon name="corners" fallback={unified ? <AppstoreOutlined /> : <BorderOutlined />} />}
              type="text"
              onClick={() => {
                onInteractionEnd();
                setUnified(!unified);
              }}
            />
          </Tooltip>
          <StyleTokenPicker
            field={tokenField}
            value={unified ? equal ? values[fields[0].key] : '' : values[tokenField.key]}
            options={tokenOptions.map(option => ({
              ...option,
              token: `${tokenField.label} · ${option.token}`,
            }))}
            onChange={onStyleTokenChange}
          />
        </div>
      </div>
    </div>
  );
}

const RADIUS_FIELDS: HtmlStyleFieldSchema[] = [
  { key: 'borderTopLeftRadius', property: 'border-top-left-radius', label: '左上圆角', control: 'length', min: 0 },
  { key: 'borderTopRightRadius', property: 'border-top-right-radius', label: '右上圆角', control: 'length', min: 0 },
  { key: 'borderBottomRightRadius', property: 'border-bottom-right-radius', label: '右下圆角', control: 'length', min: 0 },
  { key: 'borderBottomLeftRadius', property: 'border-bottom-left-radius', label: '左下圆角', control: 'length', min: 0 },
];
const RADIUS_ICONS = [RadiusUpleftOutlined, RadiusUprightOutlined, RadiusBottomrightOutlined, RadiusBottomleftOutlined];
const RADIUS_ICON_NAMES = ['cornerTopLeft', 'cornerTopRight', 'cornerBottomRight', 'cornerBottomLeft'] as const;

function RadiusField ({values, onStyleChange, onStyleBatchReset, onInteractionEnd, isStyleModified, getStyleTokenOptions, onStyleTokenChange}: Pick<HtmlElementQuickEditPanelProps, 'values' | 'onStyleChange' | 'onStyleBatchReset' | 'onInteractionEnd' | 'isStyleModified' | 'getStyleTokenOptions' | 'onStyleTokenChange'>) {
  const fallback = expandHtmlBorderRadius(values.borderRadius);
  const corners = RADIUS_FIELDS.map(field => values[field.key] || fallback[field.property] || '');
  const equal = corners.every(value => value === corners[0]);
  const [separate, setSeparate] = useState(!equal);
  const field: HtmlStyleFieldSchema = { key: 'borderRadius', property: 'border-radius', label: '圆角', control: 'length', min: 0 };
  const [activeField, setActiveField] = useState(field);
  const modified = [field, ...RADIUS_FIELDS].filter(item => isStyleModified(item.property));

  return <div className="artis-ds-ui-html-field" data-style-property="border-radius">
    <span className="artis-html-field-label">圆角</span>
    <div className="artis-html-radius-controls">
      {separate ? <div className="artis-ds-ui-html-box-model">{RADIUS_FIELDS.map((corner, index) => {
        const Icon = RADIUS_ICONS[index];

 return <label key={corner.key} onFocus={() => {
          setActiveField(corner);
        }}><StyleField compact prefix={<Tooltip title={corner.label}><span className="artis-html-input-icon"><QuickEditIcon name={RADIUS_ICON_NAMES[index]} fallback={<Icon />} /></span></Tooltip>} field={corner} value={corners[index]} onChange={(value, editOptions) => {
            onStyleChange(corner, value, editOptions);
          }} onInteractionEnd={onInteractionEnd} /></label>;
      })}</div> : <StyleField prefix={<span className="artis-html-input-icon"><QuickEditIcon name="cornerTopLeft" fallback={<RadiusUpleftOutlined />} /></span>} field={field} value={equal ? corners[0] : ''} placeholder={equal ? '未设置' : '混合'} onChange={(value, editOptions) => {
        onStyleChange(field, value, editOptions);
      }} onInteractionEnd={onInteractionEnd} />}
      <div className="artis-html-field-actions">
        <Tooltip title={separate ? '统一修改圆角' : '分别修改四角'}><Button type="text" aria-label={separate ? '统一修改圆角' : '分别修改四角'} aria-pressed={separate} icon={<QuickEditIcon name="corners" fallback={<BorderOutlined />} />} onClick={() => {
          onInteractionEnd(); setSeparate(!separate);
        }} /></Tooltip>
        <Tooltip title="还原本次圆角调整"><Button disabled={!modified.length} type="text" aria-label="还原本次圆角调整" icon={<ReloadOutlined />} onClick={() => {
          onStyleBatchReset(modified);
        }} /></Tooltip>
        <StyleTokenPicker field={separate ? activeField : field} value={separate ? values[activeField.key] : equal ? corners[0] : ''} options={getStyleTokenOptions?.(separate ? activeField.property : field.property) ?? []} onChange={onStyleTokenChange} />
      </div>
    </div>
  </div>;
}

function fontWeightOptions (values: HtmlQuickEditValues, inspect?: HtmlElementQuickEditPanelProps['getStyleInspection']) {
  const fontFamily = values.fontFamily ?? '';
  const inspection = inspect?.('font-family', fontFamily);
  const weights = getFontStackWeights(inspection?.resolved ? inspection.computedValue ?? fontFamily : fontFamily);
  const choices = (weights ?? [100, 200, 300, 400, 500, 600, 700, 800, 900]).map(weight => ({
    value: String(weight), label: `${({ 100: '极细', 200: '特细', 300: '细体', 400: '常规', 500: '中等', 600: '半粗', 700: '粗体', 800: '特粗', 900: '黑体' } as Record<number, string>)[weight] ?? '字重'} ${weight}`,
  }));

  if (values.fontWeight && !choices.some(option => option.value === values.fontWeight)) {
    choices.unshift({ value: values.fontWeight, label: `当前 ${values.fontWeight}` });
  }

  return choices;
}

function StyleSections ({
  children,
  getStyleTokenOptions,
  isCompositeStyleModified,
  isStyleModified,
  onCompositeStyleChange,
  onCompositeStyleReset,
  onInteractionEnd,
  onStyleChange,
  onStyleReset,
  onStyleBatchChange,
  onStyleBatchReset,
  onStyleTokenChange,
  sections,
  values,
}: {
  children?: ReactNode;
  getStyleSource: HtmlElementQuickEditPanelProps['getStyleSource'];
  getStyleBinding: HtmlElementQuickEditPanelProps['getStyleBinding'];
  getStyleTokenOptions: HtmlElementQuickEditPanelProps['getStyleTokenOptions'];
  onStyleChange: HtmlElementQuickEditPanelProps['onStyleChange'];
  onStyleReset: HtmlElementQuickEditPanelProps['onStyleReset'];
  onStyleBatchChange: HtmlElementQuickEditPanelProps['onStyleBatchChange'];
  onStyleBatchReset: HtmlElementQuickEditPanelProps['onStyleBatchReset'];
  onStyleTokenChange: HtmlElementQuickEditPanelProps['onStyleTokenChange'];
  isCompositeStyleModified: HtmlElementQuickEditPanelProps['isCompositeStyleModified'];
  isStyleModified: HtmlElementQuickEditPanelProps['isStyleModified'];
  onInteractionEnd: HtmlElementQuickEditPanelProps['onInteractionEnd'];
  onCompositeStyleChange: HtmlElementQuickEditPanelProps['onCompositeStyleChange'];
  onCompositeStyleReset: HtmlElementQuickEditPanelProps['onCompositeStyleReset'];
  sections: HtmlStyleSectionSchema[];
  values: HtmlQuickEditValues;
}) {
  const context = useContext(HtmlStyleValueContext);
  const { getStyleInspection } = context;

  return sections.map(section => (
    <CollapsibleStyleSection key={section.title} section={section}>
      {children}
      {values.display !== 'inline'
        ? section.boxModels?.map(kind => (
          <BoxModelField
            key={kind}
            kind={kind}
            getStyleTokenOptions={getStyleTokenOptions}
            values={values}
            onInteractionEnd={onInteractionEnd}
            onStyleChange={onStyleChange}
            onStyleBatchChange={onStyleBatchChange}
            onStyleTokenChange={onStyleTokenChange}
          />
        ))
        : null}
      {section.composites?.map(kind => (
        <CompositeLineField
          key={kind}
          kind={kind}
          modified={isCompositeStyleModified(kind)}
          onStyleBatchChange={onStyleBatchChange}
          value={{
            color: values[`${kind}Color`],
            style: values[`${kind}Style`],
            width: values[`${kind}Width`],
          }}
          onChange={value => {
            onCompositeStyleChange(kind, value);
          }}
          onInteractionEnd={onInteractionEnd}
          onReset={() => {
            onCompositeStyleReset(kind);
          }}
        />
      ))}
      {section.fields
        .filter(field => !field.visibleWhen || field.visibleWhen(values))
        .map(field => {
          if (field.property === 'border-radius') {
            return <RadiusField key={field.key} values={values} onStyleChange={onStyleChange} onStyleBatchReset={onStyleBatchReset} onInteractionEnd={onInteractionEnd} isStyleModified={isStyleModified} getStyleTokenOptions={getStyleTokenOptions} onStyleTokenChange={onStyleTokenChange} />;
          }
          const tokenOptions = getStyleTokenOptions?.(field.property) ?? [];
          const control = (
            <StyleField
              field={field.property === 'font-weight' ? { ...field, options: fontWeightOptions(values, getStyleInspection) } : field}
              value={values[field.key]}
              onChange={(value, editOptions) => {
                onStyleChange(field, value, editOptions);
              }}
              onInteractionEnd={onInteractionEnd}
            />
          );

          return (
            <div className="artis-ds-ui-html-field" key={field.key} data-style-property={field.property}>
              <span className="artis-html-field-label artis-html-style-field-label">
                <span>{field.label}</span>
              </span>
              <div className="artis-ds-ui-html-field-control">
                <div className="artis-ds-ui-html-control-main">
                  {context.renderField ? context.renderField(field, control) : control}
                </div>
                <div className="artis-html-field-actions">
                  <StyleTokenPicker
                    field={field}
                    value={values[field.key]}
                    options={tokenOptions}
                    onChange={onStyleTokenChange}
                  />
                  <Tooltip title="还原本次调整">
                    <Button
                      disabled={!isStyleModified(field.property)}
                      aria-label={`还原${field.accessibleLabel ?? field.label}的本次调整`}
                      icon={<ReloadOutlined />}
                      size="small"
                      type="text"
                      onClick={() => {
                        onStyleReset(field);
                      }}
                    />
                  </Tooltip>
                </div>
              </div>
            </div>
          );
        })}
    </CollapsibleStyleSection>
  ));
}

/** Display commonly used content and style controls for selected HTML elements. */
export function HtmlElementQuickEditPanel (props: HtmlElementQuickEditPanelProps) {
  // The panel styles own the Ant Design prefix, independently of the host app.
  return <HtmlStyleValueContext.Provider value={props}><ConfigProvider prefixCls="ant" componentDisabled={props.disabled} componentSize="middle" theme={{ token: { controlHeight: 40, fontSize: 14, borderRadius: 12 } }}><HtmlElementQuickEditPanelContent {...props} /></ConfigProvider></HtmlStyleValueContext.Provider>;
}

function HtmlElementQuickEditPanelContent ({
  schema = DEFAULT_HTML_QUICK_EDIT_SCHEMA,
  showAuthoringControls = false,
  authoringContext = { breakpoint: 'base', state: 'default' },
  classDiff,
  getStyleSource,
  getStyleBinding,
  getStyleTokenOptions,
  imageUploading,
  isCompositeStyleModified,
  isStyleModified,
  kind,
  onAttributeChange,
  onAuthoringContextChange,
  onCompositeStyleChange,
  onCompositeStyleReset,
  onImageFileChange,
  onInteractionEnd,
  onStyleChange,
  onStyleReset,
  onStyleBatchChange,
  onStyleBatchReset,
  onStyleTokenChange,
  onTextChange,
  values,
}: HtmlElementQuickEditPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const classDiffGroups = classDiff ? groupClassDiff(classDiff, authoringContext) : [];

  return (
    <>
      {showAuthoringControls ? <div className="artis-ds-ui-html-authoring-bar">
        <strong>样式上下文</strong>
        <Segmented
          block
          options={[
            ['base', 'Base', '无断点前缀'],
            ['sm', 'sm', '≥640px'],
            ['md', 'md', '≥768px'],
            ['lg', 'lg', '≥1024px'],
            ['xl', 'xl', '≥1280px'],
            ['2xl', '2xl', '≥1536px'],
          ].map(([value, label, threshold]) => ({
            label: <Tooltip title={`${label} · ${threshold}`}><span>{label}</span></Tooltip>,
            value,
          }))}
          size="small"
          value={authoringContext.breakpoint}
          onChange={breakpoint => onAuthoringContextChange?.({
            ...authoringContext,
            breakpoint: breakpoint as typeof authoringContext.breakpoint,
          })}
        />
        <Segmented
          block
          options={[
            { label: '默认', value: 'default' },
            { label: 'Hover', value: 'hover' },
            { label: 'Focus', value: 'focus' },
            { label: 'Active', value: 'active' },
            { label: '禁用', value: 'disabled' },
          ]}
          size="small"
          value={authoringContext.state}
          onChange={state => onAuthoringContextChange?.({
            ...authoringContext,
            state: state as typeof authoringContext.state,
          })}
        />
      </div> : null}

      {kind === 'text' ? (
        <StyleSections
          getStyleBinding={getStyleBinding}
          getStyleSource={getStyleSource}
          getStyleTokenOptions={getStyleTokenOptions}
          isCompositeStyleModified={isCompositeStyleModified}
          isStyleModified={isStyleModified}
          onCompositeStyleChange={onCompositeStyleChange}
          onCompositeStyleReset={onCompositeStyleReset}
          onInteractionEnd={onInteractionEnd}
          onStyleReset={onStyleReset}
          onStyleTokenChange={onStyleTokenChange}
          sections={schema.textSections}
          onStyleBatchChange={onStyleBatchChange}
          onStyleBatchReset={onStyleBatchReset}
          values={values}
          onStyleChange={onStyleChange}
        >
          <div className="artis-ds-ui-html-field">
            <span className="artis-html-field-label">内容</span>
            <Input.TextArea
              aria-label="文字内容"
              autoSize={{ minRows: 1, maxRows: 4 }}
              value={values.text}
              onChange={event => {
                onTextChange(event.currentTarget.value);
              }}
              onBlur={onInteractionEnd}
            />
          </div>
        </StyleSections>
      ) : null}

      <StyleSections
        getStyleBinding={getStyleBinding}
        getStyleSource={getStyleSource}
        getStyleTokenOptions={getStyleTokenOptions}
        isCompositeStyleModified={isCompositeStyleModified}
        isStyleModified={isStyleModified}
        onCompositeStyleChange={onCompositeStyleChange}
        onCompositeStyleReset={onCompositeStyleReset}
        onInteractionEnd={onInteractionEnd}
        onStyleReset={onStyleReset}
        onStyleTokenChange={onStyleTokenChange}
        sections={schema.commonSections}
        onStyleBatchChange={onStyleBatchChange}
        onStyleBatchReset={onStyleBatchReset}
        values={values}
        onStyleChange={onStyleChange}
      />

      {kind === 'image' ? (
        <section className="artis-ds-ui-html-section" data-artis-style-section="图片">
          <h4>图片</h4>
          <div className="artis-ds-ui-html-image-preview">
            {values.imageSrc ? (
              <img alt={values.alt} src={values.imageSrc} />
            ) : null}
            <Button
              icon={<UploadOutlined />}
              loading={imageUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              替换图片
            </Button>
            <input
              ref={fileInputRef}
              accept="image/*"
              type="file"
              onChange={onImageFileChange}
            />
          </div>
          <div className="artis-ds-ui-html-field">
            <span className="artis-html-field-label">替代文本</span>
            <Input
              value={values.alt}
              onChange={event => {
                onAttributeChange('alt', event.currentTarget.value, 'alt');
              }
              }
              onBlur={onInteractionEnd}
            />
          </div>
          {IMAGE_STYLE_FIELDS.map(field => (
            <div className="artis-ds-ui-html-field" key={field.property}>
              <span className="artis-html-field-label">{field.label}</span>
              <div className="artis-ds-ui-html-field-control">
                <div className="artis-ds-ui-html-control-main">
                  <StyleField
                    field={field}
                    value={values[field.key]}
                    onChange={(value, editOptions) => {
                      onStyleChange(field, value, editOptions);
                    }}
                    onInteractionEnd={onInteractionEnd}
                  />
                </div>
                <div className="artis-html-field-actions">
                  <StyleTokenPicker
                    field={field}
                    value={values[field.key]}
                    options={getStyleTokenOptions?.(field.property) ?? []}
                    onChange={onStyleTokenChange}
                  />
                  <Tooltip title="还原本次调整">
                    <Button
                      disabled={!isStyleModified(field.property)}
                      aria-label={`还原${field.accessibleLabel ?? field.label}的本次调整`}
                      icon={<ReloadOutlined />}
                      size="small"
                      type="text"
                      onClick={() => {
                        onStyleReset(field);
                      }}
                    />
                  </Tooltip>
                </div>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <StyleSections
        getStyleBinding={getStyleBinding}
        getStyleSource={getStyleSource}
        getStyleTokenOptions={getStyleTokenOptions}
        isCompositeStyleModified={isCompositeStyleModified}
        isStyleModified={isStyleModified}
        onCompositeStyleChange={onCompositeStyleChange}
        onCompositeStyleReset={onCompositeStyleReset}
        onInteractionEnd={onInteractionEnd}
        onStyleReset={onStyleReset}
        onStyleTokenChange={onStyleTokenChange}
        sections={schema.extraSections}
        onStyleBatchChange={onStyleBatchChange}
        onStyleBatchReset={onStyleBatchReset}
        values={values}
        onStyleChange={onStyleChange}
      />
      {showAuthoringControls && classDiffGroups.length ? (
        <div className="artis-ds-ui-html-class-diff">
          <strong>Tailwind class 变更</strong>
          {classDiffGroups.map(group => (
            <div className={group.active ? 'is-active' : undefined} key={group.label}>
              <span>
                {group.label}
                {group.active ? <em>当前</em> : null}
              </span>
              {group.removed.map(token => <del key={`remove-${token}`}>− {token}</del>)}
              {group.added.map(token => <ins key={`add-${token}`}>+ {token}</ins>)}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
