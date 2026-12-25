import {
  getTailwindV3Config,
  inspectHtmlAuthoredStyle,
  restoreHtmlStyleMutation,
  setHtmlAuthoredStyle,
} from './html-style-authoring';
import type { HtmlStyleAuthoringOptions, HtmlStyleElement, HtmlStyleMutation } from './html-style-authoring';
import type { ElementEditorDOMBinding as ElementEditorBinding, ElementEditorValue } from './element-editor-types';
import { equalElementEditState, readElementEditState } from './element-edit-state';

/** Record the differences between the element before and after modification. */
export type ElementMutationChange = {
  binding: ElementEditorBinding;
  value: ElementEditorValue;
  options?: HtmlStyleAuthoringOptions;
}
/** Control elements to be ignored during write operations and snapshot comparisons. */
export type ElementMutationOptions = {
  /** The temporary class name specified by the host, which is ignored when comparing the edited result. */
  transientClasses?: Iterable<string>;
}

function hasStyle (element: Element): element is HtmlStyleElement {
  return (
    'style' in element && typeof element.style === 'object' && element.style !== null && 'setProperty' in element.style
  );
}

function bindingKey (binding: ElementEditorBinding, options?: HtmlStyleAuthoringOptions): string {
  if (binding.kind === 'style') {
    return `style:${options?.context?.breakpoint ?? 'base'}:${options?.context?.state ?? 'default'}:${binding.property}`;
  }

  return binding.kind === 'attribute' ? `attribute:${binding.name}` : 'text';
}

function isRadius (property: string): boolean {
  return /^border(?:-(?:top|bottom)-(?:left|right))?-radius$/.test(property);
}

/** Create a session that supports atomic writes and attribute resets. The history is managed by the caller. */
export function createElementMutationSession (element: Element, config: ElementMutationOptions = {}) {
  const originals = new Map<
    string,
    {
      binding: ElementEditorBinding;
      value: string | null;
      style?: HtmlStyleMutation;
      options: HtmlStyleAuthoringOptions;
    }
  >();
  const attributes = new Set<string>();
  const transientClasses = new Set(config.transientClasses);
  let tracksText = false;
  const originalClassName = element.getAttribute('class') ?? '';
  const baseline = readElementEditState(element, config);
  const state = () => readElementEditState(element, config);
  const sameStyleValue = (property: string, left: string | null | undefined, right: string) => {
    if (left === right) {
      return true;
    }
    if (!left || !right) {
      return false;
    }
    const declaration = element.ownerDocument.createElement('span').style;

    declaration.setProperty(property,left);
    const normalized = declaration.getPropertyValue(property);

    declaration.removeProperty(property);
    declaration.setProperty(property,right);

    return Boolean(normalized) && normalized === declaration.getPropertyValue(property);
  };
  const styleOptions = (options?: HtmlStyleAuthoringOptions): HtmlStyleAuthoringOptions => ({
    tailwindConfig: getTailwindV3Config(element.ownerDocument),
    ...options,
  });
  const read = (binding: ElementEditorBinding, options?: HtmlStyleAuthoringOptions): string | null => {
    if (binding.kind === 'attribute') {
      return element.getAttribute(binding.name);
    }
    if (binding.kind === 'text') {
      return element.textContent;
    }

    return (
      inspectHtmlAuthoredStyle(element, binding.property, styleOptions(options))?.value ??
      element.ownerDocument.defaultView?.getComputedStyle(element).getPropertyValue(binding.property) ??
      null
    );
  };
  const capture = () => {
    const className = element.getAttribute('class');
    const style = element.getAttribute('style');
    const attrs = [...attributes].map(name => ({ name, value: element.getAttribute(name) }));
    // Preserve text node identities, including handlers and references held by the host.
    const textNodes = tracksText ? [...element.childNodes].map(node => ({ node, value: node.nodeValue })) : null;

    return () => {
      const classes = [
        ...(className ?? '').split(/\s+/).filter(token => token && !transientClasses.has(token)),
        ...Array.from(element.classList).filter(token => transientClasses.has(token)),
      ].join(' ');

      if (classes || className !== null) {
        element.setAttribute('class', classes);
      } else {
        element.removeAttribute('class');
      }
      if (style === null) {
        element.removeAttribute('style');
      } else {
        element.setAttribute('style', style);
      }
      attrs.forEach(({ name, value }) => {
        if (value === null) {
          element.removeAttribute(name);
        } else {
          element.setAttribute(name, value);
        }
      });
      if (textNodes && element.childElementCount === 0) {
        element.replaceChildren(
          ...textNodes.map(({ node, value }) => {
            node.nodeValue = value;

            return node;
          }),
        );
      }
    };
  };
  const validate = (binding: ElementEditorBinding) => {
    if (binding.kind === 'style' && !hasStyle(element)) {
      throw new Error('该元素不支持样式编辑');
    }
    if (binding.kind === 'text' && element.childElementCount) {
      throw new Error('包含子元素的节点需要专用文字编辑器');
    }
    if (
      binding.kind === 'attribute' &&
      (/^on/i.test(binding.name) || binding.name.toLowerCase() === 'style' || binding.name.toLowerCase() === 'class')
    ) {
      throw new Error('事件、class 和 style 属性不能作为普通属性编辑');
    }
  };
  const getOriginalStyle = (property: string, options?: HtmlStyleAuthoringOptions) =>
    originals.get(bindingKey({ kind: 'style', property }, options))?.style;

  return {
    element,
    originalClassName,
    get isDirty () {
      return !equalElementEditState(baseline, state());
    },
    read,
    getOriginalStyle,
    isStyleModified (property: string, options?: HtmlStyleAuthoringOptions) {
      const original = getOriginalStyle(property, options);
      const current=inspectHtmlAuthoredStyle(element, property, styleOptions(options));

      return (
        original !== undefined &&
        (current?.value !== original.before?.value||current?.source!==original.before?.source||current?.classToken!==original.before?.classToken)
      );
    },
    apply (changes: readonly ElementMutationChange[]) {
      changes.forEach(({ binding }) => {
        validate(binding);
      });
      changes.forEach(({ binding }) => {
        if (binding.kind === 'attribute') {
          attributes.add(binding.name);
        }
        if (binding.kind === 'text') {
          tracksText = true;
        }
      });
      const before = capture();
      const beforeState = state();
      const added: string[] = [];

      try {
        for (const { binding, value, options: requestedOptions } of changes) {
          const options = styleOptions(requestedOptions);
          const key = bindingKey(binding, options);
          const initial = read(binding, options);
          const text = value === null ? '' : String(value);
          let style: HtmlStyleMutation | undefined;

          if (binding.kind === 'style' && hasStyle(element)) {
            const authored = inspectHtmlAuthoredStyle(element, binding.property, options);

            if (
              !options.detachToken && sameStyleValue(binding.property, authored?.value, text) &&
              (!options.tailwindClassToken || authored?.classToken === options.tailwindClassToken) &&
              (!options.source || authored?.source === options.source)
            ) {
              continue;
            }
            const original = originals.get(key);

            if (
              !options.detachToken && original?.style &&
              sameStyleValue(binding.property, original.value, text) &&
              (!options.tailwindClassToken || original.style.before?.classToken === options.tailwindClassToken)
            ) {
              restoreHtmlStyleMutation(element, original.style, options);
            } else {
              style = setHtmlAuthoredStyle(element, binding.property, text, options);
            }
          } else if (binding.kind === 'attribute') {
            if (element.getAttribute(binding.name) === (value === null || text === '' ? null : text)) {
              continue;
            }
            if (value === null || text === '') {
              element.removeAttribute(binding.name);
            } else {
              element.setAttribute(binding.name, text);
            }
          } else if (binding.kind === 'text' && element.textContent !== text) {
            element.textContent = text;
          }
          if (!originals.has(key)) {
            originals.set(key, { binding, value: initial, style, options });
            added.push(key);
          }
        }
      } catch (error) {
        before();
        added.forEach(key => originals.delete(key));
        throw error;
      }
      const changed = !equalElementEditState(beforeState, state());

      if (!changed) {
        added.forEach(key => originals.delete(key));
      }

      return { changed, beforeState, undo: before, redo: capture() };
    },
    reset (requests?: readonly { binding: ElementEditorBinding; options?: HtmlStyleAuthoringOptions }[]) {
      const entries = requests
        ? requests.flatMap(({ binding, options }) => {
          const original = originals.get(bindingKey(binding, options));

          return original ? [original] : [];
        })
        : [...originals.values()];

      if (!entries.length) {
        return null;
      }
      const before = capture();
      const beforeState = state();
      const restoredRadiusContexts = new Set<string>();

      try {
        // Reverse chronological order preserves overlapping shorthand/longhand baselines.
        for (const original of [...entries].reverse()) {
          const { binding, options } = original;

          if (original.style && hasStyle(element)) {
            if (isRadius(original.style.property)) {
              const contextKey = bindingKey({ kind: 'style', property: 'border-radius' }, options);

              if (restoredRadiusContexts.has(contextKey)) {
                continue;
              }
              restoredRadiusContexts.add(contextKey);
              const first = [...originals.values()].find(
                entry =>
                  entry.style &&
                  isRadius(entry.style.property) &&
                  bindingKey({ kind: 'style', property: 'border-radius' }, entry.options) === contextKey,
              );

              if (first?.style) {
                for (const source of ['tailwind', 'inline'] as const) {
                  restoreHtmlStyleMutation(
                    element,
                    { ...first.style, property: 'border-radius', before: undefined, source },
                    options,
                  );
                }
              }
            } else {
              restoreHtmlStyleMutation(element, original.style, options);
            }
          } else if (binding.kind === 'attribute') {
            if (original.value === null) {
              element.removeAttribute(binding.name);
            } else {
              element.setAttribute(binding.name, original.value);
            }
          } else if (binding.kind === 'text' && !element.childElementCount) {
            element.textContent = original.value;
          }
        }
      } catch (error) {
        before();
        throw error;
      }

      return { changed: !equalElementEditState(beforeState, state()), beforeState, undo: before, redo: capture() };
    },
  };
}
