import type { ElementEditorField, ElementEditorSchema } from '@galacean/design-system/element-editor';
import { readOnlyReason, rootSVG } from './svg-elements';
import { IMAGE_ASPECT_RATIOS, validateElementAttribute } from './svg-attributes';
import { readText, validateTextChange } from './text/text-elements';
import { PATTERN_PRESETS, paintKind, paintStops, stopColor } from './resources/paint/paint-resources';
import type { PaintKind, PaintProperty } from './resources/paint/paint-resources';
import { resolvePaintColor } from './resources/paint/pattern-preview';
import { effectFieldReason, filterContractReason, readFilterEffect } from './resources/filters';
import { clipPathContractReason, clipShapeType } from './resources/clipping/clips';
import { markerContractReason } from './resources/markers';
import { imageCropWrapper } from './image/image-crop';
import { localDefinition, readUrlReference, referenceValue } from './resources/resource-definitions';

const text = (_values: unknown, element: Element) => Boolean(readText(element).textStyles);
const geometry = (property: string, label: string): ElementEditorField => ({
  key: property,
  label,
  control: 'number',
  ...(property === 'width' || property === 'height' ? { min: 0.001 } : {}),
  ...(property === 'width' || property === 'height'
    ? {
        presets: [],
        units: [{ label: 'px', value: 'px' }],
        defaultUnit: 'px',
      }
    : {}),
  binding: { kind: 'handler', name: 'ppt.geometry', property },
});
const textStyle = (
  key: string,
  property: string,
  label: string,
  control: ElementEditorField['control'],
): ElementEditorField => ({
  key,
  label,
  control,
  binding: { kind: 'handler', name: 'ppt.text-style', property },
  visibleWhen: text,
  ...(control === 'length' && key === 'letterSpacing'
    ? {
        presets: [option('normal', '默认')],
        units: [
          { label: 'px', value: 'px' },
          { label: 'pt', value: 'pt' },
          { label: 'em', value: 'em' },
        ],
        defaultUnit: 'px',
      }
    : {}),
});

export const NATIVE_SHAPE_FIELDS = {
  r: ['circle'],
  rx: ['rect', 'ellipse'],
  ry: ['rect', 'ellipse'],
  cx: ['circle', 'ellipse'],
  cy: ['circle', 'ellipse'],
  x1: ['line'],
  y1: ['line'],
  x2: ['line'],
  y2: ['line'],
  d: ['path'],
  points: ['polyline', 'polygon'],
} as const satisfies Record<string, readonly string[]>;

export function isNativeShapeField(tag: string, property: string): boolean {
  const tags: readonly string[] | undefined = NATIVE_SHAPE_FIELDS[property as keyof typeof NATIVE_SHAPE_FIELDS];

  return tags?.includes(tag) ?? false;
}

const shapeField = (property: keyof typeof NATIVE_SHAPE_FIELDS, label: string, min?: number): ElementEditorField => ({
  key: property,
  label,
  control: property === 'd' || property === 'points' ? 'textarea' : 'number',
  min,
  binding: { kind: 'handler', name: 'ppt.shape-attribute', property },
  visibleWhen: (_values, element) => isNativeShapeField(element.localName, property),
});

const option = (value: string, label: string) => ({ value, label });

type GroupPaintProperty = 'fill' | 'fill-opacity' | 'stroke' | 'stroke-width' | 'stroke-opacity' | 'stroke-linecap' | 'stroke-linejoin' | 'stroke-dasharray';

function stylesheetMaySetOwnPaint(element: Element, property: GroupPaintProperty): boolean {
  const matches = (rules: CSSRuleList): boolean => Array.from(rules).some(rule => {
    const candidate = rule as CSSRule & { selectorText?: string; style?: CSSStyleDeclaration; cssRules?: CSSRuleList; styleSheet?: CSSStyleSheet };

    if (candidate.selectorText && candidate.style &&
        (candidate.style.getPropertyValue(property) || candidate.style.getPropertyValue('all'))) {
      try {
        if (element.matches(candidate.selectorText)) {return true;}
      } catch {
        return true;
      }
    }
    if (candidate.cssRules && matches(candidate.cssRules)) {return true;}
    if (candidate.styleSheet) {
      try {
        return matches(candidate.styleSheet.cssRules);
      } catch {
        return true;
      }
    }

    return false;
  });

  for (const sheet of Array.from(element.ownerDocument.styleSheets)) {
    if (sheet.disabled) {continue;}
    try {
      if (matches(sheet.cssRules)) {return true;}
    } catch {
      return true;
    }
  }

  return false;
}

function blocksInheritedPaint(element: Element, property: GroupPaintProperty): boolean {
  if (stylesheetMaySetOwnPaint(element, property)) {return false;}
  const value = ((element as SVGElement).style?.getPropertyValue(property) || element.getAttribute(property) || '')
    .trim().toLowerCase();

  return Boolean(value && !['inherit', 'unset', 'revert', 'revert-layer'].includes(value));
}

function useHasInheritedPaint(element: Element, property: GroupPaintProperty, seen = new Set<Element>()): boolean {
  const reference = element.getAttribute('href') || element.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
  const root = rootSVG(element);

  if (!reference) {return false;}
  if (!root || !reference.startsWith('#')) {return true;}
  const matches = [root, ...Array.from(root.querySelectorAll('[id]'))].filter(candidate => candidate.id === reference.slice(1));

  if (!matches.length) {return false;}
  if (matches.length !== 1) {return true;}
  if (seen.has(matches[0])) {return false;}
  if (root.isConnected && root.ownerDocument.getElementById(reference.slice(1)) !== matches[0]) {return true;}
  const next = new Set(seen).add(matches[0]);
  const visit = (node: Element): boolean => {
    if (['defs', 'clipPath', 'mask', 'pattern', 'style', 'metadata', 'title', 'desc'].includes(node.localName)) {return false;}
    if (node.localName === 'image' || blocksInheritedPaint(node, property)) {return false;}
    if (node.localName === 'use') {return useHasInheritedPaint(node, property, next);}
    if (['text', 'tspan'].includes(node.localName)) {
      const ownText = Array.from(node.childNodes).some(child => child.nodeType === 3 && Boolean(child.textContent?.trim()));

      return ownText || Array.from(node.children).some(visit);
    }
    if (['rect', 'circle', 'ellipse', 'path', 'polygon', 'polyline'].includes(node.localName)) {return true;}
    if (node.localName === 'line') {return property.startsWith('stroke');}
    if (['g', 'svg', 'symbol', 'a'].includes(node.localName)) {return Array.from(node.children).some(visit);}

    return true;
  };

  return visit(matches[0]);
}

function groupHasPaintTarget(element: Element, property: GroupPaintProperty): boolean {
  const selector = `rect,circle,ellipse,path,polygon,polyline,text,tspan,use${property.startsWith('stroke') ? ',line' : ''}`;

  return Array.from(element.querySelectorAll(selector)).some(target => {
    if (target.closest('defs,clipPath,mask,pattern,symbol')) {return false;}
    for (let current: Element | null = target; current && current !== element; current = current.parentElement) {
      if (blocksInheritedPaint(current, property)) {return false;}
    }
    if (target.localName === 'use') {return useHasInheritedPaint(target, property);}
    if (['text', 'tspan'].includes(target.localName)) {return Array.from(target.childNodes).some(child => child.nodeType === 3 && Boolean(child.textContent?.trim()));}

    return true;
  });
}
const paints = (_values: unknown, element: Element) =>
  element.localName === 'g'
    ? groupHasPaintTarget(element, 'fill')
    : ['rect', 'circle', 'ellipse', 'path', 'polygon', 'polyline', 'text', 'tspan'].includes(element.localName);
const strokes = (values: unknown, element: Element) =>
  element.localName === 'g' ? groupHasPaintTarget(element, 'stroke') : paints(values, element) || element.localName === 'line';
const paintPropertyTargets = (property: GroupPaintProperty) => (values: unknown, element: Element) =>
  element.localName === 'g'
    ? groupHasPaintTarget(element, property)
    : property.startsWith('stroke') ? strokes(values, element) : paints(values, element);
const paintReference = (element: Element, property: 'fill' | 'stroke') => {
  const computed = element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue(property);

  return Boolean(readUrlReference(referenceValue(element, property) || computed || ''));
};
const hasPaintKind = (element: Element, property: PaintProperty, kind: PaintKind) =>
  paintKind(element, property) === kind;
const hasPresetPattern = (element: Element) => {
  const pattern = localDefinition(element, 'fill', ['pattern']);

  return Boolean(pattern && !pattern.hasAttribute('data-pptx-text-image-fill'));
};
const hasTextImagePattern = (element: Element) => {
  const pattern = localDefinition(element, 'fill', ['pattern']);

  return Boolean(pattern && pattern.hasAttribute('data-pptx-text-image-fill'));
};
const hasPaintStop = (element: Element, property: PaintProperty, index: number) =>
  Boolean(paintStops(element, property)[index]);
const hasEffect = (element: Element) => {
  const filter = localDefinition(element, 'filter', ['filter']);

  return Boolean(filter && !filterContractReason(filter) && readFilterEffect(filter));
};
const hasClip = (element: Element) => {
  const clip = localDefinition(element, 'clip-path', ['clipPath']);

  return Boolean(clip && !clipPathContractReason(clip, element));
};
const hasClipShape = (element: Element, shapeType: string) => {
  const clip = localDefinition(element, 'clip-path', ['clipPath']);

  return Boolean(clip && !clipPathContractReason(clip, element) && clipShapeType(clip) === shapeType);
};
const hasMarker = (element: Element, side: 'start' | 'end') => {
  const marker = localDefinition(element, side === 'start' ? 'marker-start' : 'marker-end', ['marker']);

  return Boolean(marker && !markerContractReason(marker, element));
};
const transformable = (element: Element) =>
  ['g', 'rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'image', 'use'].includes(element.localName);
const vectorEffectTargets = (_values: unknown, element: Element) =>
  ['rect', 'circle', 'ellipse', 'path', 'polygon', 'polyline', 'line'].includes(element.localName);
const thickCircleArc = (_values: unknown, element: Element) => {
  if (element.localName !== 'circle') {
    return false;
  }
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  const value = (name: string) => element.getAttribute(name) || style?.getPropertyValue(name) || '';
  const dash = value('stroke-dasharray')
    .replace(/px\b/g, '')
    .trim()
    .split(/\s*,\s*|\s+/)
    .filter(Boolean);
  const stroke = value('stroke').trim().toLowerCase();
  const fill = value('fill').trim().toLowerCase();
  const strokeWidth = Number.parseFloat(value('stroke-width'));
  const radius = Number.parseFloat(element.getAttribute('r') ?? '');

  if (dash.length !== 2 || dash.some(part => !/^(?:\d+\.?\d*|\.\d+)$/.test(part))) {
    return false;
  }
  if (!stroke || stroke === 'none' || stroke === 'transparent' || fill !== 'none') {
    return false;
  }
  if (![strokeWidth, radius, Number(dash[0]), Number(dash[1])].every(item => Number.isFinite(item) && item > 0)) {
    if (
      ![strokeWidth, radius, Number(dash[0])].every(item => Number.isFinite(item) && item > 0) ||
      Number(dash[1]) !== 0
    ) {
      return false;
    }
  }
  if (strokeWidth >= radius * 2 || strokeWidth / radius < 0.15) {
    return false;
  }
  const circumference = 2 * Math.PI * radius;

  return Number(dash[0]) < circumference && Number(dash[0]) + Number(dash[1]) + 0.5 >= circumference;
};
const presentationField = (
  property: string,
  label: string,
  visibleWhen: ElementEditorField['visibleWhen'],
  control: ElementEditorField['control'],
  options?: ElementEditorField['options'],
  limits?: Pick<ElementEditorField, 'min' | 'max' | 'step'>,
): ElementEditorField => ({
  key: property,
  label,
  visibleWhen,
  options,
  control,
  ...(limits ?? {}),
  binding: { kind: 'handler', name: 'ppt.presentation-attribute', property },
});

const paintResourceField = (
  key: string,
  label: string,
  property: PaintProperty,
  path: string,
  control: ElementEditorField['control'],
  visibleWhen: ElementEditorField['visibleWhen'],
  options?: ElementEditorField['options'],
  limits?: Pick<ElementEditorField, 'min' | 'max' | 'step'>,
): ElementEditorField => ({
  key,
  label,
  control,
  ...(options ? { options } : {}),
  ...(limits ?? {}),
  visibleWhen,
  binding: {
    kind: 'handler',
    name: 'ppt.paint-resource',
    property: `${property}.${path}`,
  },
});

const paintResourceFields = (property: PaintProperty): ElementEditorField[] => {
  const prefix = property === 'fill' ? 'fill' : 'stroke';
  const paintLabel = property === 'fill' ? '填充' : '描边';
  const linearLabels: Record<string, string> = {
    x1: `${paintLabel}起点X`, y1: `${paintLabel}起点Y`,
    x2: `${paintLabel}终点X`, y2: `${paintLabel}终点Y`,
  };
  const radialLabels: Record<string, string> = {
    cx: `${paintLabel}中心X`, cy: `${paintLabel}中心Y`, r: `${paintLabel}半径`,
    fx: `${paintLabel}焦点X`, fy: `${paintLabel}焦点Y`,
  };
  const fields: ElementEditorField[] = [
    paintResourceField(
      `${prefix}GradientType`,
      `${paintLabel}类型`,
      property,
      'kind',
      'select',
      (_values, element) =>
        ['linearGradient', 'radialGradient'].some(kind => hasPaintKind(element, property, kind as PaintKind)),
      [option('linearGradient', '线性渐变'), option('radialGradient', '径向渐变')],
    ),
    paintResourceField(
      `${prefix}StopCount`,
      `${paintLabel}节点数`,
      property,
      'stop.count',
      'number',
      (_values, element) =>
        hasPaintKind(element, property, 'linearGradient') || hasPaintKind(element, property, 'radialGradient'),
      undefined,
      { min: 2, max: 32, step: 1 },
    ),
  ];

  for (const name of ['x1', 'y1', 'x2', 'y2']) {
    const fallback = name === 'x2' ? 1 : 0;

    fields.push(
      paintResourceField(
        `${prefix}Linear${name.toUpperCase()}`,
        linearLabels[name],
        property,
        `linear.${name}`,
        'number',
        (_values, element) => hasPaintKind(element, property, 'linearGradient'),
        undefined,
        { min: -0.105, max: 1.105, step: 0.01 },
      ),
    );
    fields[fields.length - 1].defaultValue = fallback;
  }
  for (const name of ['cx', 'cy', 'r', 'fx', 'fy']) {
    fields.push(
      paintResourceField(
        `${prefix}Radial${name.toUpperCase()}`,
        radialLabels[name],
        property,
        `radial.${name}`,
        'number',
        (_values, element) => hasPaintKind(element, property, 'radialGradient'),
        undefined,
        { min: 0, max: 1, step: 0.01 },
      ),
    );
    fields[fields.length - 1].defaultValue = 0.5;
  }

  for (let index = 0; index < 32; index++) {
    fields.push(
      paintResourceField(
        `${prefix}Stop${index}Offset`,
        `${paintLabel}位置${index + 1}`,
        property,
        `stop.${index}.offset`,
        'number',
        (_values, element) => hasPaintStop(element, property, index),
        undefined,
        { min: 0, max: 1, step: 0.01 },
      ),
      paintResourceField(
        `${prefix}Stop${index}Color`,
        `${paintLabel}颜色${index + 1}`,
        property,
        `stop.${index}.color`,
        'color',
        (_values, element) => hasPaintStop(element, property, index),
      ),
      paintResourceField(
        `${prefix}Stop${index}Opacity`,
        '不透明度',
        property,
        `stop.${index}.opacity`,
        'number',
        (_values, element) => {
          const stop = paintStops(element, property)[index];

          return Boolean(stop && !resolvePaintColor(stop, stopColor(stop)));
        },
        undefined,
        { min: 0, max: 1, step: 0.05 },
      ),
      paintResourceField(
        `${prefix}Stop${index}Delete`,
        `${paintLabel}节点${index + 1}`,
        property,
        `stop.${index}.delete`,
        'select',
        (_values, element) => hasPaintStop(element, property, index) && paintStops(element, property).length > 2,
        [option('keep', '保留'), option('delete', '删除')],
      ),
    );
  }

  if (property === 'fill') {
    fields.push(
      paintResourceField(
        'fillPatternPreset',
        '图案预设',
        property,
        'pattern.preset',
        'select',
        (_values, element) => hasPresetPattern(element),
        PATTERN_PRESETS.map(value => option(value, value)),
      ),
      paintResourceField('fillPatternForeground', '图案前景', property, 'pattern.fg', 'color', (_values, element) =>
        hasPresetPattern(element),
      ),
      paintResourceField('fillPatternBackground', '图案背景', property, 'pattern.bg', 'color', (_values, element) =>
        hasPresetPattern(element),
      ),
      paintResourceField(
        'fillPatternTextMode',
        '图片填充',
        property,
        'pattern.textImageFill',
        'select',
        (_values, element) =>
          ['text', 'tspan'].includes(element.localName) && hasTextImagePattern(element),
        [option('none', '无'), option('stretch', '拉伸'), option('tile', '平铺')],
      ),
    );
  }

  return fields;
};

const clipResourceField = (
  key: string,
  label: string,
  control: ElementEditorField['control'],
  visibleWhen: ElementEditorField['visibleWhen'],
  limits?: Pick<ElementEditorField, 'min' | 'max' | 'step'>,
  options?: ElementEditorField['options'],
): ElementEditorField => ({
  key,
  label,
  control,
  ...(limits ?? {}),
  ...(options ? { options } : {}),
  visibleWhen,
  binding: {
    kind: 'handler',
    name: 'ppt.clip-resource',
    property: `clip.${key}`,
  },
});

const markerResourceFields = (side: 'start' | 'end'): ElementEditorField[] => {
  const prefix = side === 'start' ? 'startMarker' : 'endMarker';
  const sideLabel = side === 'start' ? '起点' : '终点';
  const visible = (_values: unknown, element: Element) => hasMarker(element, side);

  return [
    {
      key: `${prefix}Shape`,
      label: `${sideLabel}形状`,
      control: 'select',
      options: [
        option('triangle', '三角形'),
        option('stealth', '凹形箭头'),
        option('arrow', '开放箭头'),
        option('diamond', '菱形'),
        option('oval', '椭圆形'),
      ],
      visibleWhen: visible,
      binding: {
        kind: 'handler',
        name: 'ppt.marker-resource',
        property: `${side}.shape`,
      },
    },
    {
      key: `${prefix}Orientation`,
      label: `${sideLabel}方向`,
      control: 'select',
      options: [option('auto', '跟随线条'), option('auto-start-reverse', '起点反向')],
      visibleWhen: visible,
      binding: {
        kind: 'handler',
        name: 'ppt.marker-resource',
        property: `${side}.orient`,
      },
    },
    {
      key: `${prefix}Units`,
      label: `${sideLabel}单位`,
      control: 'select',
      options: [option('strokeWidth', '随线宽'), option('userSpaceOnUse', '页面像素')],
      visibleWhen: visible,
      binding: {
        kind: 'handler',
        name: 'ppt.marker-resource',
        property: `${side}.units`,
      },
    },
    {
      key: `${prefix}Width`,
      label: `${sideLabel}长度`,
      control: 'number',
      min: 0.001,
      step: 0.1,
      visibleWhen: visible,
      binding: {
        kind: 'handler',
        name: 'ppt.marker-resource',
        property: `${side}.width`,
      },
    },
    {
      key: `${prefix}Height`,
      label: `${sideLabel}宽度`,
      control: 'number',
      min: 0.001,
      step: 0.1,
      visibleWhen: visible,
      binding: {
        kind: 'handler',
        name: 'ppt.marker-resource',
        property: `${side}.height`,
      },
    },
  ];
};

/** Check and edit SVG elements using the default field configuration. */
export const PPT_ELEMENT_SCHEMA: ElementEditorSchema = {
  id: 'ppt-svg',
  selection: {
    namespace: 'svg',
    // Normal text allows no ID to be selected (using DOM node references within the session, not due to injection via selection).
    // Actual pages may also have non-ID graphics; session and host history both hold DOM node references.
    // Protected resources and native objects are still excluded by the `excludeSelector`.
    includeSelector: 'text,tspan,rect,path,circle,ellipse,image,line,polyline,polygon,use,g',
    excludeSelector:
      "defs,clipPath,mask,pattern,symbol,[data-icon],[data-pptx-source-ref],[data-pptx-source-proxy],[data-pptx-native-ref],[data-pptx-ref],[data-pptx-replace-with],[data-pptx-native]:not(metadata),[data-pptx-native-authority],[data-pptx-part='geometry'],[data-pptx-part='geometry-detail'],[data-pptx-part='geometry-preview'],[data-pptx-part='txbody']",
  },
  sections: [
    {
      title: '文字',
      fields: [
        {
          key: 'text',
          label: '内容',
          control: 'text',
          binding: { kind: 'text' },
          visibleWhen: (_values, element) =>
            ['text', 'tspan'].includes(element.localName) &&
            element.childElementCount === 0 &&
            !element.hasAttribute('data-pptx-inline-formula'),
          validate: (value, element) => {
            validateTextChange(element, String(value ?? ''));

            return undefined;
          },
        },
        {
          key: 'multilineText',
          label: '内容',
          control: 'textarea',
          binding: { kind: 'handler', name: 'ppt.multiline-text' },
          // Edit multi-line text with `tspan` elements, preserving line positioning and styles.
          visibleWhen: () => false,
        },
        presentationField(
          'xml:space',
          '空白处理',
          (_values, element) => ['text', 'tspan'].includes(element.localName),
          'select',
          [option('default', '合并空白'), option('preserve', '保留空白')],
        ),
      ],
    },
    {
      title: '位置与尺寸',
      fields: [
        geometry('x', 'X'),
        geometry('y', 'Y'),
        geometry('width', '宽度'),
        geometry('height', '高度'),
        shapeField('r', '半径', 0.001),
        shapeField('rx', '横向半径', 0),
        shapeField('ry', '纵向半径', 0),
        shapeField('cx', '圆心 X'),
        shapeField('cy', '圆心 Y'),
        shapeField('x1', '起点 X'),
        shapeField('y1', '起点 Y'),
        shapeField('x2', '终点 X'),
        shapeField('y2', '终点 Y'),
        shapeField('d', '路径数据'),
        shapeField('points', '顶点坐标'),
        {
          key: 'useReference',
          label: '引用对象',
          control: 'select',
          options: [option('none', '无')],
          binding: { kind: 'handler', name: 'ppt.use-reference', property: 'href' },
          visibleWhen: (_values, element) => element.localName === 'use',
        },
      ],
    },
    {
      title: '文字样式',
      fields: [
        textStyle('textFill', 'fill', '文字颜色', 'color'),
        textStyle('fontFamily', 'font-family', '字体', 'font-family'),
        {
          ...textStyle('fontSize', 'font-size', '字号', 'length'),
          min: 0.001,
          presets: [],
          units: [
            { label: '无单位', value: '' },
            { label: 'px', value: 'px' },
            { label: 'pt', value: 'pt' },
            { label: 'pc', value: 'pc' },
            { label: 'in', value: 'in' },
            { label: 'cm', value: 'cm' },
            { label: 'mm', value: 'mm' },
            { label: 'q', value: 'q' },
            { label: 'em', value: 'em' },
            { label: 'rem', value: 'rem' },
          ],
          defaultUnit: '',
        },
        {
          ...textStyle('fontWeight', 'font-weight', '字重', 'select'),
          options: [100, 200, 300, 400, 500, 600, 700, 800, 900].map(weight => ({
            value: String(weight),
            label: `${({ 100: '极细', 200: '特细', 300: '细体', 400: '常规', 500: '中等', 600: '半粗', 700: '粗体', 800: '特粗', 900: '黑体' } as Record<number, string>)[weight]} ${weight}`,
          })),
        },
        {
          key: 'lineHeight',
          label: '行高',
          control: 'length',
          min: 0,
          presets: [option('normal', '默认')],
          // Units are consistent with shared controls: `null` = `1x`; `rem` rule validation is not open before.
          units: [
            { label: '倍数', value: '' },
            { label: 'px', value: 'px' },
            { label: 'em', value: 'em' },
            { label: '%', value: '%' },
          ],
          defaultUnit: '',
          binding: { kind: 'handler', name: 'ppt.line-height', property: 'dy' },
          visibleWhen: (_values, element) => element.localName === 'text',
        },
        textStyle('letterSpacing', 'letter-spacing', '字间距', 'length'),
        {
          ...textStyle('textAnchor', 'text-anchor', '对齐', 'select'),
          options: [
            { label: '左对齐', value: 'start' },
            { label: '居中', value: 'middle' },
            { label: '右对齐', value: 'end' },
          ],
        },
        {
          key: 'baselineShift',
          label: '上下标',
          control: 'select',
          options: [option('none', '无'), option('super', '上标'), option('sub', '下标')],
          binding: { kind: 'handler', name: 'ppt.baseline-shift', property: 'baseline-shift' },
          visibleWhen: (_values, element) => element.localName === 'tspan',
        },
        {
          ...textStyle('fontStyle', 'font-style', '字体样式', 'select'),
          options: [option('normal', '正常'), option('italic', '斜体')],
        },
        {
          ...textStyle('textDecoration', 'text-decoration', '文字装饰', 'select'),
          options: [
            option('none', '无'),
            option('underline', '下划线'),
            option('line-through', '删除线'),
            option('underline line-through', '下划线和删除线'),
          ],
        },
      ],
    },
    {
      title: '外观',
      fields: [
        presentationField(
          'fill',
          '填充',
          (values, element) => paints(values, element) && !paintReference(element, 'fill'),
          'color',
        ),
        presentationField(
          'stroke',
          '描边',
          (values, element) => strokes(values, element) && !paintReference(element, 'stroke'),
          'color',
        ),
        {
          key: 'fillReference',
          label: '填充资源',
          control: 'select',
          options: [option('none', '无')],
          binding: { kind: 'handler', name: 'ppt.local-reference', property: 'fill' },
          visibleWhen: paints,
        },
        {
          key: 'strokeReference',
          label: '描边资源',
          control: 'select',
          options: [option('none', '无')],
          binding: { kind: 'handler', name: 'ppt.local-reference', property: 'stroke' },
          visibleWhen: strokes,
        },
        {
          ...presentationField('stroke-width', '描边宽度', paintPropertyTargets('stroke-width'), 'number', undefined, { min: 0 }),
          key: 'strokeWidth',
        },
        presentationField('opacity', '不透明度', () => true, 'number', undefined, { min: 0, max: 1, step: 0.05 }),
        presentationField(
          'fill-opacity',
          '填充透明度',
          paintPropertyTargets('fill-opacity'),
          'number',
          undefined,
          { min: 0, max: 1, step: 0.05 },
        ),
        presentationField('stroke-opacity', '描边透明度', paintPropertyTargets('stroke-opacity'), 'number', undefined, {
          min: 0,
          max: 1,
          step: 0.05,
        }),
        presentationField('stroke-linecap', '线端', paintPropertyTargets('stroke-linecap'), 'select', [
          option('butt', '平端'),
          option('round', '圆端'),
          option('square', '方端'),
        ]),
        presentationField('stroke-linejoin', '拐角', paintPropertyTargets('stroke-linejoin'), 'select', [
          option('miter', '尖角'),
          option('round', '圆角'),
          option('bevel', '斜角'),
        ]),
        presentationField('vector-effect', '描边缩放', vectorEffectTargets, 'select', [
          option('none', '随对象缩放'),
          option('non-scaling-stroke', '保持描边宽度'),
        ]),
        presentationField('stroke-dasharray', '线型', paintPropertyTargets('stroke-dasharray'), 'text'),
        presentationField('stroke-dashoffset', '线型偏移', thickCircleArc, 'number', undefined, { step: 1 }),
        presentationField(
          'dx',
          '水平偏移',
          (_values, element) => element.localName === 'tspan' && element.hasAttribute('dx'),
          'number',
        ),
        {
          key: 'textDy',
          label: '行距',
          control: 'number',
          visibleWhen: (_values, element) =>
            element.localName === 'tspan' && element.hasAttribute('dy'),
          binding: {
            kind: 'handler',
            name: 'ppt.presentation-attribute',
            property: 'dy',
          },
        },
        presentationField(
          'fill-rule',
          '填充规则',
          (_values, element) => ['path', 'polygon', 'polyline'].includes(element.localName),
          'select',
          [option('nonzero', '非零环绕'), option('evenodd', '奇偶规则')],
        ),
        presentationField('clip-rule', '裁剪规则', (_values, element) => element.localName === 'path', 'select', [
          option('nonzero', '非零环绕'),
          option('evenodd', '奇偶规则'),
        ]),
        {
          key: 'filter',
          label: '效果',
          control: 'select',
          options: [option('none', '无')],
          binding: { kind: 'handler', name: 'ppt.local-reference', property: 'filter' },
          visibleWhen: (_values, element) =>
            ['rect', 'circle', 'image', 'path', 'polygon', 'text'].includes(element.localName),
        },
        {
          key: 'clipPath',
          label: '裁剪路径',
          control: 'select',
          options: [option('none', '无')],
          binding: { kind: 'handler', name: 'ppt.local-reference', property: 'clip-path' },
          visibleWhen: (_values, element) => element.localName === 'image',
        },
        presentationField(
          'preserveAspectRatio',
          '图片适配',
          (_values, element) => element.localName === 'image' && !imageCropWrapper(element),
          'select',
          IMAGE_ASPECT_RATIOS.map(value => option(value, value)),
        ),
        {
          key: 'markerStart',
          label: '起点箭头',
          control: 'select',
          options: [option('none', '无')],
          binding: { kind: 'handler', name: 'ppt.marker-reference', property: 'marker-start' },
          visibleWhen: (_values, element) => ['line', 'path'].includes(element.localName),
        },
        {
          key: 'markerEnd',
          label: '终点箭头',
          control: 'select',
          options: [option('none', '无')],
          binding: { kind: 'handler', name: 'ppt.marker-reference', property: 'marker-end' },
          visibleWhen: (_values, element) => ['line', 'path'].includes(element.localName),
        },
        {
          key: 'link',
          label: '链接',
          control: 'text',
          binding: { kind: 'handler', name: 'ppt.link', property: 'href' },
          visibleWhen: (_values, element) =>
            [
              'text',
              'tspan',
              'rect',
              'image',
              'path',
              'circle',
              'ellipse',
              'line',
              'polygon',
              'polyline',
              'g',
              'use',
            ].includes(element.localName),
        },
      ],
    },
    {
      title: '填充资源',
      fields: paintResourceFields('fill'),
    },
    {
      title: '描边资源',
      fields: paintResourceFields('stroke'),
    },
    {
      title: '效果资源',
      fields: [
        {
          key: 'effectKind',
          label: '效果类型',
          control: 'select',
          options: [option('shadow', '外阴影'), option('glow', '发光')],
          visibleWhen: (_values, element) => hasEffect(element),
          binding: {
            kind: 'handler',
            name: 'ppt.effect-resource',
            property: 'effect.kind',
          },
        },
        {
          key: 'effectColor',
          label: '效果颜色',
          control: 'color',
          visibleWhen: (_values, element) => hasEffect(element),
          binding: {
            kind: 'handler',
            name: 'ppt.effect-resource',
            property: 'effect.color',
          },
        },
        {
          key: 'effectOpacity',
          label: '不透明度',
          control: 'number',
          min: 0,
          max: 1,
          step: 0.05,
          visibleWhen: (_values, element) => {
            const filter = localDefinition(element, 'filter', ['filter']);
            const effect = filter && readFilterEffect(filter);

            return Boolean(
              effect &&
              (effectFieldReason(filter, 'color') || !resolvePaintColor(filter, effect.color)),
            );
          },
          binding: {
            kind: 'handler',
            name: 'ppt.effect-resource',
            property: 'effect.opacity',
          },
        },
        {
          key: 'effectDx',
          label: '水平偏移',
          control: 'number',
          step: 0.5,
          visibleWhen: (_values, element) => hasEffect(element),
          binding: {
            kind: 'handler',
            name: 'ppt.effect-resource',
            property: 'effect.dx',
          },
        },
        {
          key: 'effectDy',
          label: '垂直偏移',
          control: 'number',
          step: 0.5,
          visibleWhen: (_values, element) => hasEffect(element),
          binding: {
            kind: 'handler',
            name: 'ppt.effect-resource',
            property: 'effect.dy',
          },
        },
        {
          key: 'effectDeviation',
          label: '模糊半径',
          control: 'number',
          min: Number.MIN_VALUE,
          step: 0.5,
          visibleWhen: (_values, element) => hasEffect(element),
          binding: {
            kind: 'handler',
            name: 'ppt.effect-resource',
            property: 'effect.stdDeviation',
          },
        },
      ],
    },
    {
      title: '裁剪资源',
      fields: [
        clipResourceField('clipShapeType', '轮廓类型', 'select', (_values, element) => hasClip(element), undefined, [
          option('rect', '矩形'),
          option('circle', '圆形'),
          option('ellipse', '椭圆'),
          option('path', '路径'),
          option('polygon', '多边形'),
        ]),
        clipResourceField('clipX', '裁剪 X', 'number', (_values, element) => hasClipShape(element, 'rect')),
        clipResourceField('clipY', '裁剪 Y', 'number', (_values, element) => hasClipShape(element, 'rect')),
        clipResourceField('clipWidth', '裁剪宽度', 'number', (_values, element) => hasClipShape(element, 'rect'), {
          min: 0.001,
        }),
        clipResourceField('clipHeight', '裁剪高度', 'number', (_values, element) => hasClipShape(element, 'rect'), {
          min: 0.001,
        }),
        clipResourceField('clipRx', '裁剪圆角 X', 'number', (_values, element) => hasClipShape(element, 'rect'), {
          min: 0,
        }),
        clipResourceField('clipRy', '裁剪圆角 Y', 'number', (_values, element) => hasClipShape(element, 'rect'), {
          min: 0,
        }),
        clipResourceField(
          'clipCx',
          '中心 X',
          'number',
          (_values, element) => hasClipShape(element, 'circle') || hasClipShape(element, 'ellipse'),
        ),
        clipResourceField(
          'clipCy',
          '中心 Y',
          'number',
          (_values, element) => hasClipShape(element, 'circle') || hasClipShape(element, 'ellipse'),
        ),
        clipResourceField('clipR', '半径', 'number', (_values, element) => hasClipShape(element, 'circle'), {
          min: 0.001,
        }),
        clipResourceField('clipRadiusX', '横向半径', 'number', (_values, element) => hasClipShape(element, 'ellipse'), {
          min: 0.001,
        }),
        clipResourceField('clipRadiusY', '纵向半径', 'number', (_values, element) => hasClipShape(element, 'ellipse'), {
          min: 0.001,
        }),
        clipResourceField('clipPathData', '轮廓路径', 'textarea', (_values, element) => hasClipShape(element, 'path')),
        clipResourceField('clipPoints', '轮廓顶点', 'textarea', (_values, element) => hasClipShape(element, 'polygon')),
      ],
    },
    {
      title: '起点箭头资源',
      fields: markerResourceFields('start'),
    },
    {
      title: '终点箭头资源',
      fields: markerResourceFields('end'),
    },
    {
      title: '变换与层级',
      fields: [
        {
          key: 'groupRotation',
          label: '旋转角度',
          control: 'number',
          step: 1,
          visibleWhen: (_values, element) => transformable(element),
          binding: {
            kind: 'handler',
            name: 'ppt.transform-resource',
            property: 'transform.rotation',
          },
        },
        {
          key: 'groupMirror',
          label: '镜像操作',
          control: 'select',
          options: [
            option('keep', '保持当前'),
            option('horizontal', '水平翻转'),
            option('vertical', '垂直翻转'),
            option('both', '双向翻转'),
          ],
          visibleWhen: (_values, element) => transformable(element),
          binding: {
            kind: 'handler',
            name: 'ppt.transform-resource',
            property: 'transform.mirror',
          },
        },
        {
          key: 'groupLayerOrder',
          label: '层级操作',
          control: 'select',
          options: [
            option('keep', '保持当前'),
            option('forward', '上移一层'),
            option('backward', '下移一层'),
            option('front', '移到顶层'),
            option('back', '移到底层'),
          ],
          visibleWhen: (_values, element) => transformable(element),
          binding: {
            kind: 'handler',
            name: 'ppt.transform-resource',
            property: 'transform.layer',
          },
        },
      ],
    },
    {
      title: '图片裁剪',
      fields: [
        {
          key: 'imageCropX',
          label: '裁剪 X',
          control: 'number',
          min: -100,
          max: 100,
          step: 0.01,
          visibleWhen: (_values, element) => element.localName === 'image',
          binding: {
            kind: 'handler',
            name: 'ppt.image-crop',
            property: 'crop.x',
          },
        },
        {
          key: 'imageCropY',
          label: '裁剪 Y',
          control: 'number',
          min: -100,
          max: 100,
          step: 0.01,
          visibleWhen: (_values, element) => element.localName === 'image',
          binding: {
            kind: 'handler',
            name: 'ppt.image-crop',
            property: 'crop.y',
          },
        },
        {
          key: 'imageCropWidth',
          label: '裁剪宽度',
          control: 'number',
          min: 0.000001,
          max: 100,
          step: 0.01,
          visibleWhen: (_values, element) => element.localName === 'image',
          binding: {
            kind: 'handler',
            name: 'ppt.image-crop',
            property: 'crop.width',
          },
        },
        {
          key: 'imageCropHeight',
          label: '裁剪高度',
          control: 'number',
          min: 0.000001,
          max: 100,
          step: 0.01,
          visibleWhen: (_values, element) => element.localName === 'image',
          binding: {
            kind: 'handler',
            name: 'ppt.image-crop',
            property: 'crop.height',
          },
        },
      ],
    },
  ],
};
for (const section of PPT_ELEMENT_SCHEMA.sections) {
  for (const field of section.fields) {
    const validate = field.validate;

    field.validate = (value, element) => {
      const reason = readOnlyReason(element);

      if (reason) {
        return reason;
      }
      if (field.binding.kind === 'attribute') {
        validateElementAttribute(element, field.binding.name, value === null ? null : String(value));
      }

      return validate?.(value, element);
    };
  }
}
