// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HtmlStyleDraftInput } from './html-style-draft-input';
import { validateNumericInput } from './html-style-input-validation';

describe('style input drafts', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const onCommit = vi.fn();
  const onInteractionEnd = vi.fn();
  const render = (value = '18') => act(() => root.render(<HtmlStyleDraftInput
    label="透明度" value={value} step={1} min={0} max={100}
    validate={text => validateNumericInput(text, 0, 100)}
    onCommit={onCommit} onInteractionEnd={onInteractionEnd}
  />));
  const input = () => container.querySelector('input')!;
  const type = (value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
  const key = (value: string) => act(() => {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
  });

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    onCommit.mockClear();
    onInteractionEnd.mockClear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    render();
  });
  afterEach(() => {
    act(() => root.unmount()); container.remove(); vi.unstubAllGlobals();
  });

  it('keeps invalid drafts on blur without changing the committed value', () => {
    type('120');
    act(() => {
      input().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(input().value).toBe('120');
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('不能大于 100');
    expect(onCommit).not.toHaveBeenCalled();
    key('Escape');
    expect(input().value).toBe('18');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
  it('commits a valid draft on Enter and accepts external resets', () => {
    type('42');
    expect(onCommit).not.toHaveBeenCalled();
    key('Enter');
    expect(onCommit).toHaveBeenCalledWith('42');
    render('42');
    type('bad');
    key('Enter');
    expect(onCommit).toHaveBeenCalledTimes(1);
    render('16');
    expect(input().value).toBe('16');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
  it('preserves keyboard stepping and clamps to the field range', () => {
    key('ArrowUp');
    expect(onCommit).toHaveBeenCalledWith('19');
    render('100');
    key('ArrowUp');
    expect(input().value).toBe('100');
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});
