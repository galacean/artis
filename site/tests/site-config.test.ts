import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import siteConfig, { sitePages, siteRoutes } from '../site.config';
import { isLocale, locales, messages } from '../src/i18n/message-catalog';
import docsConfig from '../docs.config.json';

describe('site runtime configuration', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_ARTIS_APP_URL', undefined);
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock('../docs.config.json');
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('registers the localized home and business pages from docs config', () => {
    expect(sitePages.map(page => page.slug)).toEqual([null]);
  });

  it('keeps configured locales, default locale, and product message dictionaries aligned', () => {
    expect([...locales]).toEqual(docsConfig.locales);
    expect(siteConfig.defaultLocale).toBe(docsConfig.defaultLocale);
    expect(isLocale(siteConfig.defaultLocale)).toBe(true);
    expect(isLocale('zh-CN')).toBe(true);
    expect(isLocale('fr')).toBe(true);
    expect(Object.keys(messages('en')).sort()).toEqual(Object.keys(messages('zh-CN')).sort());
  });

  it('shares section routes with the runtime, search and static generation', () => {
    expect(siteConfig.routePaths).toEqual(docsConfig.routePaths);
    expect('homeHref' in docsConfig).toBe(false);
    for (const locale of locales) {
      expect(siteRoutes.path(locale)).toBe(`/${locale}/`);
      expect(siteRoutes.manual(locale, 'canvas')).toBe(`/${locale}/manual/canvas/`);
      expect(siteRoutes.package(locale, 'artis')).toBe(`/${locale}/api/artis/`);
      expect(sitePages[0]?.seo?.description?.[locale]).toBeTruthy();
    }
  });

  it.each([
    { development: true, baseURL: '/', expectedDataBaseURL: '/' },
    { development: true, baseURL: '/artis/', expectedDataBaseURL: '/artis/' },
    {
      development: false,
      baseURL: '/artis/',
      expectedDataBaseURL: docsConfig.dataBaseUrls.production.trim() || '/artis/',
    },
  ])('resolves data and brand URLs with $development development and base $baseURL', async ({
    development, baseURL, expectedDataBaseURL,
  }) => {
    vi.stubEnv('DEV', development);
    vi.stubEnv('BASE_URL', baseURL);
    vi.stubEnv('VITE_SITE_ORIGIN', 'https://docs.example.com');
    const { default: environmentConfig } = await import('../site.config');

    expect(environmentConfig.baseURL).toBe(baseURL);
    expect(environmentConfig.dataBaseURL).toBe(expectedDataBaseURL);
    expect(environmentConfig.manual).toBe(true);
    expect(environmentConfig.brandMarkURLs).toEqual({
      light: `${baseURL}artis-logo.svg`,
      dark: `${baseURL}artis-logo-dark.svg`,
    });
    expect(environmentConfig.docsBrandMarkURLs).toEqual({
      light: `${baseURL}brand/artis-mark-light.svg`,
      dark: `${baseURL}brand/artis-mark-dark.svg`,
    });
    expect(environmentConfig.siteOrigin).toBe('https://docs.example.com');
  });

  it('lets the runtime use the browser origin when no canonical origin is configured', async () => {
    vi.stubEnv('VITE_SITE_ORIGIN', undefined);
    const { default: environmentConfig } = await import('../site.config');

    expect(environmentConfig).not.toHaveProperty('siteOrigin');
  });

  it.each([
    { production: '', expected: '/artis/' },
    { production: '  ', expected: '/artis/' },
    { production: ' https://cdn.example/docs/ ', expected: 'https://cdn.example/docs/' },
  ])('resolves production data from "$production"', async ({ production, expected }) => {
    vi.doMock('../docs.config.json', () => ({
      default: { ...docsConfig, dataBaseUrls: { production } },
    }));
    vi.stubEnv('DEV', false);
    vi.stubEnv('BASE_URL', '/artis/');
    const { default: config } = await import('../site.config');

    expect(config.dataBaseURL).toBe(expected);
  });

  it('serves Pages data and the App below the configured project path when CDN is unset', async () => {
    vi.doMock('../docs.config.json', () => ({
      default: { ...docsConfig, dataBaseUrls: { production: '' } },
    }));
    vi.stubEnv('BASE_URL', '/artis/');
    vi.stubEnv('DEV', false);
    const { default: config, artisAppHref } = await import('../site.config');

    expect(config.dataBaseURL).toBe('/artis/');
    expect(artisAppHref).toBe('/artis/app/');
  });

  it('allows standalone deployments to override App URL independently of CDN data', async () => {
    vi.doMock('../docs.config.json', () => ({
      default: { ...docsConfig, dataBaseUrls: { production: 'https://cdn.example/docs/' } },
    }));
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_ARTIS_APP_URL', ' https://app.example/studio/ ');
    const { default: config, artisAppHref } = await import('../site.config');

    expect(artisAppHref).toBe('https://app.example/studio/');
    expect(config.dataBaseURL).toBe('https://cdn.example/docs/');
  });

  it('separates local manual sources from generated data', () => {
    expect(docsConfig.api.dataDirectory).toBe('site/data/api');
    expect(docsConfig.manual.dataDirectory).toBe('site/data/manual');
    expect(docsConfig.manual.collections).toContainEqual({
      key: 'local-guides',
      source: {
        type: 'local',
        directory: 'site/content/manual',
        locale: 'zh-CN',
      },
    });
    expect(docsConfig.manual.collections[0]?.source.directory).not.toBe(
      docsConfig.manual.dataDirectory,
    );
  });

  it('maps every configured API package to safe README paths for supported locales', () => {
    const packageKeys = docsConfig.api.packages.map(apiPackage => apiPackage.key).sort();
    const readmePackages = docsConfig.api.packages.filter(
      apiPackage => apiPackage.readme !== undefined,
    );

    expect(readmePackages.map(apiPackage => apiPackage.key).sort()).toEqual(packageKeys);
    for (const apiPackage of readmePackages) {
      const readme = apiPackage.readme;

      if (readme === undefined) {
        continue;
      }
      const sourceLocale =
        'sourceLocale' in readme
          ? readme.sourceLocale
          : docsConfig.sourceLocale;

      expect(Object.keys(readme.files)).toContain('en');
      expect(Object.keys(readme.files)).toContain('zh-CN');
      expect(Object.keys(readme.files)).toContain(sourceLocale);
      for (const filename of Object.values(readme.files)) {
        expect(filename.startsWith('/') || filename.includes('..')).toBe(false);
      }
      const runtimeReadmeFiles = siteConfig.api.packageReadmes[apiPackage.key];

      expect(runtimeReadmeFiles).toBeDefined();
      for (const [locale, filename] of Object.entries(readme.files)) {
        expect(runtimeReadmeFiles?.[locale]).toBe(`${apiPackage.directory}/${filename}`);
      }
    }
  });

  it('provides all placeholders consumed by source and raw asset URL builders', () => {
    expect(siteConfig.api.sourceLinkTemplate).toContain('{commit}');
    expect(siteConfig.api.sourceLinkTemplate).toContain('{path}');
    expect(siteConfig.api.sourceLinkTemplate).toContain('{line}');
    expect(siteConfig.api.rawAssetURLTemplate).toContain('{path}');
    expect(siteConfig.api.rawAssetURLTemplate).toContain('{search}');
  });
});
