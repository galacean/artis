import { createDocsRoutes } from '@galacean/docs-site';
import type { DocsDataBaseURLs, DocsSiteOptions, DocsSitePageDeclaration } from '@galacean/docs-site';
import docsConfig from './docs.config.json';
import { isLocale, locales, messages } from './src/i18n/message-catalog';
import type { SiteLocale } from './src/i18n/message-catalog';

const dataBaseURLs: DocsDataBaseURLs = docsConfig.dataBaseUrls;

export const sitePages: readonly DocsSitePageDeclaration<SiteLocale>[] = docsConfig.pages;
export const siteRoutes = createDocsRoutes(docsConfig.routePaths);
declare const __ARTIS_DEV_APP_URL__: string;

function optionalURL(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

const mode = import.meta.env.DEV ? 'development' : 'production';
const defaultAppURL = import.meta.env.DEV ? __ARTIS_DEV_APP_URL__ : `${import.meta.env.BASE_URL}app/`;
const dataBaseURL = optionalURL(import.meta.env.VITE_SITE_DATA_BASE_URL)
  ?? optionalURL(dataBaseURLs?.[mode])
  ?? import.meta.env.BASE_URL;

export const artisAppHref = optionalURL(import.meta.env.VITE_ARTIS_APP_URL) ?? defaultAppURL;

const packageReadmes: Record<string, Record<string, string>> = {};

for (const apiPackage of docsConfig.api.packages) {
  if (apiPackage.readme === undefined) {
    continue;
  }
  packageReadmes[apiPackage.key] = Object.fromEntries(
    Object.entries(apiPackage.readme.files).map(([locale, filename]) => [
      locale,
      `${apiPackage.directory}/${filename}`,
    ]),
  );
}

const siteOrigin: unknown = import.meta.env.VITE_SITE_ORIGIN;
const defaultLocale = docsConfig.defaultLocale;

if (!isLocale(defaultLocale)) {
  throw new Error(`Unsupported default site locale: ${defaultLocale}`);
}

const siteConfig = {
  baseURL: import.meta.env.BASE_URL,
  routePaths: docsConfig.routePaths,
  dataBaseURL,
  locales,
  defaultLocale,
  brandLabel: docsConfig.siteName,
  brandMarkURLs: {
    light: `${import.meta.env.BASE_URL}artis-logo.svg`,
    dark: `${import.meta.env.BASE_URL}artis-logo-dark.svg`,
  },
  appearance: {
    brandMode: 'mark',
    style: {
      '--site-brand-mark-width': '122px',
      '--site-brand-mark-height': '36px',
    },
  },
  docsBrandMarkURLs: {
    light: `${import.meta.env.BASE_URL}brand/artis-mark-light.svg`,
    dark: `${import.meta.env.BASE_URL}brand/artis-mark-dark.svg`,
  },
  githubHref: 'https://github.com/galacean/artis',
  messages,
  ...(typeof siteOrigin === 'string' ? { siteOrigin } : {}),
  manual: docsConfig.manual !== undefined,
  api: {
    sourceLinkTemplate: docsConfig.api.sourceLinkTemplate,
    rawAssetURLTemplate: 'https://raw.githubusercontent.com/galacean/artis/main/{path}{search}',
    packageReadmes,
  },
} satisfies DocsSiteOptions<SiteLocale>;

export default siteConfig;
