import { PPTElementEditError } from '../../types';
import { computedStyleValue, getPPTBaselineSource, stylesheetMayAffect, writeAttribute } from '../svg-attributes';
import { rootSVG, SVG_NAMESPACE, restoreAttributes } from '../svg-elements';

const NON_VISUAL_TAGS = new Set(['desc', 'metadata', 'style', 'title']);
const URL_REFERENCE = /^url\(\s*(['"]?)#([\w:.-]+)\1\s*\)$/i;
const resourceOrigins = new WeakMap<Element, Element>();
const sharedClipDefinitions = new WeakSet<Element>();
const REFERENCE_PROPERTIES = [
  'fill',
  'stroke',
  'filter',
  'clip-path',
  'mask',
  'marker-start',
  'marker-mid',
  'marker-end',
];
const PATTERN_VISUAL_PROPERTIES = [
  'color', 'display', 'visibility', 'opacity', 'fill', 'fill-opacity', 'fill-rule',
  'clip-rule', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'vector-effect', 'filter',
  'clip-path', 'mask', 'transform', 'transform-origin', 'overflow', 'x', 'y', 'width',
  'height', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'font-family', 'font-size', 'font-style',
  'font-weight', 'letter-spacing', 'text-anchor', 'text-decoration', 'paint-order', 'shape-rendering',
];

/** Extract resource references from the URL(...) value in an SVG. */
export function readUrlReference(value: string | null | undefined): string | undefined {
  return URL_REFERENCE.exec(value?.trim() ?? '')?.[2];
}

function ownReferenceValue(element: Element, property: string): string {
  return (
    (element as SVGElement).style?.getPropertyValue(property) ||
    element.getAttribute(property) ||
    ''
  ).trim();
}

export function referenceValue(element: Element, property: string): string {
  const computed = ['fill', 'stroke'].includes(property)
    ? computedStyleValue(element, property)
    : undefined;

  if (computed) {return computed;}
  const inheritable = property === 'fill' || property === 'stroke';

  for (let current: Element | null = element; current; current = current.parentElement) {
    const value = ownReferenceValue(current, property);

    if (value && value.toLowerCase() !== 'inherit') {return value;}
    if (!inheritable && value.toLowerCase() !== 'inherit') {break;}
  }

  return '';
}

export function localDefinition(
  element: Element,
  property: string,
  expectedTags: readonly string[],
): Element | undefined {
  const id = readUrlReference(referenceValue(element, property));

  if (!id) {return undefined;}
  const root = rootSVG(element);
  const matches = root ? [root, ...Array.from(root.querySelectorAll('[id]'))].filter(candidate => candidate.id === id) : [];
  const definition = matches.length === 1 ? matches[0] : undefined;

  if (!root || !definition || !expectedTags.includes(definition.localName)) {return undefined;}
  if (root.isConnected && root.ownerDocument.getElementById(id) !== definition) {return undefined;}

  return definition.ownerDocument === element.ownerDocument &&
    (definition as unknown as SVGElement).ownerSVGElement === root
    ? definition
    : undefined;
}

function definitionReferences(root: Element, id: string): number {
  const reference = new RegExp(`url\\(\\s*(['"]?)#${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1\\s*\\)`, 'i');
  let count = 0;
  const owners = new Map<Element, Set<string>>();
  const add = (element: Element, property: string) => {
    const properties = owners.get(element) ?? new Set<string>();

    if (!properties.has(property)) {
      properties.add(property);
      owners.set(element, properties);
      count++;
    }
  };

  for (const element of [root, ...Array.from(root.querySelectorAll('*'))]) {
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name === 'style') {
        const inline = (element as SVGElement).style;

        if (inline) {
          for (const property of Array.from(inline)) {if (reference.test(inline.getPropertyValue(property))) {add(element, property);}}
        } else if (reference.test(attribute.value)) {add(element, attribute.name);}
      } else if (reference.test(attribute.value)) {add(element, attribute.name);}
    }
  }

  const document = root.ownerDocument;
  const view = root.isConnected && document.styleSheets.length ? document.defaultView : null;

  if (!view || count > 1) {return count;}
  for (const element of [root, ...Array.from(root.querySelectorAll('*'))]) {
    const style = view.getComputedStyle(element);

    for (const property of REFERENCE_PROPERTIES) {
      if (readUrlReference(style.getPropertyValue(property)) === id) {add(element, property);}
      if (count > 1) {return count;}
    }
  }

  return count;
}

export function uniqueDefinitionId(root: Element, original: string): string {
  const ids = new Set([root.id, ...Array.from(root.querySelectorAll('[id]'), element => element.id)]);

  if (root.isConnected) {
    for (const element of Array.from(root.ownerDocument.querySelectorAll('[id]'))) {ids.add(element.id);}
  }
  if (!ids.has(original)) {return original;}
  let index = 2;
  let candidate = `${original}-${index}`;

  while (ids.has(candidate)) {candidate = `${original}-${++index}`;}

  return candidate;
}

export function directDefs(root: Element): Element {
  const existing = Array.from(root.children).find(child => child.localName === 'defs');

  if (existing) {return existing;}
  const defs = root.ownerDocument.createElementNS(SVG_NAMESPACE, 'defs');

  root.insertBefore(defs, root.firstChild);

  return defs;
}

export function insertDefinition(root: Element, definition: Element): () => void {
  const existing = Array.from(root.children).find(child => child.localName === 'defs');
  const parent = existing ?? directDefs(root);

  parent.insertBefore(definition, parent.firstChild);

  return () => {
    definition.remove();
    if (!existing && !parent.childElementCount) {parent.remove();}
  };
}

export function setLocalReference(element: Element, property: string, id: string | null): void {
  if (
    (property === 'fill' || property === 'stroke') &&
    element.ownerDocument.defaultView &&
    stylesheetMayAffect(element, property)
  ) {
    const restore = restoreAttributes(element, [property, 'style']);

    try {
      writeAttribute(element as SVGElement, property, id ? `url(#${id})` : null);
      if (!id && readUrlReference(referenceValue(element, property))) {writeAttribute(element as SVGElement, property, 'none');}
    } catch (error) {
      restore();
      throw error;
    }

    return;
  }
  if (id) {element.setAttribute(property, `url(#${id})`);} else {element.removeAttribute(property);}
  (element as SVGElement).style?.removeProperty(property);
  if (!id && readUrlReference(referenceValue(element, property))) {
    element.setAttribute(property, 'none');
  }
}

export type EditableLocalDefinition = {
  definition: Element;
  undo: () => void;
};

/** Check if two resources reference the same source. */
export function samePPTResourceOrigin(current: Element, baseline: Element): boolean {
  if (current.localName !== baseline.localName) {return false;}
  const source = getPPTBaselineSource(baseline);
  const origin = resourceOrigins.get(current) ?? current;

  return source ? origin === source : origin.id === baseline.id;
}

/** Preserve the authored resource identity when a conflict requires a private copy. */
export function inheritPPTResourceOrigin(copy: Element, original: Element): void {
  resourceOrigins.set(copy, resourceOrigins.get(original) ?? original);
}

function preserveClonedStyles(original: Element, clone: Element): void {
  const document = original.ownerDocument;
  const view = original.isConnected && document.styleSheets.length
    ? document.defaultView
    : null;

  if (!view) {return;}
  const originals = [original, ...Array.from(original.querySelectorAll('*'))];
  const copies = [clone, ...Array.from(clone.querySelectorAll('*'))];
  const gradient = ['linearGradient', 'radialGradient'].includes(original.localName);

  for (let index = 0; index < originals.length; index++) {
    const source = originals[index];
    const copy = copies[index];

    if (gradient && source.localName === 'stop') {
      for (const property of ['stop-color', 'stop-opacity']) {
        const expected = view.getComputedStyle(source).getPropertyValue(property).trim();
        const current = view.getComputedStyle(copy).getPropertyValue(property).trim();

        if (expected && current !== expected) {
          writeAttribute(copy as SVGElement, property, expected);
          if (view.getComputedStyle(copy).getPropertyValue(property).trim() !== expected) {throw new PPTElementEditError('VALUE', '渐变节点样式无法安全复制');}
        }
      }
    } else if (original.localName === 'pattern') {
      const sourceStyle = view.getComputedStyle(source);
      const copyStyle = view.getComputedStyle(copy);

      if (PATTERN_VISUAL_PROPERTIES.some(
        property => sourceStyle.getPropertyValue(property) !== copyStyle.getPropertyValue(property),
      )) {throw new PPTElementEditError('VALUE', '图案样式依赖原资源，无法安全复制');}
    }
  }
}

/**
 * Resource edits are object-local unless the definition is already shared.
 * A shared definition is cloned before the first field write so editing one
 * selected object never mutates unrelated objects silently.
 */
export function ensureEditableLocalDefinition(
  element: Element,
  property: string,
  expectedTags: readonly string[],
): EditableLocalDefinition | undefined {
  const definition = localDefinition(element, property, expectedTags);
  const root = rootSVG(element);

  if (!definition || !root || !definition.id) {return definition ? { definition, undo: () => {} } : undefined;}
  const references = definitionReferences(root, definition.id);

  if (property === 'clip-path' && references > 1) {sharedClipDefinitions.add(definition);}
  if (
    readUrlReference(ownReferenceValue(element, property)) === definition.id &&
    references <= 1 &&
    !sharedClipDefinitions.has(definition)
  ) {
    const restore = restoreAttributes(element, [property, 'style']);

    return { definition, undo: restore };
  }

  const clone = definition.cloneNode(true) as Element;

  clone.id = uniqueDefinitionId(root, definition.id);
  for (const descendant of Array.from(clone.querySelectorAll('[id]'))) {descendant.removeAttribute('id');}
  definition.parentNode?.insertBefore(clone, definition.nextSibling);
  const previousReference = element.getAttribute(property);
  const previousStyle = element.getAttribute('style');

  try {
    preserveClonedStyles(definition, clone);
    setLocalReference(element, property, clone.id);
    resourceOrigins.set(clone, resourceOrigins.get(definition) ?? definition);
  } catch (error) {
    clone.remove();
    throw error;
  }

  return {
    definition: clone,
    undo: () => {
      clone.remove();
      if (previousReference === null) {element.removeAttribute(property);} else {element.setAttribute(property, previousReference);}
      if (previousStyle === null) {element.removeAttribute('style');} else {element.setAttribute('style', previousStyle);}
    },
  };
}

export function visualChildren(element: Element): Element[] {
  return Array.from(element.children).filter(child => !NON_VISUAL_TAGS.has(child.localName));
}
