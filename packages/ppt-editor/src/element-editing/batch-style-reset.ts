import { captureElementEditorSnapshot, readElementEditState } from '@galacean/design-system/element-editor';
import type { ElementEditorMutation } from '@galacean/design-system/element-editor';
import { applyPPTElementChange } from './apply-change';
import { createPPTElementSession } from './element-session';
import { samePPTStyle } from './style-value';

type OriginalElement = (element: Element) => Element | undefined;

/** Record the styles of each target before batch editing, to be reset afterward. */
export function capturePPTBatchResets(
  elements: readonly Element[],
  transientClasses?: Iterable<string>,
  getWrapper?: (element: Element) => Element | null | undefined,
) {
  return new Map(
    elements.map(element => [
      element,
      captureElementEditorSnapshot([getWrapper?.(element) ?? element], {
        transientClasses,
      }),
    ]),
  );
}

/** Compare the specified styles of the target node with the original node. Match by node identity, and restore the original styles of the nodes after reordering. */
export function changedPPTStyles(
  targets: readonly Element[],
  property: string,
  getOriginalElement: OriginalElement,
) {
  const properties = property === 'fill' || property === 'stroke' ? [property, `${property}-opacity`] : [property];

  return targets.flatMap(target => {
    const original = getOriginalElement(target);

    if (!original) {
      return [];
    }
    const style = (target as SVGElement).style;
    const base = (original as SVGElement).style;
    const changes = properties.flatMap(name => {
      const attribute = original.getAttribute(name);
      const value = base.getPropertyValue(name);
      const priority = base.getPropertyPriority(name);

      if (
        target.getAttribute(name) === attribute &&
        style.getPropertyValue(name) === value &&
        style.getPropertyPriority(name) === priority
      ) {
        return [];
      }

      return [{ target, original, name, attribute, value, priority }];
    });

    return changes.length && samePPTStyle(target, original, property) ? [] : changes;
  });
}

/** Restore the previous saved value of the batch modified styles. */
export function resetPPTBatchStyles(
  changes: ReturnType<typeof changedPPTStyles>,
  transientClasses?: Iterable<string>,
): ElementEditorMutation {
  const elements = [...new Set(changes.map(({ target }) => target.closest('text') ?? target))];
  const options = { transientClasses };
  const beforeStates = new Map(elements.map(element => [element, readElementEditState(element, options)]));
  const undo = captureElementEditorSnapshot(elements, options);

  try {
    // Preserve the current line height, restore the font size, and recalculate the spacing for each line after the font size is changed.
    const lineHeights = changes.some(change => change.name === 'font-size')
      ? elements
          .filter(element => element.hasAttribute('data-ppt-editor-line-height'))
          .map(element => {
            const session = createPPTElementSession(element, options);

            return { session, value: session.inspect('lineHeight').value };
          })
      : [];

    // Alignment updates text and each line's x together; changing text-anchor back alone is insufficient.
    for (const { target, name, attribute, value } of changes) {
      if (name !== 'text-anchor' || target.localName !== 'text') {
        continue;
      }
      applyPPTElementChange(
        target,
        { kind: 'text-style', name: 'text-anchor', value: value || attribute },
        options,
      );
    }
    for (const { target, original, name, attribute, value, priority } of changes) {
      if (attribute === null) {
        target.removeAttribute(name);
      } else {
        target.setAttribute(name, attribute);
      }
      const style = (target as SVGElement).style;

      if (value) {
        style.setProperty(name, value, priority);
      } else {
        style.removeProperty(name);
      }
      if (!style.length && !original.hasAttribute('style')) {
        target.removeAttribute('style');
      }
    }
    for (const { session, value } of lineHeights) {
      if (value !== null) {
        session.apply([{ key: 'lineHeight', value }]);
      }
    }

    return {
      element: elements[0],
      elements,
      beforeStates,
      label: '批量还原样式',
      undo,
      redo: captureElementEditorSnapshot(elements, options),
    };
  } catch (error) {
    undo();
    throw error;
  }
}
