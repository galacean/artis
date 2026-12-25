import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DEFAULT_CONNECT_APP_URL } from '../apps/connect/src/defaults.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

export const defaultPagesURL = new URL('../', DEFAULT_CONNECT_APP_URL).href;

export function pagesLayout(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Pages URL must be an HTTP(S) deployment URL.');
  const base = url.pathname.replace(/\/?$/, '/');
  return { base, origin: url.origin, appBase: `${base}app/` };
}

/** Current package versions keep clean builds independent of unreleased Git tags. */
export async function pagesDocsConfig(config, directory = root) {
  const result = structuredClone(config);
  for (const pkg of result.api.packages) {
    const manifest = JSON.parse(await readFile(path.join(directory, pkg.directory, 'package.json'), 'utf8'));
    if (manifest.name !== pkg.name || typeof manifest.version !== 'string') throw new Error(`Invalid documentation package: ${pkg.key}`);
    pkg.source = { repository: result.api.repository, versions: [manifest.version], sourceLocale: result.sourceLocale, sourceLinkTemplate: result.api.sourceLinkTemplate };
  }
  result.api.versions = [...new Set(result.api.packages.flatMap(pkg => pkg.source.versions))];
  result.dataBaseUrls = {};
  return result;
}

function run(command, args, env) {
  const result = spawnSync(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${result.status ?? result.signal}).`);
}

// Pages is self-contained unless this deployment explicitly chooses a public data host.
function pagesDataPrefix(value, base) {
  const prefix = value?.trim();
  if (!prefix) return base;
  const url = URL.parse(prefix);
  if (!url || url.protocol !== 'https:' || url.username || url.password || /[?#]/.test(prefix)) {
    throw new Error('ARTIS_PAGES_DATA_BASE_URL must be a public HTTPS prefix without credentials, query or fragment.');
  }
  return url.href.endsWith('/') ? url.href : url.href + '/';
}

export function pagesSiteEnvironment(url, dataBaseURL) {
  const { base, origin, appBase } = pagesLayout(url);

  return { SITE_BASE_PATH: base, VITE_SITE_ORIGIN: origin, VITE_SITE_DATA_BASE_URL: pagesDataPrefix(dataBaseURL, base), VITE_ARTIS_APP_URL: appBase };
}

export async function buildPages(url, { reuseBuild = false } = {}) {
  const { base, origin, appBase } = pagesLayout(url);
  const env = pagesSiteEnvironment(url, process.env.ARTIS_PAGES_DATA_BASE_URL);
  const scratchRoot = path.join(root, '.aa');
  await mkdir(scratchRoot, { recursive: true });
  const temporary = await mkdtemp(path.join(scratchRoot, 'pages-build-'));
  const configFile = path.join(temporary, 'docs.config.json');
  const data = path.join(temporary, 'data');
  const output = path.join(root, '.pages');
  const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  try {
    // Local snapshots bind a version to one commit and package set. Pages always
    // documents this checkout, without overwriting the developer's API history.
    const config = await pagesDocsConfig(JSON.parse(await readFile(path.join(root, 'site/docs.config.json'), 'utf8')));
    // Keep the standalone CDN and the generator's temporary paths out of the browser bundle.
    const siteConfig = path.join(temporary, 'site.config.json');
    await writeFile(siteConfig, JSON.stringify(config));
    const relativeData = path.relative(root, data).split(path.sep).join('/');
    config.api.dataDirectory = relativeData + '/api';
    config.manual.dataDirectory = relativeData + '/manual';
    await writeFile(configFile, JSON.stringify(config, null, 2));
    if (!reuseBuild) run(pnpm, ['build'], env);
    for (const args of [['manual', 'sync'], ['api', 'generate'], ['package-readmes', 'build'], ['search', 'build']]) {
      run(pnpm, ['exec', 'galacean-docs', ...args, '--config', configFile, ...(args[0] === 'api' ? ['--force'] : [])], env);
    }
    run(pnpm, ['--filter', 'site', 'build'], { ...env, ARTIS_PAGES_DOCS_CONFIG: siteConfig });
    const require = createRequire(import.meta.url);
    const toolsRequire = createRequire(require.resolve('@galacean/docs-tools/package.json'));
    run(process.execPath, [toolsRequire.resolve('tsx/cli'), 'scripts/pages-routes.mjs', configFile], env);
    run(pnpm, ['--filter', '@galacean/artis-agent-web', 'build'], { ARTIS_APP_BASE_PATH: appBase, VITE_ARTIS_CONNECT_REQUIRED: 'true', VITE_ARTIS_SERVER_URL: '' });
    await rm(output, { recursive: true, force: true });
    await cp(path.join(root, 'site/dist'), output, { recursive: true });
    await cp(data, path.join(output, 'data'), { recursive: true });
    await cp(path.join(root, 'apps/web/dist'), path.join(output, 'app'), { recursive: true });
    await writeFile(path.join(output, '.nojekyll'), '');
    console.info(`Pages artifact: ${output}\nLanding: ${origin}${base}\nArtis App: ${origin}${appBase}`);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf('--url');
  await buildPages(index < 0 ? defaultPagesURL : process.argv[index + 1], { reuseBuild: process.argv.includes('--reuse-build') });
}
