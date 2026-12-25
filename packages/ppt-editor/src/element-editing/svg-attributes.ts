import { PPTElementEditError } from '../types';
import type { PPTAttributeValue } from '../types';

const NAME = /^[A-Za-z_][A-Za-z0-9_.:-]*$/;
const baselineStyles = new WeakMap<Element, ReadonlyMap<string, string>>();
const baselineSources = new WeakMap<Element, Element>();
const NUMBER = '[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][-+]?\\d+)?';
const LENGTH = new RegExp(`^${NUMBER}(?:px|pt|pc|pica|mm|cm|in|q|em|rem|ex|%)?$`, 'i');
const LENGTHS = new Set([
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'dx',
  'dy',
  'font-size',
  'stroke-width',
  'stroke-dashoffset',
  'letter-spacing',
  'word-spacing',
]);
const NONNEGATIVE = new Set(['r', 'rx', 'ry', 'width', 'height', 'font-size', 'stroke-width']);

export const PRESENTATION_ATTRIBUTES = new Set([
  'fill',
  'stroke',
  'stroke-width',
  'fill-opacity',
  'stroke-opacity',
  'stop-color',
  'stop-opacity',
  'opacity',
  'font-size',
  'font-family',
  'font-weight',
  'font-style',
  'text-anchor',
  'text-decoration',
  'letter-spacing',
  'word-spacing',
  'dominant-baseline',
  'transform',
  'x',
  'y',
  'width',
  'height',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'vector-effect',
]);

export const IMAGE_ASPECT_RATIOS = [
  'none',
  'xMinYMin meet',
  'xMidYMin meet',
  'xMaxYMin meet',
  'xMinYMid meet',
  'xMidYMid meet',
  'xMaxYMid meet',
  'xMinYMax meet',
  'xMidYMax meet',
  'xMaxYMax meet',
  'xMinYMin slice',
  'xMidYMin slice',
  'xMaxYMin slice',
  'xMinYMid slice',
  'xMidYMid slice',
  'xMaxYMid slice',
  'xMinYMax slice',
  'xMidYMax slice',
  'xMaxYMax slice',
] as const;

export const VECTOR_EFFECTS = ['none', 'non-scaling-stroke'] as const;

export function isProtectedAttribute(name: string): boolean {
  const key = name.toLowerCase();

  return (
    !NAME.test(name) ||
    ['id', 'class', 'href', 'xmlns', 'data-icon'].includes(key) ||
    key.endsWith(':href') ||
    key.startsWith('on') ||
    key.startsWith('xmlns:') ||
    // data-ppt-editor-*: Editor management metadata protocol; only modified by a dedicated processor.
    ['data-edit-', 'data-artis-', 'data-pptx-', 'data-ppt-editor-', 'data-use-'].some(prefix => key.startsWith(prefix))
  );
}

export function validateAttribute(name: string, value: string | null): void {
  if (isProtectedAttribute(name)) {
    throw new PPTElementEditError('ATTRIBUTE', '该属性受保护，不能从属性面板修改');
  }
  if (value === null) {
    return;
  }
  if (/!important/i.test(value)) {
    throw new PPTElementEditError('VALUE', 'PPT 原生导出不支持 !important 行内样式');
  }
  const limit = name === 'd' || name === 'points' ? 32_768 : 256;

  if (
    value.length > limit ||
    value.includes('\0') ||
    /[<>"]/.test(value) ||
    /(?:javascript\s*:|data\s*:|url\s*\(|expression\s*\(|\b(?:NaN|Infinity)\b)/i.test(value)
  ) {
    throw new PPTElementEditError('VALUE', `属性值无效、包含资源引用或超过 ${limit} 个字符`);
  }
  if (!value) {
    return;
  }
  if (LENGTHS.has(name)) {
    const values = ['x', 'y', 'dx', 'dy'].includes(name) ? value.trim().split(/[\s,]+/) : [value.trim()];

    if (['letter-spacing', 'word-spacing'].includes(name) && value === 'normal') {
      return;
    }
    if (
      values.some(
        part =>
          !LENGTH.test(part) || !Number.isFinite(parseFloat(part)) || (NONNEGATIVE.has(name) && parseFloat(part) < 0),
      )
    ) {
      throw new PPTElementEditError('VALUE', 'SVG 长度必须是有效的数值或长度');
    }
  }
  if (['opacity', 'fill-opacity', 'stroke-opacity'].includes(name)) {
    const match = new RegExp(`^(${NUMBER})(%)?$`).exec(value);
    const number = match ? Number(match[1]) / (match[2] ? 100 : 1) : NaN;

    if (!Number.isFinite(number) || number < 0 || number > 1) {
      throw new PPTElementEditError('VALUE', '透明度必须在 0 到 1 之间');
    }
  }
  if (name === 'text-anchor' && !['start', 'middle', 'end', 'inherit'].includes(value)) {
    throw new PPTElementEditError('VALUE', '文字对齐值无效');
  }
  if (name === 'font-style' && !['normal', 'italic'].includes(value)) {
    throw new PPTElementEditError('VALUE', '字体样式只支持常规或斜体');
  }
  if (
    name === 'font-weight' &&
    !['normal', 'bold', 'medium', 'semibold', '100', '200', '300', '400', '500', '600', '700', '800', '900'].includes(
      value,
    )
  ) {
    throw new PPTElementEditError('VALUE', '字重只支持 normal、bold、100–900，兼容 medium、semibold');
  }
  if (
    name === 'text-decoration' &&
    !['none', 'underline', 'line-through', 'underline line-through', 'line-through underline'].includes(value)
  ) {
    throw new PPTElementEditError('VALUE', '文字装饰只支持下划线和删除线');
  }
  if (name === 'fill-rule' || name === 'clip-rule') {
    if (!['nonzero', 'evenodd'].includes(value)) {
      throw new PPTElementEditError('VALUE', '填充和裁剪规则只支持 nonzero 或 evenodd');
    }
  }
  if (name === 'stroke-dasharray' && value !== 'none') {
    const parts = value.trim().split(/\s*,\s*|\s+/);

    if (parts.length < 2 || parts.some(part => !/^(?:\d+\.?\d*|\.\d+)$/.test(part) || Number(part) <= 0)) {
      throw new PPTElementEditError('VALUE', '虚线必须包含至少两个正数');
    }
  }
  if (name === 'preserveAspectRatio' && !IMAGE_ASPECT_RATIOS.includes(value as (typeof IMAGE_ASPECT_RATIOS)[number])) {
    throw new PPTElementEditError('VALUE', '图片适配值无效');
  }
  if (name === 'vector-effect' && !VECTOR_EFFECTS.includes(value as (typeof VECTOR_EFFECTS)[number])) {
    throw new PPTElementEditError('VALUE', '描边缩放规则只支持 none 或 non-scaling-stroke');
  }
  if (name === 'letter-spacing' && value !== 'normal') {
    const match = new RegExp(`^(${NUMBER})(px|pt|em)?$`).exec(value);
    const number = match ? Number(match[1]) : NaN;

    if (!Number.isFinite(number)) {throw new PPTElementEditError('VALUE', '字间距必须是有限数值，支持 px、pt、em 或无单位');}
  }
  if (name === 'xml:space' && !['default', 'preserve'].includes(value)) {
    throw new PPTElementEditError('VALUE', '文字空白处理只支持 default 或 preserve');
  }
  if (name === 'transform') {
    const commands = Array.from(value.matchAll(/([A-Za-z]+)\s*\(([^()]*)\)/g));
    const counts: Record<string, number[]> = { matrix: [6], translate: [1, 2], scale: [1, 2], rotate: [1, 3] };

    if (
      !commands.length ||
      value.replace(/([A-Za-z]+)\s*\(([^()]*)\)/g, '').trim() ||
      commands.some(([, command, args]) => {
        const numbers = args.trim().split(/[\s,]+/);

        return (
          !counts[command]?.includes(numbers.length) ||
          numbers.some(part => !new RegExp(`^${NUMBER}$`).test(part) || !Number.isFinite(Number(part)))
        );
      })
    ) {
      throw new PPTElementEditError('VALUE', 'SVG 变换值无效');
    }
  }
}

const INLINE_PROPERTIES = new Set([
  'cx',
  'cy',
  'fill',
  'fill-opacity',
  'filter',
  'flood-color',
  'flood-opacity',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'height',
  'letter-spacing',
  'opacity',
  'r',
  'rx',
  'ry',
  'shape-rendering',
  'stop-color',
  'stop-opacity',
  'stroke',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-opacity',
  'stroke-width',
  'text-anchor',
  'text-decoration',
  'vector-effect',
  'width',
  'x',
  'y',
]);
const INLINE_GEOMETRY: Record<string, readonly string[]> = {
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  image: ['x', 'y', 'width', 'height'],
  svg: ['x', 'y', 'width', 'height'],
  use: ['x', 'y', 'width', 'height'],
};
const GEOMETRY_PROPERTIES = new Set([
  'x',
  'y',
  'width',
  'height',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x1',
  'y1',
  'x2',
  'y2',
  'dx',
  'dy',
  'points',
  'd',
]);

function validateInlineProperty(element: Element, name: string): void {
  if (
    !INLINE_PROPERTIES.has(name) ||
    (GEOMETRY_PROPERTIES.has(name) && !INLINE_GEOMETRY[element.localName]?.includes(name)) ||
    (element.localName === 'tspan' && name === 'text-anchor')
  ) {
    throw new PPTElementEditError(
      'ATTRIBUTE',
      `PPT 导出不支持 ${element.localName} 的行内 ${name}，请使用对应原始属性`,
    );
  }
}
export function validateElementAttribute(
  element: Element,
  name: string,
  value: string | null,
  options?: { allowGeometryTransform?: boolean },
): void {
  validateAttribute(name, value);
  if (value === null) {
    return;
  }
  if (element.localName === 'rect' && ['rx', 'ry'].includes(name) && parseFloat(value) > 0) {
    for (let node: Element | null = element; node && node.localName !== 'svg'; node = node.parentElement) {
      const transform = node.getAttribute('transform') ?? '';
      const matrices = Array.from(transform.matchAll(/\bmatrix\s*\(([^)]+)\)/gi));

      if (
        matrices.some(match => {
          const parts = match[1]
            .trim()
            .split(/[\s,]+/)
            .map(Number);

          return (
            parts.length !== 6 ||
            !parts.every(Number.isFinite) ||
            Math.abs(parts[0] - 1) > 1e-6 ||
            Math.abs(parts[1]) > 1e-6 ||
            Math.abs(parts[2]) > 1e-6 ||
            Math.abs(parts[3] - 1) > 1e-6
          );
        })
      ) {
        throw new PPTElementEditError('ATTRIBUTE', '已有矩阵变换的矩形暂不支持编辑圆角');
      }
    }
  }
  if (name === 'text-anchor' && element.localName === 'tspan') {
    throw new PPTElementEditError('ATTRIBUTE', '文字对齐应修改所属 text 对象');
  }
  if (name === 'style') {
    for (const fragment of value
      .split(';')
      .map(part => part.trim())
      .filter(Boolean)) {
      const colon = fragment.indexOf(':');

      if (colon < 1 || !fragment.slice(colon + 1).trim()) {
        throw new PPTElementEditError('VALUE', '行内样式格式无效');
      }
      const property = fragment.slice(0, colon).trim().toLowerCase();

      validateInlineProperty(element, property);
      validateAttribute(property, fragment.slice(colon + 1).trim());
    }
  }
  if (name === 'transform' && value) {
    const names = Array.from(value.matchAll(/([A-Za-z]+)\s*\(/g), match => match[1]);
    const text = element.localName === 'text' || !!element.querySelector('text,tspan');

    if (element.localName === 'tspan') {
      throw new PPTElementEditError('ATTRIBUTE', '浏览器不支持 tspan 变换，请使用位置区域');
    }
    if (
      !options?.allowGeometryTransform &&
      text &&
      !(
        names.every(item => item === 'translate') ||
        (names.filter(item => item === 'translate').length <= 1 &&
          names.filter(item => item === 'rotate').length <= 1 &&
          names.every(item => item === 'translate' || item === 'rotate'))
      )
    ) {
      throw new PPTElementEditError('ATTRIBUTE', 'PPT 文字只支持平移和单次旋转，不能使用矩阵缩放');
    }
    if (
      !options?.allowGeometryTransform &&
      names.includes('matrix') &&
      [element, ...Array.from(element.querySelectorAll('rect'))].some(
        node =>
          node.localName === 'rect' && ['rx', 'ry'].some(key => parseFloat(node.getAttribute(key) || '0') > 0),
      )
    ) {
      throw new PPTElementEditError('ATTRIBUTE', '圆角矩形不能使用矩阵变换，请通过尺寸区域修改');
    }
  }
}

export function readAttributes(element: Element): PPTAttributeValue[] {
  return Array.from(element.attributes)
    .filter(({ name }) => name !== 'class' && !name.startsWith('data-artis-') && !name.startsWith('data-edit-'))
    .map(({ name, value }) => {
      let disabledReason: string | undefined;

      try {
        validateElementAttribute(element, name, value);
      } catch (error) {
        disabledReason = error instanceof Error ? error.message : '属性不可编辑';
      }

      return { name, value, editable: !disabledReason, ...(disabledReason ? { disabledReason } : {}) };
    });
}

export function stylesheetMayAffect(element: Element, property: string): boolean {
  const document = element.ownerDocument;

  if (!element.isConnected || !document.styleSheets.length) {return false;}
  if (typeof document.defaultView?.SVGGraphicsElement?.prototype.getBBox === 'function') {return true;}
  const ancestors: Element[] = [];
  let authored = '';

  for (let current: Element | null = element; current; current = current.parentElement) {
    ancestors.push(current);
    if (!authored) {
      const value = (current as SVGElement).style?.getPropertyValue(property) || current.getAttribute(property);

      if (value && value !== 'inherit') {authored = value;}
    }
  }
  const usesVariable = /\bvar\s*\(/i.test(authored);
  const usesCurrentColor = /\bcurrentcolor\b/i.test(authored);
  const inspectRules = (rules: CSSRuleList): boolean => {
    for (const rule of Array.from(rules)) {
      const candidate = rule as CSSRule & {
        selectorText?: string;
        style?: CSSStyleDeclaration;
        cssRules?: CSSRuleList;
        styleSheet?: CSSStyleSheet;
      };
      const declaration = candidate.style;

      if (candidate.selectorText && declaration) {
        const relevant = Boolean(
          declaration.getPropertyValue(property) ||
          declaration.getPropertyValue('all') ||
          (usesCurrentColor && declaration.getPropertyValue('color')) ||
          (usesVariable && Array.from(declaration).some(name => name.startsWith('--'))),
        );

        if (relevant) {
          try {
            if (ancestors.some(ancestor => ancestor.matches(candidate.selectorText!))) {return true;}
          } catch {
            return true;
          }
        }
      }
      if (candidate.cssRules && inspectRules(candidate.cssRules)) {return true;}
      if (candidate.styleSheet) {
        try {
          if (inspectRules(candidate.styleSheet.cssRules)) {return true;}
        } catch {
          return true;
        }
      }
    }

    return false;
  };

  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.disabled) {continue;}
    try {
      if (inspectRules((sheet).cssRules)) {return true;}
    } catch {
      return true;
    }
  }

  return false;
}

export function computedStyleValue(
  element: Element,
  property: string,
): string | undefined {
  if (!element.isConnected) {return baselineStyles.get(element)?.get(property);}
  const document = element.ownerDocument;

  if (!stylesheetMayAffect(element, property)) {return undefined;}

  return (
    document.defaultView?.getComputedStyle(element).getPropertyValue(property).trim() ||
    undefined
  );
}

/** Copy the computed styles to a detached baseline element that the checker needs. */
export function capturePPTComputedStyle(source: Element, baseline: Element): void {
  const document = source.ownerDocument;

  if (source.namespaceURI !== 'http://www.w3.org/2000/svg') {return;}
  baselineSources.set(baseline, source);
  if (!source.isConnected || !document.styleSheets.length || !document.defaultView) {return;}
  const properties = source.localName === 'stop'
    ? ['stop-color', 'stop-opacity']
    : ['fill', 'stroke'];
  const values = new Map<string, string>();

  for (const property of properties) {
    const value = computedStyleValue(source, property);

    if (value) {values.set(property, value);}
  }
  if (values.size) {baselineStyles.set(baseline, values);}
}

export function getPPTBaselineSource(baseline: Element): Element | undefined {
  return baselineSources.get(baseline);
}

export function writeAttribute(element: SVGElement, name: string, value: string | null): void {
  if (value === null) {
    element.removeAttribute(name);
  } else {
    element.setAttribute(name, value);
  }
  if (name === 'style' || !PRESENTATION_ATTRIBUTES.has(name)) {
    return;
  }
  element.style.removeProperty(name);
  const view = element.ownerDocument.defaultView;

  if (
    (name === 'transform' && !(element as SVGGraphicsElement).transform?.baseVal) ||
    (name === 'd' && typeof (element as SVGPathElement).getTotalLength !== 'function')
  ) {
    if (!element.getAttribute('style')?.trim()) {
      element.removeAttribute('style');
    }

    return;
  }
  // Positions for text/tspan must remain XML attributes rather than CSS geometry.
  if (GEOMETRY_PROPERTIES.has(name) && !INLINE_GEOMETRY[element.localName]?.includes(name) && name !== 'd') {
    return;
  }
  if (value && view) {
    let styleValue = LENGTHS.has(name) && new RegExp(`^${NUMBER}$`).test(value) ? `${value}px` : value;

    if (name === 'd') {
      styleValue = `path("${value}")`;
    }
    if (name === 'transform') {
      const transforms = (element as SVGGraphicsElement).transform?.baseVal;
      let result = [1, 0, 0, 1, 0, 0];

      for (let index = 0; transforms && index < transforms.numberOfItems; index++) {
        const { a, b, c, d, e, f } = transforms.getItem(index).matrix;
        const [g, h, i, j, k, l] = result;

        result = [g * a + i * b, h * a + j * b, g * c + i * d, h * c + j * d, g * e + i * f + k, h * e + j * f + l];
      }
      if (transforms?.numberOfItems) {
        styleValue = `matrix(${result.join(',')})`;
      }
    }
    const actual = view.getComputedStyle(element).getPropertyValue(name);

    element.style.setProperty(name, styleValue, 'important');
    const expected = view.getComputedStyle(element).getPropertyValue(name);

    element.style.removeProperty(name);
    if (expected && actual !== expected) {
      validateInlineProperty(element, name);
      element.style.setProperty(name, styleValue);
      if (view.getComputedStyle(element).getPropertyValue(name) !== expected) {
        throw new PPTElementEditError('VALUE', '属性被 !important 样式覆盖，当前 PPT 面板不能安全修改');
      }
    }
  }
  if (!element.getAttribute('style')?.trim()) {
    element.removeAttribute('style');
  }
}
