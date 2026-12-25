import { captureElementEditorSnapshot } from '@galacean/design-system/element-editor';
import type { ElementMutationOptions } from '@galacean/design-system/element-editor';
import { PPTElementEditError } from '../types';
import { getPPTBaselineSource, writeAttribute } from '../element-editing/svg-attributes';
import { findPageBackground, isCreatedPageBackground } from './page-svg';
import { localDefinition, readUrlReference, referenceValue } from '../element-editing/resources/resource-definitions';
import { parseSolidTextPaint } from '../element-editing/text/text-elements';

const NON_VISUAL = new Set(['defs', 'desc', 'metadata', 'style', 'title']);
const PAINTS = ['linearGradient', 'radialGradient', 'pattern'];

function firstVisual(parent: Element, except?: Element): Element | undefined {
  return Array.from(parent.children).find(
    child => child !== except && !NON_VISUAL.has(child.localName),
  );
}

function existedAtBaseline(element: Element, originalRoot: Element): boolean {
  return [originalRoot, ...Array.from(originalRoot.querySelectorAll('*'))].some(
    original => getPPTBaselineSource(original) === element,
  );
}

function samePaint(first: string, second: string): boolean {
  const firstReference = readUrlReference(first);
  const secondReference = readUrlReference(second);

  if (firstReference !== undefined || secondReference !== undefined) {return firstReference === secondReference;}
  const a = parseSolidTextPaint(first);
  const b = parseSolidTextPaint(second);

  return a && b
    ? a.red === b.red && a.green === b.green && a.blue === b.blue && Math.abs(a.alpha - b.alpha) < 0.000001
    : first.trim().toLowerCase() === second.trim().toLowerCase();
}

/** Restore the original background of the page while preserving any edits made to the page. */
export function restorePPTPageBackground(
  root: Element,
  originalRoot: Element,
  options?: ElementMutationOptions,
): void {
  if (getPPTBaselineSource(originalRoot) !== root) {throw new PPTElementEditError('TARGET', '页面已变化，无法还原背景类型');}
  const original = findPageBackground(originalRoot);
  const current = findPageBackground(root);

  if (!original) {
    if (current && (!isCreatedPageBackground(current) || existedAtBaseline(current, originalRoot))) {throw new PPTElementEditError('TARGET', '当前背景属于原有页面对象，无法安全还原');}
    current?.remove();

    return;
  }

  const source = getPPTBaselineSource(original);
  const originalParent = original.parentElement;
  const parent = originalParent && getPPTBaselineSource(originalParent);

  if (!source || !parent || (parent !== root && !root.contains(parent))) {throw new PPTElementEditError('TARGET', '原背景所在的位置已变化，无法还原');}
  if (source.isConnected && (!root.contains(source) || source.parentElement !== parent)) {throw new PPTElementEditError('TARGET', '原背景已移动，无法还原');}
  if (
    current && current !== source &&
    (!isCreatedPageBackground(current) || existedAtBaseline(current, originalRoot))
  ) {throw new PPTElementEditError('TARGET', '当前背景属于原有页面对象，无法安全还原');}
  if (
    source.id &&
    [root, ...Array.from(root.querySelectorAll('[id]'))].some(
      element => element !== source && element !== current && element.id === source.id,
    )
  ) {throw new PPTElementEditError('TARGET', '原背景的对象标识已被占用，无法还原');}
  const rootLayer = parent === root ? source : parent;
  const firstLayer = firstVisual(root, current !== source ? current : undefined);

  if (parent !== root && firstLayer !== rootLayer) {throw new PPTElementEditError('TARGET', '原背景所在的图层已变化，无法还原');}
  if (source.isConnected && firstLayer !== rootLayer) {throw new PPTElementEditError('TARGET', '原背景所在的图层已变化，无法还原');}
  if (parent !== root && firstVisual(parent, source) && !source.isConnected) {throw new PPTElementEditError('TARGET', '原背景组合中已有其他内容，无法还原');}

  const originalPaint = referenceValue(original, 'fill') || 'black';
  const reference = readUrlReference(originalPaint);

  if (reference !== undefined) {
    const definition = localDefinition(original, 'fill', PAINTS);
    const sourceDefinition = definition && getPPTBaselineSource(definition);
    const matches = [root, ...Array.from(root.querySelectorAll('[id]'))].filter(
      element => element.id === reference,
    );

    if (!sourceDefinition || matches.length !== 1 || matches[0] !== sourceDefinition) {throw new PPTElementEditError('TARGET', '原背景使用的填充资源已变化，无法还原');}
  }

  const undo = captureElementEditorSnapshot([root, source], options);

  try {
    if (current && current !== source) {current.remove();}
    if (!source.isConnected) {parent.insertBefore(source, firstVisual(parent) ?? null);}
    const originalFill = original.getAttribute('fill');

    if (originalFill === null) {source.removeAttribute('fill');} else {source.setAttribute('fill', originalFill);}
    const originalStyle = (original as SVGElement).style;
    const style = (source as SVGElement).style;
    const inlineFill = originalStyle.getPropertyValue('fill');

    if (inlineFill) {style.setProperty('fill', inlineFill, originalStyle.getPropertyPriority('fill'));} else {style.removeProperty('fill');}
    if (!style.length && !original.hasAttribute('style')) {source.removeAttribute('style');}
    if (!samePaint(originalPaint, referenceValue(source, 'fill') || 'black')) {writeAttribute(source as SVGElement, 'fill', originalPaint);}
    if (!samePaint(originalPaint, referenceValue(source, 'fill') || 'black')) {throw new PPTElementEditError('VALUE', '原背景填充被样式覆盖，无法还原');}
  } catch (error) {
    undo();
    throw error;
  }
}
