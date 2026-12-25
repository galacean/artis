import { formatNumber } from './format';
import { translate, i18n, getLocale } from './instance';
import type { TranslationKey, TranslationArgs } from './instance';

export type LocalizedMessage = { readonly render: () => string }
export type DisplayMessage = string | LocalizedMessage | Error
export function renderMessage (message: DisplayMessage): string {
  if (typeof message === 'string') { return message; }

  return message instanceof Error ? message.message : message.render();
}
export function localizedMessage<K extends TranslationKey> (key: K, ...args: TranslationArgs<K>): LocalizedMessage {
  return { render: () => translate(key, ...args) };
}
export class LocalizedError extends Error {
  constructor (readonly key: TranslationKey, readonly params: Record<string, string | number | boolean | undefined> = {}, options?: ErrorOptions) {
    super(undefined, options);
    this.name = 'LocalizedError';
    Object.defineProperty(this, 'message', {
      configurable: true,
      get: () => {
        const values = Object.entries(params).map(([name, value]) => [
          name,
          typeof value === 'number' && name !== 'count' ? formatNumber(value, getLocale()) : value,
        ]);

        return i18n.t(key, { ...Object.fromEntries(values), defaultValue: '' });
      },
    });
  }
}
