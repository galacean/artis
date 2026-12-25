import { IMAGE_STYLE_FIELDS } from '@galacean/design-system-ui';
import type { HtmlElementQuickEditPanelProps, HtmlStyleFieldSchema } from '@galacean/design-system-ui';
import type {
  ElementEditorField,
  ElementEditorSchema,
  ElementEditorValues,
} from '@galacean/design-system/element-editor';
import { PPT_ELEMENT_SCHEMA } from '../element-editing/element-schema';
import { readPPTMultilineText } from '../element-editing/text/multiline-text';
import { createPPTPageSession, PPT_PAGE_SCHEMA } from '../page-editing/page-schema';
import { parsePPTImageFit, PPT_IMAGE_POSITION_OPTIONS } from './ppt-image-fit';

const SOURCE_SECTIONS = new Map(PPT_ELEMENT_SCHEMA.sections.map(({ title, fields }) => [title, fields]));

/** The built-in edit field definition can be used to create a custom panel. */
export const PPT_FIELDS = new Map(
  PPT_ELEMENT_SCHEMA.sections.flatMap(section => section.fields.map(field => [field.key, field] as const)),
);

function requiredField(key: string): ElementEditorField {
  const field = PPT_FIELDS.get(key);

  if (!field) {
    throw new Error(`PPT panel field missing: ${key}`);
  }

  return field;
}

/** Units supported by the font-size editor. */
export const PPT_FONT_SIZE_UNITS = [
  { label: 'px', value: '' },
  { label: 'pt', value: 'pt' },
];

/** The weight options provided by the text panel. */
export const PPT_FONT_WEIGHT_OPTIONS = [
  { label: '特细', value: '200' },
  { label: '细体', value: '300' },
  { label: '常规', value: '400' },
  { label: '中等', value: '500' },
  { label: '半粗', value: '600' },
  { label: '粗体', value: '700' },
  { label: '特粗', value: '800' },
  { label: '黑体', value: '900' },
];

const DASHARRAY_OPTIONS = [
  { label: '实线', value: 'none' },
  { label: '虚线', value: '8 4' },
  { label: '短虚线', value: '4 4' },
  { label: '点线', value: '2 4' },
  { label: '点划线', value: '8 4 2 4' },
] as const;

/** Read the value of a specified attribute from an SVG element. */
export function readSvgProperty(element: Element, property: string): string {
  const authored = (element as SVGElement).style?.getPropertyValue(property) || element.getAttribute(property);

  if (authored) {
    return authored;
  }
  const view = element.ownerDocument.defaultView;

  return view?.SVGGraphicsElement?.prototype.getBBox
    ? view.getComputedStyle(element).getPropertyValue(property)
    : '';
}

function buildStrokeDasharrayOptions(element: Element) {
  const normalized = readSvgProperty(element, 'stroke-dasharray')
    .replace(/px\b/g, '')
    .split(/[,\s]+/)
    .filter(Boolean)
    .join(' ');

  if (!normalized || DASHARRAY_OPTIONS.some(option => option.value === normalized)) {
    return [...DASHARRAY_OPTIONS];
  }

  return [...DASHARRAY_OPTIONS, { label: '自定义', value: normalized }];
}

function masterTextFields(element: Element): ElementEditorField[] {
  if (!element.matches('text,tspan') && !element.querySelector('text')) {
    return [];
  }
  const existingUnit = readSvgProperty(element, 'font-size')
    .trim()
    .match(/(?:pc|in|cm|mm|q|rem|em)$/i)?.[0]
    .toLowerCase();

  return [
    requiredField('text'),
    { ...requiredField('multilineText'), visibleWhen: (_values, target) => readPPTMultilineText(target) !== undefined },
    requiredField('fontFamily'),
    { ...requiredField('fontWeight'), options: PPT_FONT_WEIGHT_OPTIONS },
    {
      ...requiredField('fontSize'),
      units: existingUnit
        ? [...PPT_FONT_SIZE_UNITS, { label: existingUnit, value: existingUnit }]
        : PPT_FONT_SIZE_UNITS,
    },
    requiredField('textFill'),
    requiredField('textAnchor'),
    { ...requiredField('lineHeight'), presets: [] },
    { ...requiredField('letterSpacing'), presets: [] },
    requiredField('fontStyle'),
    requiredField('textDecoration'),
    requiredField('baselineShift'),
  ];
}

function isActiveStrokeValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();

  return Boolean(
    normalized &&
    normalized !== 'none' &&
    normalized !== 'transparent' &&
    !/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0(?:\.0+)?\s*\)$/.test(normalized),
  );
}

function hasActiveStroke(values: ElementEditorValues, element: Element): boolean {
  const ref = values.strokeReference;

  if (typeof ref === 'string' && ref.trim() && ref.trim() !== 'none') {
    return true;
  }
  const strokeValue =
    typeof values.stroke === 'string' ? values.stroke : 'stroke' in values ? '' : readSvgProperty(element, 'stroke');

  if (isActiveStrokeValue(strokeValue)) {
    return true;
  }

  return (
    element.localName === 'g' &&
    Array.from(element.querySelectorAll('*')).some(
      child => !child.closest('defs,clipPath,mask,pattern,symbol') && isActiveStrokeValue(readSvgProperty(child, 'stroke')),
    )
  );
}

function appearanceFields(element: Element): ElementEditorField[] {
  const text = element.matches('text,tspan');
  const fitField = requiredField('preserveAspectRatio');
  const fitMeta = IMAGE_STYLE_FIELDS.find(item => item.key === 'objectFit');
  const imageFit: ElementEditorField[] =
    element.localName === 'image'
      ? [
          {
            ...fitField,
            key: 'imageFitMode',
            label: fitMeta?.label ?? '填充方式',
            options: fitMeta?.options?.filter(option => ['fill', 'contain', 'cover'].includes(option.value)),
          },
          {
            ...fitField,
            key: 'imageFitPosition',
            label: '裁切焦点',
            options: [...PPT_IMAGE_POSITION_OPTIONS],
            visibleWhen: (values, target) =>
              Boolean(fitField.visibleWhen?.(values, target)) &&
              parsePPTImageFit(target.getAttribute('preserveAspectRatio'))?.mode !== 'fill',
          },
        ]
      : [fitField];
  const imageShape: ElementEditorField[] =
    element.localName === 'image'
      ? [
          { ...requiredField('clipPath'), label: '图片形状' },
          requiredField('clipShapeType'),
          {
            ...requiredField('clipRx'),
            key: 'clipRadius',
            label: '圆角',
            unit: 'px',
            binding: { kind: 'handler' as const, name: 'ppt.clip-resource', property: 'clip.radius' },
          },
        ]
      : [];
  const paint = (key: 'fill' | 'stroke'): ElementEditorField[] => {
    const title = key === 'fill' ? '填充' : '描边';
    const reference = requiredField(`${key}Reference`);
    const solid = requiredField(key);
    const opacity = requiredField(`${key}-opacity`);
    const resourceFields = (SOURCE_SECTIONS.get(`${title}资源`) ?? []).filter(({ key: k }) =>
      /GradientType$|Stop\d+(Color|Opacity)$|Pattern(Preset|Foreground|Background|TextMode)$/.test(k),
    );
    const fields: ElementEditorField[] = [
      {
        ...reference,
        label: `${title}样式`,
        visibleWhen: (values, target) => {
          if (reference.visibleWhen && !reference.visibleWhen(values, target)) {
            return false;
          }
          if (key === 'stroke') {
            return hasActiveStroke(values, target);
          }
          const ref = values.fillReference;

          return !text || (typeof ref === 'string' && Boolean(ref.trim()) && ref.trim() !== 'none');
        },
      },
    ];

    if (!text || key === 'stroke') {
      fields.push(solid, {
        ...opacity,
        label: `${title}可见度`,
        visibleWhen: (values, target) =>
          Boolean(opacity.visibleWhen?.(values, target)) && !solid.visibleWhen?.(values, target),
      });
    }

    return [...fields, ...resourceFields];
  };
  const strokeDetail = (key: string): ElementEditorField => {
    const field = requiredField(key);

    return {
      ...field,
      visibleWhen: (values, target) => (field.visibleWhen?.(values, target) ?? true) && hasActiveStroke(values, target),
    };
  };

  return [
    ...imageFit,
    ...(element.matches('text > tspan[x][dy]') ? [requiredField('textDy')] : []),
    ...imageShape,
    ...paint('fill'),
    ...paint('stroke'),
    strokeDetail('strokeWidth'),
    { ...strokeDetail('stroke-dasharray'), control: 'select', options: buildStrokeDasharrayOptions(element) },
    requiredField('markerStart'),
    requiredField('startMarkerShape'),
    requiredField('markerEnd'),
    requiredField('endMarkerShape'),
    ...(element.localName === 'rect' ? [{ ...requiredField('rx'), label: '圆角', unit: 'px' }, requiredField('ry')] : []),
    requiredField('opacity'),
    requiredField('filter'),
    ...(SOURCE_SECTIONS.get('效果资源') ?? []),
  ];
}

/** Configure fields for editing SVG elements. */
export function createPPTElementMasterSchema(element: Element): ElementEditorSchema {
  const textFields = masterTextFields(element);
  const geometrySection = {
    title: '几何',
    fields: [
      { ...requiredField('x'), label: '位置' },
      { ...requiredField('y'), label: '位置 Y', visibleWhen: () => false },
      ...(element.matches('text,tspan')
        ? []
        : [
            { ...requiredField('width'), label: '尺寸' },
            { ...requiredField('height'), label: '尺寸 高度', visibleWhen: () => false },
          ]),
      ...(SOURCE_SECTIONS.get('变换与层级') ?? []).map(field =>
        field.key === 'groupRotation' ? { ...field, unit: '°' } : field,
      ),
    ],
  };
  const appearanceSection = { title: '外观', fields: appearanceFields(element) };

  return {
    ...PPT_ELEMENT_SCHEMA,
    id: `ppt-master:${element.localName}`,
    sections: [
      ...(textFields.length
        ? [{ title: '文本', fields: textFields }, geometrySection, appearanceSection]
        : [appearanceSection, geometrySection]),
      { title: '交互', fields: [requiredField('link')] },
    ],
  };
}

const HIDDEN_SIMPLIFIED_KEYS = new Set(['ry', 'effectKind', 'clipShapeType', 'fillGradientType', 'strokeGradientType']);

type PresetRule = {
  presets: Record<string, string>;
  activeLabel: (state: Record<string, unknown>, key: string) => string;
  hideSingle?: boolean;
};

const PAINT_PRESETS = {
  none: '纯色',
  '__create-linear': '线性渐变',
  '__create-radial': '径向渐变',
  '__create-pattern': '图案',
};

const PRESET_RULES: Record<string, PresetRule> = {
  filter: {
    presets: { none: '无', '__create-shadow': '阴影' },
    activeLabel: state => (state.effectKind === 'shadow' ? '阴影' : state.effectKind === 'glow' ? '发光' : '自定义'),
  },
  markerStart: {
    presets: { none: '无', '__create-triangle': '有' },
    activeLabel: (state, key) => (state[key] && state[key] !== 'none' ? '有' : ''),
    hideSingle: true,
  },
  markerEnd: {
    presets: { none: '无', '__create-triangle': '有' },
    activeLabel: (state, key) => (state[key] && state[key] !== 'none' ? '有' : ''),
    hideSingle: true,
  },
  fillReference: {
    presets: PAINT_PRESETS,
    activeLabel: state =>
      state.fillGradientType === 'linearGradient'
        ? '线性渐变'
        : state.fillGradientType === 'radialGradient'
          ? '径向渐变'
          : state.fillPatternPreset
            ? '图案'
            : '自定义',
  },
  strokeReference: {
    presets: PAINT_PRESETS,
    activeLabel: state =>
      state.strokeGradientType === 'linearGradient'
        ? '线性渐变'
        : state.strokeGradientType === 'radialGradient'
          ? '径向渐变'
          : '自定义',
  },
  clipPath: {
    presets: { none: '原图', '__create-rect': '矩形', '__create-ellipse': '椭圆' },
    activeLabel: state => (state.clipShapeType === 'rect' ? '矩形' : state.clipShapeType === 'ellipse' ? '椭圆' : '自定义'),
    hideSingle: true,
  },
};

function simplifyPPTPanelSchema(
  schema: HtmlElementQuickEditPanelProps['schema'],
  values: HtmlElementQuickEditPanelProps['values'],
) {
  if (!schema) {
    return schema;
  }
  const state: Record<string, unknown> = values;
  const visibleFields = (field: HtmlStyleFieldSchema): HtmlStyleFieldSchema[] => {
    const key = String(field.key);

    if (HIDDEN_SIMPLIFIED_KEYS.has(key)) {
      return [];
    }
    const stop = /^(fill|stroke)Stop(\d+)(Color|Opacity)$/.exec(key);

    if (stop) {
      const index = Number(stop[2]);
      const pos = !index
        ? '起始色'
        : !(`${stop[1]}Stop${index + 1}Color` in state)
          ? '结束色'
          : `${stop[1]}Stop3Color` in state
            ? `中间色 ${index}`
            : '中间色';
      const label = `${stop[1] === 'fill' ? '填充' : '描边'}${pos}${stop[3] === 'Opacity' ? '不透明度' : ''}`;

      return [{ ...field, label, accessibleLabel: label }];
    }
    const rule = PRESET_RULES[key];

    if (!rule) {
      return [field];
    }
    const active = rule.activeLabel(state, key);
    const options = Object.entries(rule.presets)
      .filter(([value, label]) => label !== active && field.options?.some(item => item.value === value))
      .map(([value, label]) => ({ value, label }));
    const selected = state[key];

    if (typeof selected === 'string' && selected && selected !== 'none') {
      options.push({ value: selected, label: active });
    }

    return rule.hideSingle && options.length <= 1 ? [] : [{ ...field, options }];
  };

  return {
    ...schema,
    commonSections: schema.commonSections.map(section => ({
      ...section,
      fields: section.fields.flatMap(visibleFields),
    })),
  };
}

/** @hidden */
export function simplifyPPTPanelProps(props: HtmlElementQuickEditPanelProps): HtmlElementQuickEditPanelProps {
  const schema = simplifyPPTPanelSchema(props.schema, props.values);
  const ry = props.schema?.commonSections.flatMap(section => section.fields).find(field => field.property === 'ry');

  if (!ry) {
    return { ...props, schema };
  }

  return {
    ...props,
    schema,
    isStyleModified: property => props.isStyleModified(property) || (property === 'rx' && props.isStyleModified('ry')),
    onStyleChange: (field, value, options) => {
      if (field.property === 'rx') {
        props.onStyleBatchChange([
          { field, value },
          { field: ry, value },
        ]);
      } else {
        props.onStyleChange(field, value, options);
      }
    },
    onStyleReset: field => {
      if (field.property === 'rx') {
        props.onStyleBatchReset([field, ry]);
      } else {
        props.onStyleReset(field);
      }
    },
  };
}

const SIMPLE_PAGE_BACKGROUND_KINDS = new Set(['none', 'solid']);

/** Use the fields configuration for editing the entire page. */
export function createPPTPageMasterSchema(element?: Element): ElementEditorSchema {
  let currentKind: string | undefined;

  if (element?.localName === 'svg') {
    try {
      const value = createPPTPageSession(element).read().pageBackgroundKind;

      if (typeof value === 'string') {
        currentKind = value;
      }
    } catch {
      currentKind = undefined;
    }
  }

  const sections = PPT_PAGE_SCHEMA.sections.map(pageSection => ({
    ...pageSection,
    fields: pageSection.fields.map(field =>
      field.key === 'pageBackgroundKind' && field.options
        ? {
            ...field,
            options: field.options.filter(
              option => SIMPLE_PAGE_BACKGROUND_KINDS.has(option.value) || option.value === currentKind,
            ),
          }
        : field,
    ),
  }));

  return {
    ...PPT_PAGE_SCHEMA,
    sections: [
      ...sections.filter(section => section.title === '页面背景'),
      ...sections.filter(section => section.title !== '页面背景'),
    ],
  };
}
