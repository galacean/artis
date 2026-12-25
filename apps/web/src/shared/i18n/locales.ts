import type { SupportedLocale } from '@galacean/artis-app-protocol';

export type { SupportedLocale } from '@galacean/artis-app-protocol';

export const SUPPORTED_LOCALES = [
  { id: 'zh-CN', nativeName: '简体中文', direction: 'ltr' },
  { id: 'zh-TW', nativeName: '繁體中文', direction: 'ltr' },
  { id: 'en', nativeName: 'English', direction: 'ltr' },
  { id: 'ja', nativeName: '日本語', direction: 'ltr' },
  { id: 'ko', nativeName: '한국어', direction: 'ltr' },
  { id: 'de', nativeName: 'Deutsch', direction: 'ltr' },
  { id: 'pt', nativeName: 'Português', direction: 'ltr' },
  { id: 'es', nativeName: 'Español', direction: 'ltr' },
  { id: 'fr', nativeName: 'Français', direction: 'ltr' },
  { id: 'tr', nativeName: 'Türkçe', direction: 'ltr' },
  { id: 'ar', nativeName: 'العربية', direction: 'rtl' },
  { id: 'ru', nativeName: 'Русский', direction: 'ltr' },
  { id: 'uk', nativeName: 'Українська', direction: 'ltr' },
  { id: 'th', nativeName: 'ไทย', direction: 'ltr' },
] as const satisfies readonly { id: SupportedLocale; nativeName: string; direction: 'ltr' | 'rtl' }[];
export type LocalePreference = SupportedLocale | 'system'
export function isLocalePreference (value: unknown): value is LocalePreference {
  return value === 'system' || SUPPORTED_LOCALES.some(locale => locale.id === value);
}
export function localeDirection (locale: SupportedLocale): 'rtl' | 'ltr' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}
