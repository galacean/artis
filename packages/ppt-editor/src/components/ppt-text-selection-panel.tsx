import type { HtmlElementQuickEditPanelProps, HtmlStyleFieldSchema } from '@galacean/design-system-ui';
import type { ElementEditorValue } from '@galacean/design-system/element-editor';
import type { InlineSelection, StyleRun } from '../inline-text/text-range';

/** Panel for selecting the area corresponding to the text attribute. */
export type TextSelection = {
  selection: InlineSelection;
  change: (field: HtmlStyleFieldSchema, value: ElementEditorValue, restore?: boolean) => void;
};

function sameRuns(a?: readonly StyleRun[], b?: readonly StyleRun[]): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }

  return a.every((run, index) => {
    const other = b[index];

    return run.start === other.start && run.end === other.end && run.value === other.value;
  });
}

/** @hidden */
export function rangePanelProps(
  panel: HtmlElementQuickEditPanelProps,
  { selection, change }: TextSelection,
): HtmlElementQuickEditPanelProps {
  const { values, mixed } = selection.styles;
  const fields =
    panel.schema?.commonSections
      .flatMap(section => section.fields ?? [])
      .filter(field => field.key in values) ?? [];
  const lines = fields.filter(field => field.key === 'lineHeight');
  const initial = selection.initial;

  return {
    ...panel,
    schema: {
      id: 'ppt-text-range',
      textSections: [],
      commonSections: [
        {
          title: selection.scope,
          fields: fields.filter(field => !lines.includes(field)),
        },
        ...(lines.length ? [{ title: `行距 · ${selection.lineScope}`, fields: lines }] : []),
      ],
      extraSections: [],
    },
    values: { ...panel.values, ...values },
    isStyleModified: property => {
      const key = fields.find(field => field.property === property)?.key;

      if (!key || !initial) {
        return false;
      }
      if (!initial.mixed.has(key)) {
        return initial.values[key] !== values[key];
      }

      return !sameRuns(initial.runs[key], selection.styles.runs[key]);
    },
    onStyleChange: (field, value) => change(field, value),
    onStyleBatchChange: changes => changes.forEach(({ field, value }) => change(field, value)),
    onStyleReset: field => change(field, null, true),
    onStyleBatchReset: () => {},
    getFieldOptions: field => ({
      placeholder: mixed.has(field.key) ? '混合值' : '未设置',
      opacityInputReadOnly: mixed.has(field.key),
    }),
    renderField: (field, control) => <div data-ppt-field-key={field.key}>{control}</div>,
  };
}
