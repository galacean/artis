// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ElementEditorFieldControl } from './element-editor-field';

vi.mock('antd', async importOriginal => ({
  ...(await importOriginal<typeof import('antd')>()),
  Select: ({ options, value, disabled, onChange, ...props }: {
    options: { label: string; value: string }[];
    value?: string;
    disabled?: boolean;
    onChange: (value: string) => void;
    'aria-label'?: string;
  }) => <select aria-label={props['aria-label']} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
    {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select>,
}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it('renders an optional shared dropdown and commits its value as one interaction', () => {
  const onChange = vi.fn();
  const end = vi.fn();

  act(() => root.render(<ElementEditorFieldControl
    field={{ key: 'focus', property: 'focus', label: '焦点', control: 'select', options: [
      { label: '居中', value: 'center' }, { label: '左上', value: 'top-left' },
    ] }}
    dropdown={{}}
    value="center"
    onChange={onChange}
    onInteractionEnd={end}
  />));
  const select = container.querySelector<HTMLSelectElement>('select[aria-label="焦点"]')!;

  expect(select).toBeTruthy();
  expect(select.value).toBe('center');
  act(() => {
    select.value = 'top-left';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(onChange).toHaveBeenCalledExactlyOnceWith('top-left');
  expect(end).toHaveBeenCalledOnce();
});

it('keeps the existing icon group as the default for select fields', () => {
  act(() => root.render(<ElementEditorFieldControl
    field={{ key: 'align', property: 'text-align', label: '对齐', control: 'select', options: [
      { label: '居中', value: 'center' },
    ] }}
    value="center"
    onChange={vi.fn()}
    onInteractionEnd={vi.fn()}
  />));
  expect(container.querySelector('[role="radiogroup"][aria-label="对齐"]')).toBeTruthy();
  expect(container.querySelector('select')).toBeNull();
});
