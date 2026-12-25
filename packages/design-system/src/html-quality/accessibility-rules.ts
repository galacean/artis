import { selectAll } from 'css-select';
import { isTag } from 'domhandler';
import type { Element } from 'domhandler';
import { normalizeText } from './collector';
import type { HtmlQualityCollector } from './collector';
import { referencedTextOf } from './dom';
import type { HtmlDocumentIndex } from './dom';

const INTERACTIVE_CONTROLS = new Set(['input', 'select', 'textarea', 'button']);
const IGNORED_INPUT_TYPES = new Set(['hidden', 'submit', 'reset']);
const SELF_NAMED_INPUT_TYPES = new Set(['button', 'image']);

export function inspectMainLandmark (index: HtmlDocumentIndex, collector: HtmlQualityCollector): void {
  if (!index.visibleElements.some(element => element.name === 'main' || element.attribs.role === 'main')) {
    collector.add(
      'main-landmark',
      'warning',
      'The page has no main landmark.',
      'Wrap the primary page content in main or identify its main landmark.',
      'index.html',
      '<body>',
    );
  }
}

function hasAccessibleControlName (element: Element, text: string, index: HtmlDocumentIndex): boolean {
  if (element.attribs['aria-label']?.trim()) { return true; }

  const labelIds = (element.attribs['aria-labelledby'] ?? '').split(/\s+/).filter(Boolean);

  if (labelIds.some(id => {
    const referenced = index.byId.get(id);

    return Boolean(referenced && normalizeText(referencedTextOf(referenced)));
  })) {
    return true;
  }

  if (element.name === 'button') {
    const hasInnerLabel = selectAll('img[alt], svg title', element.children)
      .some(node => isTag(node) && (Boolean(node.attribs.alt?.trim()) || normalizeText(index.textOf(node)).length > 0));

    if (text.length > 0 || hasInnerLabel) { return true; }
  }

  if (
    element.name === 'input'
    && SELF_NAMED_INPUT_TYPES.has(element.attribs.type ?? '')
    && Boolean(element.attribs.value?.trim() || element.attribs.alt?.trim())
  ) {
    return true;
  }

  if (element.attribs.id && index.labelsFor.has(element.attribs.id)) { return true; }

  let parent = element.parent;

  while (parent && isTag(parent)) {
    if (parent.name === 'label' && normalizeText(index.textOf(parent)).length > 0) { return true; }
    parent = parent.parent;
  }

  return Boolean(element.attribs.title?.trim());
}

export function inspectElementAccessibility (
  element: Element,
  text: string,
  index: HtmlDocumentIndex,
  collector: HtmlQualityCollector,
): void {
  if (element.name === 'img' && element.attribs.alt === undefined && element.attribs.role !== 'presentation') {
    collector.add(
      'image-alt',
      'warning',
      'An image has no alternative text.',
      'Describe informative images; use empty alt text for decorative images.',
      'index.html',
      `<img src="${element.attribs.src ?? ''}">`,
    );
  }

  if (
    INTERACTIVE_CONTROLS.has(element.name)
    && !(element.name === 'input' && IGNORED_INPUT_TYPES.has(element.attribs.type ?? ''))
    && !hasAccessibleControlName(element, text, index)
  ) {
    collector.add(
      'control-label',
      'warning',
      'A form control may lack an accessible name.',
      'Provide a visible associated label or an accessible name.',
      'index.html',
      `<${element.name}${element.attribs.id ? ` id="${element.attribs.id}"` : ''}>`,
    );
  }
}
