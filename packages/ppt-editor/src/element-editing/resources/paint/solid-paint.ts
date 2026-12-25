import { validateElementAttribute, writeAttribute } from '../../svg-attributes';
import { parseSolidTextPaint } from '../../text/text-elements';

export function inheritedPaintOpacity(element: Element, property: 'fill' | 'stroke'): number {
  const name = `${property}-opacity`;
  const computed =
    element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue(name) ?? '';
  let raw = element.ownerDocument.styleSheets.length ? computed : '';

  for (let current: Element | null = element; current && !raw; current = current.parentElement) {
    raw =
      ((current as SVGElement).style?.getPropertyValue(name) ?? '') ||
      (current.getAttribute(name) ?? '');
    if (raw === 'inherit') {raw = '';}
  }
  if (!raw) {raw = computed || '1';}
  const opacity = raw.trim().endsWith('%')
    ? Number.parseFloat(raw) / 100
    : Number.parseFloat(raw);

  return Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
}

export function paintWithOpacity(element: Element, property: 'fill' | 'stroke', raw: string): string {
  const computed = element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue(property) ?? '';
  const color = parseSolidTextPaint(raw) ?? parseSolidTextPaint(computed);

  if (!color) {return raw;}
  const alpha = Number((color.alpha * inheritedPaintOpacity(element, property)).toFixed(6));

  return alpha < 1 ? `rgba(${color.red}, ${color.green}, ${color.blue}, ${alpha})` : raw;
}

export function solidPaint(element: Element, value: string) {
  const direct = parseSolidTextPaint(value);

  if (direct) {return { color: direct, alpha: direct.alpha };}
  const probe = element.ownerDocument.createElementNS(
    'http://www.w3.org/1999/xhtml',
    'span',
  );

  probe.style.color = value;
  const normalized = probe.style.color.trim();
  const color = parseSolidTextPaint(normalized);

  if (color) {return { color, alpha: color.alpha };}
  if (
    /^[a-z]+$/i.test(normalized) &&
    !/^(?:currentcolor|inherit|initial|unset|revert)$/i.test(normalized)
  ) {return { color: undefined, alpha: 1 };}

  return undefined;
}

export function writeSolidPaint(element: SVGElement, property: 'fill' | 'stroke', value: string): boolean {
  const paint = solidPaint(element, value);

  if (!paint) {return false;}
  const { color, alpha } = paint;
  const opaque =
    alpha === 1 || !color
      ? value
      : `#${[color.red, color.green, color.blue]
          .map(channel => channel.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase()}`;
  const opacity = String(Number(alpha.toFixed(6)));

  validateElementAttribute(element, property, opaque);
  validateElementAttribute(element, `${property}-opacity`, opacity);
  writeAttribute(element, property, opaque);
  if (Math.abs(inheritedPaintOpacity(element, property) - alpha) > 0.000001) {
    writeAttribute(element, `${property}-opacity`, opacity);
  }

  return true;
}
