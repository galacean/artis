import { captureElementEditorSnapshot } from '@galacean/design-system/element-editor';
import type {
  ElementEditorFieldHandler,
  ElementEditorHandlerBinding,
  ElementEditorValue,
} from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../../../types';
import { stylesheetMayAffect, validateElementAttribute, writeAttribute } from '../../svg-attributes';
import { assertEditable } from '../../svg-elements';
import { gradientContractReason } from './gradients';
import {
  PATTERN_PRESETS,
  createGradient,
  gradientCoordinate,
  normalizedGradientNumber,
  paintDefinition,
  paintKind,
  paintStops,
  patternPresetReason,
  stopColor,
  stopOpacity,
} from './paint-resources';
import type { PaintKind, PaintProperty } from './paint-resources';
import { ensureEditableLocalDefinition, localDefinition, setLocalReference } from '../resource-definitions';
import { SVG_NAMESPACE } from '../../svg-elements';
import { patternColors, renderPresetPatternPreview, resolvePaintColor } from './pattern-preview';

const MAX_STOPS = 32;
const PAINT_TAGS = ['linearGradient', 'radialGradient', 'pattern'] as const;
const GRADIENT_TAGS = ['linearGradient', 'radialGradient'] as const;

type PaintBinding = {
  paint: PaintProperty;
  path: string;
};

function parseBinding(binding: ElementEditorHandlerBinding): PaintBinding {
  const [paint, ...parts] = (binding.property ?? '').split('.');

  if (!['fill', 'stroke'].includes(paint) || !parts.length) {throw new PPTElementEditError('ATTRIBUTE', '未知的填充资源字段');}

  return { paint: paint as PaintProperty, path: parts.join('.') };
}

function stopIndex(path: string): number | undefined {
  const match = /^stop\.(\d+)\.(offset|color|opacity|delete)$/.exec(path);

  return match ? Number(match[1]) : undefined;
}

function currentDefinition(element: Element, paint: PaintProperty): Element | undefined {
  return localDefinition(element, paint, PAINT_TAGS);
}

function requireDefinition(element: Element, paint: PaintProperty): Element {
  const definition = paintDefinition(element, paint);

  if (!definition) {throw new PPTElementEditError('TARGET', '当前对象没有可编辑的填充资源');}

  return definition;
}

function requireGradient(element: Element, paint: PaintProperty): Element {
  const definition = requireDefinition(element, paint);

  if (!GRADIENT_TAGS.includes(definition.localName as (typeof GRADIENT_TAGS)[number])) {throw new PPTElementEditError('TARGET', '当前填充资源不是渐变');}

  return definition;
}

function requirePattern(element: Element, paint: PaintProperty): Element {
  const definition = requireDefinition(element, paint);

  if (definition.localName !== 'pattern') {throw new PPTElementEditError('TARGET', '当前填充资源不是图案');}

  return definition;
}

function valueString(value: ElementEditorValue): string {
  return value === null ? '' : String(value);
}

function validateColorValue(element: Element, value: ElementEditorValue): string {
  const color = valueString(value).trim();
  const stop = element.ownerDocument.createElementNS(SVG_NAMESPACE, 'stop');

  validateElementAttribute(stop, 'stop-color', color);

  return color;
}

function assertNumber(value: ElementEditorValue, label: string, min = -Infinity, max = Infinity): number {
  const number = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(number) || number < min || number > max) {throw new PPTElementEditError('VALUE', `${label}必须是 ${min} 到 ${max} 范围内的数值`);}

  return number;
}

function validateStopOrder(definition: Element): void {
  const reason = gradientContractReason(definition);

  if (reason) {throw new PPTElementEditError('VALUE', reason);}
}

function writeStopAttribute(
  stop: Element,
  property: 'stop-color' | 'stop-opacity',
  value: string,
): void {
  if (stop.ownerDocument.defaultView && stylesheetMayAffect(stop, property)) {
    writeAttribute(stop as SVGElement, property, value);
  } else {
    stop.setAttribute(property, value);
    (stop as SVGElement).style.removeProperty(property);
  }
}

function replaceGradientKind(
  element: Element,
  paint: PaintProperty,
  nextKind: 'linearGradient' | 'radialGradient',
): void {
  const current = requireGradient(element, paint);

  if (current.localName === nextKind) {return;}
  const document = element.ownerDocument;
  const stops = Array.from(current.children).filter(child => child.localName === 'stop');
  const colors = stops.map(stopColor);
  const replacement = createGradient(
    document,
    nextKind,
    current.id,
    colors.length >= 2 ? colors : ['#FFFFFF', '#000000'],
  );

  Array.from(replacement.querySelectorAll('stop')).forEach((stop, index) => {
    const source = stops[index];

    if (!source) {return;}
    stop.setAttribute('offset', source.getAttribute('offset') ?? String(index / (stops.length - 1)));
    stop.setAttribute('stop-opacity', String(stopOpacity(source)));
    for (const attribute of Array.from(source.attributes)) {
      if (!['offset', 'stop-color', 'stop-opacity', 'style'].includes(attribute.name)) {stop.setAttribute(attribute.name, attribute.value);}
    }
  });
  current.replaceWith(replacement);
}

function replacePatternPreset(element: Element, paint: PaintProperty, preset: string): void {
  if (!PATTERN_PRESETS.includes(preset as (typeof PATTERN_PRESETS)[number])) {throw new PPTElementEditError('VALUE', '图案预设不受支持');}
  renderPresetPatternPreview(requirePattern(element, paint), preset);
}

function setPatternColor(
  element: Element,
  paint: PaintProperty,
  property: 'data-pptx-fg' | 'data-pptx-bg',
  value: ElementEditorValue,
): void {
  const pattern = requirePattern(element, paint);
  const color = validateColorValue(element, value);

  if (pattern.hasAttribute('data-pptx-pattern') || pattern.getAttribute('data-ppt-editor-pattern-preview') === '1') {
    renderPresetPatternPreview(pattern, pattern.getAttribute('data-pptx-pattern') ?? 'ltUpDiag', {
      [property === 'data-pptx-fg' ? 'foreground' : 'background']: color,
    });

    return;
  }
  const children = Array.from(pattern.children).filter(
    child => !['desc', 'metadata', 'style', 'title'].includes(child.localName),
  );
  const readPaint = (child: Element, name: 'fill' | 'stroke') =>
    (child as SVGElement).style?.getPropertyValue(name) || child.getAttribute(name) || '';
  const background = children.find(
    child => child.localName === 'rect' && readPaint(child, 'fill') && readPaint(child, 'fill') !== 'none',
  );
  const writePaint = (child: Element, name: 'fill' | 'stroke') => {
    child.setAttribute(name, color);
    (child as SVGElement).style?.removeProperty(name);
  };

  if (property === 'data-pptx-bg') {
    if (!background) {throw new PPTElementEditError('VALUE', '当前图案预览缺少背景图形，无法同步背景颜色');}
    writePaint(background, 'fill');
  } else {
    let updated = 0;

    for (const child of children) {
      for (const name of ['fill', 'stroke'] as const) {
        const current = readPaint(child, name).trim().toLowerCase();

        if (!current || current === 'none' || (child === background && name === 'fill')) {continue;}
        writePaint(child, name);
        updated++;
      }
    }
    if (!updated) {throw new PPTElementEditError('VALUE', '当前图案预览缺少前景图形，无法同步前景颜色');}
  }
  pattern.setAttribute(property, color);
}

function setStopCount(definition: Element, count: number): void {
  const stops = Array.from(definition.children).filter(child => child.localName === 'stop');

  if (!Number.isInteger(count) || count < 2 || count > MAX_STOPS) {throw new PPTElementEditError('VALUE', `渐变节点数量必须是 2 到 ${MAX_STOPS} 的整数`);}
  while (stops.length > count) {
    stops.pop()?.remove();
  }
  while (stops.length < count) {
    const previous = stops.at(-1);
    let insertedBefore = false;
    const clone =
      (previous?.cloneNode(true) as Element | undefined) ??
      definition.ownerDocument.createElementNS(SVG_NAMESPACE, 'stop');

    clone.removeAttribute('id');
    if (!previous) {
      clone.setAttribute('offset', '0');
      clone.setAttribute('stop-color', '#FFFFFF');
    } else {
      const before = stops.at(-2);
      const previousOffset = normalizedGradientNumber(previous.getAttribute('offset')) ?? 0;
      const beforeOffset = normalizedGradientNumber(before?.getAttribute('offset') ?? null);
      const start = beforeOffset ?? 0;
      const insertBeforePrevious = beforeOffset !== undefined && start < previousOffset && previousOffset >= 1;
      const offset = insertBeforePrevious
        ? (start + previousOffset) / 2
        : previousOffset < 1
          ? (previousOffset + 1) / 2
          : previousOffset;

      clone.setAttribute('offset', String(Number(offset.toFixed(6))));
      if (insertBeforePrevious) {
        definition.insertBefore(clone, previous);
        insertedBefore = true;
      }
    }
    if (!clone.parentNode) {definition.append(clone);}
    stops.splice(insertedBefore ? stops.length - 1 : stops.length, 0, clone);
  }
  validateStopOrder(definition);
}

function bindingTargets(element: Element, binding: ElementEditorHandlerBinding): Element[] {
  const { paint } = parseBinding(binding);
  const definition = currentDefinition(element, paint);

  return definition ? [definition] : [];
}

const readValue = (
  element: Element,
  binding: ElementEditorHandlerBinding,
): { value: ElementEditorValue; disabledReason?: string; mixed?: boolean } => {
  const { paint, path } = parseBinding(binding);
  const definition = currentDefinition(element, paint);

  if (!definition) {return { value: null, disabledReason: '当前对象没有可编辑的填充资源' };}
  const kind = paintKind(element, paint);

  if (path === 'kind') {return { value: kind ?? null };}
  if (path === 'stop.count') {
return kind === 'pattern'
      ? { value: null, disabledReason: '图案没有渐变节点' }
      : { value: paintStops(element, paint).length };
}
  if (/^stop\.\d+\.delete$/.test(path)) {
return {
      value: paintStops(element, paint)[stopIndex(path)!] ? 'keep' : null,
    };
}
  if (path === 'pattern.preset') {
return kind === 'pattern'
      ? { value: definition.getAttribute('data-pptx-pattern') ?? 'ltUpDiag' }
      : { value: null, disabledReason: '当前资源不是图案' };
}
  if (path === 'pattern.fg') {
return kind === 'pattern'
      ? { value: patternColors(definition).foreground }
      : { value: null, disabledReason: '当前资源不是图案' };
}
  if (path === 'pattern.bg') {
return kind === 'pattern'
      ? { value: patternColors(definition).background }
      : { value: null, disabledReason: '当前资源不是图案' };
}
  if (path === 'pattern.textImageFill') {
return kind === 'pattern'
      ? { value: definition.getAttribute('data-pptx-text-image-fill') ?? 'none' }
      : { value: null, disabledReason: '当前资源不是图案' };
}

  if (/^linear\.(x1|y1|x2|y2)$/.test(path)) {
    if (kind !== 'linearGradient') {return { value: null, disabledReason: '当前资源不是线性渐变' };}
    const name = path.slice('linear.'.length);
    const fallback = name === 'x2' ? 1 : 0;

    return { value: gradientCoordinate(definition.getAttribute(name), fallback) };
  }
  if (/^radial\.(cx|cy|r|fx|fy)$/.test(path)) {
    if (kind !== 'radialGradient') {return { value: null, disabledReason: '当前资源不是径向渐变' };}
    const name = path.slice('radial.'.length);
    const fallback = name === 'r' ? 0.5 : 0.5;

    return { value: gradientCoordinate(definition.getAttribute(name), fallback) };
  }

  const index = stopIndex(path);

  if (index !== undefined) {
    const stop = paintStops(element, paint)[index];

    if (!stop) {return { value: null, disabledReason: '渐变节点不存在' };}
    if (path.endsWith('.offset')) {return { value: normalizedGradientNumber(stop.getAttribute('offset')) ?? 0 };}
    if (path.endsWith('.color')) {
      const value = stopColor(stop);
      const color = resolvePaintColor(stop, value);

      if (!color) {return { value };}
      const alpha = Number((color.alpha * stopOpacity(stop)).toFixed(6));

      return {
        value: alpha === 1 ? value : `rgba(${color.red}, ${color.green}, ${color.blue}, ${alpha})`,
      };
    }

    return { value: stopOpacity(stop) };
  }

  return { value: null, disabledReason: '未知的填充资源字段' };
};

const validateValue: NonNullable<ElementEditorFieldHandler['validate']> = (element, value, binding) => {
  const { paint, path } = parseBinding(binding);
  const definition = currentDefinition(element, paint);

  if (!definition) {return '当前对象没有可编辑的填充资源';}
  try {
    if (path === 'kind') {
      if (!['linearGradient', 'radialGradient', 'pattern'].includes(String(value))) {return '只支持线性渐变、径向渐变或图案';}
      if (paint === 'stroke' && value === 'pattern') {return '描边不支持图案填充';}

      return undefined;
    }
    if (path === 'stop.count') {
      const count = Number(value);

      if (!Number.isInteger(count) || count < 2 || count > MAX_STOPS) {return `渐变节点数量必须是 2 到 ${MAX_STOPS} 的整数`;}

      return undefined;
    }
    if (/^stop\.\d+\.delete$/.test(path)) {
      const stop = paintStops(element, paint)[stopIndex(path)!];

      if (!stop) {return '渐变节点不存在';}

      return ['keep', 'delete'].includes(String(value)) ? undefined : '渐变节点删除操作无效';
    }
    if (path === 'pattern.preset') {
return PATTERN_PRESETS.includes(String(value) as (typeof PATTERN_PRESETS)[number])
        ? undefined
        : '图案预设不受支持';
}
    if (path === 'pattern.fg' || path === 'pattern.bg') {
      validateColorValue(element, value);

      return undefined;
    }
    if (path === 'pattern.textImageFill') {return ['none', 'stretch', 'tile'].includes(String(value)) ? undefined : '文字图片填充只支持 stretch 或 tile';}
    if (path.startsWith('linear.')) {
      const number = assertNumber(value, '线性渐变坐标', -0.105, 1.105);
      const name = path.slice('linear.'.length);
      const current = new Map(
        ['x1', 'y1', 'x2', 'y2'].map(property => [
          property,
          gradientCoordinate(definition.getAttribute(property), property === 'x2' ? 1 : 0),
        ]),
      );

      current.set(name, number);

      return current.get('x1') === current.get('x2') && current.get('y1') === current.get('y2')
        ? '线性渐变端点不能重合'
        : undefined;
    }
    if (path.startsWith('radial.')) {
      assertNumber(value, '径向渐变坐标', 0, 1);

      return undefined;
    }
    const index = stopIndex(path);

    if (index !== undefined) {
      const stop = paintStops(element, paint)[index];

      if (!stop) {return '渐变节点不存在';}
      if (path.endsWith('.offset')) {
        const offset = assertNumber(value, '渐变节点位置', 0, 1);
        const stops = paintStops(element, paint);
        const previous = stops[index - 1];
        const next = stops[index + 1];
        const previousOffset = normalizedGradientNumber(previous?.getAttribute('offset') ?? null);
        const nextOffset = normalizedGradientNumber(next?.getAttribute('offset') ?? null);

        if (
          (previousOffset !== undefined && offset < previousOffset) ||
          (nextOffset !== undefined && offset > nextOffset)
        ) {return '渐变节点位置必须保持非递减顺序';}
      }
      if (path.endsWith('.color')) {
        validateColorValue(element, value);
      }
      if (path.endsWith('.opacity')) {assertNumber(value, '渐变节点透明度', 0, 1);}
    }

    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : '填充资源值无效';
  }
};

const applyValue: ElementEditorFieldHandler['apply'] = (element, value, binding, context) => {
  assertEditable(element);
  const { paint, path } = parseBinding(binding);
  const root = (element).ownerSVGElement;
  const original = currentDefinition(element, paint);
  const parent = original?.parentElement ?? root;

  if (!parent) {throw new PPTElementEditError('TARGET', '当前页面没有可编辑资源定义');}
  const undo = captureElementEditorSnapshot([element, parent], context);

  try {
    if (path === 'pattern.textImageFill' && value === 'none') {
      if (!['text', 'tspan'].includes(element.localName) || !original?.hasAttribute('data-pptx-text-image-fill')) {throw new PPTElementEditError('TARGET', '当前文字没有图片填充');}
      setLocalReference(element, paint, null);

      return { undo, redo: captureElementEditorSnapshot([element, parent], context) };
    }
    const editable = ensureEditableLocalDefinition(element, paint, PAINT_TAGS);
    const definition = editable?.definition ?? requireDefinition(element, paint);

    if (path === 'kind') {
      const nextKind = String(value) as PaintKind;

      if (nextKind === 'pattern') {
        if (definition.localName !== 'pattern') {throw new PPTElementEditError('VALUE', '请通过填充资源选择器新建图案');}
      } else {
        replaceGradientKind(element, paint, nextKind);
      }
    } else if (path === 'stop.count') {
      setStopCount(requireGradient(element, paint), Number(value));
    } else if (/^stop\.\d+\.delete$/.test(path)) {
      const stops = paintStops(element, paint);
      const index = stopIndex(path)!;

      if (!stops[index]) {throw new PPTElementEditError('TARGET', '渐变节点不存在');}
      if (stops.length <= 2) {throw new PPTElementEditError('VALUE', '渐变至少需要保留两个节点');}
      if (value === 'delete') {stops[index].remove();}
    } else if (path === 'pattern.preset') {
      replacePatternPreset(element, paint, String(value));
    } else if (path === 'pattern.fg' || path === 'pattern.bg') {
      setPatternColor(element, paint, path === 'pattern.fg' ? 'data-pptx-fg' : 'data-pptx-bg', value);
    } else if (path === 'pattern.textImageFill') {
      if (!['text', 'tspan'].includes(element.localName)) {throw new PPTElementEditError('TARGET', '文字图片填充只能用于文字对象');}
      const pattern = requirePattern(element, paint);

      if (!pattern.hasAttribute('data-pptx-text-image-fill')) {throw new PPTElementEditError('TARGET', '当前文字没有图片填充');}
      pattern.setAttribute('data-pptx-text-image-fill', String(value));
    } else if (path.startsWith('linear.')) {
      requireGradient(element, paint).setAttribute(
        path.slice('linear.'.length),
        String(Number(assertNumber(value, '线性渐变坐标', -0.105, 1.105).toFixed(6))),
      );
      validateStopOrder(requireGradient(element, paint));
    } else if (path.startsWith('radial.')) {
      requireGradient(element, paint).setAttribute(
        path.slice('radial.'.length),
        String(Number(assertNumber(value, '径向渐变坐标', 0, 1).toFixed(6))),
      );
      validateStopOrder(requireGradient(element, paint));
    } else {
      const index = stopIndex(path);

      if (index === undefined) {throw new PPTElementEditError('ATTRIBUTE', '未知的填充资源字段');}
      const stop = paintStops(element, paint)[index];

      if (!stop) {throw new PPTElementEditError('TARGET', '渐变节点不存在');}
      if (path.endsWith('.offset')) {
        stop.setAttribute('offset', String(Number(assertNumber(value, '渐变节点位置', 0, 1).toFixed(6))));
        validateStopOrder(requireGradient(element, paint));
      } else if (path.endsWith('.color')) {
        const color = valueString(value).trim();

        validateElementAttribute(stop, 'stop-color', color);
        const parsed = resolvePaintColor(stop, color);
        const opaque = parsed
          ? `#${[parsed.red, parsed.green, parsed.blue]
              .map(channel => channel.toString(16).padStart(2, '0'))
              .join('')
              .toUpperCase()}`
          : color;

        writeStopAttribute(stop, 'stop-color', opaque);
        if (parsed && Math.abs(stopOpacity(stop) - parsed.alpha) > 0.000001) {
          writeStopAttribute(stop, 'stop-opacity', String(Number(parsed.alpha.toFixed(6))));
        }
      } else {
        writeStopAttribute(
          stop,
          'stop-opacity',
          String(Number(assertNumber(value, '渐变节点透明度', 0, 1).toFixed(6))),
        );
      }
    }

    const finalDefinition = localDefinition(element, paint, PAINT_TAGS) ?? definition;

    if (finalDefinition.localName === 'pattern') {
      const reason = patternPresetReason(finalDefinition);

      if (reason) {throw new PPTElementEditError('VALUE', reason);}
    } else {
      validateStopOrder(finalDefinition);
    }

    return { undo, redo: captureElementEditorSnapshot([element, parent], context) };
  } catch (error) {
    undo();
    throw error;
  }
};

export const PPT_PAINT_FIELD_HANDLER: ElementEditorFieldHandler = {
  targets: bindingTargets,
  read: readValue,
  validate: validateValue,
  apply: applyValue,
};

export function paintTextImageFillOptions(): { label: string; value: string }[] {
  return [
    { label: '无', value: 'none' },
    { label: '拉伸', value: 'stretch' },
    { label: '平铺', value: 'tile' },
  ];
}
