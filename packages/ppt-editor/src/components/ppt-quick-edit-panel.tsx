import { ElementEditorFieldControl, HtmlElementQuickEditPanel } from '@galacean/design-system-ui';
import type { HtmlElementQuickEditPanelProps } from '@galacean/design-system-ui';
import type { ElementEditorMutation, ElementEditorSession } from '@galacean/design-system/element-editor';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ComponentType, FormEventHandler, RefObject } from 'react';
import { resolveSvgTextAlign, samePPTStyle } from '../element-editing/style-value';
import { clampPPTFontSize } from '../element-editing/text/editing';
import { PPTContentField } from './ppt-content-field';
import { simplifyPPTPanelProps } from './ppt-master-schema';
import { renderPPTSpacingField } from './ppt-spacing-field';
import type { PPTSpacingSelectComponent } from './ppt-spacing-field';
import { displayShapeNumber, validateFontSizeInput } from './ppt-svg-inspector-resources';
import type { PPTSvgInspectorTextAreaProps } from './ppt-svg-inspector-types';
import { rangePanelProps } from './ppt-text-selection-panel';
import type { TextSelection } from './ppt-text-selection-panel';
import { usePPTNumberScrub } from './use-ppt-number-scrub';

const PENDING_SELECTOR = '[data-artis-style-draft="pending"], [aria-invalid="true"]';

function collectPendingProperties(root: HTMLElement): Set<string> {
  const properties = new Set<string>();

  root.querySelectorAll<HTMLElement>(PENDING_SELECTOR).forEach(node => {
    const property = node.closest<HTMLElement>('[data-style-property]')?.getAttribute('data-style-property');

    if (property) {
      properties.add(property);
    }
  });

  return properties;
}

function discardPendingFieldDraft(root: HTMLElement | null, property: string): void {
  const fieldEl = Array.from(root?.querySelectorAll<HTMLElement>('[data-style-property]') ?? []).find(
    el => el.getAttribute('data-style-property') === property,
  );

  if (!fieldEl) {
    return;
  }
  const seen = new Set<HTMLElement>();

  for (const node of Array.from(fieldEl.querySelectorAll<HTMLElement>(PENDING_SELECTOR))) {
    const focusable = node.matches('input, textarea, select, [contenteditable]')
      ? node
      : (node.querySelector<HTMLElement>('input, textarea, select, [contenteditable]') ?? node);

    if (seen.has(focusable)) {
      continue;
    }
    seen.add(focusable);
    focusable.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    focusable.blur();
  }
}

/** Host provides selection and target information during rapid editing. */
export interface PPTQuickEditTargetContext {
  element: Element;
  originalElement?: Element;
  session: RefObject<ElementEditorSession | null>;
  onMutation: (mutation: ElementEditorMutation) => void;
  inline?: TextSelection;
}

/** Configure the target element, controls, and interaction callbacks for the quick edit panel. */
export interface PPTQuickEditShellProps extends HtmlElementQuickEditPanelProps {
  target?: PPTQuickEditTargetContext | null;
  batchElements?: readonly Element[];
  transientClasses?: Iterable<string>;
  QuickEditPanel?: ComponentType<HtmlElementQuickEditPanelProps>;
  TextArea?: ComponentType<
    PPTSvgInspectorTextAreaProps & { onBeforeInput?: FormEventHandler<HTMLTextAreaElement> }
  >;
  SelectComponent?: PPTSpacingSelectComponent;
  onError?: (text: string) => void;
}

/** Provide a quick edit panel container for the selected slide element. */
export function PPTQuickEditShell({
  target,
  batchElements,
  transientClasses,
  QuickEditPanel = HtmlElementQuickEditPanel,
  TextArea,
  SelectComponent,
  onError,
  renderStyleOptionIcon,
  ...panelProps
}: PPTQuickEditShellProps) {
  const inline = target?.inline;
  const props = inline ? rangePanelProps(panelProps, inline) : simplifyPPTPanelProps(panelProps);
  const original = target?.originalElement;
  const scrubHandlers = usePPTNumberScrub(
    props,
    target?.session ?? null,
    inline?.selection.range,
    batchElements,
    onError,
  );
  const [sizeRevision, resetSize] = useState(0);
  const addedLink = Boolean(
    !inline && original && !original.closest('a') && 'link' in props.values && props.values.link,
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const [pendingProperties, setPendingProperties] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return undefined;
    }
    const sync = () => {
      const linkInput = container.querySelector<HTMLInputElement>('[data-ppt-field-key="link"] input');

      if (linkInput && (!linkInput.placeholder || linkInput.placeholder === '未设置')) {
        linkInput.placeholder = 'https://... 或 #slide-1';
      }
      const next = collectPendingProperties(container);

      setPendingProperties(current =>
        current.size === next.size && Array.from(current).every(item => next.has(item)) ? current : next,
      );
    };

    sync();
    const Observer = container.ownerDocument.defaultView?.MutationObserver;

    if (!Observer) {
      return undefined;
    }
    const observer = new Observer(sync);

    observer.observe(container, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-artis-style-draft', 'aria-invalid'],
    });

    return () => observer.disconnect();
  }, []);

  const isStyleModified = useCallback(
    (property: string) =>
      pendingProperties.has(property) ||
      (property === 'href' && addedLink && !props.disabled) ||
      (props.isStyleModified(property) &&
        !(!inline && original && target && samePPTStyle(target.element, original, property))),
    [addedLink, pendingProperties, props, original, target, inline],
  );

  const onStyleReset = useCallback<HtmlElementQuickEditPanelProps['onStyleReset']>(
    field => {
      discardPendingFieldDraft(containerRef.current, field.property);
      let value: string | undefined;

      if (field.property === 'text-align' && original) {
        const text = original.closest('text') ?? original;
        const align = resolveSvgTextAlign(original);

        if (align !== 'left' || text.hasAttribute('text-anchor')) {
          value = align;
        }
      } else if (field.property === 'href' && addedLink) {
        value = '';
      }
      if (value === undefined) {
        props.onStyleReset(field);

        return;
      }
      props.onInteractionEnd();
      props.onStyleChange(field, value);
      props.onInteractionEnd();
    },
    [addedLink, original, props],
  );

  const renderField: NonNullable<HtmlElementQuickEditPanelProps['renderField']> = (field, control) => {
    if (String(field.key) === 'multilineText' && target?.element.localName === 'text') {
      return (
        <PPTContentField
          element={target.element}
          onMutation={target.onMutation}
          disabled={props.disabled}
          transientClasses={transientClasses}
          TextArea={TextArea}
          onInteractionEnd={props.onInteractionEnd}
        />
      );
    }
    if ((field.key === 'fontWeight' && (inline || !props.renderField)) || (inline && field.control === 'select')) {
      const options = props.getFieldOptions?.(field);

      return (
        <div data-ppt-field-key={field.key}>
          <ElementEditorFieldControl
            field={field}
            dropdown={target ? { disabled: props.disabled } : undefined}
            value={props.values[field.key]}
            placeholder={options?.placeholder}
            onChange={value => props.onStyleChange(field, value)}
            onInteractionEnd={props.onInteractionEnd}
          />
        </div>
      );
    }
    if (field.key === 'fontSize' && (target || batchElements)) {
      const options = props.getFieldOptions?.(field);
      const current = props.values.fontSize;
      const content = (
        <div data-ppt-field-key="fontSize" data-ppt-shell-control="true">
          <ElementEditorFieldControl
            key={sizeRevision}
            field={field}
            value={current}
            placeholder={options?.placeholder}
            validate={validateFontSizeInput}
            onCancel={options?.onCancel}
            onInteractionEnd={props.onInteractionEnd}
            onChange={value => {
              const safe = inline ? value : clampPPTFontSize(batchElements ?? target!.element, value);

              props.onStyleChange(field, safe);
              if (safe !== value || (inline && value !== current)) {
                resetSize(n => n + 1);
              }
            }}
          />
        </div>
      );

      return !inline && props.renderField ? props.renderField(field, content) : content;
    }
    if (field.property === 'rx') {
      const options = props.getFieldOptions?.(field);
      const radius = props.values[field.key];
      const displayed = radius === undefined ? undefined : displayShapeNumber(radius);
      const content = (
        <div data-ppt-field-key="rx" data-ppt-shell-control="true">
          <ElementEditorFieldControl
            field={field}
            key={radius === displayed ? 'exact' : String(radius)}
            value={displayed}
            placeholder={options?.placeholder}
            onCancel={options?.onCancel}
            onChange={value => props.onStyleChange(field, value)}
            onInteractionEnd={props.onInteractionEnd}
          />
        </div>
      );

      return props.renderField ? props.renderField(field, content) : content;
    }

    return renderPPTSpacingField(
      field,
      control,
      props,
      original,
      target?.element,
      inline?.selection.range,
      SelectComponent,
    );
  };

  return (
    <div ref={containerRef} data-ppt-range-panel={inline ? true : undefined} {...scrubHandlers}>
      <QuickEditPanel
        key={inline ? 'range' : 'object'}
        {...props}
        renderField={renderField}
        isStyleModified={isStyleModified}
        onStyleReset={onStyleReset}
        renderStyleOptionIcon={renderStyleOptionIcon}
      />
    </div>
  );
}
