// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPPORTED_LOCALE_IDS } from '@galacean/artis-app-protocol';
import * as instance from './instance';
import { i18n, loadLocale, translate as t } from './instance';
import { resolveLocale } from './resolve-locale';
import { initializeLocale, setLocalePreference, getLocaleState } from './preference';
import { PREFERENCES_KEY, parseBrowserPreferences } from '../preferences-schema';
import { readBrowserPreferences } from '../preferences-store';
import { localizedMessage, LocalizedError } from './messages';
import { useDisplayMessage } from './react';
import { compareNames, formatDate, formatNumber, relativeTime, searchText } from './format';
import { displayProjectTitle } from './titles';
import { zhCN } from './locales/zh-CN';
import { SUPPORTED_LOCALES } from './locales';

const disposers: (() => void)[] = [];

beforeEach(async () => { localStorage.clear(); await i18n.changeLanguage('zh-CN'); });
afterEach(() => { disposers.splice(0).forEach(dispose => dispose()); vi.restoreAllMocks(); });

describe('application locales', () => {
  it('provides every text settings translation in every supported locale', async () => {
    const keys = Object.keys(zhCN.canvas).filter(key => key.startsWith('canvasRichText.'));

    expect(keys.length).toBeGreaterThan(0);
    for (const { id } of SUPPORTED_LOCALES) {
      await loadLocale(id);
      for (const key of keys) {
        expect(i18n.getResource(id, 'canvas', key), `${id}: ${key}`).toBeTruthy();
      }
    }
  });

  it('offers exactly the locales accepted by conversation requests', () => {
    expect(SUPPORTED_LOCALES.map(locale => locale.id)).toEqual(SUPPORTED_LOCALE_IDS);
  });
  it.each([
    [['zh-Hant-CN'], 'zh-TW'], [['zh-Hans-HK'], 'zh-CN'], [['zh-HK'], 'zh-TW'],
    [['it-IT', 'de-DE'], 'de'], [['pt-BR'], 'pt'], [['invalid_!'], 'zh-CN'], [['th-TH'], 'th'],
    [['en'], 'en'], [['en-US', 'de-DE'], 'en'], [['en-GB'], 'en'], [['en-AU'], 'en'],
    [['zh_TW', 'de-DE'], 'de'],
  ] as const)('resolves %j to %s', (languages, expected) => {
    expect(resolveLocale('system', languages)).toBe(expected);
    expect(resolveLocale('uk', languages)).toBe('uk');
  });
  it('validates language preferences without dropping other preferences', () => {
    expect(parseBrowserPreferences(JSON.stringify({ version: 1, locale: 'ar', theme: 'dark' }))).toMatchObject({ locale: 'ar', theme: 'dark' });
    expect(parseBrowserPreferences(JSON.stringify({ version: 1, locale: 'xx' })).locale).toBeUndefined();
  });
  it('switches direction and resources, preserves preferences and follows storage events', async () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ version: 1, theme: 'dark' }));
    disposers.push(await initializeLocale());
    await setLocalePreference('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(t('chat:count', { count: 2 })).toBe('رسالتان');
    expect(readBrowserPreferences()).toMatchObject({ theme: 'dark', locale: 'ar' });
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ version: 1, locale: 'ja' }));
    window.dispatchEvent(new StorageEvent('storage', { key: PREFERENCES_KEY, newValue: localStorage.getItem(PREFERENCES_KEY) }));
    await vi.waitFor(() => expect(document.documentElement.lang).toBe('ja'));
    expect(document.documentElement.dir).toBe('ltr');
  });
  it('applies a newer storage change even when it restores the active language', async () => {
    await setLocalePreference('de');
    disposers.push(await initializeLocale());
    const delayed = Promise.withResolvers<void>();
    const loader = vi.spyOn(instance, 'loadLocale').mockReturnValueOnce(delayed.promise);

    function writeFromOtherTab (locale: string) {
      const oldValue = localStorage.getItem(PREFERENCES_KEY);
      const newValue = JSON.stringify({ version: 1, locale });

      localStorage.setItem(PREFERENCES_KEY, newValue);
      window.dispatchEvent(new StorageEvent('storage', { key: PREFERENCES_KEY, oldValue, newValue }));
    }

    writeFromOtherTab('ja');
    writeFromOtherTab('de');
    delayed.resolve();
    await vi.waitFor(() => expect(getLocaleState().pending).toBe(false));
    expect(i18n.language).toBe('de');
    expect(getLocaleState().preference).toBe(readBrowserPreferences().locale);
    loader.mockRestore();
  });

  it('observes preference changes during initialization and installs one set of listeners', async () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ version: 1, locale: 'de' }));
    const delayed = Promise.withResolvers<void>();

    vi.spyOn(instance, 'loadLocale').mockReturnValueOnce(delayed.promise);
    const first = initializeLocale();
    const second = initializeLocale();
    const newValue = JSON.stringify({ version: 1, locale: 'ja' });

    localStorage.setItem(PREFERENCES_KEY, newValue);
    window.dispatchEvent(new StorageEvent('storage', { key: PREFERENCES_KEY, newValue }));
    delayed.resolve();
    const cleanups = await Promise.all([first, second]);

    disposers.push(...cleanups);
    expect(cleanups[0]).toBe(cleanups[1]);
    await vi.waitFor(() => expect(i18n.language).toBe('ja'));
  });

  it('keeps the latest selection when languages are requested together', async () => {
    await Promise.all([setLocalePreference('de'), setLocalePreference('fr'), setLocalePreference('uk')]);
    expect(getLocaleState()).toMatchObject({ preference: 'uk', failed: false, pending: false });
    expect(document.documentElement.lang).toBe('uk');
  });
  it('preserves the current locale and preference when a bundle fails, and can retry', async () => {
    await setLocalePreference('de');
    const loader = vi.spyOn(instance, 'loadLocale').mockRejectedValueOnce(new Error('chunk unavailable'));

    await setLocalePreference('fr');
    expect(i18n.language).toBe('de');
    expect(readBrowserPreferences().locale).toBe('de');
    expect(getLocaleState()).toMatchObject({ preference: 'de', failed: true });
    loader.mockRestore();
    await setLocalePreference('fr');
    expect(getLocaleState()).toMatchObject({ preference: 'fr', failed: false });
  });
  it('continues in memory when localStorage writes fail', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    await setLocalePreference('ko');
    expect(i18n.language).toBe('ko');
    expect(getLocaleState().failed).toBe(false);
  });
  it('uses language-specific plurals and preserves interpolation across all languages', async () => {
    for (const { id: locale } of SUPPORTED_LOCALES) {
      await loadLocale(locale);
      await i18n.changeLanguage(locale);
      for (const count of [0, 1, 2, 3, 11, 100]) {
        expect(t('projects:count', { count })).not.toContain('count');
      }
      expect(t('common:delete.confirm', { title: '<draft>' })).toContain('<draft>');
      expect(displayProjectTitle({ title: '', titleSource: 'default' }, t)).not.toBe('');
      expect(displayProjectTitle({ title: '我的作品', titleSource: 'user' }, t)).toBe('我的作品');
    }
  });
  it('retranslates stored application messages without remounting the component', async () => {
    let mounts = 0;

    function Fixture () {
      const [message] = useDisplayMessage(localizedMessage('common:title.project'));
      const [identity] = useState(() => ++mounts);

      return <div>{identity}:{message}</div>;
    }
    const host = document.createElement('div');
    const root = createRoot(host);

    disposers.push(() => { act(() => root.unmount()); });
    await act(async () => root.render(<Fixture />));
    expect(host.textContent).toBe('1:未命名设计');
    await act(async () => { await setLocalePreference('de'); });
    expect(host.textContent).toBe('1:Unbenanntes Design');
    expect(new LocalizedError('common:title.project').message).toBe('Unbenanntes Design');
    await act(async () => { await setLocalePreference('en'); });
    expect(host.textContent).toBe('1:Untitled design');
    expect(mounts).toBe(1);
  });
  it('loads English resources and inflects project, message and canvas counts', async () => {
    await setLocalePreference('en');
    expect(document.documentElement).toMatchObject({ lang: 'en', dir: 'ltr' });
    expect(readBrowserPreferences().locale).toBe('en');
    expect(t('settings:generalSettings.displayLanguage')).toBe('Display language');
    expect(t('common:trace.title', { brand: 'Artis' })).toBe('Artis · Session Trace');
    expect(t('common:delete.confirm', { title: 'My design' })).toBe('Delete “My design”?');
    expect([0, 1, 2].map(count => t('projects:count', { count }))).toEqual(['0 projects', '1 project', '2 projects']);
    expect([1, 2].map(count => t('chat:count', { count }))).toEqual(['1 message', '2 messages']);
    expect([1, 2].map(count => t('app:workspace.canvasesOnline', { count }))).toEqual(['1 canvas online', '2 canvases online']);
    expect(t('app:workspace.openNextCanvas', { value1: 3 })).toBe('Open canvas 3');
  });
  it('interpolates the next canvas number in Chinese', async () => {
    await setLocalePreference('zh-CN');
    expect(t('app:workspace.openNextCanvas', { value1: 3 })).toBe('打开第 3 个画布');
  });
  it('inflects the online canvas count for Russian and Arabic', async () => {
    await setLocalePreference('ru');
    expect([1, 2, 5, 21].map(count => t('app:workspace.canvasesOnline', { count }))).toEqual([
      '1 холст онлайн', '2 холста онлайн', '5 холстов онлайн', '21 холст онлайн',
    ]);
    await setLocalePreference('ar');
    expect(t('app:workspace.canvasesOnline', { count: 2 })).toBe('لوحتان متصلتان');
  });
  it('formats locale-sensitive numbers, dates, searches and relative time', () => {
    expect(formatNumber(1234.5, 'de')).toBe('1.234,5');
    expect(formatDate(new Date('2026-11-26T12:00:00Z'), { year: 'numeric', timeZone: 'UTC' }, 'th')).toContain('2026');
    expect(searchText('Iİ', 'tr')).toBe('ıi');
    expect(compareNames('ä', 'z', 'de')).toBeLessThan(0);
    expect(relativeTime('2026-11-26T12:00:00Z', 'ja', Date.parse('2026-11-26T12:01:00Z'))).toContain('1');
  });
});
