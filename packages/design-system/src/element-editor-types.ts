import type { ElementEditState } from './element-edit-state';

/** Describe the field control and optional values, shared among different editing interfaces. */
export type ElementEditorControlSchema<Key extends string = string> = {
  key: Key;
  label: string;
  control: 'color' | 'font-family' | 'length' | 'number' | 'select' | 'text' | 'textarea';
  min?: number;
  max?: number;
  step?: number;
  /** Specify the units for the value that the numeric control writes, such as px to represent the border width. */
  unit?: string;
  options?: { label: string; value: string }[];
  /** Keyword prefix, independent of size unit selection. */
  presets?: { label: string; value: string }[];
  units?: { label: string; value: string }[];
  defaultUnit?: string;
  customDefault?: number;
}

/** The value received by a single-edit field. */
export type ElementEditorValue = string | number | null
/** Options used when adjusting element styles. */
export type ElementStyleEditOptions = { detachToken?: boolean }
/** An edit value collection indexed by field key. */
export type ElementEditorValues = Record<string, ElementEditorValue>
/** Map the edit fields to the element's properties or styles. */
export type ElementEditorDOMBinding =
  { kind: 'style'; property: string } | { kind: 'attribute'; name: string } | { kind: 'text' }
/** Specify which custom processor to bind to the specified field. */
export type ElementEditorHandlerBinding = { kind: 'handler'; name: string; property?: string }
/** Bind field to DOM attribute or custom handler. */
export type ElementEditorBinding = ElementEditorDOMBinding | ElementEditorHandlerBinding

/** Read the field value to display the current value and state in the control. */
export type ElementEditorFieldState = {
  value: ElementEditorValue;
  mixed?: boolean;
  disabledReason?: string;
}
/** Organize multiple fields into a single edit transaction. */
export type ElementEditorTransaction = { undo: () => void; redo: () => void }
/** Implement an extension interface to read and write custom fields. */
export interface ElementEditorFieldHandler {
  read: (element: Element, binding: ElementEditorHandlerBinding) => ElementEditorFieldState;
  /** Declare all existing nodes involved in this operation before writing. */
  targets: (element: Element, binding: ElementEditorHandlerBinding) => readonly Element[];
  validate?: (element: Element, value: ElementEditorValue, binding: ElementEditorHandlerBinding) => string | undefined;
  /** The application should modify the fields and return an undoable transaction. If an exception is thrown, the processor should roll back the part of the write that it has performed. */
  apply: (element: Element, value: ElementEditorValue, binding: ElementEditorHandlerBinding, context: { transientClasses?: Iterable<string> }) => ElementEditorTransaction;
}
/** Set of custom field processors registered by name. */
export type ElementEditorFieldHandlers = Readonly<Record<string, ElementEditorFieldHandler>>

/** An editable single read-write field in the editor. */
export type ElementEditorField = Omit<ElementEditorControlSchema, 'control'> & {
  control: ElementEditorControlSchema['control'] | 'custom';
  binding: ElementEditorBinding;
  defaultValue?: ElementEditorValue;
  validate?: (value: ElementEditorValue, element: Element) => string | undefined;
  visibleWhen?: (values: ElementEditorValues, element: Element) => boolean;
}

/** Declare editable fields, matching conditions, and bound elements for element editing configuration. */
export type ElementEditorSchema = {
  id: string;
  selection: { namespace: 'html' | 'svg' | 'all'; includeSelector?: string; excludeSelector?: string };
  sections: readonly { title: string; fields: readonly ElementEditorField[] }[];
}

/** A single change made to the edit target. */
export type ElementEditorMutation = {
  label: string;
  element: Element;
  elements?: readonly Element[];
  /** The interaction snapshots are taken at the index of the affected node before the interaction. The SDK creates these snapshots. */
  beforeStates?: ReadonlyMap<Element, ElementEditState>;
  undo: () => void;
  redo: () => void;
}
