// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { expect, it, vi } from 'vitest';
import { productConfig } from './product.config';
import { productHTMLPlugin } from './vite-plugin-product-theme';

it('rejects a token misspelled the same way in both product palettes', () => {
  const selected = structuredClone(productConfig);

  for (const tokens of Object.values(selected.theme.modes)) {
    Object.assign(tokens, { tooltpBg: tokens.tooltipBg });
    Reflect.deleteProperty(tokens, 'tooltipBg');
  }

  expect(() => productHTMLPlugin(selected)).toThrow('theme.modes.light must contain exactly the product token keys');
});

it.each([
  'selectionRegionFill', 'selectionRegionBorder', 'textEditFill', 'textEditHoverFill',
  'frameCreateBorder', 'frameCreateFill', 'frameCreateChildBorder',
] as const)('rejects non-hexadecimal canvas token %s at build time', key => {
  const selected = structuredClone(productConfig);

  selected.theme.modes.dark[key] = 'rgb(1, 2, 3)';

  expect(() => productHTMLPlugin(selected)).toThrow(`theme.modes.dark.${key} must be a hexadecimal colour`);
});

it('uses the selected product for both HTML entries, first paint and React branding', async () => {
  const selected = structuredClone(productConfig);

  selected.brand = {
    name: 'Northstar', title: 'Northstar Studio', traceTitle: 'Northstar Trace',
    assets: {
      light: { logo: 'north/logo.svg', mark: 'north/mark.svg', favicon: 'north/tab.svg' },
      dark: { logo: 'north/logo-dark.svg', mark: 'north/mark-dark.svg', favicon: 'north/tab-dark.svg' },
    },
  };
  selected.theme.defaultMode = 'dark';
  selected.theme.modes.dark.bg = '#123456';
  selected.theme.modes.dark.selectionRegionFill = '#12345640';

  const root = import.meta.dirname;
  const server = await createServer({
    root, base: '/studio/', configFile: false,
    resolve: { tsconfigPaths: true },
    plugins: [productHTMLPlugin(selected)],
    server: { middlewareMode: true, hmr: false, watch: null, preTransformRequests: false },
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const parser = new DOMParser();

    for (const [file, title] of [['index.html', selected.brand.title], ['session-trace.html', selected.brand.traceTitle]]) {
      const source = await readFile(resolve(root, file), 'utf8');
      const html = await server.transformIndexHtml(`/${file}`, source);
      const page = parser.parseFromString(html, 'text/html');

      expect(page.title).toBe(title);
      expect(page.querySelector('link[media="(prefers-color-scheme: dark)"]')?.getAttribute('href')).toBe('/studio/north/tab-dark.svg');
      expect(page.querySelector('style')?.textContent).toContain(':root:not([data-theme]){--color-scheme:dark;--bg:#123456');
      expect(page.querySelector('style')?.textContent).toContain('--selection-region-fill:#12345640');
      document.documentElement.removeAttribute('data-theme');
      window.eval(page.querySelector('script:not([src]):not([type])')!.textContent);
      expect(document.documentElement.dataset.theme).toBe('dark');
    }

    const configModule = await server.ssrLoadModule('virtual:product-config');

    expect(Object.keys(configModule)).toEqual(['productConfig']);
    expect(configModule.productConfig).toEqual(selected);
    // Check React's own default when the head script hasn't set the document theme.
    document.documentElement.removeAttribute('data-theme');
    const { HomeRail } = await server.ssrLoadModule('/src/features/home/home-rail.tsx') as typeof import('./src/features/home/home-rail');
    const rail = renderToStaticMarkup(createElement(HomeRail, { creating: false, onCreate: vi.fn(), onOpenSettings: vi.fn() }));
    const image = parser.parseFromString(rail, 'text/html').querySelector('img');

    expect(image?.alt).toBe('Northstar');
    expect(image?.getAttribute('src')).toBe('/studio/north/mark-dark.svg');
  } finally {
    await server.close();
    document.documentElement.removeAttribute('data-theme');
  }
});
