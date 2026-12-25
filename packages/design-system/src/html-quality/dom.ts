import { selectAll } from 'css-select';
import { isTag, isText } from 'domhandler';
import type { AnyNode, Document, Element } from 'domhandler';
import { parse } from 'parse5';
import { adapter } from 'parse5-htmlparser2-tree-adapter';
import { normalizeText } from './collector';

const EXCLUDED_TAGS = new Set(['script', 'style', 'template', 'code', 'pre']);

export const HEADING_TAG = /^h[1-6]$/;

export function splitSelectorList (selector: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | undefined;

  for (let index = 0; index < selector.length; index += 1) {
    const ch = selector[index];

    if (quote !== undefined) {
      if (ch === '\\') { index += 1; } else if (ch === quote) { quote = undefined; }
      continue;
    }
    if (ch === '"' || ch === '\'') {
      quote = ch;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      const part = selector.slice(start, index).trim();

      if (part.length > 0) { parts.push(part); }
      start = index + 1;
    }
  }
  const tail = selector.slice(start).trim();

  if (tail.length > 0) { parts.push(tail); }

  return parts;
}

export function isEligibleElement (element: Element): boolean {
  let node: AnyNode | null = element;

  while (node && isTag(node)) {
    if (EXCLUDED_TAGS.has(node.name) || node.attribs.hidden !== undefined || node.attribs['aria-hidden'] === 'true') {
      return false;
    }
    node = node.parent;
  }

  return true;
}

export function referencedTextOf (node: AnyNode): string {
  if (isText(node)) { return node.data; }
  if (isTag(node) && EXCLUDED_TAGS.has(node.name)) { return ''; }

  return 'children' in node ? node.children.map(referencedTextOf).join(' ') : '';
}

export class HtmlDocumentIndex {
  readonly document: Document;
  readonly elements: Element[];
  readonly visibleElements: Element[];
  readonly byId: Map<string, Element>;
  readonly labelsFor: Set<string>;
  private readonly textCache = new Map<AnyNode, string>();

  constructor (html: string) {
    this.document = parse(html, { treeAdapter: adapter });
    this.elements = selectAll('*', this.document.children).filter(isTag);
    this.visibleElements = this.elements.filter(isEligibleElement);
    this.byId = new Map(this.elements.filter(element => element.attribs.id).map(element => [element.attribs.id, element]));
    this.labelsFor = new Set(
      this.visibleElements
        .filter(element => element.name === 'label' && normalizeText(this.textOf(element)).length > 0)
        .map(element => element.attribs.for),
    );
  }

  textOf (node: AnyNode): string {
    const cached = this.textCache.get(node);

    if (cached !== undefined) { return cached; }
    const value = isText(node)
      ? node.data
      : isTag(node) && !isEligibleElement(node)
        ? ''
        : 'children' in node
          ? node.children.map(child => this.textOf(child)).join(' ')
          : '';

    this.textCache.set(node, value);

    return value;
  }

  styleBlocks (): string[] {
    return this.elements
      .filter(element => element.name === 'style')
      .map(element => element.children.filter(isText).map(node => node.data).join(''));
  }

  selectHeadings (selector: string): Element[] {
    const matched = new Set<Element>();

    for (const part of splitSelectorList(selector)) {
      try {
        for (const node of selectAll(part, this.document.children)) {
          if (isTag(node) && HEADING_TAG.test(node.name) && isEligibleElement(node)) {
            matched.add(node);
          }
        }
      } catch { /* Runtime/pseudo selectors require browser inspection. */ }
    }

    return [...matched];
  }
}
