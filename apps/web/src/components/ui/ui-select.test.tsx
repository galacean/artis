// @vitest-environment jsdom
import { act, createRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Checkbox } from './checkbox';
import { FieldSelect } from './field-select';
import { Switch } from './switch';
import { ToolbarSelect } from './toolbar-select';
import { useUIContextMenu } from './use-ui-context-menu';

const options = [
  { value: 'a', label: 'Alpha', description: 'first' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma', disabled: true },
];

let host: HTMLDivElement | undefined;
let unmount: (() => void) | undefined;

function render (node: React.ReactNode): HTMLDivElement {
  host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  act(() => root.render(node));
  unmount = () => act(() => root.unmount());

  return host;
}

afterEach(() => {
  unmount?.();
  host?.remove();
  unmount = undefined;
  host = undefined;
  vi.restoreAllMocks();
});

describe('Checkbox', () => {
  it('preserves native attributes, labels, disabled behavior and input refs', () => {
    const ref = createRef<HTMLInputElement>();
    const onChange = vi.fn();
    const root = render(<><label htmlFor='check'>Select</label><Checkbox id='check' name='choice' value='a' className='custom' defaultChecked ref={ref} /><Checkbox disabled aria-label='Unavailable' onChange={onChange} /></>);
    const input = root.querySelector<HTMLInputElement>('#check')!;

    expect(ref.current).toBe(input);
    expect(input.className).toBe('ui-checkbox custom');
    expect(input.name).toBe('choice');
    expect(input.value).toBe('a');
    expect(input.checked).toBe(true);
    act(() => root.querySelector('label')!.click());
    expect(input.checked).toBe(false);
    act(() => root.querySelector<HTMLInputElement>('[disabled]')!.click());
    expect(onChange).not.toHaveBeenCalled();
    unmount?.();
    unmount = undefined;
    expect(ref.current).toBeNull();
  });

  it('synchronizes indeterminate state and preserves controlled native change events', () => {
    const onChange = vi.fn();

    function Selection (): React.JSX.Element {
      const [checked, setChecked] = useState(false);

      return <Checkbox checked={checked} indeterminate={!checked} aria-label='Select all' onChange={event => {
        onChange(event.currentTarget.checked);
        setChecked(event.currentTarget.checked);
      }} />;
    }

    const root = render(<Selection />);
    const input = root.querySelector('input')!;

    expect(input.indeterminate).toBe(true);
    act(() => input.click());
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(input.checked).toBe(true);
    expect(input.indeterminate).toBe(false);
    act(() => input.click());
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(input.indeterminate).toBe(true);
  });
});

describe('UISelect', () => {
  it('keeps the toolbar DOM contract for ToolbarSelect', () => {
    const root = render(<ToolbarSelect ariaLabel='字体' value='a' options={options} onChange={() => {}} />);

    expect(root.querySelector('.ui-toolbar-select-wrap > button.ui-toolbar-select')).not.toBeNull();
    act(() => root.querySelector<HTMLButtonElement>('.ui-toolbar-select')!.click());
    expect(root.querySelector('.ui-toolbar-select-menu.canvas-sub-tool-panel')).not.toBeNull();
    expect(root.querySelectorAll('.ui-toolbar-select-option')).toHaveLength(3);
  });

  it('renders the field menu in a portal, shows descriptions and commits a selection', () => {
    const onChange = vi.fn();
    const root = render(<FieldSelect ariaLabel='声音' value='a' options={options} onChange={onChange} />);

    act(() => root.querySelector<HTMLButtonElement>('.ui-select--field')!.click());
    expect(root.querySelector('.ui-select-menu')).toBeNull();
    const menu = document.body.querySelector('.ui-select-menu')!;

    expect(menu.textContent).toContain('first');
    act(() => menu.querySelectorAll<HTMLButtonElement>('.ui-select-option')[1].click());
    expect(onChange).toHaveBeenCalledWith('b');
    expect(document.body.querySelector('.ui-select-menu')).toBeNull();
  });

  it('supports arrow navigation, Escape and disabled options', () => {
    const onChange = vi.fn();
    const root = render(<FieldSelect ariaLabel='声音' value='a' options={options} onChange={onChange} />);
    const trigger = root.querySelector<HTMLButtonElement>('.ui-select--field')!;

    act(() => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    const menu = document.body.querySelector('.ui-select-menu')!;

    expect(document.activeElement).toBe(menu.querySelectorAll('.ui-select-option')[0]);
    act(() => {
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.body.querySelector('.ui-select-menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    act(() => trigger.click());
    expect(document.body.querySelectorAll<HTMLButtonElement>('.ui-select-option')[2].disabled).toBe(true);
  });

  it.each(['ltr', 'rtl'])('anchors floating menus to the inline start edge in %s', direction => {
    const root = render(<FieldSelect ariaLabel='Task type' value='a' options={options} onChange={() => {}} />);
    const trigger = root.querySelector<HTMLButtonElement>('.ui-select--field')!;

    trigger.style.direction = direction;
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(400, 120, 120, 32));
    act(() => trigger.click());
    const menu = document.body.querySelector<HTMLElement>('.ui-select-menu')!;

    expect(menu.style.left).toBe(direction === 'rtl' ? '' : '400px');
    expect(menu.style.right).toBe(direction === 'rtl' ? `${window.innerWidth - 520}px` : '');
    expect(menu.style.maxWidth).toBe(`${direction === 'rtl' ? 512 : window.innerWidth - 408}px`);
    expect(menu.style.minWidth).toBe('120px');
  });

  it('is labelled by an external element', () => {
    const root = render(<><span id='lbl'>成功音</span><FieldSelect ariaLabel='成功音' ariaLabelledBy='lbl' id='s' value='a' options={options} onChange={() => {}} /></>);
    const trigger = root.querySelector<HTMLButtonElement>('#s')!;

    expect(trigger.getAttribute('aria-labelledby')).toBe('lbl');
    expect(trigger.hasAttribute('aria-label')).toBe(false);
  });
});

describe('Switch', () => {
  it('toggles through aria-checked', () => {
    const onChange = vi.fn();
    const root = render(<Switch ariaLabel='提示音' checked={false} onChange={onChange} />);
    const button = root.querySelector<HTMLButtonElement>('[role=switch]')!;

    expect(button.getAttribute('aria-checked')).toBe('false');
    act(() => button.click());
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('supports compact sizes while keeping the default class', () => {
    const root = render(<><Switch ariaLabel='默认' checked={false} onChange={() => {}} /><Switch ariaLabel='小号' size='sm' checked={false} onChange={() => {}} /><Switch ariaLabel='特小' size='xs' checked={false} onChange={() => {}} /></>);

    expect(root.querySelector('[aria-label="默认"]')?.className).toBe('ui-switch');
    expect(root.querySelector('[aria-label="小号"]')?.classList.contains('ui-switch--sm')).toBe(true);
    expect(root.querySelector('[aria-label="特小"]')?.classList.contains('ui-switch--xs')).toBe(true);
  });
});

describe('useUIContextMenu', () => {
  it('opens at the pointer position and closes on Escape', async () => {
    function ContextMenuHarness (): React.JSX.Element {
      const contextMenu = useUIContextMenu();

      return (
        <>
          <button type='button' onContextMenu={contextMenu.onContextMenu}>Target</button>
          {contextMenu.renderMenu(<button type='button' role='menuitem'>Action</button>)}
        </>
      );
    }

    const root = render(<ContextMenuHarness />);
    const target = root.querySelector('button')!;
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 48, clientY: 72 });

    await act(async () => {
      target.dispatchEvent(event);
    });

    const menu = document.body.querySelector<HTMLElement>('.ui-context-menu')!;

    expect(event.defaultPrevented).toBe(true);
    expect(menu.style.left).toBe('48px');
    expect(menu.style.top).toBe('72px');
    expect(menu.querySelector('[role="menuitem"]')?.textContent).toBe('Action');

    await act(async () => {
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.body.querySelector('.ui-context-menu')).toBeNull();
  });
});
