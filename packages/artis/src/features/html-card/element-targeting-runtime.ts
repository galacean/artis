import { createHtmlElementLocator } from './html-element-locator';
import type { HtmlElementLocator } from './html-element-locator';
import { matchesElementSelectionPolicy } from './element-selection-policy';
import type { HtmlElementSelectionPolicy } from './element-selection-policy';

const HTML_ELEMENT_TARGETING_RUNTIME_SOURCE = 'artis-html-element-targeting-runtime';
const HTML_ELEMENT_TARGETING_RUNTIME_SCRIPT_ID = 'artis-html-element-targeting-runtime-script';
const HTML_ELEMENT_TARGETING_RUNTIME_STYLE_ID = 'artis-html-element-targeting-runtime-style';
const HTML_ELEMENT_TARGETING_UI_SELECTOR = '[data-artis-element-targeting-ui]';

/** The complete selection result of the element that triggers the hit within an HTML card. */
export type HtmlElementTargetSelection = {
  /** Element attribute snapshot. */
  attributes: Record<string, string>;
  /** The bounding box of the element within the viewport. */
  boundingBox: DOMRectReadOnly;
  /** Current element capabilities and reasons for disabling interactions. */
  capabilities: {
    /** Allow selection. */
    canSelect: boolean;
    /** allow editing of styles. */
    canEditStyles: boolean;
    /** Is movement allowed. */
    canMove: boolean;
    /** Does the user allow resizing. */
    canResize: boolean;
    /** allow editing of text. */
    canEditText: boolean;
    /** Explanation for unsupported operation. */
    reasonIfDisabled?: string;
  };
  /** The DOM element that matches the selector. */
  element: Element;
  /** The stable ID assigned to the host element. */
  id?: string;
  /** The name of the UI element. */
  label: string;
  /** A locator for repositioning an element. */
  locator: HtmlElementLocator;
  /** Element selector. */
  selector?: string;
  /** The index of the element in the selection result. */
  selectorIndex?: number;
  /** The source file of the element. */
  sourceFile: string;
  /** Source version number. */
  sourceRevision?: number;
  /** Inline styles and computed styles snapshot. */
  styles: {
    /** Inline style. */
    inline: Record<string, string>;
    /** Browser computed styles. */
    computed: Record<string, string>;
  };
  /** Element name. */
  tagName: string;
  /** Element text content. */
  textContent: string | null;
}

/** The HTML card element emits a service event when it is hit. */
export type HtmlElementTargetingEvents = {
  /** Is the element activated by the session. */
  activate: HtmlElementTargetSelection;
  /** Pointer hover target changes. */
  hoverchange: HtmlElementTargetSelection | null;
  /** The selection of the target changes. */
  selectionchange: HtmlElementTargetSelection | null;
  /** The runtime is ready for execution. */
  ready: Document;
}

/** The HTML card element supports the event names recognized by the service. */
export type HtmlElementTargetingEventName = keyof HtmlElementTargetingEvents

type HtmlElementTargetingRuntimeTarget = {
  id?: string;
  sourceFile?: string;
  selector?: string;
  selectorIndex?: number;
}

type HtmlElementTargetingRuntimeMessage = {
  source: typeof HTML_ELEMENT_TARGETING_RUNTIME_SOURCE;
  target?: HtmlElementTargetingRuntimeTarget;
  type: 'html-element-targeting-activate' | 'html-element-targeting-hover' | 'html-element-targeting-ready' | 'html-element-targeting-select' | 'html-element-targeting-wheel';
  wheel?: HtmlElementTargetingWheelPayload;
}

type HtmlElementTargetingListener<K extends HtmlElementTargetingEventName> =
  (payload: HtmlElementTargetingEvents[K]) => void

type HtmlElementTargetingWheelPayload = {
  altKey: boolean;
  clientX: number;
  clientY: number;
  ctrlKey: boolean;
  deltaMode: number;
  deltaX: number;
  deltaY: number;
  deltaZ: number;
  metaKey: boolean;
  shiftKey: boolean;
}

const STYLE_PROPERTIES = [
  'color',
  'background-color',
  'font-size',
  'font-family',
  'font-weight',
  'line-height',
  'letter-spacing',
  'opacity',
  'width',
  'height',
  'left',
  'top',
  'border-radius',
  'transform',
] as const;

/**
 * Check if the received data belongs to the element hit runtime protocol.
 * @param value The validated message data
 * @returns Is the runtime supported.
 */
function isRuntimeMessage (value: unknown): value is HtmlElementTargetingRuntimeMessage {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;

  return record.source === HTML_ELEMENT_TARGETING_RUNTIME_SOURCE &&
    (
      record.type === 'html-element-targeting-hover' ||
      record.type === 'html-element-targeting-activate' ||
      record.type === 'html-element-targeting-select' ||
      record.type === 'html-element-targeting-ready' ||
      record.type === 'html-element-targeting-wheel'
    );
}

/**
 * Generate script to target elements within an injected iframe.
 * @param options optional root node and source file information
 * @returns Directly inject the source code into the script element.
 */
function buildRuntimeScript (options: { selectableRoot: string; sourceFile: string } & HtmlElementSelectionPolicy): string {
  const sourceFile = JSON.stringify(options.sourceFile);
  const selectableRoot = JSON.stringify(options.selectableRoot);
  const runtimeSource = JSON.stringify(HTML_ELEMENT_TARGETING_RUNTIME_SOURCE);
  const styleId = JSON.stringify(HTML_ELEMENT_TARGETING_RUNTIME_STYLE_ID);

  return `(() => {
    const RUNTIME_SOURCE = ${runtimeSource};
    const SOURCE_FILE = ${sourceFile};
    const SELECTABLE_ROOT = ${selectableRoot};
    const STYLE_ID = ${styleId};
    const SELECTION_POLICY = ${JSON.stringify({namespace:options.namespace, includeSelector:options.includeSelector, excludeSelector:options.excludeSelector})};
    const matchesPolicy = ${matchesElementSelectionPolicy.toString()};
    let hoveredElement = null;
    let selectedElement = null;

    const cssEscape = value => window.CSS && window.CSS.escape
      ? window.CSS.escape(value)
      : String(value).replace(/[^a-zA-Z0-9_-]/g, '\\\\$&');
    const cssStringEscape = value => String(value)
      .replace(/\\\\/g, '\\\\\\\\')
      .replace(/"/g, '\\\\"');
    const isElement = value => !!value && value.nodeType === 1;
    const rootElement = () => SELECTABLE_ROOT
      ? document.querySelector(SELECTABLE_ROOT)
      : document.body;
    const indexOfType = element => {
      let index = 1;
      let current = element;
      while ((current = current.previousElementSibling)) {
        if (current.tagName === element.tagName) index += 1;
      }
      return index;
    };
    const structuralSelector = element => {
      const root = rootElement();
      const parts = [];
      let current = element;
      while (current && current !== document.documentElement && current !== root) {
        const tag = current.tagName.toLowerCase();
        parts.unshift(tag + ':nth-of-type(' + indexOfType(current) + ')');
        current = current.parentElement;
      }
      if (root && current === root && root !== document.body) {
        parts.unshift(root.tagName.toLowerCase());
      }
      return parts.length ? parts.join(' > ') : undefined;
    };
    const stableSelector = element => {
      if (element.id) return '#' + cssEscape(element.id);
      const editId = element.getAttribute('data-edit-id');
      if (editId) return '[data-edit-id="' + cssStringEscape(editId) + '"]';
      const classes = Array.from(element.classList || [])
        .filter(name => name !== 'artis-html-element-target-selected' &&
          name !== 'artis-html-element-target-hovered' &&
          name !== 'sdk-selected');
      const preferred = classes.find(name => !name.startsWith('artis-')) || classes[0];
      return preferred ? '.' + cssEscape(preferred) : structuralSelector(element);
    };
    const selectorIndex = (element, selector) => {
      if (!selector || selector.startsWith('#') || selector.startsWith('[data-edit-id=')) return undefined;
      return Array.from(document.querySelectorAll(selector)).indexOf(element);
    };
    const pick = start => {
      const root = rootElement();
      let current = isElement(start) ? start : null;
      if (current && !matchesPolicy(current, SELECTION_POLICY)) return null;
      while (current && current !== document.body && current !== document.documentElement) {
        if (root && !root.contains(current)) return null;
        if (!matchesPolicy(current, SELECTION_POLICY)) return null;
        if (current.hasAttribute('data-editor-ignore')) {
          current = current.parentElement;
          continue;
        }
        const selector = stableSelector(current);
        return {
          element: current,
          target: {
            id: current.id || undefined,
            selector,
            selectorIndex: selectorIndex(current, selector),
            sourceFile: SOURCE_FILE,
          },
        };
      }
      return null;
    };
    const post = (type, target) => {
      window.parent && window.parent.postMessage({
        source: RUNTIME_SOURCE,
        target,
        type,
      }, '*');
    };
    const clearHover = () => {
      if (hoveredElement) hoveredElement.classList.remove('artis-html-element-target-hovered');
      hoveredElement = null;
    };
    const clearSelected = () => {
      if (selectedElement) selectedElement.classList.remove('artis-html-element-target-selected');
      document.querySelectorAll('.artis-html-element-target-selected')
        .forEach(element => element.classList.remove('artis-html-element-target-selected'));
      selectedElement = null;
    };
    const cleanup = () => {
      clearHover();
      clearSelected();
      const style = document.getElementById(STYLE_ID);
      if (style) style.remove();
      document.body && document.body.removeAttribute('data-artis-html-element-targeting-runtime');
      window.__artisHtmlElementTargetingCleanup = null;
      window.__artisHtmlElementTargetingClearSelection = null;
    };
    if (typeof window.__artisHtmlElementTargetingCleanup === 'function') {
      window.__artisHtmlElementTargetingCleanup();
    }
    const injectStyle = () => {
      if (document.getElementById(STYLE_ID)) return;
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = '.artis-html-element-target-hovered{outline:1px dashed #ff7a1a!important;outline-offset:2px!important;cursor:default!important}.artis-html-element-target-selected{outline:2px solid #ff7a1a!important;outline-offset:2px!important;cursor:default!important}';
      (document.head || document.documentElement).appendChild(style);
    };
    const onPointerOver = event => {
      const picked = pick(event.target);
      const next = picked && picked.element;
      if (next === hoveredElement) return;
      clearHover();
      if (next && next !== selectedElement) {
        next.classList.add('artis-html-element-target-hovered');
        hoveredElement = next;
      }
      post('html-element-targeting-hover', picked && picked.target);
    };
    const onPointerOut = () => {
      clearHover();
    };
    const onClick = event => {
      event.preventDefault();
      event.stopPropagation();
      const picked = pick(event.target);
      clearSelected();
      clearHover();
      selectedElement = picked && picked.element;
      if (selectedElement) selectedElement.classList.add('artis-html-element-target-selected');
      post('html-element-targeting-select', picked && picked.target);
      if (event.detail >= 2 && picked) {
        post('html-element-targeting-activate', picked.target);
      }
    };
    const onPointerDown = event => {
      if (event.button === 0) event.preventDefault();
    };
    const onWheel = event => {
      event.preventDefault();
      window.parent && window.parent.postMessage({
        source: RUNTIME_SOURCE,
        type: 'html-element-targeting-wheel',
        wheel: {
          altKey: event.altKey,
          clientX: event.clientX,
          clientY: event.clientY,
          ctrlKey: event.ctrlKey,
          deltaMode: event.deltaMode,
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaZ: event.deltaZ,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
        },
      }, '*');
    };
    window.__artisHtmlElementTargetingCleanup = () => {
      document.removeEventListener('pointerover', onPointerOver, true);
      document.removeEventListener('pointerout', onPointerOut, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('wheel', onWheel, true);
      cleanup();
    };
    window.__artisHtmlElementTargetingClearSelection = () => {
      clearSelected();
      clearHover();
    };
    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('wheel', onWheel, { capture: true, passive: false });
    injectStyle();
    document.body && document.body.setAttribute('data-artis-html-element-targeting-runtime', 'injected');
    post('html-element-targeting-ready');
  })();`;
}

/**
 * Remove injected elements from the iframe that trigger runtime and visual state.
 * @param document "Use an iframe to display a document."
 */
function cleanupRuntime (document: Document): void {
  const cleanup = (document.defaultView as {
    __artisHtmlElementTargetingCleanup?: (() => void) | null;
    __artisHtmlElementTargetingClearSelection?: (() => void) | null;
  } | null)?.__artisHtmlElementTargetingCleanup;

  if (typeof cleanup === 'function') {
    cleanup();
  }
  document.getElementById(HTML_ELEMENT_TARGETING_RUNTIME_SCRIPT_ID)?.remove();
  document.getElementById(HTML_ELEMENT_TARGETING_RUNTIME_STYLE_ID)?.remove();
  document.body?.removeAttribute('data-artis-html-element-targeting-runtime');
  document.querySelectorAll('.artis-html-element-target-hovered,.artis-html-element-target-selected')
    .forEach(element => {
      element.classList.remove('artis-html-element-target-hovered');
      element.classList.remove('artis-html-element-target-selected');
    });
}

/**
 * Clean up old instances and inject the latest elements into the iframe document at runtime.
 * @param document "Use an iframe to display a document."
 * @param options optional root node and source file information
 */
function injectRuntime (document: Document, options: { selectableRoot: string; sourceFile: string } & HtmlElementSelectionPolicy): void {
  cleanupRuntime(document);
  const script = document.createElement('script');

  script.id = HTML_ELEMENT_TARGETING_RUNTIME_SCRIPT_ID;
  script.textContent = buildRuntimeScript(options)
  ; (document.body ?? document.documentElement).appendChild(script);
}

/**
 * Cross-window security check to determine if a value is a DOM Element.
 * @param value The pending value
 * @returns Is an element node.
 */
function isDomElement (value: unknown): value is Element {
  if (value == null || typeof value !== 'object') {
    return false;
  }
  const node = value as { nodeType?: unknown; ownerDocument?: Document };

  if (node.nodeType !== 1) {
    return false;
  }
  const ctor = node.ownerDocument?.defaultView?.Element ?? globalThis.Element;

  return typeof ctor === 'function' ? value instanceof ctor : true;
}

/**
 * Check if inline style declarations are readable.
 * @param value DOM element
 * @returns Is the element styled with CSSStyleDeclaration?
 */
function hasInlineStyle (value: Element): value is Element & { style: CSSStyleDeclaration } {
  const candidate = value as Element & { style?: unknown };

  return candidate.style != null &&
    typeof candidate.style === 'object' &&
    typeof (candidate.style as CSSStyleDeclaration).getPropertyValue === 'function';
}

/**
 * Collect non-empty inline styles from the editor panel.
 * @param element Target element
 * @returns Mapping of style names to style values.
 */
function collectInlineStyles (element: Element): Record<string, string> {
  const styles: Record<string, string> = {};

  if (!hasInlineStyle(element)) {
    return styles;
  }
  STYLE_PROPERTIES.forEach(property => {
    const value = element.style.getPropertyValue(property);

    if (value) {
      styles[property] = value;
    }
  });

  return styles;
}

/**
 * Collect non-empty computed styles for the editor panel.
 * @param element Target element
 * @returns Mapping of style names to computed values.
 */
function collectComputedStyles (element: Element): Record<string, string> {
  const styles: Record<string, string> = {};
  const computed = element.ownerDocument.defaultView?.getComputedStyle(element);

  if (!computed) {
    return styles;
  }
  STYLE_PROPERTIES.forEach(property => {
    const value = computed.getPropertyValue(property);

    if (value) {
      styles[property] = value;
    }
  });

  return styles;
}

/**
 * Collect all properties of the target element except the style attribute.
 * @param element Target element
 * @returns Mapping of attribute names to attribute values.
 */
function collectAttributes (element: Element): Record<string, string> {
  const attrs: Record<string, string> = {};

  Array.from(element.attributes).forEach(attr => {
    if (attr.name !== 'style') {
      attrs[attr.name] = attr.value;
    }
  });

  return attrs;
}

/**
 * Generate the element name based on explicit label, ID, class name, or text.
 * @param element Target element
 * @returns Short labels for editing panels
 */
function buildLabel (element: Element): string {
  const explicit = element.getAttribute('data-label') ?? element.getAttribute('aria-label');

  if (explicit != null && explicit.trim() !== '') {
    return explicit.trim();
  }
  if (element.id) {
    return element.id;
  }
  const editId = element.getAttribute('data-edit-id');

  if (editId != null && editId !== '') {
    return editId;
  }
  const className = Array.from(element.classList).find(Boolean);

  if (className != null && className !== '') {
    return className;
  }
  const text = element.textContent?.trim().replace(/\s+/g, ' ');

  if (text) {
    return text.length > 32 ? `${text.slice(0, 31)}...` : text;
  }

  return element.tagName.toLowerCase();
}

/**
 * Use the `CSS.escape` method on the element's window to escape the selector identifier.
 * @param document The element belongs to the document.
 * @param value The string to be escaped.
 * @returns String suitable for CSS selectors
 */
function cssEscape (document: Document, value: string): string {
  const escape = document.defaultView?.CSS?.escape;

  return escape ? escape(value) : value.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}

/**
 * Escape CSS attribute values containing double-quotes.
 * @param value The string to be escaped.
 * @returns The escaped attribute value
 */
function cssStringEscape (value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

/**
 * Calculate the rank of an element among its siblings within the same tag.
 * @param element Target element
 * @returns nth-of-type index
 */
function getElementIndexOfType (element: Element): number {
  let index = 1;
  let current: Element | null = element;

  while ((current = current.previousElementSibling)) {
    if (current.tagName === element.tagName) {
      index += 1;
    }
  }

  return index;
}

/**
 * Construct a stable selector from an element to an optional root node.
 * @param element Target element
 * @param root optional root node
 * @returns nth-of-type selector; returns undefined on construction failure
 */
function buildStructuralSelector (element: Element, root: Element | null): string | undefined {
  const parts: string[] = [];
  let current: Element | null = element;

  while (current && current !== current.ownerDocument.documentElement && current !== root) {
    const tagName = current.tagName.toLowerCase();

    parts.unshift(`${tagName}:nth-of-type(${getElementIndexOfType(current)})`);
    current = current.parentElement;
  }
  if (root && current === root && root !== element.ownerDocument.body) {
    parts.unshift(root.tagName.toLowerCase());
  }

  return parts.length ? parts.join(' > ') : undefined;
}

/**
 * Prioritize using ID, edit ID, or stable class names to construct element selectors.
 * @param element Target element
 * @param root optional root node
 * @returns Stable selector; returns undefined on failure.
 */
function buildStableSelector (element: Element, root: Element | null): string | undefined {
  if (element.id) {
    return `#${cssEscape(element.ownerDocument, element.id)}`;
  }
  const editId = element.getAttribute('data-edit-id');

  if (editId != null && editId !== '') {
    return `[data-edit-id="${cssStringEscape(editId)}"]`;
  }
  const classes = Array.from(element.classList ?? [])
    .filter(name => name !== 'artis-html-element-target-selected' &&
      name !== 'artis-html-element-target-hovered' &&
      name !== 'sdk-selected');
  const preferred = classes.find(name => !name.startsWith('artis-')) ?? classes[0];

  return preferred ? `.${cssEscape(element.ownerDocument, preferred)}` : buildStructuralSelector(element, root);
}

/**
 * Calculate the position of the target element among the non-unique selector results.
 * @param element Target element
 * @param selector Element selector
 * @returns match sequence number; return undefined for unique or invalid selectors
 */
function getSelectorIndex (element: Element, selector: string | undefined): number | undefined {
  if (selector == null || selector === '' || selector.startsWith('#') || selector.startsWith('[data-edit-id=')) {
    return undefined;
  }

  return Array.from(element.ownerDocument.querySelectorAll(selector)).indexOf(element);
}

/**
 * Select the first editable element that is not ignored from the starting element.
 * @param startElement The starting element that matches.
 * @param options optional root node and source file information
 * @returns Returns null when no candidate is available.
 */
function pickSelectableElement (
  startElement: Element | null,
  options: { selectableRoot: string; sourceFile: string } & HtmlElementSelectionPolicy,
): {
  element: Element;
  selector?: string;
  selectorIndex?: number;
} | null {
  if (!isDomElement(startElement) || !matchesElementSelectionPolicy(startElement, options)) {
    return null;
  }
  const root = options.selectableRoot
    ? startElement.ownerDocument.querySelector(options.selectableRoot)
    : startElement.ownerDocument.body;
  let current: Element | null = startElement;

  while (current && current !== current.ownerDocument.body && current !== current.ownerDocument.documentElement) {
    if (!root?.contains(current)) {
      return null;
    }
    if (!matchesElementSelectionPolicy(current, options)) {
      return null;
    }
    if (current.hasAttribute('data-editor-ignore')) {
      current = current.parentElement;
      continue;
    }
    const selector = buildStableSelector(current, root);

    return {
      element: current,
      selector,
      selectorIndex: getSelectorIndex(current, selector),
    };
  }

  return null;
}

/**
 * Check if the tag supports editing of leaf text content.
 * @param tagName Use lowercase tag names.
 * @returns allow editing of the text in the label?
 */
function isTextEditableTag (tagName: string): boolean {
  return ['div', 'span', 'p', 'strong', 'button', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'text', 'tspan']
    .includes(tagName);
}

/**
 * Check if the element's content consists solely of text and line breaks, allowing safe editing of the full text.
 * @param element Check the target element.
 * @returns Can the text be edited without disrupting the semantic structure?
 */
export function isTextEditableElement (element: Element): boolean {
  if (!isTextEditableTag(element.tagName.toLowerCase())) {
    return false;
  }

  return Array.from(element.childNodes).every(node =>
    node.nodeType === 3 ||
    (node.nodeType === 1 && (node as Element).localName === 'br'),
  );
}

/**
 * Convert DOM elements to a snapshot of host-side element selections.
 * @param startElement The unparsed element
 * @param options Selector, Range, and Source File Information
 * @returns Return null if the element is not valid; otherwise, return the complete snapshot.
 */
function resolveSelection (
  startElement: Element | null,
  options: {
    selectableRoot?: string;
    selector?: string;
    selectorIndex?: number;
    sourceFile: string;
    sourceRevision?: number;
  } & HtmlElementSelectionPolicy,
): HtmlElementTargetSelection | null {
  if (!isDomElement(startElement) || !matchesElementSelectionPolicy(startElement, options)) {
    return null;
  }
  const document = startElement.ownerDocument;
  const root = options.selectableRoot != null && options.selectableRoot !== ''
    ? document.querySelector(options.selectableRoot)
    : document.body;

  if (!root?.contains(startElement)) {
    return null;
  }
  const tagName = startElement.tagName.toLowerCase();
  const inline = collectInlineStyles(startElement);
  const computed = collectComputedStyles(startElement);

  return {
    attributes: collectAttributes(startElement),
    boundingBox: startElement.getBoundingClientRect(),
    capabilities: {
      canSelect: true,
      canEditStyles: true,
      canMove: false,
      canResize: false,
      canEditText: isTextEditableElement(startElement),
    },
    element: startElement,
    id: startElement.id || undefined,
    label: buildLabel(startElement),
    locator: createHtmlElementLocator(startElement, {
      rootSelector: options.selectableRoot,
    }),
    selector: options.selector,
    selectorIndex: options.selectorIndex,
    sourceFile: options.sourceFile,
    sourceRevision: options.sourceRevision,
    styles: { inline, computed },
    tagName,
    textContent: startElement.textContent?.trim() || null,
  };
}

/**
 * Reposition the iframe element based on the returned ID or selector at runtime.
 * @param document "Use an iframe to display a document."
 * @param target Runtime target location information
 * @returns match element; return null on failure
 */
function findElementForTarget (
  document: Document,
  target: HtmlElementTargetingRuntimeTarget,
): Element | null {
  if (target.id != null && target.id !== '') {
    const byId = document.getElementById(target.id);

    if (isDomElement(byId)) {
      return byId;
    }
  }
  if (target.selector == null || target.selector === '') {
    return null;
  }
  const matches = Array.from(document.querySelectorAll(target.selector)).filter(isDomElement);

  return matches[target.selectorIndex ?? 0] ?? null;
}

/**
 * @internal
 * Internal controller for managing hit, hover, and selection messages on HTML card iframe elements.
 */
export class HtmlElementTargeting {
  private listeners = new Map<
    HtmlElementTargetingEventName,
    Set<HtmlElementTargetingListener<HtmlElementTargetingEventName>>
  >();
  private selection: HtmlElementTargetSelection | null = null;

  /**
   * Forward window messages to the runtime message processor.
   * @param event The window message event.
   */
  private boundMessage = (event: MessageEvent<unknown>) => {
    this.handleRuntimeMessage(event);
  };
  /** The iframe is loaded after the initial rendering and should be re-injected into the DOM at runtime. */
  private boundLoad = () => {
    this.inject();
  };
  /**
   * Move the host pointer to the hover handler.
   * @param event Pointer event
   */
  private boundPointerMove = (event: PointerEvent) => {
    this.handleHostPointerMove(event);
  };
  /** Clear the hover state when leaving the host area. */
  private boundPointerLeave = () => {
    this.setHover(null);
  };
  /**
   * Intercept the pointer press event in the host window.
   * @param event Pointer event
   */
  private boundPointerDown = (event: PointerEvent) => {
    this.handleHostPress(event);
  };
  /**
   * Handle mouse press events in the host window.
   * @param event Mouse event
   */
  private boundMouseDown = (event: MouseEvent) => {
    this.handleHostPress(event);
  };
  /**
   * Forward the host click to the selection processor.
   * @param event Mouse event
   */
  private boundClick = (event: MouseEvent) => {
    this.handleHostClick(event);
  };

  /**
   * Create an iframe element with a controller.
   * @param iframe The content of the card is an iframe.
   * @param options optional root node, source file, and target for wheel-forwarding
   */
  constructor (
    private iframe: HTMLIFrameElement,
    private options: {
      getWheelEventTarget?: () => HTMLElement | undefined;
      onWheel?: (payload: HtmlElementTargetingWheelPayload) => void;
      selectableRoot: string;
      sourceFile: string;
      sourceRevision?: number;
    } & HtmlElementSelectionPolicy,
  ) { }

  /** Bind host and iframe events, and inject element hit runtime. */
  attach (): void {
    window.addEventListener('message', this.boundMessage);
    this.iframe.addEventListener('load', this.boundLoad);
    this.hostDocument.addEventListener('pointermove', this.boundPointerMove, true);
    this.hostDocument.addEventListener('pointerleave', this.boundPointerLeave, true);
    this.hostWindow?.addEventListener('pointerdown', this.boundPointerDown, true);
    this.hostWindow?.addEventListener('mousedown', this.boundMouseDown, true);
    this.hostDocument.addEventListener('click', this.boundClick, true);
    this.inject();
  }

  /** Unbind events, clean up injected content, and release all selection states. */
  destroy (): void {
    window.removeEventListener('message', this.boundMessage);
    this.iframe.removeEventListener('load', this.boundLoad);
    this.hostDocument.removeEventListener('pointermove', this.boundPointerMove, true);
    this.hostDocument.removeEventListener('pointerleave', this.boundPointerLeave, true);
    this.hostWindow?.removeEventListener('pointerdown', this.boundPointerDown, true);
    this.hostWindow?.removeEventListener('mousedown', this.boundMouseDown, true);
    this.hostDocument.removeEventListener('click', this.boundClick, true);
    const document = this.document;

    if (document) {
      cleanupRuntime(document);
    }
    this.selection = null;
    this.listeners.clear();
  }

  /**
   * Returns a snapshot of the current selected HTML element.
   * @returns Returns null when no selection is made.
   */
  getSelection (): HtmlElementTargetSelection | null {
    return this.selection;
  }

  /**
   * Select the element within the `selectableRoot` that is currently inside the iframe.
   * @param element Target element
   * @returns Is the selection successful?
   */
  selectElement (element: Element): boolean {
    if (element.ownerDocument !== this.document) {
      return false;
    }
    const selection = resolveSelection(element, {
      ...this.options,
      selectableRoot: this.options.selectableRoot,
      sourceFile: this.options.sourceFile,
      sourceRevision: this.options.sourceRevision,
    });

    if (!selection) {
      return false;
    }
    this.setSelection(selection);

    return true;
  }

  /** Clear the currently selected element and its visual state. */
  clearSelection (): void {
    const clearRuntimeSelection = (this.document?.defaultView as {
      __artisHtmlElementTargetingClearSelection?: (() => void) | null;
    } | null)?.__artisHtmlElementTargetingClearSelection;

    clearRuntimeSelection?.();
    this.selection?.element.classList.remove('artis-html-element-target-selected');
    this.selection = null;
    this.emit('selectionchange', null);
  }

  /**
   * Get the parent document of the iframe.
   * @returns Host document
   */
  private get hostDocument (): Document {
    return this.iframe.ownerDocument;
  }

  /**
   * Get the parent window of the iframe.
   * @returns Return null when there is no associated document window.
   */
  private get hostWindow (): Window | null {
    return this.hostDocument.defaultView;
  }

  /**
   * Subscribe to the element hit state event.
   * @param name Event name
   * @param listener Event listener
   * @returns Unsubscribe function
   */
  on<K extends HtmlElementTargetingEventName> (
    name: K,
    listener: HtmlElementTargetingListener<K>,
  ): () => void {
    const bucket = this.listeners.get(name) ?? new Set();

    bucket.add(listener as HtmlElementTargetingListener<HtmlElementTargetingEventName>);
    this.listeners.set(name, bucket);

    return () => bucket.delete(listener as HtmlElementTargetingListener<HtmlElementTargetingEventName>);
  }

  /**
   * Returns the current accessible iframe document.
   * @returns Return `null` when the iframe document is not available or when the cross-domain policy is not allowed.
   */
  private get document (): Document | null {
    try {
      return this.iframe.contentDocument;
    } catch {
      return null;
    }
  }

  /** Inject an element into the current accessible iframe document at runtime. */
  private inject (): void {
    const document = this.document;

    if (document) {
      injectRuntime(document, this.options);
    }
  }

  /**
   * Map the host viewport coordinates to the iframe and perform element hit testing.
   * @param clientX Host viewport x-coordinate
   * @param clientY Host viewport y-axis
   * @returns Return null if the coordinates are invalid in the iframe element.
   */
  private getElementAtHostPoint (clientX: number, clientY: number): Element | null {
    const document = this.document;

    if (!document) {
      return null;
    }
    const rect = this.iframe.getBoundingClientRect();

    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return null;
    }

    const scaleX = this.iframe.clientWidth > 0 ? this.iframe.clientWidth / rect.width : 1;
    const scaleY = this.iframe.clientHeight > 0 ? this.iframe.clientHeight / rect.height : 1;

    return document.elementFromPoint(
      (clientX - rect.left) * scaleX,
      (clientY - rect.top) * scaleY,
    );
  }

  /**
   * Map iframe coordinates to the host viewport coordinates.
   * @param clientX set the x coordinate of the iframe.
   * @param clientY "Set the Y coordinate of the iframe."
   * @returns Host viewport coordinates
   */
  private mapIframePointToHostPoint (clientX: number, clientY: number): { clientX: number; clientY: number } {
    const rect = this.iframe.getBoundingClientRect();
    const scaleX = this.iframe.clientWidth > 0 ? rect.width / this.iframe.clientWidth : 1;
    const scaleY = this.iframe.clientHeight > 0 ? rect.height / this.iframe.clientHeight : 1;

    return {
      clientX: rect.left + clientX * scaleX,
      clientY: rect.top + clientY * scaleY,
    };
  }

  /**
   * Snapshot the editable elements within an iframe from the host's mouse event.
   * @param event Host mouse events
   * @returns Returns a snapshot of the element selection; returns null when no candidate is available.
   */
  private resolveHostSelection (event: MouseEvent): HtmlElementTargetSelection | null {
    const picked = pickSelectableElement(
      this.getElementAtHostPoint(event.clientX, event.clientY),
      this.options,
    );

    return picked
      ? resolveSelection(picked.element, {
        ...this.options,
        selector: picked.selector,
        selectorIndex: picked.selectorIndex,
        sourceFile: this.options.sourceFile,
        sourceRevision: this.options.sourceRevision,
        selectableRoot: this.options.selectableRoot,
      })
      : null;
  }

  /**
   * Update the visual state of the hovered element and dispatch an event.
   * @param selection new hover snapshot
   */
  private setHover (selection: HtmlElementTargetSelection | null): void {
    this.document?.querySelectorAll('.artis-html-element-target-hovered').forEach(element => {
      element.classList.remove('artis-html-element-target-hovered');
    });
    if (selection?.element !== this.selection?.element) {
      selection?.element.classList.add('artis-html-element-target-hovered');
    }
    this.emit('hoverchange', selection);
  }

  /**
   * Update the visual state of the selected element and dispatch an event.
   * @param selection Take a snapshot of the newly selected element.
   */
  private setSelection (selection: HtmlElementTargetSelection | null): void {
    this.document?.querySelectorAll('.artis-html-element-target-selected,.artis-html-element-target-hovered')
      .forEach(element => {
        element.classList.remove('artis-html-element-target-selected');
        element.classList.remove('artis-html-element-target-hovered');
      });
    this.selection = selection;
    selection?.element.classList.add('artis-html-element-target-selected');
    this.emit('selectionchange', selection);
  }

  /**
   * Refresh the iframe element's hover state based on the host pointer position.
   * @param event Pointer move event
   */
  private handleHostPointerMove (event: PointerEvent): void {
    if (!this.isHostCanvasEvent(event) || this.isTargetingUiEvent(event)) {
      return;
    }
    this.setHover(this.resolveHostSelection(event));
  }

  /**
   * Prevent the canvas from handling the main button's press event when an effective element is hit.
   * @param event Mouse or pointer press event
   */
  private handleHostPress (event: MouseEvent): void {
    if (event.button !== 0 || !this.isHostCanvasEvent(event) || this.isTargetingUiEvent(event) ||
      !this.getElementAtHostPoint(event.clientX, event.clientY)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  /**
   * Update the iframe element selection based on the host's click position.
   * @param event Mouse click event
   */
  private handleHostClick (event: MouseEvent): void {
    if (!this.isHostCanvasEvent(event) || this.isTargetingUiEvent(event)) {
      return;
    }
    const selection = this.resolveHostSelection(event);

    if (!selection) {
      this.setSelection(null);

      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.setSelection(selection);
    if (event.detail >= 2) {
      this.emit('activate', selection);
    }
  }

  /**
   * Check if the event originated from the host UI of the element that the event is fired on.
   * @param event Check for pending events.
   * @returns Should we skip element hit handling?
   */
  private isTargetingUiEvent (event: Event): boolean {
    return isDomElement(event.target) &&
      event.target.closest(HTML_ELEMENT_TARGETING_UI_SELECTOR) !== null;
  }

  /** Host events are attributed to the DOM element that actually matches the event, without mapping UI from above the iframe.
   * @param event Host canvas event
   */
  private isHostCanvasEvent (event: Event): boolean {
    const canvas = this.iframe.closest('.artis-card-html-overlay-layer')?.parentElement;

    return isDomElement(event.target) &&
      (canvas ? canvas.contains(event.target) : event.target === this.iframe);
  }

  /**
   * Forward the wheel event intercepted by the iframe to the host canvas target.
   * @param payload Serializes the wheel event data after serialization.
   */
  private handleRuntimeWheel (payload: HtmlElementTargetingWheelPayload): void {
    if (this.options.onWheel) {
      this.options.onWheel(payload);

      return;
    }
    const hostPoint = this.mapIframePointToHostPoint(payload.clientX, payload.clientY);
    const passthroughElements = [
      this.iframe,
      this.iframe.closest<HTMLElement>('.artis-card-html-overlay-content'),
      this.iframe.closest<HTMLElement>('.artis-card-html-overlay-content-scale'),
      this.iframe.closest<HTMLElement>('.artis-card-html-overlay'),
    ].filter((element): element is HTMLElement => !!element);
    const previousPointerEvents = passthroughElements.map(element => element.style.pointerEvents);

    passthroughElements.forEach(element => {
      element.style.pointerEvents = 'none';
    });
    const target = this.options.getWheelEventTarget?.() ??
      this.hostDocument.elementFromPoint(hostPoint.clientX, hostPoint.clientY);

    passthroughElements.forEach((element, index) => {
      element.style.pointerEvents = previousPointerEvents[index] ?? '';
    });

    if (!target || target === this.iframe) {
      return;
    }

    target.dispatchEvent(new WheelEvent('wheel', {
      altKey: payload.altKey,
      bubbles: true,
      cancelable: true,
      clientX: hostPoint.clientX,
      clientY: hostPoint.clientY,
      ctrlKey: payload.ctrlKey,
      deltaMode: payload.deltaMode,
      deltaX: payload.deltaX,
      deltaY: payload.deltaY,
      deltaZ: payload.deltaZ,
      metaKey: payload.metaKey,
      shiftKey: payload.shiftKey,
      view: this.hostDocument.defaultView,
    }));
  }

  /**
   * Verify and handle hit, select, ready, or wheel messages reported by an iframe.
   * @param event The window message event.
   */
  private handleRuntimeMessage (event: MessageEvent<unknown>): void {
    if (event.source !== this.iframe.contentWindow || !isRuntimeMessage(event.data)) {
      return;
    }
    if (event.data.type === 'html-element-targeting-wheel') {
      if (event.data.wheel) {
        this.handleRuntimeWheel(event.data.wheel);
      }

      return;
    }
    if (event.data.type === 'html-element-targeting-ready') {
      const document = this.document;

      if (document) {
        this.emit('ready', document);
      }

      return;
    }
    const document = this.document;
    const selection = document && event.data.target
      ? resolveSelection(findElementForTarget(document, event.data.target), {
        ...this.options,
        selector: event.data.target.selector,
        selectorIndex: event.data.target.selectorIndex,
        sourceFile: this.options.sourceFile,
        sourceRevision: this.options.sourceRevision,
        selectableRoot: this.options.selectableRoot,
      })
      : null;

    if (event.data.type === 'html-element-targeting-activate') {
      if (selection) {
        this.emit('activate', selection);
      }
    } else if (event.data.type === 'html-element-targeting-select') {
      this.selection = selection;
      this.emit('selectionchange', selection);
    } else {
      this.emit('hoverchange', selection);
    }
  }

  /**
   * Dispatch the load to all listeners of the current event type.
   * @param name Event name
   * @param payload Corresponding event payload
   */
  private emit<K extends HtmlElementTargetingEventName> (
    name: K,
    payload: HtmlElementTargetingEvents[K],
  ): void {
    this.listeners.get(name)?.forEach(listener => {
      listener(payload);
    });
  }
}
