/** Pages adapter for docs-tools 0.4 with localized routes for all public SDKs. */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const require = createRequire(import.meta.url);
const toolsRoot = path.dirname(require.resolve('@galacean/docs-tools/package.json'));
const moduleFromTools = name => import(pathToFileURL(path.join(toolsRoot, 'src', name)).href);
const { loadDocsProjectConfig } = await moduleFromTools('config/load-project-config.ts');
const { collectStaticRoutes } = await moduleFromTools('static-routes/collect-routes.ts');
const { parseRouteTemplate, escapeHTML } = await moduleFromTools('static-routes/assemble-page.ts');
const { validateSearchRoutes, validateStaticArtifact } = await moduleFromTools('static-routes/validate-artifact.ts');
const { copyManualAssets } = await moduleFromTools('static-routes/copy-manual-assets.ts');
const { assertNoSymlinkPath } = await moduleFromTools('path-validation.ts');
// Resolve the same docs-site version used by the build tools.
const docsSiteRoot = path.join(toolsRoot, '..', 'docs-site');
const docsSiteManifest = JSON.parse(await readFile(path.join(docsSiteRoot, 'package.json'), 'utf8'));
const { createDocsRoutes, parseAPIManifest, createAPISymbolRouteLookup, siteTargetHref, searchPageHref } = await import(pathToFileURL(path.join(docsSiteRoot, docsSiteManifest.exports['.'].import)).href);
const config = await loadDocsProjectConfig(process.argv[2], process.cwd());
const readJSON = async file => JSON.parse(await readFile(file, 'utf8'));
const dist = config.distDirectory ?? path.join(config.repositoryRoot, 'site/dist');
const base = process.env.SITE_BASE_PATH;
const origin = process.env.VITE_SITE_ORIGIN;
if (!base?.startsWith('/') || !base.endsWith('/') || !origin) throw new Error('Pages route generation requires SITE_BASE_PATH and VITE_SITE_ORIGIN.');
await assertNoSymlinkPath(config.repositoryRoot, dist);
const packages = parseAPIManifest(await readJSON(path.join(config.apiDirectory, 'manifest.json'))).packages;
const navigation = await readJSON(path.join(config.manualDirectory, 'navigation.json'));
const paths = createDocsRoutes(config.routePaths);
const routes = collectStaticRoutes(config, paths, config.siteName, navigation, packages);
const maxRoutes = 50_000;
if (routes.size > maxRoutes) throw new Error(`Pages route budget exceeded: ${routes.size} > ${maxRoutes}.`);
const template = parseRouteTemplate(await readFile(path.join(dist, 'index.html'), 'utf8'), config.i18n);
const href = pathname => new URL(base + pathname.slice(1), origin).href;
const sitemap = [];
for (const [pathname, page] of routes) {
  const directory = path.join(dist, ...pathname.split('/').filter(Boolean).map(decodeURIComponent));
  await assertNoSymlinkPath(config.repositoryRoot, directory);
  const alternates = (page.alternateLocales ?? config.locales).filter(locale => routes.has(page.alternatePaths[locale])).map(locale => ({ locale, href: href(page.alternatePaths[locale]) }));
  const html = template.render(page, href(pathname), alternates);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'index.html'), html);
  if (pathname === paths.path(config.defaultLocale ?? config.sourceLocale)) await writeFile(path.join(dist, 'index.html'), html);
  if (page.includeInSitemap) sitemap.push(href(pathname));
}
await writeFile(path.join(dist, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + sitemap.map(url => `<url><loc>${escapeHTML(url)}</loc></url>`).join('\n') + '\n</urlset>');
const errorPage = `<!doctype html><html lang="${config.defaultLocale}"><meta charset="utf-8"><meta name="robots" content="noindex"><title>404 · Artis</title><h1>404</h1><a href="${escapeHTML(base)}">Artis</a></html>`;
await writeFile(path.join(dist, '404.html'), errorPage);
await writeFile(path.join(dist, 'routes.json'), JSON.stringify([...routes.keys()]));
const lookup = createAPISymbolRouteLookup();
const searchHref = target => target.kind === 'external' ? target.url : target.kind === 'page' ? searchPageHref(paths, target) : siteTargetHref(paths, target, packages, lookup);
for (const locale of config.locales) {
  validateSearchRoutes(await readJSON(path.join(path.dirname(config.apiDirectory), 'search', locale + '.json')), locale, routes, searchHref);
  await copyManualAssets(config, paths, locale, navigation, routes, dist);
}
const bytes = await validateStaticArtifact(dist, base, template.resources, routes.size);
console.info(`Pages static routes: ${routes.size}; ${(bytes / 1024 / 1024).toFixed(2)} MiB. Limit: ${maxRoutes} routes and 500 MiB.`);
