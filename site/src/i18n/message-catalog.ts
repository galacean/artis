import { createMessageCatalog } from '@galacean/docs-site';
import docsConfig from '../../docs.config.json';
import en from './messages/en.json';
import zhCN from './messages/zh-CN.json';
import zhTW from './messages/zh-TW.json';
import ja from './messages/ja.json';
import ko from './messages/ko.json';
import de from './messages/de.json';
import pt from './messages/pt.json';
import es from './messages/es.json';
import fr from './messages/fr.json';
import tr from './messages/tr.json';
import ar from './messages/ar.json';
import ru from './messages/ru.json';
import uk from './messages/uk.json';
import th from './messages/th.json';

const productMessages = {
  en, 'zh-CN': zhCN, 'zh-TW': zhTW, ja, ko, de, pt, es, fr, tr, ar, ru, uk, th,
} satisfies Record<string, Record<keyof typeof en, string>>;

export type SiteLocale = keyof typeof productMessages;

function isProductLocale(locale: string): locale is SiteLocale {
  return Object.hasOwn(productMessages, locale);
}

const configuredLocales = docsConfig.locales.map(locale => {
  if (!isProductLocale(locale)) {
    throw new Error(`Missing product messages for site locale: ${locale}`);
  }

  return locale;
});

export const { locales, isLocale, messages } = createMessageCatalog(configuredLocales, productMessages);
