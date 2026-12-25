import type { HtmlQuickEditValues, HtmlStyleFieldSchema } from '@galacean/design-system-ui';
import type { ElementEditorField, ElementEditorValue } from '@galacean/design-system/element-editor';
import { getPPTResourceOptions } from '../element-editing/resources/resource-options';
import { readUrlReference } from '../element-editing/resources/resource-definitions';

export type PPTInspectorPresentation = {
  pageSizeLimits?: { min: number; max: number };
  getPatternLabel?: (value: string) => string | undefined;
};

export const ALIGNMENT = {
  start: 'left',
  middle: 'center',
  end: 'right',
} as const;

export const SVG_ALIGNMENT = {
  left: 'start',
  center: 'middle',
  right: 'end',
} as const;

export const MULTILINE_TEXT_HINT: ElementEditorField = {
  key: 'textHint',
  label: '内容',
  control: 'text',
  binding: { kind: 'text' },
};

export function usesPixelLength(field: ElementEditorField) {
  return ['width', 'height'].includes(field.key);
}

export function canResetGeometryField(element: Element, field: ElementEditorField) {
  if (field.binding.kind !== 'handler' || field.binding.name !== 'ppt.geometry') {
    return true;
  }

  // The circle's width and height share the same radius, and they can only be restored together.
  return !(element.localName === 'circle' && ['width', 'height'].includes(field.binding.property ?? ''));
}

function resourceOptions(definitions: readonly SVGElement[]) {
  const names: Record<string, string> = {
    linearGradient: '线性渐变',
    radialGradient: '径向渐变',
    pattern: '图案',
    marker: '箭头',
    filter: '效果',
    clipPath: '裁剪形状',
    symbol: '符号',
    g: '组合',
    use: '引用对象',
    text: '文字',
    image: '图片',
  };
  const counts = new Map<string, number>();

  return definitions.map(definition => {
    const kind = names[definition.localName] ?? '图形';
    const index = (counts.get(kind) ?? 0) + 1;

    counts.set(kind, index);
    const title = Array.from(definition.children)
      .find(child => child.localName === 'title')
      ?.textContent?.trim();

    return { label: title === undefined || title === '' ? `${kind} ${index}` : title, value: definition.id };
  });
}

export function owningSVG(element: Element): SVGSVGElement | null {
  let root = (element as SVGElement).ownerSVGElement;

  while (root?.ownerSVGElement) {
    root = root.ownerSVGElement;
  }

  return root;
}

export function colorResourcePlaceholder(element: Element, value: ElementEditorValue | undefined): string | undefined {
  if (typeof value !== 'string' || !/^url\s*\(/i.test(value.trim())) {
    return undefined;
  }
  const id = readUrlReference(value);
  const root = owningSVG(element);
  const matches =
    id !== undefined && root !== null
      ? [root, ...Array.from(root.querySelectorAll('[id]'))].filter(candidate => candidate.id === id)
      : [];
  const definition = matches.length === 1 ? matches[0] : undefined;

  if (!definition || (root?.isConnected === true && root.ownerDocument.getElementById(id!) !== definition)) {
    return '资源不可用';
  }
  if (definition?.localName === 'linearGradient' || definition?.localName === 'radialGradient') {
    return '渐变填充';
  }
  if (definition?.localName === 'pattern') {
    return definition.hasAttribute('data-pptx-text-image-fill') ? '图片填充' : '图案填充';
  }

  return '资源填充';
}

function localReferenceOptions(
  element: Element,
  selector:
    | 'marker[id]'
    | 'filter[id]'
    | 'clipPath[id]'
    | 'linearGradient[id],radialGradient[id],pattern[id]'
    | 'linearGradient[id],radialGradient[id]',
  selectedValue?: ElementEditorValue,
  binding?: Extract<ElementEditorField['binding'], { kind: 'handler' }>,
) {
  const selected = typeof selectedValue === 'string' && selectedValue !== 'none' ? selectedValue : undefined;
  const resourceKinds = {
    'marker[id]': 'marker',
    'filter[id]': 'filter',
    'clipPath[id]': 'clipPath',
    'linearGradient[id],radialGradient[id],pattern[id]': 'paint',
    'linearGradient[id],radialGradient[id]': 'gradient',
  } as const;
  const { definitions, canSelect } = getPPTResourceOptions(element, resourceKinds[selector], {
    selectedId: selected,
    binding,
  });
  const items = resourceOptions(definitions);

  if (selected !== undefined && !items.some(item => item.value === selected)) {
    items.push({ label: '资源不可用', value: selected });
  }
  const create =
    selector === 'linearGradient[id],radialGradient[id],pattern[id]'
      ? [
          { label: '新建线性渐变', value: '__create-linear' },
          { label: '新建径向渐变', value: '__create-radial' },
          { label: '新建图案', value: '__create-pattern' },
        ]
      : selector === 'linearGradient[id],radialGradient[id]'
        ? [
            { label: '新建线性渐变', value: '__create-linear' },
            { label: '新建径向渐变', value: '__create-radial' },
          ]
        : selector === 'filter[id]'
          ? [
              { label: '新建外阴影', value: '__create-shadow' },
              { label: '新建发光', value: '__create-glow' },
            ]
          : selector === 'clipPath[id]'
            ? [
                { label: '新建矩形裁剪', value: '__create-rect' },
                { label: '新建椭圆裁剪', value: '__create-ellipse' },
                { label: '新建路径裁剪', value: '__create-path' },
              ]
            : selector === 'marker[id]'
              ? [{ label: '新建三角箭头', value: '__create-triangle' }]
              : [];

  return [{ label: '无', value: 'none' }, ...create.filter(item => canSelect(item.value)), ...items];
}

function useReferenceOptions(element: Element, selectedValue?: ElementEditorValue) {
  const { definitions } = getPPTResourceOptions(element, 'use', {
    selectedId: typeof selectedValue === 'string' ? selectedValue : undefined,
  });
  const items = resourceOptions(definitions);

  if (
    typeof selectedValue === 'string' &&
    selectedValue !== 'none' &&
    !items.some(item => item.value === selectedValue)
  ) {
    items.push({ label: '资源不可用', value: selectedValue });
  }

  return [{ label: '无', value: 'none' }, ...items];
}

export function displayShapeNumber(value: ElementEditorValue): ElementEditorValue {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return value;
  }
  if ((value !== 0 && Math.abs(value) < 0.001) || Math.abs(value) >= 1e21) {
    return value.toLocaleString('en-US', {
      useGrouping: false,
      maximumSignificantDigits: 21,
    });
  }

  return Number(value.toFixed(3));
}

export function validateFontSizeInput(value: string | number | null) {
  const text = String(value ?? '').trim();

  if (!text) {
    return undefined;
  }
  const match = /^([+]?(?:\d+(?:\.\d*)?|\.\d+))(?:px|pt|pc|pica|in|cm|mm|q|em|rem)?$/i.exec(text);
  const number = match ? Number(match[1]) : NaN;

  return Number.isFinite(number) && number > 0 ? undefined : '字号必须是支持单位的正数';
}

const STOP_FIELD_ACTIONS: Record<string, string> = {
  Offset: '位置',
  Color: '颜色',
  Opacity: '不透明度',
  Delete: '删除',
};
const MARKER_FIELD_ACTIONS: Record<string, string> = {
  Shape: '形状',
  Orientation: '方向',
  Units: '尺寸单位',
  Width: '长度',
  Height: '宽度',
};

function accessiblePPTFieldLabel(key: string): string | undefined {
  if (key === 'effectOpacity') {
    return '效果不透明度';
  }
  if (key === 'fill-opacity') {
    return '填充不透明度';
  }
  if (key === 'stroke-opacity') {
    return '描边不透明度';
  }
  if (key === 'fillPatternTextMode') {
    return '文字图片填充';
  }
  const stopField = /^(fill|stroke)Stop(\d+)(Offset|Color|Opacity|Delete)$/.exec(key);
  const markerField = /^(start|end)Marker(Shape|Orientation|Units|Width|Height)$/.exec(key);

  if (stopField) {
    const target = `${stopField[1] === 'fill' ? '填充' : '描边'}节点 ${Number(stopField[2]) + 1}`;

    return stopField[3] === 'Delete' ? `删除${target}` : `${target} ${STOP_FIELD_ACTIONS[stopField[3]]}`;
  }
  if (markerField) {
    return `${markerField[1] === 'start' ? '起点' : '终点'}箭头${MARKER_FIELD_ACTIONS[markerField[2]]}`;
  }

  return undefined;
}

export function controlField(
  field: ElementEditorField,
  element: Element,
  selectedValue?: ElementEditorValue,
  presentation: PPTInspectorPresentation = {},
): HtmlStyleFieldSchema {
  const accessibleLabel = accessiblePPTFieldLabel(field.key);
  const binding = field.binding.kind === 'handler' ? field.binding : undefined;
  const property =
    field.key === 'imageFitMode'
      ? 'object-fit'
      : field.key === 'imageFitPosition'
        ? 'object-position'
        : field.binding.kind === 'handler' && field.binding.name === 'ppt.raw-attribute'
          ? `raw:${field.binding.property ?? field.key}`
          : field.key === 'multilineText' || field.key === 'textHint'
            ? 'text'
            : field.key === 'fillReference'
              ? 'fill-reference'
              : field.key === 'strokeReference'
                ? 'stroke-reference'
                : field.key === 'useReference'
                  ? 'use-reference'
                  : field.key === 'textFill'
                    ? 'color'
                    : field.key === 'fontFamily'
                      ? 'font-family'
                      : field.key === 'fontSize'
                        ? 'font-size'
                        : field.key === 'textAnchor'
                          ? 'text-align'
                          : field.key === 'fontWeight'
                            ? 'font-weight'
                            : field.key === 'letterSpacing'
                              ? 'letter-spacing'
                              : field.key === 'lineHeight'
                                ? 'line-height'
                                : field.binding.kind === 'handler'
                                  ? (field.binding.property ?? field.key)
                                  : field.binding.kind === 'attribute'
                                    ? field.binding.name
                                    : field.key;

  return {
    key: field.key as keyof HtmlQuickEditValues,
    label: field.label,
    ...(accessibleLabel !== undefined ? { accessibleLabel } : {}),
    min: ['pageWidth', 'pageHeight'].includes(field.key) ? (presentation.pageSizeLimits?.min ?? field.min) : field.min,
    max: ['pageWidth', 'pageHeight'].includes(field.key) ? (presentation.pageSizeLimits?.max ?? field.max) : field.max,
    unit: field.unit,
    property,
    control: usesPixelLength(field) ? 'length' : field.control === 'custom' ? 'text' : field.control,
    ...(field.units
      ? {
          presets: field.presets,
          units: field.units,
          defaultUnit: field.defaultUnit,
        }
      : {}),
    step: field.control === 'number' ? (field.step ?? 1) : field.step,
    options:
      field.key === 'pageBackgroundKind' && selectedValue === 'unavailable'
        ? [...(field.options ?? []), { label: '资源不可用', value: 'unavailable' }]
        : field.key === 'fillPatternPreset'
          ? field.options?.map(option => ({
              ...option,
              label: presentation.getPatternLabel?.(option.value) ?? option.label,
            }))
          : field.key === 'markerStart' || field.key === 'markerEnd'
            ? localReferenceOptions(element, 'marker[id]', selectedValue, binding)
            : field.key === 'filter'
              ? localReferenceOptions(element, 'filter[id]', selectedValue, binding)
              : field.key === 'clipPath'
                ? localReferenceOptions(element, 'clipPath[id]', selectedValue, binding)
                : field.key === 'fillReference'
                  ? localReferenceOptions(
                      element,
                      'linearGradient[id],radialGradient[id],pattern[id]',
                      selectedValue,
                      binding,
                    )
                  : field.key === 'strokeReference'
                    ? localReferenceOptions(element, 'linearGradient[id],radialGradient[id]', selectedValue, binding)
                    : field.key === 'useReference'
                      ? useReferenceOptions(element, selectedValue)
                      : field.key === 'textAnchor'
                        ? field.options?.map(option => ({
                            ...option,
                            value: ALIGNMENT[option.value as keyof typeof ALIGNMENT] ?? option.value,
                          }))
                        : field.options,
  };
}
