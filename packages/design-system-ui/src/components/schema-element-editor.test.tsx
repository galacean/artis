// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElementEditorSession } from '@galacean/design-system/element-editor';
import type { ElementEditorSchema, ElementEditorSession } from '@galacean/design-system/element-editor';
import { SchemaElementEditor } from './schema-element-editor';
import { ElementEditorFieldControl } from './element-editor-field';

const schema: ElementEditorSchema = {
  id: 'svg-fields',
  selection: { namespace: 'svg' },
  sections: [
    {
      title: 'SVG',
      fields: [{ key: 'viewBox', label: '视图', control: 'custom', binding: { kind: 'attribute', name: 'viewBox' } }],
    },
  ],
};

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
const container = document.createElement('div');
let root = createRoot(container);

afterEach(() => {
  act(() => root.unmount());
  root = createRoot(container);
});

describe('schema form session ownership', () => {
  it('keeps read-only fields disabled without rendering their reasons', () => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    act(() => root.render(
      <SchemaElementEditor
        schema={{
          id: 'read-only-fields',
          selection: { namespace: 'svg' },
          sections: [{ title: '尺寸', fields: [{
            key: 'width', label: '宽度', control: 'custom',
            binding: { kind: 'handler', name: 'dimensions' },
          }] }],
        }}
        element={element}
        handlers={{ dimensions: {
          read: () => ({ value: 10, disabledReason: '无法调整尺寸' }),
          targets: target => [target],
          apply: vi.fn(),
        } }}
        showActions={false}
        renderField={() => <input aria-label="宽度" />}
      />,
    ));
    expect(container.querySelector('input')?.matches(':disabled')).toBe(true);
    expect(container.textContent).not.toContain('无法调整尺寸');
    expect(container.querySelector('fieldset[title]')).toBeNull();
  });

  it('does not apply CSS opacity conversion to a numeric attribute control', () => {
    const render = (property?: string) =>
      renderToStaticMarkup(
        <ElementEditorFieldControl
          field={{ key: 'opacity', label: '透明度', control: 'number', property }}
          value={0.5}
          onChange={vi.fn()}
          onInteractionEnd={vi.fn()}
        />,
      );

    expect(render()).toContain('value="0.5"');
    expect(render('opacity')).toContain('value="50"');
  });
  it('keeps local history through an equivalent inline schema rerender', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const onSession = vi.fn<(session: ElementEditorSession) => void>();
    const render = (sessionKey?: number) =>
      act(() =>
        root.render(
          <SchemaElementEditor
            schema={{ ...schema }}
            element={svg}
            sessionKey={sessionKey}
            onSession={onSession}
            showActions={false}
            renderField={() => <span>field</span>}
          />,
        ),
      );

    render();
    const session = onSession.mock.calls[0][0];

    act(() => {
      session.apply([{ key: 'viewBox', value: '0 0 20 20' }]);
      session.endInteraction();
    });
    render();
    expect(onSession).toHaveBeenCalledTimes(1);
    expect(session.canUndo).toBe(true);
    act(() => session.undo());
    expect(svg.getAttribute('viewBox')).toBeNull();
    render(2);
    expect(onSession).toHaveBeenCalledTimes(2);
  });

  it('renders a host session and preserves its history when the form remounts', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const session = createElementEditorSession(schema, svg);

    session.apply([{ key: 'viewBox', value: '0 0 30 30' }]);
    act(() =>
      root.render(
        <SchemaElementEditor
          session={session}
          showActions={false}
          renderField={(_field, context) => <span>{context.value}</span>}
        />,
      ),
    );
    expect(container.textContent).toContain('0 0 30 30');
    act(() => root.render(null));
    act(() =>
      root.render(
        <SchemaElementEditor
          session={session}
          showActions={false}
          renderField={(_field, context) => <span>{context.value}</span>}
        />,
      ),
    );
    act(() => session.undo());
    expect(svg.getAttribute('viewBox')).toBeNull();
    expect(container.textContent).not.toContain('0 0 30 30');
  });
});
