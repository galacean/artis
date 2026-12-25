import { hasPPTNativeProtection, rootSVG } from '../svg-elements';

const XLINK = 'http://www.w3.org/1999/xlink';
const USE_TARGET_TAGS = new Set([
  'symbol',
  'g',
  'use',
  'rect',
  'circle',
  'ellipse',
  'line',
  'path',
  'polygon',
  'polyline',
  'text',
  'image',
]);
const USE_ASPECT_RATIOS = new Set([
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
]);
const FORBIDDEN_METADATA_PREFIXES = [
  'data-pptx-authoring',
  'data-pptx-object',
  'data-pptx-prst',
  'data-pptx-frame',
  'data-pptx-av-',
  'data-pptx-layer',
  'data-pptx-replace-with',
  'data-pptx-replacement-',
  'data-pptx-import-source',
  'data-pptx-fallback-',
  'data-pptx-native',
  'data-pptx-visual-status',
  'data-pptx-route-status',
  'data-pptx-placeholder',
];
const MAX_DEPTH = 64;
const MAX_INSTANCES = 10_000;

function normalizedAspectRatio(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);

  if (parts[0] === 'defer') {parts.shift();}

  return parts.join(' ');
}

function href(element: Element): { value: string; reason?: string } {
  const direct = element.getAttribute('href')?.trim() ?? '';
  const legacy = element.getAttributeNS(XLINK, 'href')?.trim() ?? '';

  if (direct && legacy && direct !== legacy) {return { value: '', reason: 'use 的 href 与 xlink:href 必须一致' };}

  return { value: direct || legacy };
}

export function useReferenceId(element: Element): string {
  const reference = href(element);

  return /^#([\w:.-]+)$/.exec(reference.value)?.[1] ?? '';
}

function forbiddenMetadata(element: Element): string | undefined {
  return Array.from(element.attributes)
    .map(attribute => attribute.name)
    .find(name => FORBIDDEN_METADATA_PREFIXES.some(prefix => name === prefix || name.startsWith(`${prefix}-`)));
}

function subtreeMetadata(element: Element): string | undefined {
  const direct = forbiddenMetadata(element);

  if (direct) {return direct;}
  for (const descendant of Array.from(element.querySelectorAll('*'))) {
    const metadata = forbiddenMetadata(descendant);

    if (metadata) {return metadata;}
  }

  return undefined;
}

function duplicateIds(root: Element): Set<string> {
  const seen = new Set<string>();
  const duplicate = new Set<string>();

  for (const node of [root, ...Array.from(root.querySelectorAll('[id]'))]) {
    const id = node.getAttribute('id');

    if (!id) {continue;}
    if (seen.has(id)) {duplicate.add(id);} else {seen.add(id);}
  }

  return duplicate;
}

function numericAttribute(element: Element, name: string, required = false): number | null | undefined {
  const raw = element.getAttribute(name);

  if (raw === null) {return required ? undefined : null;}
  const match = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(?:px)?\s*$/.exec(raw);
  const value = match ? Number(match[1]) : NaN;

  return Number.isFinite(value) ? value : undefined;
}

function symbolReason(symbol: Element, use: Element): string | undefined {
  const viewBox = (symbol.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);

  if (viewBox.length !== 4 || viewBox.some(value => !Number.isFinite(value)) || viewBox[2] <= 0 || viewBox[3] <= 0) {return '调用的 symbol 必须有有效 viewBox';}
  for (const name of ['width', 'height']) {
    const value = numericAttribute(use, name, true);

    if (value === undefined || value === null || value <= 0) {return '调用 symbol 的 use 必须声明正宽高';}
  }
  const aspect = symbol.getAttribute('preserveAspectRatio');

  if (aspect !== null && !USE_ASPECT_RATIOS.has(normalizedAspectRatio(aspect))) {return 'symbol 只支持 meet 对齐或 none，不支持 slice';}
  if (symbol.hasAttribute('refX') || symbol.hasAttribute('refY')) {return 'symbol 不支持 refX/refY';}

  return undefined;
}

function validateUse(
  use: Element,
  root: SVGSVGElement,
  duplicates: Set<string>,
  stack: readonly string[],
  counter: { value: number },
  proposed?: { element: Element; value: string },
): string | undefined {
  counter.value++;
  if (counter.value > MAX_INSTANCES) {return 'use 引用实例超过 10000 个';}
  if (stack.length >= MAX_DEPTH) {return 'use 引用链超过 64 层';}
  if (use.hasAttribute('data-icon')) {return undefined;}
  const reference = proposed?.element === use ? { value: proposed.value } : href(use);

  if (reference.reason) {return reference.reason;}
  if (!reference.value || reference.value === 'none') {return '嵌套 use 必须声明页面内引用';}
  for (const name of ['x', 'y', 'width', 'height']) {
    if (numericAttribute(use, name) === undefined) {return `use 的 ${name} 必须是有限的 SVG 数值`;}
  }
  const id = /^#([\w:.-]+)$/.exec(reference.value)?.[1];

  if (!id) {return 'use 只能引用当前页面的 #id';}
  if (duplicates.has(id)) {return `use 引用的 #${id} 存在重复 id`;}
  const target = root.ownerDocument.getElementById(id) as SVGElement | null;

  if (!target || !USE_TARGET_TAGS.has(target.localName)) {return '页面中不存在受支持的引用对象';}
  if (target !== root && target.ownerSVGElement !== root) {return '引用对象必须定义在当前页面';}
  if (hasPPTNativeProtection(target)) {return 'use 引用对象包含受保护的原生内容';}
  if (target === use) {return '不能引用自身';}
  if (stack.includes(id)) {return 'use 引用链存在循环';}
  if (use.id && duplicates.has(use.id)) {return `use 实例存在重复 id ${use.id}`;}
  for (const node of [target, ...Array.from(target.querySelectorAll('[id]'))]) {
    const duplicateId = node.getAttribute('id');

    if (duplicateId && duplicates.has(duplicateId)) {
      return `use 引用子树存在重复 id ${duplicateId}`;
    }
  }
  const metadata = forbiddenMetadata(use) || subtreeMetadata(target);

  if (metadata) {return `use 引用内容包含受保护的 PPT 结构数据（${metadata}）`;}
  if (target.localName === 'symbol') {
    const reason = symbolReason(target, use);

    if (reason) {return reason;}
  }
  const nextStack = [...stack, id];

  if (target.localName === 'use') {return validateUse(target, root, duplicates, nextStack, counter, proposed);}
  for (const nested of Array.from(target.querySelectorAll('use'))) {
    if (nested.getAttribute('data-icon') !== null) {continue;}
    const reason = validateUse(nested, root, duplicates, nextStack, counter, proposed);

    if (reason) {return reason;}
  }

  return undefined;
}

export function useContractReason(element: Element): string | undefined {
  if (element.localName !== 'use') {return '资源不是 use 实例';}
  const root = rootSVG(element);

  if (!root) {return 'use 不属于 SVG 页面';}
  const result = validateUse(element, root, duplicateIds(root), [], { value: 0 });

  return result;
}

export function useReferenceReason(element: Element, value: string): string | undefined {
  const id = value.trim();

  if (!id || id === 'none') {return undefined;}
  if (!/^[\w:.-]+$/.test(id)) {return '引用 ID 无效';}
  if (element.localName !== 'use') {return '资源不是 use 实例';}
  const root = rootSVG(element);

  if (!root) {return 'use 不属于 SVG 页面';}

  return validateUse(element, root, duplicateIds(root), [], { value: 0 }, { element, value: `#${id}` });
}

/** Filter choices with the same rules used when applying a use reference. */
export function validPPTUseReferenceIds(element: Element, ids: readonly string[]): string[] {
  if (element.localName !== 'use') {return [];}
  const root = rootSVG(element);

  if (!root) {return [];}
  const duplicates = duplicateIds(root);

  return ids.filter(id =>
    /^[\w:.-]+$/.test(id) &&
    !validateUse(element, root, duplicates, [], { value: 0 }, { element, value: `#${id}` }),
  );
}
