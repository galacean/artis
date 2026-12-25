// @vitest-environment jsdom
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ElementStyleInspection } from '@galacean/design-system/element-editor';
import { ElementEditorFieldControl } from './element-editor-field';
import { htmlLengthFieldOptions } from './html-length-field-schema';

vi.mock('antd', async importOriginal => ({
  ...(await importOriginal<typeof import('antd')>()),
  Select: ({
    options,
    value,
    onChange,
    ...props
  }: {
    options: { label: string; value: string }[];
    value: string;
    onChange: (value: string) => void;
    'aria-label'?: string;
  }) => (
    <select aria-label={props['aria-label']} value={value} onChange={event => onChange(event.target.value)}>
      {options.map(option => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
  Dropdown: ({
    menu,
    children,
  }: {
    menu: { items: { key: string; label: string }[]; onClick: (value: { key: string }) => void };
    children: ReactNode;
  }) => (
    <div>
      {children}
      {menu.items.map(item => (
        <button key={item.key} type="button" onClick={() => menu.onClick({ key: item.key })}>
          {item.label}
        </button>
      ))}
    </div>
  ),
  Tooltip: ({ children, title }: { children: ReactNode; title?: ReactNode }) => <span title={typeof title === 'string' ? title : undefined}>{children}</span>,
  Popover: ({children,content}: {children: ReactNode;content: ReactNode}) => <span>{children}<span data-settings-content>{content}</span></span>,
}));

describe('preset and numeric length fields', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const onChange = vi.fn();
  const end = vi.fn();
  const onTokenChange = vi.fn();
  const render = (property: string, value: string, inspection?: ElementStyleInspection) =>
    act(() =>
      root.render(
        <ElementEditorFieldControl
          field={{
            key: property,
            property,
            label: property,
            control: 'length',
            ...htmlLengthFieldOptions(property),
            ...(property === 'width' ? { min: 0 } : {}),
          }}
          value={value}
          inspection={inspection}
          onTokenChange={onTokenChange}
          onChange={onChange}
          onInteractionEnd={end}
        />,
      ),
    );
  const choose = (label: string, value: string) =>
    act(() => {
      const select = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;

      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  const input = () => container.querySelector<HTMLInputElement>('input[aria-label]')!;
  const type = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input(), text);
      input().dispatchEvent(new Event('input', { bubbles: true }));
    });
  const key = (key: string) =>
    act(() => {
      input().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    onChange.mockClear();
    onTokenChange.mockClear();
    end.mockClear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('keeps normal unchanged while choosing custom mode and units, then commits a confirmed zero', () => {
    render('letter-spacing', 'normal');
    expect(container.textContent).toContain('默认');
    choose('letter-spacing模式', '__custom');
    expect(input().value).toBe('0');
    choose('letter-spacing单位', 'em');
    act(() => {
      input().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(onChange).not.toHaveBeenCalled();
    key('Enter');
    expect(onChange).toHaveBeenLastCalledWith('0em', { detachToken: true });
  });
  it('returns to the preset on Escape without changing the authored value', () => {
    render('letter-spacing', 'normal');
    choose('letter-spacing模式', '__custom');
    key('Escape');
    expect(container.querySelector('select[aria-label="letter-spacing模式"]')).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
  it('separates width presets from units and validates numeric ranges', () => {
    render('width', 'auto');
    choose('width模式', '__custom');
    expect(input().value).toBe('');
    type('-8');
    key('Enter');
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(onChange).not.toHaveBeenCalled();
    type('8');
    key('Enter');
    expect(onChange).toHaveBeenLastCalledWith('8px', { detachToken: true });
    expect(container.querySelector('select[aria-label="width单位"]')?.textContent).not.toContain('auto');
  });
  it('edits unitless line height separately from dimensional line height', () => {
    render('line-height', '1.5');
    expect(input().value).toBe('1.5');
    choose('line-height单位', 'px');
    expect(onChange).toHaveBeenLastCalledWith('1.5px', { detachToken: true });
    render('line-height', '24px');
    type('28');
    key('Enter');
    expect(onChange).toHaveBeenLastCalledWith('28px', { detachToken: true });
  });
  it('preserves complex expressions until explicitly replaced', () => {
    const expression = 'calc(100% - var(--gap))';

    render('width', expression);
    expect(input().readOnly).toBe(true);
    expect(input().value).toBe('使用页面设置');
    expect(onChange).not.toHaveBeenCalled();
    act(() =>
      Array.from(container.querySelectorAll('button'))
        .find(button => button.textContent === '使用固定值')!
        .click(),
    );
    expect(onChange).not.toHaveBeenCalled();
    type('240');
    key('Enter');
    expect(onChange).toHaveBeenLastCalledWith('240px', { detachToken: true });
  });
  it('accepts negative margins while retaining the original unit', () => {
    render('margin-left', '8rem');
    type('-2');
    key('Enter');
    expect(onChange).toHaveBeenLastCalledWith('-2rem', { detachToken: true });
    act(() =>
      Array.from(container.querySelectorAll('button'))
        .find(button => button.textContent === '自动')!
        .click(),
    );
    expect(onChange).toHaveBeenLastCalledWith('auto', { detachToken: true });
  });
  it('shows an expression result and freezes the suggested CSS value until confirmation', () => {
    const value = 'calc(100% - 32px)';

    render('width', value, { resolved: true, computedValue: '368px', matchingTokens: [] });
    expect(input().value).toBe('368px');
    expect(input().readOnly).toBe(true);
    expect(container.textContent).toContain('容器宽度减去 32px');
    expect(container.querySelector('button[aria-label="查看width设置"]')).not.toBeNull();
    expect(container.textContent).not.toContain('当前计算值');
    act(() =>
      Array.from(container.querySelectorAll('button'))
        .find(button => button.textContent === '使用固定值')!
        .click(),
    );
    expect(input().value).toBe('368');
    expect(container.textContent).toContain('按回车确认');
    render('width', value, { resolved: true, computedValue: '400px', matchingTokens: [] });
    expect(input().value).toBe('368');
    expect(onChange).not.toHaveBeenCalled();
    key('Enter');
    expect(onChange).toHaveBeenLastCalledWith('368px', { detachToken: true });
  });
  it('explicitly confirms detaching a same-valued named token', () => {
    const token = { token: 'lg', classToken: 'w-lg', value: '24px' };

    render('width', '24px', { resolved: true, computedValue: '24px', matchingTokens: [token], token });
    expect(input().value).toBe('24');
    act(() =>
      Array.from(container.querySelectorAll('button'))
        .find(button => button.textContent === '使用固定值')!
        .click(),
    );
    expect(onChange).not.toHaveBeenCalled();
    act(() => {
      input().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(onChange).not.toHaveBeenCalled();
    key('Enter');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('24px', { detachToken: true });
  });
  it('keeps an associated relative value visible and linked until the user edits it', () => {
    const token = { token: 'md', classToken: 'w-md', value: '1rem' };

    render('width', '1rem', { resolved: true, computedValue: '16px', matchingTokens: [token], token });
    expect(input().value).toBe('1');
    expect(container.querySelector<HTMLSelectElement>('select[aria-label="width单位"]')?.value).toBe('rem');
    expect(container.textContent).toContain('已关联规范');
    expect(container.textContent).not.toContain('当前计算值');
    act(() => {
      input().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(onChange).not.toHaveBeenCalled();
    type('1.25');
    key('Enter');
    expect(onChange).toHaveBeenLastCalledWith('1.25rem', { detachToken: true });
  });
  it('seeds a fixed-value draft from the actual pixel size while retaining rem for normal editing', () => {
    const token = { token: 'md', classToken: 'w-md', value: '1rem' };

    render('width', token.value, { resolved: true, computedValue: '16px', matchingTokens: [token], token });
    expect(input().value).toBe('1');
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === '使用固定值')!.click());
    expect(input().value).toBe('16');
    expect(onChange).not.toHaveBeenCalled();
    key('Enter');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('16px', { detachToken: true });
  });
  it('shows a resolved linked variable as a number without rewriting it on render', () => {
    const token = { token: 'space-md', classToken: 'w-space-md', value: 'var(--space-md)' };

    render('width', token.value, { resolved: true, computedValue: '16px', matchingTokens: [token], token });
    expect(input().value).toBe('16px');
    expect(input().readOnly).toBe(true);
    expect(container.textContent).toContain('已关联规范');
    expect(onChange).not.toHaveBeenCalled();
  });
  it('cancels a linked formula draft and never converts a missing result into zero', () => {
    const token = { token: 'content', classToken: 'w-content', value: 'calc(100% - 32px)' };

    render('width', token.value, { resolved: true, computedValue: '368px', matchingTokens: [token], token });
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === '使用固定值')!.click());
    expect(input().value).toBe('368');
    key('Escape');
    expect(input().value).toBe('368px');
    expect(input().readOnly).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    render('width', 'var(--missing)', { resolved: false, matchingTokens: [] });
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === '使用固定值')!.click());
    key('Enter');
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(onChange).not.toHaveBeenCalled();
  });
  it('clears an unconfirmed number when another same-valued specification is chosen', () => {
    const first = { token: 'lg', classToken: 'w-lg', value: '24px' };
    const second = { token: 'content', classToken: 'w-content', value: '24px' };

    render('width', '24px', { resolved: true, computedValue: '24px', matchingTokens: [first, second], token: first });
    type('32');
    render('width', '24px', { resolved: true, computedValue: '24px', matchingTokens: [first, second], token: second });
    expect(input().value).toBe('24');
    expect(container.textContent).toContain('已关联规范 · content');
    expect(onChange).not.toHaveBeenCalled();
  });
  it('preserves missing variables and offers no misleading numeric suggestion', () => {
    render('width', 'var(--missing)', { resolved: false, matchingTokens: [] });
    expect(input().value).toBe('无法读取设置');
    act(() =>
      Array.from(container.querySelectorAll('button'))
        .find(button => button.textContent === '使用固定值')!
        .click(),
    );
    expect(input().value).toBe('');
    expect(onChange).not.toHaveBeenCalled();
  });
  it('keeps the standalone field specification picker and only binds an explicitly selected candidate', () => {
    const lg = { token: 'lg', classToken: 'w-lg', value: '24px' };
    const alias = { token: 'content', classToken: 'w-content', value: '24px' };

    render('width', '24px', { resolved: true, computedValue: '24px', matchingTokens: [lg, alias] });
    const picker = container.querySelector('button[aria-label="选择设计规范"]')!;

    expect(picker.textContent).toBe('规范');
    expect(picker.closest('.artis-html-field-actions')).not.toBeNull();
    expect(onTokenChange).not.toHaveBeenCalled();
    act(() => container.querySelector('[aria-label="content · 24px"]')!.closest('button')!.click());
    expect(onTokenChange).toHaveBeenCalledExactlyOnceWith(alias);
    expect(onChange).not.toHaveBeenCalled();
  });
});
