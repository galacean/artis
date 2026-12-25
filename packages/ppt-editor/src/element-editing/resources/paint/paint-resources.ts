import { SVG_NAMESPACE } from '../../svg-elements';
import { computedStyleValue } from '../../svg-attributes';
import { localDefinition } from '../resource-definitions';
import { renderPresetPatternPreview } from './pattern-preview';

const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

export type PaintProperty = 'fill' | 'stroke';
export type PaintKind = 'linearGradient' | 'radialGradient' | 'pattern';

export const PATTERN_PRESETS = [
  'smGrid',
  'lgGrid',
  'dotGrid',
  'ltUpDiag',
  'ltDnDiag',
  'dkUpDiag',
  'dkDnDiag',
  'wdUpDiag',
  'wdDnDiag',
  'dashUpDiag',
  'dashDnDiag',
  'diagCross',
  'horz',
  'vert',
  'ltHorz',
  'ltVert',
  'dkHorz',
  'dkVert',
  'narHorz',
  'narVert',
  'dashHorz',
  'dashVert',
  'cross',
  'pct5',
  'pct10',
  'pct20',
  'pct25',
  'pct30',
  'pct40',
  'pct50',
  'pct60',
  'pct70',
  'pct75',
  'pct80',
  'pct90',
  'smCheck',
  'lgCheck',
  'smConfetti',
  'lgConfetti',
  'horzBrick',
  'diagBrick',
  'weave',
  'plaid',
  'trellis',
  'zigZag',
  'wave',
  'sphere',
  'divot',
  'shingle',
  'solidDmnd',
  'openDmnd',
  'dotDmnd',
] as const;

const PAINT_DEFINITION_TAGS = ['linearGradient', 'radialGradient', 'pattern'] as const;
const NUMBER = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(%?)$/;

export function paintDefinition(element: Element, property: PaintProperty): Element | undefined {
  return localDefinition(element, property, PAINT_DEFINITION_TAGS);
}

export function paintKind(element: Element, property: PaintProperty): PaintKind | undefined {
  const definition = paintDefinition(element, property);

  return definition && PAINT_DEFINITION_TAGS.includes(definition.localName as (typeof PAINT_DEFINITION_TAGS)[number])
    ? (definition.localName as PaintKind)
    : undefined;
}

export function paintStops(element: Element, property: PaintProperty): Element[] {
  const definition = paintDefinition(element, property);

  if (!definition || !['linearGradient', 'radialGradient'].includes(definition.localName)) {return [];}

  return Array.from(definition.children).filter(child => child.localName === 'stop');
}

export function paintStop(element: Element, property: PaintProperty, index: number): Element | undefined {
  return paintStops(element, property)[index];
}

export function normalizedGradientNumber(value: string | null): number | undefined {
  if (value === null || value.trim() === '') {return undefined;}
  const match = NUMBER.exec(value.trim());

  if (!match) {return undefined;}
  const number = Number(match[1]) / (match[2] ? 100 : 1);

  return Number.isFinite(number) ? number : undefined;
}

export function gradientCoordinate(value: string | null, fallback: number): number {
  return normalizedGradientNumber(value) ?? fallback;
}

export function stopColor(stop: Element): string {
  const style = stop.getAttribute('style') ?? '';
  const match = /(?:^|;)\s*stop-color\s*:\s*([^;]+)/i.exec(style);
  const authored = match?.[1] ?? stop.getAttribute('stop-color');

  return authored === null || authored === undefined
    ? ''
    : (computedStyleValue(stop, 'stop-color') ?? authored).trim();
}

export function stopOpacity(stop: Element): number {
  const style = stop.getAttribute('style') ?? '';
  const match = /(?:^|;)\s*stop-opacity\s*:\s*([^;]+)/i.exec(style);
  const raw = (computedStyleValue(stop, 'stop-opacity') ?? match?.[1] ?? stop.getAttribute('stop-opacity') ?? '1').trim();
  const percent = raw.endsWith('%');
  const number = Number.parseFloat(percent ? raw.slice(0, -1) : raw);

  return Number.isFinite(number) ? (percent ? number / 100 : number) : 1;
}

export function createGradient(
  document: Document,
  kind: 'linearGradient' | 'radialGradient',
  id: string,
  colors: readonly string[] = ['#FFFFFF', '#000000'],
): Element {
  const gradient = document.createElementNS(SVG_NAMESPACE, kind);

  gradient.id = id;
  gradient.setAttribute('gradientUnits', 'objectBoundingBox');
  if (kind === 'linearGradient') {
    gradient.setAttribute('x1', '0');
    gradient.setAttribute('y1', '0');
    gradient.setAttribute('x2', '1');
    gradient.setAttribute('y2', '0');
  } else {
    gradient.setAttribute('cx', '0.5');
    gradient.setAttribute('cy', '0.5');
    gradient.setAttribute('r', '0.5');
    gradient.setAttribute('fx', '0.5');
    gradient.setAttribute('fy', '0.5');
  }
  colors.forEach((color, index) => {
    const stop = document.createElementNS(SVG_NAMESPACE, 'stop');

    stop.setAttribute('offset', String(index / Math.max(1, colors.length - 1)));
    stop.setAttribute('stop-color', color);
    gradient.append(stop);
  });

  return gradient;
}

export function createPresetPattern(
  document: Document,
  id: string,
): Element {
  const preset = 'ltUpDiag';
  const foreground = '#000000';
  const background = '#FFFFFF';
  const pattern = document.createElementNS(SVG_NAMESPACE, 'pattern');

  pattern.id = id;
  pattern.setAttribute('data-pptx-fg', foreground);
  pattern.setAttribute('data-pptx-bg', background);
  renderPresetPatternPreview(pattern, preset);

  return pattern;
}

export function patternPresetReason(pattern: Element): string | undefined {
  if (pattern.localName !== 'pattern') {return '资源不是图案定义';}
  if (pattern.hasAttribute('patternTransform')) {return '图案定义不能使用 patternTransform';}
  const textImageFill = pattern.getAttribute('data-pptx-text-image-fill');

  if (textImageFill !== null) {
    if (!['stretch', 'tile'].includes(textImageFill)) {return '文字图片填充只支持 stretch 或 tile';}
    for (const name of ['data-pptx-pattern', 'data-pptx-fg', 'data-pptx-bg']) {
      if (pattern.hasAttribute(name)) {return `文字图片填充不能同时声明 ${name}`;}
    }
    const visualChildren = Array.from(pattern.children).filter(
      child => !['desc', 'metadata', 'style', 'title'].includes(child.localName),
    );

    if (
      visualChildren.length !== 1 ||
      visualChildren[0].localName !== 'image' ||
      visualChildren[0].namespaceURI !== SVG_NAMESPACE
    ) {return '文字图片填充必须只包含一个直接 SVG 图片';}
    const image = visualChildren[0];

    for (const name of ['clip-path', 'filter', 'fill-opacity', 'mask', 'opacity', 'style', 'transform']) {
      if (image.hasAttribute(name)) {return `文字图片填充的图片不能使用 ${name}`;}
    }
    for (const name of ['width', 'height']) {
      const raw = image.getAttribute(name)?.trim() ?? '';
      const match = /^([+]?(?:\d+(?:\.\d*)?|\.\d+))(?:px)?$/i.exec(raw);
      const value = match ? Number(match[1]) : NaN;

      if (!Number.isFinite(value) || value <= 0) {return `文字图片填充的图片必须声明正 ${name}`;}
    }
    const href = image.getAttribute('href') || image.getAttributeNS(XLINK_NAMESPACE, 'href') || '';
    const dataImage = /^data:image\//i.test(href);
    const otherScheme = /^[a-z][a-z0-9+.-]*:/i.test(href);

    if (!href.trim() || (!dataImage && otherScheme) || /^\/\//.test(href)) {return '文字图片填充必须使用项目本地图片或 data:image URI';}

    return undefined;
  }
  const preset = pattern.getAttribute('data-pptx-pattern');

  if (preset && !PATTERN_PRESETS.includes(preset as (typeof PATTERN_PRESETS)[number])) {return '图案预设不在 PowerPoint 支持列表中';}

  return undefined;
}
