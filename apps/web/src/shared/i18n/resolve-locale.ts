import type { LocalePreference, SupportedLocale } from './locales';
import { SUPPORTED_LOCALES } from './locales';
export function matchLocale (tag: string): SupportedLocale | undefined {
  try {
    const parsed = new Intl.Locale(tag);

    if (parsed.language === 'zh') {
      if (parsed.script === 'Hant') { return 'zh-TW'; }
      if (parsed.script === 'Hans') { return 'zh-CN'; }

      return ['TW', 'HK', 'MO'].includes(parsed.region ?? '') ? 'zh-TW' : 'zh-CN';
    }

    return SUPPORTED_LOCALES.find(locale => locale.id === parsed.language)?.id;
  } catch {
    return undefined;
  }
}
export function resolveLocale (preference: LocalePreference, languages: readonly string[]): SupportedLocale {
  if (preference !== 'system') { return preference; }
  for (const language of languages) {
    const locale = matchLocale(language);

    if (locale) { return locale; }
  }

  return 'zh-CN';
}
