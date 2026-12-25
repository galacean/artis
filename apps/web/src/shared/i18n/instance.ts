import { createInstance } from 'i18next';
import type { TOptions } from 'i18next';
import { zhCN } from './locales/zh-CN';
import type { SupportedLocale } from './locales';
export type Resources = typeof zhCN
export type TranslationKey = { [N in keyof Resources]: `${N}:${Extract<keyof Resources[N], string>}` }[keyof Resources]
type Text<K extends TranslationKey> = K extends `${infer N}:${infer P}` ? N extends keyof Resources ? P extends keyof Resources[N] ? Resources[N][P] : never : never : never;
type Variables<S> = S extends `${string}{{${infer V}}}${infer Rest}` ? V | Variables<Rest> : never;
export type StaticTranslationKey = { [K in TranslationKey]: [Variables<Text<K>>] extends [never] ? K : never }[TranslationKey]
export type TranslationParams<K extends TranslationKey> = Record<Variables<Text<K>>, string | number | boolean | undefined>;
export type TranslationArgs<K extends TranslationKey> = [Variables<Text<K>>] extends [never] ? [params?: Record<string, string | number | boolean | undefined>] : [params: TranslationParams<K>];
export type Translate = <K extends TranslationKey>(key: K, ...args: TranslationArgs<K>) => string;
export const i18n = createInstance();
// Development-only expansion checks labels without adding a public language.
const pseudo = import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('pseudo');

if (pseudo) {
  i18n.use({ type: 'postProcessor', name: 'pseudo', process: (value: string) => `［${value} ${'~'.repeat(Math.ceil(value.length * 0.4))}］` });
}
void i18n.init({
  postProcess: pseudo ? ['pseudo'] : [],
  lng: 'zh-CN', fallbackLng: 'zh-CN', resources: { 'zh-CN': zhCN },
  ns: Object.keys(zhCN), defaultNS: 'common', keySeparator: false,
  initAsync: false, interpolation: { escapeValue: false }, returnNull: false, returnEmptyString: false,
});
const renderTranslation = i18n.t as (key: string, options: TOptions) => string;

export const translate: Translate = (key, ...args) => renderTranslation(key, args[0] ?? {});
export function fixedTranslator (locale: SupportedLocale): Translate {
  return (key, ...args) => renderTranslation(key, { ...args[0], lng: locale });
}
const loaders = {
  'zh-TW': () => import('./locales/zh-TW.json'),
  en: () => import('./locales/en.json'),
  ja: () => import('./locales/ja.json'), ko: () => import('./locales/ko.json'),
  de: () => import('./locales/de.json'), pt: () => import('./locales/pt.json'),
  es: () => import('./locales/es.json'), fr: () => import('./locales/fr.json'),
  tr: () => import('./locales/tr.json'), ar: () => import('./locales/ar.json'),
  ru: () => import('./locales/ru.json'), uk: () => import('./locales/uk.json'), th: () => import('./locales/th.json'),
};
const loading = new Map<SupportedLocale, Promise<void>>();

export async function loadLocale (locale: SupportedLocale): Promise<void> {
  if (locale === 'zh-CN') { return; }
  let pending = loading.get(locale);

  if (!pending) {
    pending = loaders[locale]().then(module => {
      for (const [namespace, resources] of Object.entries(module.default)) {
        i18n.addResourceBundle(locale, namespace, resources);
      }
    }).catch((error: unknown) => { loading.delete(locale); throw error; });
    loading.set(locale, pending);
  }
  await pending;
}
export function getLocale (): SupportedLocale {
  return i18n.language as SupportedLocale;
}
