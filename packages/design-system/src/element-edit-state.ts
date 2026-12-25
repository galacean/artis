import type { ElementMutationOptions } from './element-mutation-session';

/** Elements to compare the state before and after editing. */
export type ElementEditState = { content: string; parent: Node | null }

/** Read the state of the elements for comparison, ignoring attribute order and the transient class selectors specified in `options.transientClasses`. */
export function readElementEditState (element: Element, options: ElementMutationOptions = {}): ElementEditState {
  const transient = new Set(options.transientClasses);
  const visit = (node: Node): unknown => {
    if (node.nodeType !== 1) {
      return [node.nodeType, node.nodeValue];
    }
    const target = node as Element;
    const attributes = Array.from(target.attributes)
      .flatMap(({ name, value }) => {
        if (name === 'class') {
          const tokens = value
            .split(/\s+/)
            .filter(token => token && !transient.has(token))
            .sort();

          return tokens.length ? [[name, tokens.join(' ')]] : [];
        }
        if (name === 'style') {
          if (!value.trim()) {
            return [];
          }
          if (
            'style' in target &&
            typeof target.style === 'object' &&
            target.style &&
            'getPropertyValue' in target.style
          ) {
            const style = target.style as CSSStyleDeclaration;

            return [
              [
                name,
                JSON.stringify(
                  Array.from(style)
                    .sort()
                    .map(property => [
                      property,
                      style.getPropertyValue(property),
                      style.getPropertyPriority(property),
                    ]),
                ),
              ],
            ];
          }
        }

        return [[name, value]];
      })
      .sort(([a], [b]) => a.localeCompare(b));

    return [target.namespaceURI, target.localName, attributes, Array.from(target.childNodes, visit)];
  };

  return { content: JSON.stringify(visit(element)), parent: element.parentNode };
}

/** Compare the editing states of two collected elements. */
export function equalElementEditState (left: ElementEditState, right: ElementEditState): boolean {
  return left.parent === right.parent && left.content === right.content;
}
