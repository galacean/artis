import * as v from 'valibot';

/** @hidden */
export const pluginMessageKey = v.pipe(v.string(), v.regex(/^[A-Za-z][A-Za-z0-9_.-]{0,95}$/), v.check(key => !Object.hasOwn(Object.prototype, key)));
const messages = v.pipe(
  v.record(pluginMessageKey, v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(512))),
  v.check(dict => Object.keys(dict).length <= 256),
);

/** Validate the plugin language table, its message count, and size limit. */
export const pluginLocalesSchema = v.pipe(
  v.record(v.pipe(v.string(), v.regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/), v.maxLength(35)), messages),
  v.check(locales => Object.keys(locales).length <= 64 && new TextEncoder().encode(JSON.stringify(locales)).length <= 128 * 1024),
);
/** Plugin localization text organized by locale identifier. */
export type PluginLocales = v.InferOutput<typeof pluginLocalesSchema>;

/** Merge language and region-specific content; use the precise version for messages with the same name. */
export function pluginMessages(locales: PluginLocales | undefined, locale: string): Record<string, string> {
  const language = locale.split('-')[0];

  return { ...locales?.[language], ...locales?.[locale] };
}

/** Prior to reading messages from precise regions, attempt to read messages from the foundation language. If neither succeeds, use the provided default text. */
export function pluginText(locales: PluginLocales | undefined, locale: string, key: string | undefined, fallback: string): string {
  if (!key || !locales) { return fallback; }
  for (const language of [locale, locale.split('-')[0]]) {
    const dictionary = locales[language];

    if (dictionary && Object.hasOwn(dictionary, key)) { return dictionary[key]; }
  }

  return fallback;
}
