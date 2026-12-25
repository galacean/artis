/** Cross-render process to parse HTML elements with unique CSS selector descriptions. */
export type HtmlElementLocator = {
  /** Element positioning using CSS selectors. */
  selector: string;
}

/** Configure the search range for HTML element positioning descriptions. */
export type CreateHtmlElementLocatorOptions = {
  /** Limit the search scope to the root selector. */
  rootSelector?: string;
}

const RUNTIME_CLASSES = new Set([
  'sdk-selected',
  'artis-html-element-target-hovered',
  'artis-html-element-target-selected',
]);

const PREFERRED_ATTRIBUTES = [
  'data-edit-id',
  'data-testid',
  'data-test-id',
  'data-test',
  'aria-label',
  'name',
  'role',
  'alt',
  'title',
] as const;

/** Escape quotes and backslashes in CSS strings. @param value Original attribute value */
function cssStringEscape (value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Create a secure singleton selector. @param document The document to which the selector belongs. @param value The class name. */
function classSelector (document: Document, value: string): string {
  const escape = document.defaultView?.CSS?.escape;

  return escape
    ? `.${escape(value)}`
    : `[class~="${cssStringEscape(value)}"]`;
}

/** Read nodes that match the selector. Returns an empty array if no matching nodes are found. @param document The document to query @param selector The CSS selector to match */
function queryAll (document: Document, selector: string): Element[] {
  try {
    return Array.from(document.querySelectorAll(selector));
  } catch {
    return [];
  }
}

/** Verify uniqueness within the specified root range. @param element Target node @param selector CSS selector @param root Root node */
function uniquelySelects (
  element: Element,
  selector: string,
  root: Element,
): boolean {
  const matches = queryAll(element.ownerDocument, selector);

  return (element === root || root.contains(element)) &&
    matches.length === 1 && matches[0] === element;
}

/** Prioritize using unique IDs or semantic properties to locate the element. @param element The target node @param root The root node of the range */
function uniqueSemanticSelector (
  element: Element,
  root: Element,
): string | undefined {
  const document = element.ownerDocument;

  if (element.id) {
    const escape = document.defaultView?.CSS?.escape;
    const selector = escape
      ? `#${escape(element.id)}`
      : `[id="${cssStringEscape(element.id)}"]`;

    if (uniquelySelects(element, selector, root)) {
      return selector;
    }
  }
  for (const name of PREFERRED_ATTRIBUTES) {
    const value = element.getAttribute(name)?.trim();

    if (!value) {
      continue;
    }
    const selector = `${element.localName}[${name}="${cssStringEscape(value)}"]`;

    if (uniquelySelects(element, selector, root)) {
      return selector;
    }
  }

  return undefined;
}

/** Calculate the index of the sibling node with the same label. @param element The target node. */
function indexOfType (element: Element): number {
  let index = 1;
  let sibling = element.previousElementSibling;

  while (sibling) {
    if (sibling.localName === element.localName) {
      index += 1;
    }
    sibling = sibling.previousElementSibling;
  }

  return index;
}

/** Construct the fragment to exclude the temporary class name of the editor. @param element The target node. */
function readableSegment (element: Element): string {
  const document = element.ownerDocument;
  const classes = Array.from(element.classList)
    .filter(name => name && !RUNTIME_CLASSES.has(name) && !name.startsWith('artis-'))
    .slice(0, 3);
  const classesSelector = classes.map(name => classSelector(document, name)).join('');
  const siblingsOfType = element.parentElement
    ? Array.from(element.parentElement.children)
      .filter(sibling => sibling.localName === element.localName)
    : [];
  const nth = siblingsOfType.length > 1
    ? `:nth-of-type(${indexOfType(element)})`
    : '';

  return `${element.localName}${classesSelector}${nth}`;
}

/** Construct the path from the root node to the target node. @param element The target node @param root The root node @param rootSelector The root selector */
function structuralSelector (
  element: Element,
  root: Element,
  rootSelector: string,
): string {
  const parts: string[] = [];
  let current: Element | null = element;

  while (current && current !== root) {
    parts.unshift(readableSegment(current));
    current = current.parentElement;
  }
  if (current !== root) {
    throw new Error(`HTML element locator root does not contain target: ${rootSelector}`);
  }

  return parts.length ? `${rootSelector} > ${parts.join(' > ')}` : rootSelector;
}

/** Create a selector for a unique HTML node. @param element The target node @param options Root node configuration */
export function createHtmlElementLocator (
  element: Element,
  options: CreateHtmlElementLocatorOptions = {},
): HtmlElementLocator {
  const document = element.ownerDocument;
  const rootSelector = options.rootSelector || 'body';
  const roots = queryAll(document, rootSelector);

  if (roots.length !== 1 || (roots[0] !== element && !roots[0].contains(element))) {
    throw new Error(`HTML element locator root must uniquely contain target: ${rootSelector}`);
  }
  const root = roots[0];
  const semantic = uniqueSemanticSelector(element, root);
  const selector = semantic || structuralSelector(element, root, rootSelector);

  if (!uniquelySelects(element, selector, root)) {
    throw new Error('Unable to create a unique CSS selector for HTML element');
  }

  return { selector };
}

/** Parse the unique node, returning null if there are missing or multiple matches. @param document The query document @param locator Node location information */
export function resolveHtmlElementLocator (
  document: Document,
  locator: HtmlElementLocator,
): Element | null {
  const matches = queryAll(document, locator.selector);

  return matches.length === 1 ? matches[0] : null;
}
