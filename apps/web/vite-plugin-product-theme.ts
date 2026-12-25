import { resolve } from 'node:path';
import { rolldown } from 'rolldown';
import type { HtmlTagDescriptor, Plugin } from 'vite';
import { themeTokenKeys } from './product.config';
import type { ProductConfig } from './product.config';
import { isHexColor, isThemeMode, resolveProductAsset, THEME_MODES } from './shared/product';
import type { ThemeMode } from './shared/product';

const productConfigId = 'virtual:product-config';
const resolvedProductConfigId = `\0${productConfigId}`;

function kebabCase (name: string): string {
  return name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
}

function assertSafeCSSValue (value: unknown, label: string): void {
  if (typeof value !== 'string' || !value || /[<>{};\r\n]/.test(value)) {
    throw new Error(`${label} contains characters that cannot be used in CSS.`);
  }
}

function assertCSSToken (key: string, value: unknown, group: string): void {
  const label = `${group}.${key}`;

  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(key)) {
    throw new Error(`${label} is not a valid token name.`);
  }
  assertSafeCSSValue(value, label);
}

function assertResourceReference (value: string, label: string): void {
  if (!value || /[<>{}"'\r\n]/.test(value)) {
    throw new Error(`${label} contains characters that cannot be used in a resource URL.`);
  }
  if (!/^(?:https?:\/\/|(?:\.?\.?\/)?)[\w@%+~:#?&=;./-]+$/.test(value)) {
    throw new Error(`${label} must be an https URL or a relative asset path.`);
  }
}

/** Validate the config shared by the HTML entries and the browser module. */
export function validateProductConfig (config: ProductConfig): void {
  if (!config.brand.name.trim() || !config.brand.title.trim() || !config.brand.traceTitle.trim()) {
    throw new Error('Product brand name and titles are required.');
  }
  if (!isThemeMode(config.theme.defaultMode)) {
    throw new Error('theme.defaultMode must be light or dark.');
  }
  for (const mode of THEME_MODES) {
    const tokens = config.theme.modes[mode];

    if (!tokens || Object.keys(tokens).length !== themeTokenKeys.length || themeTokenKeys.some(key => !Object.hasOwn(tokens, key))) {
      throw new Error(`theme.modes.${mode} must contain exactly the product token keys.`);
    }
    for (const [key, value] of Object.entries(tokens)) {
      assertCSSToken(key, value, `theme.modes.${mode}`);
    }
    for (const key of [
      'bg', 'textMuted', 'selection', 'selectionStrong',
      'selectionRegionFill', 'selectionRegionBorder', 'textEditFill', 'textEditHoverFill',
      'frameCreateBorder', 'frameCreateFill', 'frameCreateChildBorder',
    ] as const) {
      if (!isHexColor(tokens[key])) {
        throw new Error(`theme.modes.${mode}.${key} must be a hexadecimal colour.`);
      }
    }
    for (const key of ['logo', 'mark', 'favicon'] as const) {
      assertResourceReference(config.brand.assets[mode][key], `brand.assets.${mode}.${key}`);
    }
  }
  for (const [key, value] of Object.entries(config.theme.shape)) {
    assertCSSToken(key, value, 'theme.shape');
  }
  assertSafeCSSValue(config.theme.fontFamily, 'theme.fontFamily');
  for (const url of config.theme.fontStylesheetUrls) {
    assertResourceReference(url, 'theme.fontStylesheetUrls');
  }
}

/** Return the config's CSS variables as an inline style value. */
export function themeCSSText (config: ProductConfig): string {
  validateProductConfig(config);
  const common = [
    `--font-family:${config.theme.fontFamily}`,
    ...Object.entries(config.theme.shape).map(([key, value]) => `--${kebabCase(key)}:${value}`),
  ];
  const colors = (mode: ThemeMode): string => [
    `--color-scheme:${mode}`,
    ...Object.entries(config.theme.modes[mode]).map(([key, value]) => `--${kebabCase(key)}:${value}`),
  ].join(';');

  return `:root{${common.join(';')}}:root:not([data-theme]){${colors(config.theme.defaultMode)}}` +
    THEME_MODES.map(mode => `:root[data-theme='${mode}']{${colors(mode)}}`).join('');
}

/** Bundle the browser entry and keep its transitive dependencies for dev and watch builds. */
export async function bundleFirstPaint (root: string, defaultMode: ThemeMode) {
  const bundle = await rolldown({
    input: resolve(root, 'src/features/theme/first-paint.ts'),
    platform: 'browser',
    transform: { define: { __DEFAULT_THEME__: JSON.stringify(defaultMode) } },
  });

  try {
    const { output } = await bundle.generate({ format: 'iife', minify: true });
    const [entry] = output;

    if (output.length !== 1 || entry.type !== 'chunk' || !entry.isEntry) {
      throw new Error('First paint must produce a single inline script.');
    }

    return { code: entry.code, files: await bundle.watchFiles };
  } finally {
    await bundle.close();
  }
}

export function productHTMLPlugin (config: ProductConfig): Plugin {
  const { brand, theme } = config;
  const css = themeCSSText(config);
  const configModule = `export const productConfig = ${JSON.stringify(config)};`;
  let root: string;
  let base: string;
  let firstPaint: ReturnType<typeof bundleFirstPaint> | undefined;
  let dependencies: string[] = [];

  function getFirstPaint () {
    return firstPaint ??= bundleFirstPaint(root, theme.defaultMode);
  }

  const fonts = theme.fontStylesheetUrls.map((href): HtmlTagDescriptor => ({
    tag: 'link',
    attrs: { rel: 'stylesheet', href, media: 'print', 'data-artis-font': 'true' },
    injectTo: 'head-prepend',
  }));

  return {
    name: 'artis-product-html',
    resolveId (id) {
      if (id === productConfigId) {
        return resolvedProductConfigId;
      }
    },
    load (id) {
      if (id === resolvedProductConfigId) {
        return configModule;
      }
    },
    configResolved (resolved) {
      root = resolved.root;
      base = resolved.base;
    },
    async buildStart () {
      firstPaint = bundleFirstPaint(root, theme.defaultMode);
      const { files } = await firstPaint;

      dependencies = files;
      files.forEach(file => this.addWatchFile(file));
    },
    handleHotUpdate ({ file, server }) {
      if (dependencies.includes(file)) {
        firstPaint = undefined;
        server.ws.send({ type: 'full-reload' });

        return [];
      }
    },
    async transformIndexHtml (_html, { filename, server }) {
      const { code, files } = await getFirstPaint();

      dependencies = files;
      server?.watcher.add(files);
      const title = filename.endsWith('session-trace.html') ? brand.traceTitle : brand.title;

      return [
        { tag: 'title', children: title, injectTo: 'head-prepend' },
        ...THEME_MODES.map((mode): HtmlTagDescriptor => ({
          tag: 'link',
          attrs: { rel: 'icon', href: resolveProductAsset(brand.assets[mode].favicon, base), type: 'image/svg+xml', media: `(prefers-color-scheme: ${mode})` },
          injectTo: 'head-prepend',
        })),
        { tag: 'style', children: css, injectTo: 'head-prepend' },
        { tag: 'script', children: code, injectTo: 'head-prepend' },
        ...fonts,
      ];
    },
  };
}
