import { computedStyleValue, validateElementAttribute } from '../../svg-attributes';

const NUMBER = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(%?)$/;
const LINEAR_MIN = -0.105;
const LINEAR_MAX = 1.105;

function normalized(value: string | null, fallback: number): number | undefined {
  if (value === null || value.trim() === '') {return fallback;}
  const match = NUMBER.exec(value.trim());

  if (!match) {return undefined;}
  const parsed = Number(match[1]);
  const ratio = match[2] ? parsed / 100 : parsed;

  return Number.isFinite(ratio) && ratio >= 0 && ratio <= 1 ? ratio : undefined;
}

function linearCoordinate(value: string | null, fallback: number): number | undefined {
  if (value === null || value.trim() === '') {return fallback;}
  const match = NUMBER.exec(value.trim());

  if (!match) {return undefined;}
  const parsed = Number(match[1]);
  const coordinate = match[2] ? parsed / 100 : parsed;

  return Number.isFinite(coordinate) && coordinate >= LINEAR_MIN && coordinate <= LINEAR_MAX ? coordinate : undefined;
}

function styleValue(element: Element, name: string): string | null {
  const style = element.getAttribute('style') ?? '';
  const match = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(style);
  const authored = match?.[1]?.trim() ?? element.getAttribute(name) ?? null;

  return authored === null ? null : computedStyleValue(element, name) ?? authored;
}

export function gradientContractReason(gradient: Element): string | undefined {
  if (!['linearGradient', 'radialGradient'].includes(gradient.localName)) {
    return '资源不是受支持的渐变定义';
  }
  if (
    gradient.getAttribute('href') ||
    gradient.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ||
    gradient.hasAttribute('gradientTransform') ||
    gradient.hasAttribute('spreadMethod')
  ) {
    return '渐变不能继承引用、使用 gradientTransform 或 spreadMethod';
  }
  const units = gradient.getAttribute('gradientUnits') ?? 'objectBoundingBox';

  if (units !== 'objectBoundingBox') {return '渐变只支持 objectBoundingBox';}
  const stops = Array.from(gradient.children).filter(child => child.localName === 'stop');

  if (stops.length < 2) {return '渐变至少需要两个 stop';}
  let previous = -Infinity;

  for (const stop of stops) {
    const offset = normalized(stop.getAttribute('offset'), 0);
    const color = styleValue(stop, 'stop-color');

    if (offset === undefined || offset < 0 || offset > 1 || offset < previous) {
      return '渐变 offset 必须按 0 到 1 有序排列';
    }
    if (!color || color.trim().toLowerCase() === 'none') {return '渐变 stop 必须声明颜色';}
    try {
      validateElementAttribute(stop, 'stop-color', color);
    } catch {
      return '渐变 stop 颜色无效';
    }
    const opacity = styleValue(stop, 'stop-opacity');

    if (opacity !== null) {
      const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(%?)$/.exec(opacity);
      const value = match ? Number(match[1]) / (match[2] ? 100 : 1) : NaN;

      if (!Number.isFinite(value) || value < 0 || value > 1) {return '渐变 stop 透明度必须在 0 到 1 之间';}
    }
    previous = offset;
  }
  if (gradient.localName === 'linearGradient') {
    const x1 = linearCoordinate(gradient.getAttribute('x1'), 0);
    const y1 = linearCoordinate(gradient.getAttribute('y1'), 0);
    const x2 = linearCoordinate(gradient.getAttribute('x2'), 1);
    const y2 = linearCoordinate(gradient.getAttribute('y2'), 0);

    if ([x1, y1, x2, y2].some(value => value === undefined) || (x1 === x2 && y1 === y2)) {
      return '线性渐变端点必须是两个不同的有效坐标';
    }
  } else {
    const cx = normalized(gradient.getAttribute('cx'), 0.5);
    const cy = normalized(gradient.getAttribute('cy'), 0.5);
    const r = normalized(gradient.getAttribute('r'), 0.5);
    const fx = normalized(gradient.getAttribute('fx'), cx ?? 0.5);
    const fy = normalized(gradient.getAttribute('fy'), cy ?? 0.5);

    if (
      [cx, cy, r, fx, fy].some(value => value === undefined) ||
      r === undefined ||
      fx === undefined ||
      fy === undefined ||
      r <= 0 ||
      (fx - 0.5) ** 2 + (fy - 0.5) ** 2 > 0.25 + 1e-5
    ) {
      return '径向渐变焦点必须位于以 0.5,0.5 为圆心、0.5 为半径的规范范围内';
    }
  }

  return undefined;
}
