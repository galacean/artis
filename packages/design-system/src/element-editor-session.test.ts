// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createElementEditorSession, matchesElementEditorSchema } from './element-editor-session';
import type { ElementEditorSchema } from './element-editor-types';

const svgSchema: ElementEditorSchema = {
  id: 'svg',
  selection: { namespace: 'svg', excludeSelector: 'defs' },
  sections: [
    {
      title: 'SVG',
      fields: [
        { key: 'fill', label: '填充', control: 'color', binding: { kind: 'style', property: 'fill' } },
        { key: 'viewBox', label: '视图', control: 'text', binding: { kind: 'attribute', name: 'viewBox' } },
        { key: 'opacity', label: '透明度', control: 'number', binding: { kind: 'style', property: 'opacity' } },
      ],
    },
  ],
};

describe('schema element editing', () => {
  it('does not record identical attributes, and recognizes a return to the original value', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    svg.setAttribute('viewBox', '0 0 10 10');
    const session = createElementEditorSession(svgSchema, svg);

    session.apply([{ key: 'viewBox', value: '0 0 10 10' }]);
    expect(session.canUndo).toBe(false);
    session.apply([{ key: 'viewBox', value: '0 0 20 20' }]);
    session.endInteraction();
    expect(session.isDirty).toBe(true);
    session.apply([{ key: 'viewBox', value: '0 0 10 10' }]);
    session.endInteraction();
    expect(session.isDirty).toBe(false);
    expect(session.canUndo).toBe(true);
    session.undo();
    expect(session.isDirty).toBe(true);
    session.redo();
    expect(session.isDirty).toBe(false);
  });
  it('round-trips explicit number units and preserves incompatible units for display', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    svg.style.strokeWidth = '2px';
    const field = {
      key: 'stroke',
      label: '描边',
      control: 'number' as const,
      unit: 'px',
      binding: { kind: 'style' as const, property: 'stroke-width' },
    };
    const schema: ElementEditorSchema = {
      id: 'units',
      selection: { namespace: 'svg' },
      sections: [{ title: 'x', fields: [field] }],
    };
    const session = createElementEditorSession(schema, svg);

    expect(session.read().stroke).toBe(2);
    session.apply([{ key: 'stroke', value: 3 }]);
    expect(svg.style.strokeWidth).toBe('3px');
    session.undo();
    expect(svg.style.strokeWidth).toBe('2px');
    svg.style.strokeWidth = '1em';
    expect(session.read().stroke).toBe('1em');
    const withoutUnit = createElementEditorSession(
      { ...schema, sections: [{ title: 'x', fields: [{ ...field, unit: undefined }] }] },
      svg,
    );

    expect(withoutUnit.read().stroke).toBe('1em');
  });
  it('does not restore a stale selection highlight when host history targets another element', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    svg.classList.add('artwork', 'artis-html-element-target-selected');
    const session = createElementEditorSession(svgSchema, svg, {
      transientClasses: ['artis-html-element-target-selected'],
    });

    session.apply([{ key: 'fill', value: 'red' }]);
    session.endInteraction();
    svg.classList.remove('artis-html-element-target-selected');
    session.undo();
    expect(svg.classList.contains('artwork')).toBe(true);
    expect(svg.classList.contains('artis-html-element-target-selected')).toBe(false);
  });
  it('groups repeated interaction updates and updates the final redo snapshot', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const session = createElementEditorSession(svgSchema, svg);

    session.apply([{ key: 'fill', value: 'red' }]);
    session.apply([{ key: 'fill', value: 'blue' }]);
    session.endInteraction();
    session.undo();
    expect(svg.getAttribute('style')).toBeNull();
    expect(session.canUndo).toBe(false);
    session.redo();
    expect(svg.style.fill).toBe('blue');
  });
  it('breaks a history group after an external undo and validates numeric schema limits', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const onMutation = vi.fn();
    const session = createElementEditorSession(svgSchema, svg, { onMutation });

    session.apply([{ key: 'fill', value: 'red' }]);
    onMutation.mock.calls[0][0].undo();
    session.apply([{ key: 'fill', value: 'blue' }]);
    expect(onMutation).toHaveBeenCalledTimes(2);
    const bounded: ElementEditorSchema = {
      id: 'bounded',
      selection: { namespace: 'svg' },
      sections: [
        {
          title: 'x',
          fields: [
            {
              key: 'n',
              label: '描边宽度',
              control: 'number',
              min: 0,
              binding: { kind: 'attribute', name: 'stroke-width' },
            },
          ],
        },
      ],
    };

    expect(() => createElementEditorSession(bounded, svg).apply([{ key: 'n', value: -1 }])).toThrow('不能小于');
    expect(svg.hasAttribute('stroke-width')).toBe(false);
  });
  it('does not mutate on read and preserves case-sensitive SVG attributes', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    svg.setAttribute('viewBox', '0 0 100 100');
    const before = svg.outerHTML;
    const session = createElementEditorSession(svgSchema, svg);

    expect(session.read().viewBox).toBe('0 0 100 100');
    expect(svg.outerHTML).toBe(before);
    session.apply([
      { key: 'viewBox', value: '0 0 200 200' },
      { key: 'fill', value: '#ff0000' },
    ]);
    expect(svg.getAttribute('viewBox')).toBe('0 0 200 200');
    expect(svg.style.fill).toBe('rgb(255, 0, 0)');
    session.undo();
    expect(svg.outerHTML).toBe(before);
    session.redo();
    expect(svg.getAttribute('viewBox')).toBe('0 0 200 200');
    session.reset();
    expect(svg.outerHTML).toBe(before);
  });
  it('supports shared host history and preserves unrelated attributes on reset', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    svg.setAttribute('viewBox', '0 0 10 10');
    const onMutation = vi.fn();
    const session = createElementEditorSession(svgSchema, svg, { onMutation });

    session.apply([{ key: 'viewBox', value: '0 0 20 20' }]);
    expect(onMutation).toHaveBeenCalledOnce();
    expect(session.canUndo).toBe(false);
    svg.setAttribute('data-other', 'keep');
    session.reset();
    expect(svg.getAttribute('data-other')).toBe('keep');
    expect(svg.getAttribute('viewBox')).toBe('0 0 10 10');
  });
  it('validates an entire batch before writing and rejects unknown keys and wrong namespaces', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const schema: ElementEditorSchema = {
      ...svgSchema,
      sections: [
        {
          title: 'x',
          fields: [
            ...svgSchema.sections[0].fields,
            {
              key: 'width',
              label: '宽度',
              control: 'number',
              binding: { kind: 'attribute', name: 'width' },
              validate: value => (Number(value) < 0 ? '不能为负' : undefined),
            },
          ],
        },
      ],
    };
    const session = createElementEditorSession(schema, svg);

    expect(() =>
      session.apply([
        { key: 'fill', value: 'red' },
        { key: 'width', value: -1 },
      ]),
    ).toThrow('不能为负');
    expect(svg.getAttribute('style')).toBeNull();
    expect(() => session.apply([{ key: 'missing', value: 1 }])).toThrow('未知字段');
    expect(matchesElementEditorSchema(svgSchema, document.createElement('div'))).toBe(false);
  });
  it('does not replace nested SVG structures for a text binding', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    svg.innerHTML = '<path d="M0 0"/>';
    const schema: ElementEditorSchema = {
      id: 'text',
      selection: { namespace: 'svg' },
      sections: [{ title: 'x', fields: [{ key: 'text', label: '文字', control: 'text', binding: { kind: 'text' } }] }],
    };

    expect(() => createElementEditorSession(schema, svg).apply([{ key: 'text', value: 'bad' }])).toThrow('子元素');
    expect(svg.querySelector('path')).not.toBeNull();
  });
});
