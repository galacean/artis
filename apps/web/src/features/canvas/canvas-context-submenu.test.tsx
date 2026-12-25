// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { CanvasContextSubmenu } from './canvas-context-submenu';

let root: Root | undefined;
let host: HTMLDivElement | undefined;

function renderSubmenu (): HTMLDivElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <CanvasContextSubmenu icon={<span>download</span>} label='导出' panelLabel='导出格式'>
        <button type='button' role='menuitem'>HTML</button>
        <button type='button' role='menuitem'>ZIP</button>
      </CanvasContextSubmenu>,
    );
  });

  return host.querySelector('.canvas-context-submenu')!;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
});

describe('CanvasContextSubmenu', () => {
  it('opens on focus and closes with Escape while restoring trigger focus', () => {
    const wrapper = renderSubmenu();
    const trigger = wrapper.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!;

    act(() => {
      trigger.focus();
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(wrapper.querySelector('[aria-label="导出格式"]')).not.toBeNull();

    act(() => {
      wrapper.querySelector<HTMLButtonElement>('[role="menuitem"]:not([aria-haspopup])')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('opens the submenu toward the side with available viewport space', () => {
    const wrapper = renderSubmenu();
    const trigger = wrapper.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!;

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 420 });
    Object.defineProperty(wrapper, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ right: 300 } as DOMRect),
    });
    act(() => {
      trigger.focus();
    });

    expect(wrapper.classList.contains('opens-left')).toBe(true);
  });
});

it('opens Arabic submenus with ArrowLeft and prefers available space on the left', async () => {
  const { i18n, loadLocale } = await import('../../shared/i18n');

  await loadLocale('ar');
  await act(async () => { await i18n.changeLanguage('ar'); });
  try {
    const wrapper = renderSubmenu();

    wrapper.getBoundingClientRect = () => new DOMRect(600, 100, 100, 40);
    const trigger = wrapper.querySelector('button')!;

    await act(async () => { trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(wrapper.classList.contains('opens-left')).toBe(true);
  } finally {
    await act(async () => { await i18n.changeLanguage('zh-CN'); });
  }
});
