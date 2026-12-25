import { bindDocsSitePages, DocsSite } from '@galacean/docs-site';
import siteConfig, { artisAppHref, sitePages } from '../site.config';
import { locales, messages } from './i18n/message-catalog';
import type { SiteLocale } from './i18n/message-catalog';
import HomePage from './pages/home/home-page';

const pages = bindDocsSitePages<SiteLocale>(sitePages, {
  home: locale => <HomePage locale={locale} />,
});

const appURL = new URL(artisAppHref, window.location.href).href;

pages.push({
  slug: 'studio',
  external: appURL,
  title: Object.fromEntries(locales.map(locale => [locale, messages(locale).homeOpenApp])) as Record<SiteLocale, string>,
  trailingIcon: 'external',
  render: locale => <a href={appURL}>{messages(locale).homeOpenApp}</a>,
});

export default function App() {
  return <DocsSite config={siteConfig} pages={pages} />;
}
