import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pagesDocsConfig, pagesLayout, pagesSiteEnvironment } from '../build-pages.mjs';
import { groups } from '../release-packages.mjs';
import { checks } from '../accept.mjs';

test('every documented public library has API entries and bilingual guides, and the CLI has a manual', async () => {
  const read = async path => readFile(new URL('../../' + path, import.meta.url), 'utf8');
  const { api, locales } = JSON.parse(await read('site/docs.config.json'));
  const libraries = new Set(Object.entries(groups).filter(([name]) => name !== 'cli').flatMap(([, packages]) => packages));
  const documentedNames = api.packages.map(pkg => pkg.name);
  assert(documentedNames.length > 0);
  assert.equal(new Set(documentedNames).size, documentedNames.length);
  for (const pkg of api.packages) {
    assert(libraries.has(pkg.name), `Documented API package must be a public library: ${pkg.name}`);
    const manifest = JSON.parse(await read(pkg.directory + '/package.json'));
    const entries = Object.entries(manifest.exports)
      .filter(([, target]) => target.types && (target.import || target.require))
      .map(([key]) => key === '.' ? 'root' : key.slice(2));
    assert.deepEqual(pkg.entries.map(entry => entry.key).sort(), entries.sort(), pkg.name);
    for (const locale of ['en', 'zh-CN']) assert((await read(pkg.directory + '/' + pkg.readme.files[locale])).trim());
  }
  const navigation = JSON.parse(await read('site/content/manual/navigation.json'));
  assert(navigation.some(page => page.slug === 'artis-connect'));
  for (const locale of locales) {
    const guide = await read('site/content/manual/' + locale + '/artis-connect.md');
    assert.match(guide, /--app-url/);
    assert.match(guide, /pnpm app:connect/);
    for (const term of ['npx @galacean/artis-connect', 'npm exec -- @galacean/artis-connect', 'npx --version', '--data-dir', 'ARTIS_CONNECT_DATA_DIR', 'https://nodejs.org/en/download',
      '~/Library/Application Support/Artis', '%LOCALAPPDATA%\\Artis', '~/.local/share/artis', 'XDG_DATA_HOME']) {
      assert(guide.includes(term), `${locale} Connect guide is missing ${term}`);
    }
    assert.doesNotMatch(guide, /--app-url\s+https?:\/\//, 'Copy the address from the running App');
  }
});

test('derives App and site paths for project sites, forks and custom domains', () => {
  assert.deepEqual(pagesLayout('https://galacean.github.io/artis'), { base: '/artis/', origin: 'https://galacean.github.io', appBase: '/artis/app/' });
  assert.equal(pagesLayout('https://someone.github.io/fork/').appBase, '/fork/app/');
  assert.equal(pagesLayout('https://artis.example/').appBase, '/app/');
  assert.deepEqual(pagesSiteEnvironment('https://someone.github.io/preview/fork'), {
    SITE_BASE_PATH: '/preview/fork/', VITE_SITE_ORIGIN: 'https://someone.github.io',
    VITE_ARTIS_APP_URL: '/preview/fork/app/',
  });
  assert.throws(() => pagesLayout('https://example.com/?token=hidden'));
});

test('documents actual workspace versions without mutating release config', async () => {
  const original = JSON.parse(await readFile(new URL('../../site/docs.config.json', import.meta.url), 'utf8'));
  const copy = structuredClone(original);
  const config = await pagesDocsConfig(original);
  assert.deepEqual(original, copy);
  assert.deepEqual(config.dataBaseUrls, original.dataBaseUrls);
  for (const pkg of config.api.packages) {
    const manifest = JSON.parse(await readFile(new URL('../../' + pkg.directory + '/package.json', import.meta.url), 'utf8'));
    assert.deepEqual(pkg.source.versions, [manifest.version]);
    assert.equal(pkg.source.repository, config.api.repository);
  }
});

test('all manual routes have localized titles and content, and acceptance commands exist', async () => {
  const read = path => readFile(new URL('../../' + path, import.meta.url), 'utf8');
  const navigation = JSON.parse(await read('site/content/manual/navigation.json'));
  const { locales } = JSON.parse(await read('site/docs.config.json'));
  const routes = new Set(navigation.map(page => page.slug));

  assert.equal(routes.size, navigation.length);
  for (const locale of locales) {
    for (const page of navigation) {
      const file = `site/content/manual/${locale}/${page.slug}.md`;
      assert(page.title[locale]?.trim(), file);
      const content = await read(file);
      assert(content.trim(), file);
      for (const [, slug] of content.matchAll(/\]\(\.\.\/([\w-]+)\/(?:#[^)]*)?\)/g)) {
        assert(routes.has(slug), `${file} links to missing page ${slug}`);
      }
    }
  }
  for (const suffix of ['', '-zh_CN']) {
    const guide = await read('docs/app-service-integration' + suffix + '.md');
    for (const [, name] of guide.matchAll(/pnpm accept ([a-z][a-z-]*)/g)) {
      assert(checks.has(name), 'Unknown check in integration guide: ' + name);
    }
  }
});
