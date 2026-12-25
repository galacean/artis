// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createElementEditorSession } from './element-editor-session';
import { captureElementEditorSnapshot } from './element-editor-snapshot';
import { readElementEditState } from './element-edit-state';
import type { ElementEditorFieldHandler, ElementEditorSchema } from './element-editor-types';

function fixture() {
  document.body.innerHTML =
    '<div id="a" data-tone="red"></div><div id="b" data-tone="blue"><span>Keep identity</span></div>';
  const a = document.getElementById('a')!,
    b = document.getElementById('b')!;
  const targets = [a, b];
  const handler: ElementEditorFieldHandler = {
    read: () => ({
      value: a.getAttribute('data-tone'),
      mixed: a.getAttribute('data-tone') !== b.getAttribute('data-tone'),
    }),
    targets: () => targets,
    apply: (_element, value) => {
      const undo = captureElementEditorSnapshot(targets);

      targets.forEach(target => target.setAttribute('data-tone', String(value)));

      return { undo, redo: captureElementEditorSnapshot(targets) };
    },
  };
  const schema: ElementEditorSchema = {
    id: 'business',
    selection: { namespace: 'html' },
    sections: [
      {
        title: 'Business',
        fields: [
          { key: 'tone', label: '色彩', control: 'text', binding: { kind: 'handler', name: 'business.tone' } },
          { key: 'plain', label: '普通', control: 'text', binding: { kind: 'attribute', name: 'title' } },
        ],
      },
    ],
  };

  return { a, b, targets, handler, schema };
}

it('reads mixed state and reports complete multi-node history with coalescing, undo, redo and reset', () => {
  const { a, b, handler, schema } = fixture();
  const session = createElementEditorSession(schema, a, { handlers: { 'business.tone': handler } });

  expect(session.inspect('tone').mixed).toBe(true);
  session.apply([{ key: 'tone', value: 'green' }]);
  session.apply([{ key: 'tone', value: 'black' }]);
  session.endInteraction();
  expect(session.isDirty).toBe(true);
  expect(session.inspect('tone').mixed).toBe(false);
  session.undo();
  expect(a.getAttribute('data-tone')).toBe('red');
  expect(b.getAttribute('data-tone')).toBe('blue');
  expect(session.isDirty).toBe(false);
  expect(session.canUndo).toBe(false);
  session.redo();
  expect(b.getAttribute('data-tone')).toBe('black');
  session.reset();
  expect(session.isDirty).toBe(false);
  session.undo();
  expect(b.getAttribute('data-tone')).toBe('black');
  session.redo();
  expect(b.getAttribute('data-tone')).toBe('blue');
  expect(session.isDirty).toBe(false);
});

it('reports external transaction scopes and starts a new group after external undo', () => {
  const { a, b, handler, schema } = fixture();
  const onMutation = vi.fn();
  const session = createElementEditorSession(schema, a, { handlers: { 'business.tone': handler }, onMutation });

  session.apply([{ key: 'tone', value: 'green' }]);
  expect(onMutation.mock.calls[0][0].elements).toEqual([a, b]);
  onMutation.mock.calls[0][0].undo();
  session.apply([{ key: 'tone', value: 'white' }]);
  expect(onMutation).toHaveBeenCalledTimes(2);
  expect(session.canUndo).toBe(false);
});

it('provides original states without replaying DOM and reports one external history entry per interaction', () => {
  const { a, b, handler, schema } = fixture();
  const initialA = readElementEditState(a);
  const initialB = readElementEditState(b);
  const writeA = vi.spyOn(a, 'setAttribute');
  const writeB = vi.spyOn(b, 'setAttribute');
  const onMutation = vi.fn();
  const session = createElementEditorSession(schema, a, { handlers: { 'business.tone': handler }, onMutation });

  session.apply([{ key: 'tone', value: 'green' }]);
  session.apply([{ key: 'tone', value: 'black' }]);
  expect(writeA).toHaveBeenCalledTimes(2);
  expect(writeB).toHaveBeenCalledTimes(2);
  expect(onMutation).toHaveBeenCalledOnce();
  const first = onMutation.mock.calls[0][0];

  expect(first.beforeStates?.get(a)).toEqual(initialA);
  expect(first.beforeStates?.get(b)).toEqual(initialB);
  first.undo();
  expect(a.getAttribute('data-tone')).toBe('red');
  expect(b.getAttribute('data-tone')).toBe('blue');
  first.redo();
  expect(b.getAttribute('data-tone')).toBe('black');
});

it('creates selection sessions without enumerating the owner document', () => {
  const { a, b, handler, schema } = fixture();
  const enumerate = vi.spyOn(document, 'querySelectorAll');

  try {
    createElementEditorSession(schema, a, { handlers: { 'business.tone': handler } });
    createElementEditorSession(schema, b, { handlers: { 'business.tone': handler } });
    expect(enumerate).not.toHaveBeenCalled();
  } finally {
    enumerate.mockRestore();
  }
});

it('captures existing targets first declared before a later mutation without treating them as new nodes', () => {
  const { a, b, handler, schema } = fixture();
  const targets: Element[] = [a];

  handler.targets = () => targets;
  const onMutation = vi.fn();
  const session = createElementEditorSession(schema, a, { handlers: { 'business.tone': handler }, onMutation });
  const before = readElementEditState(b);

  targets.push(b);
  session.apply([{ key: 'tone', value: 'green' }]);
  const mutation = onMutation.mock.calls[0][0];

  expect(mutation.beforeStates?.get(b)).toEqual(before);
  mutation.undo();
  expect(session.isDirty).toBe(false);
  expect(b.parentNode).toBe(document.body);
});

it('records an absence baseline for containers introduced by a structural mutation', () => {
  const { a, b, handler, schema } = fixture();
  let wrapper: Element | undefined;

  handler.targets = () => [a, b, ...(wrapper ? [wrapper] : [])];
  handler.apply = () => {
    const undo = captureElementEditorSnapshot([a, b]);
    const child = b.firstChild!;

    wrapper = document.createElement('section');
    b.append(wrapper);
    wrapper.append(child);

    return { undo, redo: captureElementEditorSnapshot([a, b]) };
  };
  const onMutation = vi.fn();
  const session = createElementEditorSession(schema, a, { handlers: { 'business.tone': handler }, onMutation });

  session.apply([{ key: 'tone', value: 'green' }]);
  const mutation = onMutation.mock.calls[0][0];

  expect(mutation.beforeStates?.get(wrapper)?.parent).toBeNull();
  mutation.undo();
  expect(wrapper?.parentNode).toBeNull();
  expect(session.isDirty).toBe(false);
  mutation.redo();
  expect(wrapper?.parentNode).toBe(b);
  expect(session.isDirty).toBe(true);
});

it('uses the original baseline for handler targets inside a detached subtree', () => {
  const { a, b, handler, schema } = fixture();
  const container = document.createElement('section');

  container.append(a, b);
  const session = createElementEditorSession(schema, a, { handlers: { 'business.tone': handler } });

  session.apply([{ key: 'tone', value: 'green' }]);
  session.reset();
  expect(session.isDirty).toBe(false);
  expect(b.parentNode).toBe(container);
  expect(b.getAttribute('data-tone')).toBe('blue');
});

it('rejects missing handlers and disabled fields without mutating DOM', () => {
  const { a, handler, schema } = fixture();

  expect(() => createElementEditorSession(schema, a)).toThrow('缺少字段处理器');
  handler.read = () => ({ value: null, disabledReason: 'Protected business object' });
  const session = createElementEditorSession(schema, a, { handlers: { 'business.tone': handler } });

  expect(() => session.apply([{ key: 'tone', value: 'green' }])).toThrow('Protected');
  expect(session.isDirty).toBe(false);
});

it('rolls back handlers and ordinary writes together when a later field fails', () => {
  const { a, b, handler, schema } = fixture();
  const child = b.firstChild;
  const invalid: ElementEditorSchema = {
    ...schema,
    sections: [
      ...schema.sections,
      {
        title: 'Invalid',
        fields: [{ key: 'bad', label: 'Invalid', control: 'text', binding: { kind: 'attribute', name: 'onclick' } }],
      },
    ],
  };
  const session = createElementEditorSession(invalid, a, { handlers: { 'business.tone': handler } });

  expect(() =>
    session.apply([
      { key: 'tone', value: 'green' },
      { key: 'plain', value: 'changed' },
      { key: 'bad', value: 'bad' },
    ]),
  ).toThrow();
  expect(a.getAttribute('data-tone')).toBe('red');
  expect(b.getAttribute('data-tone')).toBe('blue');
  expect(a.hasAttribute('title')).toBe(false);
  expect(b.firstChild).toBe(child);
  expect(session.canUndo).toBe(false);
  expect(session.isDirty).toBe(false);
});

it('restores child identities and structural moves without resurrecting old selection decorations', () => {
  const { a, b } = fixture();

  a.className = 'authored selected';
  const child = b.firstChild!;
  const restore = captureElementEditorSnapshot([a, b], { transientClasses: ['selected'] });

  a.appendChild(child);
  a.classList.remove('selected');
  b.classList.add('selected');
  restore();
  expect(b.firstChild).toBe(child);
  expect(a.className).toBe('authored');
  expect(b.classList.contains('selected')).toBe(true);
});

it('restores the original order of several detached sibling scopes regardless of input order', () => {
  for (const reverse of [false, true]) {
    const { a, b } = fixture();
    const tail = document.createElement('footer');

    document.body.append(tail);
    const restore = captureElementEditorSnapshot(reverse ? [b, a] : [a, b]);

    a.remove();
    b.remove();
    restore();
    expect(Array.from(document.body.children)).toEqual([a, b, tail]);
  }
});

it('resets ordinary and handler writes to one baseline without restoring untouched handler scopes', () => {
  const { a, b, handler, schema } = fixture();
  const session = createElementEditorSession(schema, a, { handlers: { 'business.tone': handler } });

  b.setAttribute('data-tone', 'external');
  expect(session.isDirty).toBe(false);
  session.apply([{ key: 'plain', value: 'changed' }]);
  session.reset();
  expect(b.getAttribute('data-tone')).toBe('external');
  expect(session.isDirty).toBe(false);

  const sourceApply = handler.apply;

  handler.apply = (element, value, binding, context) => {
    const undo = captureElementEditorSnapshot([a, b]);

    sourceApply(element, value, binding, context);
    a.style.opacity = '0.5';

    return { undo, redo: captureElementEditorSnapshot([a, b]) };
  };
  session.apply([{ key: 'tone', value: 'green' }]);
  session.endInteraction();
  session.apply([{ key: 'plain', value: 'again' }]);
  session.reset();
  expect(a.getAttribute('style')).toBeNull();
  expect(a.getAttribute('title')).toBeNull();
  expect(session.isDirty).toBe(false);
});
