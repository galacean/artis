import { PPTElementEditError } from '../../../types';
import { SVG_NAMESPACE } from '../../svg-elements';
import { PPT_PATTERN_MASKS } from './pattern-masks';
import { parseSolidTextPaint } from '../../text/text-elements';

const TILE_SIZE = String(32 / 3);
const NON_VISUAL = new Set(['desc', 'metadata', 'style', 'title']);

function paintOf(element: Element, name: 'fill' | 'stroke'): string {
  return ((element as SVGElement).style?.getPropertyValue(name) || element.getAttribute(name) || '').trim();
}

type PaintEntry = {
  element: Element;
  property: 'fill' | 'stroke';
  value: string;
  color: NonNullable<ReturnType<typeof parseSolidTextPaint>>;
  opacity: number;
};

function opacityOf(element: Element, property: string): number {
  const value = (
    (element as SVGElement).style?.getPropertyValue(property) ||
    element.getAttribute(property) ||
    ''
  ).trim();

  if (!value) {return 1;}
  const parsed = value.endsWith('%') ? Number(value.slice(0, -1)) / 100 : Number(value);

  return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 1;
}

export function patternColors(pattern: Element): { foreground: string; background: string } {
  const entries: PaintEntry[] = [];

  for (const element of Array.from(pattern.children)) {
    if (NON_VISUAL.has(element.localName)) {continue;}
    for (const property of ['fill', 'stroke'] as const) {
      const value = paintOf(element, property);
      const color = value && value !== 'none' ? resolvePaintColor(pattern, value) : undefined;

      if (color) {
entries.push({
          element,
          property,
          value,
          color,
          opacity: opacityOf(element, 'opacity') * opacityOf(element, `${property}-opacity`),
        });
}
    }
  }
  const fallbackBackground = entries.find(
    entry => entry.element.localName === 'rect' && entry.property === 'fill',
  );
  const fallbackForeground =
    entries.find(entry => entry.property === 'stroke') ??
    entries.find(entry => entry.property === 'fill' && entry !== fallbackBackground);
  const backgroundMetadata = pattern.getAttribute('data-pptx-bg');
  const foregroundMetadata = pattern.getAttribute('data-pptx-fg');

  function sameColor(entry: PaintEntry, value: string): boolean {
    const color = resolvePaintColor(pattern, value);

    return (
      !!color &&
      entry.color.red === color.red &&
      entry.color.green === color.green &&
      entry.color.blue === color.blue
    );
  }

  const backgroundSource = backgroundMetadata
    ? entries.find(
        entry =>
          entry.element.localName === 'rect' &&
          entry.property === 'fill' &&
          sameColor(entry, backgroundMetadata),
      )
    : fallbackBackground;
  const foregroundSource = foregroundMetadata
    ? (entries.find(entry => entry.property === 'stroke' && sameColor(entry, foregroundMetadata)) ??
      entries.find(
        entry =>
          entry.property === 'fill' && entry !== backgroundSource && sameColor(entry, foregroundMetadata),
      ))
    : fallbackForeground;

  function effectiveColor(metadata: string | null, source: PaintEntry | undefined, fallback: string): string {
    const value = metadata || source?.value || fallback;
    const color = resolvePaintColor(pattern, value);

    if (!color || !source) {return value;}
    // Combine opacity from the pattern metadata and drawing node to match export.
    const alpha = color.alpha * source.opacity * (metadata ? source.color.alpha : 1);

    if (Math.abs(alpha - color.alpha) < 0.000001) {return value;}

    return `rgba(${color.red}, ${color.green}, ${color.blue}, ${Number(alpha.toFixed(6))})`;
  }

  return {
    foreground: effectiveColor(foregroundMetadata, foregroundSource, '#000000'),
    background: effectiveColor(backgroundMetadata, backgroundSource, '#FFFFFF'),
  };
}

function maskPath(mask: string, level: string): string {
  const commands: string[] = [];

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8;) {
      if (mask[y * 8 + x] !== level) {
        x++;
        continue;
      }
      const start = x;

      while (x < 8 && mask[y * 8 + x] === level) {x++;}
      const width = x - start;

      commands.push(`M${start} ${y}h${width}v1h-${width}z`);
    }
  }

  return commands.join('');
}

export function resolvePaintColor(pattern: Element, value: string) {
  const parsed = parseSolidTextPaint(value);

  if (parsed) {return parsed;}
  const document = pattern.ownerDocument;
  const view = document.defaultView ?? (typeof window === 'undefined' ? null : window);
  const htmlDocument = view?.document ?? document;
  const probe = htmlDocument.createElementNS('http://www.w3.org/1999/xhtml', 'span');

  probe.style.color = value;
  const normalized = probe.style.color.trim();

  if (!normalized || /^(?:currentcolor|inherit|initial|unset|revert)$/i.test(normalized)) {return undefined;}
  const normalizedColor =
    parseSolidTextPaint(normalized) ?? parseSolidTextPaint(view?.getComputedStyle(probe).color || '');

  if (normalizedColor) {return normalizedColor;}
  if (!view?.CanvasRenderingContext2D) {return undefined;}
  const context = htmlDocument.createElement('canvas').getContext('2d');

  if (!context) {return undefined;}
  context.fillStyle = '#010203';
  context.fillStyle = normalized;
  const first = context.fillStyle;

  context.fillStyle = '#040506';
  context.fillStyle = normalized;

  return first === context.fillStyle ? parseSolidTextPaint(first) : undefined;
}

function halfTone(pattern: Element, foreground: string, background: string): string {
  const fg = resolvePaintColor(pattern, foreground);
  const bg = resolvePaintColor(pattern, background);

  if (!fg || !bg) {throw new PPTElementEditError('VALUE', '无法读取图案颜色，不能同步预览');}
  const channels = (['red', 'green', 'blue'] as const).map(channel =>
    Math.round((fg[channel] + bg[channel]) / 2),
  );
  const alpha = Number(((fg.alpha + bg.alpha) / 2).toFixed(6));

  return `rgba(${channels.join(', ')}, ${alpha})`;
}

/** Rebuild the SVG fallback from the native preset; PPTX keeps the same preset metadata. */
export function renderPresetPatternPreview(
  pattern: Element,
  preset: string,
  colors: Partial<{ foreground: string; background: string }> = {},
): void {
  const mask = PPT_PATTERN_MASKS[preset];

  if (!mask || mask.length !== 64 || /[^01h]/.test(mask)) {throw new PPTElementEditError('VALUE', '图案预设预览不受支持');}
  if (pattern.hasAttribute('data-pptx-text-image-fill')) {throw new PPTElementEditError('VALUE', '文字图片填充不能直接转换为图案预设');}
  const { foreground, background } = { ...patternColors(pattern), ...colors };
  const document = pattern.ownerDocument;
  const group = document.createElementNS(SVG_NAMESPACE, 'g');

  group.setAttribute('shape-rendering', 'crispEdges');
  const paths = (['0', '1', 'h'] as const).flatMap(level => {
    const d = maskPath(mask, level);

    if (!d) {return [];}
    const path = document.createElementNS(SVG_NAMESPACE, 'path');

    path.setAttribute('d', d);
    path.setAttribute(
      'fill',
      level === '0' ? background : level === 'h' ? halfTone(pattern, foreground, background) : foreground,
    );

    return [path];
  });

  for (const child of Array.from(pattern.children)) {
    if (!NON_VISUAL.has(child.localName)) {child.remove();}
  }
  pattern.removeAttribute('x');
  pattern.removeAttribute('y');
  pattern.removeAttribute('patternContentUnits');
  pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  pattern.setAttribute('viewBox', '0 0 8 8');
  pattern.setAttribute('width', TILE_SIZE);
  pattern.setAttribute('height', TILE_SIZE);
  pattern.setAttribute('data-pptx-pattern', preset);
  pattern.setAttribute('data-pptx-fg', foreground);
  pattern.setAttribute('data-pptx-bg', background);
  pattern.setAttribute('data-ppt-editor-pattern-preview', '1');
  // Direct child paints are also used by the exporter to infer opacity.
  // Keeping the disjoint preview paths in a group prevents multiplying alpha twice.
  group.append(...paths);
  pattern.append(group);
}
