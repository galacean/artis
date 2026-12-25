import { expect, it } from 'vitest';
import { pluginMessages, pluginText, parsePluginPackage } from '../src/index';

const locales = { 'zh-CN': { title: '帧率' }, zh: { title: '畫面更新率', hint: '新作品' } };
const pkg = {
  id: 'test', name: 'Reader', apiVersion: 1, version: '1', description: 'Sample', locales,
  contributes: { skills: [{ id: 'draft', description: 'Create', instructions: 'Create a file.' }] },
  config: { rate: { type: 'select', scope: 'project', titleKey: 'title', title: 'FPS', default: 'slow',
    options: [{ label: 'Slow', labelKey: 'label.slow', value: 'slow' }] } },
};

it('prefers the exact locale, then language, then the original string without changing stored keys', () => {
  const parsed = parsePluginPackage(pkg, () => {});

  expect(parsed.config).toEqual(pkg.config);
  expect(pluginText(parsed.locales, 'zh-CN', 'title', 'FPS')).toBe('帧率');
  expect(pluginText(parsed.locales, 'zh-TW', 'title', 'FPS')).toBe('畫面更新率');
  expect(pluginText(parsed.locales, 'en', 'title', 'FPS')).toBe('FPS');
  expect(pluginMessages(parsed.locales, 'zh-CN')).toEqual({ title: '帧率', hint: '新作品' });
  expect(pluginText(undefined, 'en', 'title', 'FPS')).toBe('FPS');
});

it('accepts only bounded, plugin-local plain text dictionaries', () => {
  for (const invalid of [{ en: { label: 3 } }, { en: { title: 'a'.repeat(513) } }, { 'not valid': { title: 'test' } }, { en: { 'app:save': 'bad' } }]) {
    expect(() => parsePluginPackage({ ...pkg, locales: invalid }, () => {})).toThrow();
  }
});
