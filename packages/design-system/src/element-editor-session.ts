import { createElementMutationSession } from './element-mutation-session';
import type { ElementMutationOptions } from './element-mutation-session';
import { captureElementEditorSnapshot } from './element-editor-snapshot';
import { equalElementEditState, readElementEditState } from './element-edit-state';
import type { ElementEditState } from './element-edit-state';
import type { HtmlStyleAuthoringOptions } from './html-style-authoring';
import type {
  ElementEditorFieldHandlers,
  ElementEditorHandlerBinding,
  ElementEditorField,
  ElementEditorFieldState,
  ElementEditorMutation,
  ElementEditorSchema,
  ElementEditorTransaction,
  ElementEditorValue,
  ElementEditorValues,
} from './element-editor-types';

/** Check if the target element is applicable to the specified editing configuration. */
export function matchesElementEditorSchema(schema: ElementEditorSchema, element: Element): boolean {
  const policy = schema.selection;

  if (policy.namespace === 'html' && element.namespaceURI !== 'http://www.w3.org/1999/xhtml') {return false;}
  if (policy.namespace === 'svg' && element.namespaceURI !== 'http://www.w3.org/2000/svg') {return false;}
  try {
    return (
      (!policy.includeSelector || element.matches(policy.includeSelector)) &&
      (!policy.excludeSelector || !element.closest(policy.excludeSelector))
    );
  } catch {
    return false;
  }
}

/** Create a read-write field for the target element and submit the changes. */
export function createElementEditorSession(
  schema: ElementEditorSchema,
  element: Element,
  options: ElementMutationOptions & {
    handlers?: ElementEditorFieldHandlers;
    onMutation?: (mutation: ElementEditorMutation) => void;
  } = {},
) {
  if (!matchesElementEditorSchema(schema, element)) {throw new Error('当前元素不属于此编辑器的选择范围');}
  const fields = schema.sections.flatMap(section => section.fields);

  if (new Set(fields.map(field => field.key)).size !== fields.length) {throw new Error('编辑器 schema 的字段 key 必须唯一');}
  const fieldMap = new Map(fields.map(field => [field.key, field]));
  const mutations = createElementMutationSession(element, options);
  const listeners = new Set<() => void>();
  const undoStack: ElementEditorMutation[] = [],
    redoStack: ElementEditorMutation[] = [];
  const createdTargets = new Set<Element>();
  const baselines = new Map<Element, ElementEditState>();
  const scopes = new Set<Element>();
  const handlerOriginals = new Map<string, () => void>();
  const touchedHandlerTargets = new Set<Element>();
  const trackedTargets = new Set<Element>([element]);
  const state = (target: Element) => readElementEditState(target, options);
  const remember = (targets: readonly Element[], created = false) => {
    for (const target of targets) {
      if (target.ownerDocument !== element.ownerDocument) {throw new Error('编辑处理器不能修改其他文档');}
      scopes.add(target);
      if (!baselines.has(target)) {
        const baseline = state(target);

        if (created) {
          baseline.parent = null;
          createdTargets.add(target);
        }
        baselines.set(target, baseline);
      }
    }
  };
  const handler = (binding: ElementEditorHandlerBinding) => {
    const found = options.handlers?.[binding.name];

    if (!found) {throw new Error('缺少字段处理器：' + binding.name);}

    return found;
  };
  const targetsFor = (field: ElementEditorField) =>
    field.binding.kind === 'handler'
      ? [...new Set([element, ...handler(field.binding).targets(element, field.binding)])]
      : [element];

  remember([element]);
  for (const field of fields) {
    if (field.binding.kind !== 'handler') {continue;}
    const targets = targetsFor(field);

    remember(targets);
  }
  const handlerBaselines = new Map(
    [...scopes].map(target => [target, captureElementEditorSnapshot([target], options)]),
  );
  const isDirty = () =>
    [...baselines].some(
      ([target, baseline]) =>
        trackedTargets.has(target) &&
        !(createdTargets.has(target) && target.parentNode === null) &&
        !equalElementEditState(baseline, state(target)),
    );
  const notify = () => listeners.forEach(listener => listener());
  let interaction: {
    key: string;
    transactions: ElementEditorTransaction[];
    beforeStates: Map<Element, ElementEditState>;
    mutation: ElementEditorMutation;
  } | undefined;
  const record = (label: string, transaction: ElementEditorTransaction, beforeStates: ReadonlyMap<Element, ElementEditState>, key: string) => {
    if (interaction?.key === key) {
      interaction.transactions.push(transaction);
      beforeStates.forEach((before, target) => {
        if (!interaction!.beforeStates.has(target)) {interaction!.beforeStates.set(target, before);}
      });
      notify();

      return;
    }
    const group = { key, transactions: [transaction], beforeStates: new Map(beforeStates) };
    const mutation: ElementEditorMutation = {
      label,
      element,
      get elements() {
        return [...group.beforeStates.keys()];
      },
      beforeStates: group.beforeStates,
      undo: () => {
        interaction = undefined;
        [...group.transactions].reverse().forEach(item => item.undo());
        notify();
      },
      redo: () => {
        interaction = undefined;
        group.transactions.forEach(item => item.redo());
        notify();
      },
    };

    interaction = { ...group, mutation };
    if (options.onMutation) {options.onMutation(mutation);} else {
      undoStack.push(mutation);
      redoStack.length = 0;
    }
    notify();
  };
  const inspect = (key: string): ElementEditorFieldState => {
    const field = fieldMap.get(key);

    if (!field) {throw new Error('未知字段：' + key);}
    if (field.binding.kind === 'handler') {
      try {
        return handler(field.binding).read(element, field.binding);
      } catch (error) {
        return { value: null, disabledReason: error instanceof Error ? error.message : '无法读取字段' };
      }
    }
    const raw = mutations.read(field.binding);
    const numeric = field.unit && raw?.endsWith(field.unit) ? raw.slice(0, -field.unit.length).trim() : raw;

    return {
      value:
        raw === null || raw === ''
          ? (field.defaultValue ?? (field.control === 'number' ? null : ''))
          : field.control === 'number' && Number.isFinite(Number(numeric)) && numeric?.trim()
            ? Number(numeric)
            : raw,
    };
  };
  const read = (): ElementEditorValues =>
    Object.fromEntries(fields.map(field => [field.key, inspect(field.key).value]));
  const validate = (field: ElementEditorField, value: ElementEditorValue) => {
    if (field.control === 'number' && value !== null && value !== '') {
      const number = Number(value);

      if (!Number.isFinite(number)) {throw new Error(field.label + '请输入有效数字');}
      if (field.min !== undefined && number < field.min) {throw new Error(field.label + '不能小于 ' + field.min);}
      if (field.max !== undefined && number > field.max) {throw new Error(field.label + '不能大于 ' + field.max);}
    }
    if (field.binding.kind === 'handler') {
      const current = inspect(field.key);

      if (current.disabledReason) {throw new Error(current.disabledReason);}
      const error = handler(field.binding).validate?.(element, value, field.binding);

      if (error) {throw new Error(error);}
    }
    const error = field.validate?.(value, element);

    if (error) {throw new Error(error);}
  };

  return {
    schema,
    element,
    read,
    inspect,
    subscribe(listener: () => void) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    get canUndo() {
      return undoStack.length > 0;
    },
    get canRedo() {
      return redoStack.length > 0;
    },
    get externalHistory() {
      return Boolean(options.onMutation);
    },
    get isDirty() {
      return isDirty();
    },
    apply(changes: readonly { key: string; value: ElementEditorValue; options?: HtmlStyleAuthoringOptions }[]) {
      if (!matchesElementEditorSchema(schema, element)) {throw new Error('元素已不满足选择规则');}
      const pending = changes.map(change => {
        const field = fieldMap.get(change.key);

        if (!field) {throw new Error('未知字段：' + change.key);}
        validate(field, change.value);

        return { ...change, field };
      });

      if (!pending.length) {return;}
      const affected = new Set(pending.flatMap(({ field }) => targetsFor(field)));

      remember([...affected]);
      const beforeStates = new Map([...affected].map(target => [target, state(target)]));
      const rollback = captureElementEditorSnapshot([...affected], options);
      const completed: ElementEditorTransaction[] = [];
      const originals: [string, () => void][] = [];
      const customTargets = new Set<Element>();

      try {
        for (const { field, value, options: styleOptions } of pending) {
          if (field.binding.kind === 'handler') {
            const binding = field.binding;
            const targets = targetsFor(field);
            const before = targets.map(target => state(target));
            const transaction = handler(binding).apply(element, value, binding, options);
            const afterTargets = targetsFor(field);

            afterTargets.forEach(target => affected.add(target));
            // Existing targets are declared before apply; new containers appear afterwards.
            remember(afterTargets, true);
            afterTargets.forEach(target => {
              if (!beforeStates.has(target)) {beforeStates.set(target, baselines.get(target)!);}
            });
            const changed =
              targets.some((target, index) => !equalElementEditState(before[index], state(target))) ||
              afterTargets.some(target => !targets.includes(target));

            if (!changed) {
              transaction.undo();
              continue;
            }
            completed.push(transaction);
            targets.forEach(target => customTargets.add(target));
            originals.push([binding.name + ':' + (binding.property ?? ''), transaction.undo]);
          } else {
            const transaction = mutations.apply([
              {
                binding: field.binding,
                options: styleOptions,
                value:
                  field.control === 'number' && field.unit && value !== null && value !== ''
                    ? String(value) + field.unit
                    : value,
              },
            ]);

            if (transaction.changed) {completed.push(transaction);}
          }
        }
      } catch (error) {
        [...completed].reverse().forEach(transaction => transaction.undo());
        rollback();
        throw error;
      }
      if (!completed.length) {return;}
      affected.forEach(target => trackedTargets.add(target));
      customTargets.forEach(target => touchedHandlerTargets.add(target));
      originals.forEach(([key, restore]) => {
        if (!handlerOriginals.has(key)) {handlerOriginals.set(key, restore);}
      });
      record(
        pending.map(change => change.field.label).join('、'),
        {
          undo: () => [...completed].reverse().forEach(transaction => transaction.undo()),
          redo: () => completed.forEach(transaction => transaction.redo()),
        },
        beforeStates,
        pending.map(change => change.key).join(','),
      );
    },
    endInteraction() {
      interaction = undefined;
    },
    reset() {
      if (!isDirty()) {return;}
      const targets = [...trackedTargets];
      const before = captureElementEditorSnapshot(targets, options);
      const beforeStates = new Map(targets.map(target => [target, state(target)]));

      mutations.reset();
      [...handlerOriginals.values()].reverse().forEach(restore => restore());
      touchedHandlerTargets.forEach(target => handlerBaselines.get(target)?.());
      if ([...beforeStates].every(([target, previous]) => equalElementEditState(previous, state(target)))) {return;}
      const after = captureElementEditorSnapshot(targets, options);

      interaction = undefined;
      record('重置元素', { undo: before, redo: after }, beforeStates, 'reset');
      interaction = undefined;
    },
    undo() {
      interaction = undefined;
      const mutation = undoStack.pop();

      if (mutation) {
        redoStack.push(mutation);
        mutation.undo();
      }
    },
    redo() {
      interaction = undefined;
      const mutation = redoStack.pop();

      if (mutation) {
        undoStack.push(mutation);
        mutation.redo();
      }
    },
  };
}
/** Reuse the editing session when reading and modifying the target element. */
export type ElementEditorSession = ReturnType<typeof createElementEditorSession>;
