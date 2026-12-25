import { captureElementEditorSnapshot, createElementEditorSession } from '@galacean/design-system/element-editor';
import type {
  ElementEditorHandlerBinding,
  ElementEditorMutation,
  ElementEditorSchema,
} from '@galacean/design-system/element-editor';
import { PPT_PAGE_FIELD_HANDLERS } from '../page-editing/page-schema';
import { PPT_ELEMENT_SCHEMA } from './element-schema';
import { PPT_FIELD_HANDLERS } from './field-handlers';
import { normalizePPTTextSpacing } from './text/text-advance';

type SessionOptions = Omit<NonNullable<Parameters<typeof createElementEditorSession>[2]>, 'handlers'>;

/** Create an edit session for SVG elements that supports undo and redo operations. */
export function createPPTElementSession(
  element: Element,
  { schema = PPT_ELEMENT_SCHEMA, onMutation, ...options }: SessionOptions & { schema?: ElementEditorSchema } = {},
) {
  const handleMutation = onMutation
    ? (mutation: ElementEditorMutation) => {
        const target = mutation.element;

        if (target.localName !== 'text' && target.localName !== 'tspan') {
          onMutation(mutation);

          return;
        }
        let restore: (() => void) | undefined;

        normalizePPTTextSpacing(target, () => {
          restore = captureElementEditorSnapshot([target], {
            transientClasses: options.transientClasses,
          });
        });
        if (!restore) {
          onMutation(mutation);

          return;
        }
        onMutation({
          ...mutation,
          undo: () => {
            restore?.();
            mutation.undo();
          },
          redo: () => {
            mutation.redo();
            normalizePPTTextSpacing(target);
          },
        });
      }
    : undefined;

  return createElementEditorSession(schema, element, {
    ...options,
    onMutation: handleMutation,
    handlers: PPT_FIELD_HANDLERS,
  });
}

/** Check the current value and editability of a single edit field. */
export function inspectPPTField(element: Element, binding: ElementEditorHandlerBinding) {
  const handler = binding.name === 'ppt.page'
    ? PPT_PAGE_FIELD_HANDLERS[binding.name]
    : PPT_FIELD_HANDLERS[binding.name];

  return {
    targets: handler.targets(element, binding),
    readValue: () => handler.read(element, binding),
  };
}
