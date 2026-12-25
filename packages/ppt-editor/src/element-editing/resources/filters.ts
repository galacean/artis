const NON_VISUAL_TAGS = new Set(['desc', 'metadata', 'style', 'title']);
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const OPACITY = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(%?)$/;
const ALLOWED_PRIMITIVES = new Set([
  'fedropshadow',
  'fegaussianblur',
  'feoffset',
  'feflood',
  'fecomposite',
  'femerge',
  'femergenode',
  'fecomponenttransfer',
  'fefunca',
]);

function visualChildren(element: Element): Element[] {
  return Array.from(element.children).filter(child => !NON_VISUAL_TAGS.has(child.localName));
}

function effectAttribute(element: Element, name: string): string | null {
  const style = element.getAttribute('style') ?? '';
  const match = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(style);

  return match?.[1]?.trim() ?? element.getAttribute(name);
}

function finiteAttribute(element: Element, name: string): boolean {
  const value = element.getAttribute(name);

  if (value === null) {return true;}
  const values = value.trim().split(/\s+/);

  return values.every(part => NUMBER.test(part) && Number.isFinite(Number(part)));
}

function opacityAttribute(element: Element, name: string, fallback: number): number | undefined {
  const raw = effectAttribute(element, name);

  if (raw === null || raw.trim() === '') {return fallback;}
  const match = OPACITY.exec(raw.trim());

  if (!match) {return undefined;}
  const number = Number(match[1]) / (match[2] ? 100 : 1);

  return Number.isFinite(number) && number >= 0 && number <= 1 ? number : undefined;
}

function alphaTransfers(filter: Element): Element[] {
  return Array.from(filter.querySelectorAll('*')).filter(
    element => element.localName.toLowerCase() === 'fefunca',
  );
}

function transferOpacity(nodes: readonly Element[]): number {
  return nodes.reduce((opacity, node) => opacity * Number(node.getAttribute('slope') ?? 1), 1);
}

export type FilterEffect = {
  kind: 'shadow' | 'glow';
  color: string;
  opacity: number;
  dx: number;
  dy: number;
  stdDeviation: number;
};

export function effectFieldReason(filter: Element, key: string): string | undefined {
  const children = visualChildren(filter);
  const has = (name: string) => children.some(child => child.localName.toLowerCase() === name);
  const shadow = has('fedropshadow');
  const paintCount = children.filter(child =>
    ['fedropshadow', 'feflood'].includes(child.localName.toLowerCase()),
  ).length;
  const offsetCount = children.filter(child =>
    ['fedropshadow', 'feoffset'].includes(child.localName.toLowerCase()),
  ).length;

  if ((key === 'color' || key === 'opacity') && paintCount > 1) {return '当前滤镜包含多个颜色节点，无法确定修改范围';}
  if ((key === 'kind' || key === 'dx' || key === 'dy') && offsetCount > 1) {return '当前滤镜包含多个偏移节点，无法确定修改范围';}
  if ((key === 'kind' || key === 'dx' || key === 'dy') && !shadow && !has('feoffset')) {return '当前滤镜没有独立的偏移节点';}
  if (key === 'color' && !shadow && !has('feflood')) {return '当前滤镜没有独立的颜色节点';}
  if (key === 'opacity' && !shadow && !has('feflood')) {
    if (!alphaTransfers(filter).length) {return '当前滤镜没有独立的透明度节点';}
  }

  return undefined;
}

export function readFilterEffect(filter: Element): FilterEffect | undefined {
  if (filterContractReason(filter)) {return undefined;}
  const children = visualChildren(filter);
  const dropShadow = children.find(child => child.localName.toLowerCase() === 'fedropshadow');
  const transfers = alphaTransfers(filter);
  const slope = transferOpacity(transfers);

  if (dropShadow) {
    const shadow = dropShadow;
    const dx = Number(shadow.getAttribute('dx') ?? 0);
    const dy = Number(shadow.getAttribute('dy') ?? 0);
    const stdDeviation = Number(shadow.getAttribute('stdDeviation') ?? 0);
    const opacity = opacityAttribute(shadow, 'flood-opacity', 1);

    if (opacity === undefined) {return undefined;}

    return {
      kind: Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9 ? 'glow' : 'shadow',
      color: effectAttribute(shadow, 'flood-color') ?? '#000000',
      opacity: opacity * slope,
      dx,
      dy,
      stdDeviation,
    };
  }

  const blur = children.find(child => child.localName.toLowerCase() === 'fegaussianblur');
  const offset = children.find(child => child.localName.toLowerCase() === 'feoffset');
  const flood = children.find(child => child.localName.toLowerCase() === 'feflood');

  if (!blur) {return undefined;}
  const opacity = flood ? opacityAttribute(flood, 'flood-opacity', 0.3) : transfers.length ? 1 : 0.3;
  const dx = Number(offset?.getAttribute('dx') ?? 0);
  const dy = Number(offset?.getAttribute('dy') ?? 0);
  const stdDeviation = Number(blur.getAttribute('stdDeviation') ?? 0);

  if (
    opacity === undefined ||
    !Number.isFinite(slope) ||
    slope < 0 ||
    slope > 1 ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    !Number.isFinite(stdDeviation)
  ) {return undefined;}

  return {
    kind: Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9 ? 'glow' : 'shadow',
    color: flood ? (effectAttribute(flood, 'flood-color') ?? '#000000') : '#000000',
    opacity: opacity * slope,
    dx,
    dy,
    stdDeviation,
  };
}

export function writeFilterEffect(filter: Element, effect: FilterEffect): void {
  for (const child of visualChildren(filter)) {child.remove();}
  const document = filter.ownerDocument;
  const shadow = document.createElementNS('http://www.w3.org/2000/svg', 'feDropShadow');

  shadow.setAttribute('dx', String(Number(effect.dx.toFixed(6))));
  shadow.setAttribute('dy', String(Number(effect.dy.toFixed(6))));
  shadow.setAttribute('stdDeviation', String(Number(effect.stdDeviation.toFixed(6))));
  shadow.setAttribute('flood-color', effect.color);
  shadow.setAttribute('flood-opacity', String(Number(effect.opacity.toFixed(6))));
  filter.append(shadow);
  filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
}

export function updateFilterEffect(
  filter: Element,
  effect: FilterEffect,
  changed: readonly ('color' | 'opacity' | 'dx' | 'dy' | 'stdDeviation')[],
): void {
  const children = visualChildren(filter);
  const find = (name: string) => children.find(child => child.localName.toLowerCase() === name);
  const shadow = find('fedropshadow');
  const blur = shadow ?? find('fegaussianblur');
  const offset = shadow ?? find('feoffset');
  const flood = shadow ?? find('feflood');
  const functions = alphaTransfers(filter);
  const set = (target: Element, name: string, value: string) => {
    target.setAttribute(name, value);
    (target as SVGElement).style?.removeProperty(name);
  };
  const number = (value: number) => String(Number(value.toFixed(6)));

  if (changed.includes('stdDeviation')) {
    if (!blur) {throw new Error('当前滤镜没有可编辑的模糊参数');}
    set(blur, 'stdDeviation', number(effect.stdDeviation));
  }
  for (const key of ['dx', 'dy'] as const) {
    if (!changed.includes(key)) {continue;}
    if (!offset) {
      if (Math.abs(effect[key]) > 1e-9) {throw new Error('当前滤镜没有独立的偏移节点，无法保留原有效果地修改偏移');}
      continue;
    }
    set(offset, key, number(effect[key]));
  }
  if (changed.includes('color')) {
    if (!flood) {throw new Error('当前滤镜没有独立的颜色节点，无法保留原有效果地修改颜色');}
    set(flood, 'flood-color', effect.color);
  }
  if (changed.includes('opacity')) {
    if (flood) {
      const slope = transferOpacity(functions);

      if (slope <= 0 || effect.opacity > slope + 1e-9) {
        if (slope === 0 && effect.opacity === 0) {return;}
        throw new Error('当前滤镜的透明度传递限制了该值，无法保留原有效果地修改');
      }
      set(flood, 'flood-opacity', number(effect.opacity / slope));
    } else if (functions.length) {
      const remaining = transferOpacity(functions.slice(1));

      if (remaining <= 0 || effect.opacity > remaining + 1e-9) {
        if (remaining === 0 && effect.opacity === 0) {return;}
        throw new Error('当前滤镜的透明度传递限制了该值，无法保留原有效果地修改');
      }
      set(functions[0], 'slope', number(effect.opacity / remaining));
    } else {
      throw new Error('当前滤镜没有独立的透明度节点，无法保留原有效果地修改');
    }
  }
}

export function createEffectFilter(document: Document, id: string, kind: 'shadow' | 'glow'): Element {
  const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');

  filter.id = id;
  filter.setAttribute('x', '-25%');
  filter.setAttribute('y', '-25%');
  filter.setAttribute('width', '150%');
  filter.setAttribute('height', '150%');
  writeFilterEffect(filter, {
    kind,
    color: kind === 'glow' ? '#38BDF8' : '#000000',
    opacity: kind === 'glow' ? 0.45 : 0.1,
    dx: 0,
    dy: kind === 'glow' ? 0 : 6,
    stdDeviation: kind === 'glow' ? 6 : 8,
  });

  return filter;
}

export function filterContractReason(filter: Element): string | undefined {
  if (filter.localName !== 'filter') {
    return '资源不是滤镜定义';
  }
  const primitiveUnits = filter.getAttribute('primitiveUnits');

  if (primitiveUnits !== null && primitiveUnits !== 'userSpaceOnUse') {return '效果滤镜 primitiveUnits 只支持 userSpaceOnUse';}
  for (const child of Array.from(filter.querySelectorAll('*'))) {
    if (!ALLOWED_PRIMITIVES.has(child.localName.toLowerCase())) {return `效果包含不支持的 ${child.localName} 原语`;}
  }
  const nodes = Array.from(filter.querySelectorAll('*'));
  const effects = nodes.filter(node => ['fedropshadow', 'fegaussianblur'].includes(node.localName.toLowerCase()));

  if (effects.length === 0) {return '效果必须包含 feDropShadow 或 feGaussianBlur';}
  if (effects.length > 1) {return '一个效果滤镜只能包含一个阴影或发光原语';}
  const effect = effects[0];
  const effectTag = effect.localName.toLowerCase();

  if (effectTag === 'fedropshadow') {
    // dx/dy default to 0 per SVG spec; only stdDeviation is mandatory.
    if (!effect.hasAttribute('stdDeviation')) {return '阴影必须显式声明 stdDeviation';}
    if (!finiteAttribute(effect, 'stdDeviation')) {return '阴影参数必须是有限数值';}
    if (Number(effect.getAttribute('stdDeviation')) <= 0) {return '阴影模糊半径必须大于零';}
    // Validate dx/dy when present (optional per spec)
    for (const name of ['dx', 'dy']) {
      if (effect.hasAttribute(name) && !finiteAttribute(effect, name)) {return '阴影参数必须是有限数值';}
    }
    // flood-opacity defaults to 1 per SVG spec; validate only when present
    if (effect.getAttribute('flood-opacity') !== null || effectAttribute(effect, 'flood-opacity') !== null) {
      if (opacityAttribute(effect, 'flood-opacity', 1) === undefined) {return '效果 flood-opacity 必须在 0 到 1 之间';}
    }

    return undefined;
  }
  // feGaussianBlur path
  for (const name of ['dx', 'dy', 'stdDeviation']) {
    if (!finiteAttribute(effect, name)) {return '效果参数必须是有限数值';}
  }
  if (!effect.hasAttribute('stdDeviation')) {return '高斯模糊必须显式声明 stdDeviation';}
  if (effect.getAttribute('edgeMode') !== null) {return '高斯模糊 edgeMode 不受支持';}
  if (Number(effect.getAttribute('stdDeviation')) <= 0) {return '高斯模糊半径必须大于零';}
  for (const node of nodes) {
    const tag = node.localName.toLowerCase();

    if (tag === 'feoffset') {
      if (!finiteAttribute(node, 'dx') || !finiteAttribute(node, 'dy')) {return '偏移参数必须是有限数值';}
    } else if (tag === 'feflood') {
      if (effectAttribute(node, 'flood-opacity') === null) {return '效果发光图必须显式声明 flood-opacity';}
      if (opacityAttribute(node, 'flood-opacity', 1) === undefined) {return '效果 flood-opacity 必须在 0 到 1 之间';}
    } else if (tag === 'fefunca') {
      if (node.getAttribute('type') !== 'linear') {return '效果透明度传递必须使用 type="linear"';}
      if (!node.hasAttribute('slope')) {return '效果透明度传递必须显式声明 slope';}
      const slope = Number(node.getAttribute('slope'));

      if (!Number.isFinite(slope) || slope < 0 || slope > 1) {return '效果透明度 slope 必须在 0 到 1 之间';}
      if (node.hasAttribute('intercept')) {return '效果透明度 intercept 不受支持';}
    }
  }

  return undefined;
}
