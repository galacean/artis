// @vitest-environment jsdom
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { productConfig } from 'virtual:product-config';
import { themeCSSText, bundleFirstPaint } from '../../../vite-plugin-product-theme';
import { PREFERENCES_KEY } from '../../shared/preferences-theme';
import { readBrowserPreferences, writeBrowserPreferences } from '../../shared/preferences-store';
import { getTheme, getThemePreference, initializeTheme, setTheme, subscribeTheme } from './theme-store';
import { ThemeSelect } from './theme-select';
import { ProductBrandImage } from '../../components/product-brand-image';

let dispose: (() => void) | undefined;
let unmount: (() => void) | undefined;

let firstPaint: string;
let systemTheme: EventTarget & { matches: boolean };

beforeAll(async () => {
  firstPaint = (await bundleFirstPaint(resolve(import.meta.dirname, '../../..'), productConfig.theme.defaultMode)).code;
});

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  systemTheme = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', vi.fn(() => systemTheme));
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.head.innerHTML = `
    <link rel="icon" href="/studio/brand/artis-mark-light.svg" media="(prefers-color-scheme: light)">
    <link rel="icon" href="/studio/brand/artis-mark-dark.svg" media="(prefers-color-scheme: dark)">
    <style>${themeCSSText(productConfig)}</style>`;
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  dispose?.();
  dispose = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

function storageEvent (oldValue: string | null, newValue: string | null, key: string | null = PREFERENCES_KEY, storageArea: Storage = localStorage): void {
  window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue, storageArea }));
}

function changeSystemTheme (dark: boolean): void {
  systemTheme.matches = dark;
  systemTheme.dispatchEvent(new Event('change'));
}

describe('theme initialization and preferences', () => {
  it('picks up a preference changed after the head script ran', () => {
    window.eval(firstPaint);
    writeBrowserPreferences({ theme: 'dark' });
    dispose = initializeTheme();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('keeps the latest local choice when an older remote event arrives', () => {
    dispose = initializeTheme();
    writeBrowserPreferences({ theme: 'dark' });
    const remote = localStorage.getItem(PREFERENCES_KEY);

    setTheme('light');
    storageEvent(null, remote);
    expect(getTheme()).toBe('light');
    expect(readBrowserPreferences().theme).toBe('light');
  });

  it.each([null, 'null', '[]', 'false', '{', '{"version":2,"theme":"dark"}', '{"version":1,"theme":"unknown"}', '{"version":1,"theme":"system"}', '{"version":1,"theme":"light"}', '{"version":1,"theme":"dark"}'].flatMap(raw => [false, true].map(dark => ({ raw, dark }))))('executes the head script and runtime consistently for $raw with system dark=$dark', ({ raw, dark }) => {
    systemTheme.matches = dark;
    if (raw !== null) {
      localStorage.setItem(PREFERENCES_KEY, raw);
    }
    // Use the same classic script as the HTML entry points.
    const favicons = [...document.querySelectorAll('link[rel="icon"]')].map(icon => icon.outerHTML);

    window.eval(firstPaint);
    const initial = document.documentElement.dataset.theme;

    const preference = readBrowserPreferences().theme ?? productConfig.theme.defaultMode;

    expect(initial).toBe(preference === 'system' ? (dark ? 'dark' : 'light') : preference);
    dispose = initializeTheme();
    expect(getTheme()).toBe(initial);
    expect(getThemePreference()).toBe(preference);
    expect([...document.querySelectorAll('link[rel="icon"]')].map(icon => icon.outerHTML)).toEqual(favicons);
  });

  it('follows system changes without persisting the resolved mode and restores the preference on reload', () => {
    dispose = initializeTheme();
    setTheme('system');
    writeBrowserPreferences({ homeSort: 'title' });
    expect(readBrowserPreferences()).toMatchObject({ theme: 'system', homeSort: 'title' });
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const listener = vi.fn();
    const unsubscribe = subscribeTheme(listener);

    changeSystemTheme(true);
    expect(getTheme()).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    changeSystemTheme(false);
    expect(getTheme()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(getThemePreference()).toBe('system');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(write).not.toHaveBeenCalled();
    unsubscribe();
    dispose();
    changeSystemTheme(true);
    expect(document.documentElement.dataset.theme).toBe('light');
    dispose = initializeTheme();
    expect(getThemePreference()).toBe('system');
    expect(getTheme()).toBe('dark');
  });

  it('ignores system changes after selecting a fixed theme', () => {
    dispose = initializeTheme();
    setTheme('system');
    setTheme('light');
    changeSystemTheme(true);
    expect(getTheme()).toBe('light');
    setTheme('dark');
    changeSystemTheme(false);
    expect(getTheme()).toBe('dark');
    expect(getThemePreference()).toBe('dark');
    expect(readBrowserPreferences().theme).toBe('dark');
  });

  it('synchronizes system preference across tabs even when the resolved mode is unchanged', () => {
    dispose = initializeTheme();
    const system = JSON.stringify({ version: 1, theme: 'system' });

    localStorage.setItem(PREFERENCES_KEY, system);
    storageEvent(null, system);
    expect(getThemePreference()).toBe('system');
    expect(getTheme()).toBe('light');
    changeSystemTheme(true);
    expect(getTheme()).toBe('dark');
    const dark = JSON.stringify({ version: 1, theme: 'dark' });

    localStorage.setItem(PREFERENCES_KEY, dark);
    storageEvent(system, dark);
    expect(getThemePreference()).toBe('dark');
    changeSystemTheme(false);
    expect(getTheme()).toBe('dark');
  });

  it('uses light mode when system preference is selected without matchMedia support', () => {
    vi.stubGlobal('matchMedia', undefined);
    writeBrowserPreferences({ theme: 'system' });
    window.eval(firstPaint);
    expect(document.documentElement.dataset.theme).toBe('light');
    dispose = initializeTheme();
    expect(getTheme()).toBe('light');
    expect(getThemePreference()).toBe('system');
  });

  it('updates same-page subscribers, preserves other preferences, and synchronizes without writing back', () => {
    writeBrowserPreferences({ homeSort: 'title', runtimeId: 'codex' });
    dispose = initializeTheme();
    expect(initializeTheme()).toBe(dispose);
    const listener = vi.fn();
    const unsubscribe = subscribeTheme(listener);
    const favicons = [...document.querySelectorAll('link[rel="icon"]')].map(icon => icon.outerHTML);

    setTheme('dark');
    expect(readBrowserPreferences()).toMatchObject({ theme: 'dark', homeSort: 'title', runtimeId: 'codex' });
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect([...document.querySelectorAll('link[rel="icon"]')].map(icon => icon.outerHTML)).toEqual(favicons);
    const dark = JSON.stringify({ version: 1, theme: 'dark' });

    storageEvent(dark, JSON.stringify({ version: 1, theme: 'dark', homeSort: 'created' }));
    storageEvent(dark, '{"version":1,"theme":"light"}', PREFERENCES_KEY, sessionStorage);
    expect(listener).toHaveBeenCalledTimes(1);
    const light = JSON.stringify({ version: 1, theme: 'light' });

    localStorage.setItem(PREFERENCES_KEY, light);
    const write = vi.spyOn(Storage.prototype, 'setItem');

    storageEvent(dark, light);
    expect(getTheme()).toBe('light');
    expect(write).not.toHaveBeenCalled();
    expect([...document.querySelectorAll('link[rel="icon"]')].map(icon => icon.outerHTML)).toEqual(favicons);
    localStorage.setItem(PREFERENCES_KEY, dark);
    write.mockClear();
    storageEvent(light, dark);
    expect(getTheme()).toBe('dark');
    localStorage.clear();
    storageEvent(dark, null, null);
    expect(getTheme()).toBe('light');
    expect(write).not.toHaveBeenCalled();
    unsubscribe();
    dispose();
    localStorage.setItem(PREFERENCES_KEY, dark);
    storageEvent(null, dark);
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('keeps switching with inaccessible or failing storage and retains the current in-memory choice', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    window.eval(firstPaint);
    dispose = initializeTheme();
    expect(() => setTheme('dark')).not.toThrow();
    expect(getTheme()).toBe('dark');
    expect(readBrowserPreferences()).toEqual({ version: 1 });
    expect(writeBrowserPreferences({ theme: 'dark' })).toEqual({ version: 1, theme: 'dark' });
    expect(initializeTheme()).toBe(dispose);
    expect(getTheme()).toBe('dark');
    setTheme('system');
    changeSystemTheme(true);
    expect(getTheme()).toBe('dark');
    expect(getThemePreference()).toBe('system');
    expect(initializeTheme()).toBe(dispose);
    changeSystemTheme(false);
    expect(getTheme()).toBe('light');
  });

  it('restores persisted mode after cleanup and a fresh page initialization', () => {
    dispose = initializeTheme();
    setTheme('dark');
    dispose();
    document.documentElement.removeAttribute('data-theme');
    dispose = initializeTheme();
    expect(getTheme()).toBe('dark');
  });

  it('keeps a new initialization active when an old disposer is called again', () => {
    const previousDispose = initializeTheme();

    previousDispose();
    dispose = initializeTheme();
    previousDispose();
    expect(initializeTheme()).toBe(dispose);
    writeBrowserPreferences({ theme: 'dark' });
    storageEvent(null, localStorage.getItem(PREFERENCES_KEY));
    expect(getTheme()).toBe('dark');
    dispose();
    writeBrowserPreferences({ theme: 'light' });
    storageEvent('{"version":1,"theme":"dark"}', '{"version":1,"theme":"light"}');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('renders theme selectors and brand assets from the same store and supports selection', () => {
    dispose = initializeTheme();
    const host = document.createElement('div');

    document.body.append(host);
    const root = createRoot(host);

    unmount = () => { act(() => root.unmount()); };
    act(() => root.render(<><ThemeSelect /><ProductBrandImage variant='logo' alt='Artis' /></>));
    const trigger = host.querySelector<HTMLButtonElement>('[aria-label="界面主题"]')!;

    act(() => { trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
    const dark = document.querySelector<HTMLElement>('[role="option"][data-value="dark"]') ?? [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(el => el.textContent === '暗黑')!;

    act(() => { dark.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })); });
    expect(document.activeElement).toBe(dark);
    act(() => { dark.click(); });
    expect(getTheme()).toBe('dark');
    expect(host.querySelector('img')?.src).toContain('artis-logo-dark.svg');
    expect(trigger.textContent).toContain('暗黑');
    act(() => { trigger.click(); });
    const system = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(el => el.textContent === '跟随系统')!;

    act(() => { system.click(); });
    expect(readBrowserPreferences().theme).toBe('system');
    expect(trigger.textContent).toContain('跟随系统');
    expect(host.querySelector('img')?.src).toContain(productConfig.brand.assets.light.logo);
    act(() => { changeSystemTheme(true); });
    expect(trigger.textContent).toContain('跟随系统');
    expect(host.querySelector('img')?.src).toContain('artis-logo-dark.svg');
  });
});
