import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pagesLayout, defaultPagesURL } from '../../scripts/build-pages.mjs';
import { option, expectedConnectCommand } from './options.mjs';
import { launchBrowser } from './browser.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const output = option('report') ?? '/tmp/artis-pages-acceptance/report.json';
const { base: sitePath } = pagesLayout(option('url') ?? defaultPagesURL);
const artifact = path.join(root, '.pages');
const report = { passed: false, checks: {} };
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm', '.ttf': 'font/ttf' };
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (!url.pathname.startsWith(sitePath)) { response.writeHead(404).end(); return; }
    let file = path.resolve(artifact, '.' + decodeURIComponent(url.pathname.slice(sitePath.length - 1)));
    if (file !== artifact && !file.startsWith(artifact + path.sep)) { response.writeHead(404).end(); return; }
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' });
    response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://localhost:${server.address().port}${sitePath}`;
const expectedCommand = expectedConnectCommand(base + 'app/');
let browser;
try {
  await mkdir(path.dirname(output), { recursive: true });
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  const appRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (new URL(request.url()).pathname.includes('/v1/')) appRequests.push(request.url()); });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const appLink = page.getByRole('link', { name: /打开 Artis App|Open Artis App/ });
  const startDialogue = page.locator('.home-agent-chat-start');
  const tryAgent = page.locator('.home-agent-try');
  await startDialogue.waitFor();
  assert.equal(await appLink.count(), 1);
  assert.equal(await page.locator('.site-header').getByRole('link', { name: /打开 Artis App|Open Artis App/ }).evaluate(link => link.href), base + 'app/');
  assert.equal(await tryAgent.count(), 0);
  for (const slug of ['artis-connect', 'developer-overview']) {
    const guide = page.locator(`.home-ecosystem a[href*="/manual/${slug}/"]`);
    assert.equal(await guide.evaluate(link => link.href), base + 'zh-CN/manual/' + slug + '/');
  }
  report.checks.landingAndAppLink = true;
  await page.screenshot({ path: path.join(path.dirname(output), 'landing.png') });
  await startDialogue.click();
  await page.getByText(/对话按脚本播放|conversation is scripted/).waitFor();
  await page.locator('.home-agent-chat-message').first().waitFor();
  assert.equal(await tryAgent.count(), 0);
  await page.locator('.home-agent-chat-status-applied').waitFor();
  await tryAgent.click();
  await page.locator('.connect-command').waitFor();
  assert.equal(page.url(), base + 'app/');
  assert.equal(await page.locator('.connect-command').innerText(), expectedCommand);
  report.checks.demoOpensStudio = true;
  await page.goto(base + 'zh-CN/manual/artis-connect/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: '用 Artis Connect 连接本机 Agent' }).first().waitFor();
  report.checks.connectGuide = true;
  await page.goto(base + 'zh-CN/manual/developer-overview/', { waitUntil: 'domcontentloaded' });
  // App Server links to its source. App Protocol has both an API menu and a package guide.
  const serverSource = page.getByRole('link', { name: '@galacean/artis-app-server', exact: true }).first();
  assert.equal(await serverSource.getAttribute('href'), 'https://github.com/galacean/artis/tree/main/packages/app-server');
  await page.getByRole('link', { name: '@galacean/artis-app-protocol', exact: true }).first().click();
  await page.locator('.api-menu').getByText('serviceURL', { exact: true }).first().waitFor();
  await page.getByRole('heading', { name: '文档描述' }).first().waitFor();
  report.checks.publicServiceGuideAndAPI = true;
  await page.goto(base + 'zh-CN/manual/studio-workspace/', { waitUntil: 'domcontentloaded' });
  await page.getByText('通过本地 CLI 连接在线网页', { exact: true }).first().waitFor();
  report.checks.manualDeepLinkAndData = true;
  await page.goto(base + 'app/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: '使用自己的 Agent 开始创作' }).waitFor();
  assert.equal(appRequests.length, 0, 'Unpaired static App must not call service APIs.');
  report.checks.unpairedAppDoesNotCallAPIs = true;
  const command = await page.locator('.connect-command').innerText();
  assert.equal(command, expectedCommand);
  assert.equal((await page.locator('.connect-command-label').innerText()).includes('仓库根目录'), !process.env.ARTIS_CONNECT_TAG);
  report.checks.commandTargetsCurrentDeployment = true;
  if (!process.env.ARTIS_CONNECT_TAG) {
    // Check that the displayed repository script accepts the forwarded CLI options.
    // Never execute page text as shell input or download the published package here.
    const pnpm = path.join(root, 'node_modules/pnpm/bin/pnpm.cjs');
    const version = execFileSync(process.execPath, [pnpm, '--silent', 'app:connect', '--app-url', base + 'app/', '--version'], {
      cwd: root, encoding: 'utf8', timeout: 120000,
    });
    assert.equal(version.trim().split('\n').at(-1), JSON.parse(await readFile(path.join(root, 'apps/connect/package.json'), 'utf8')).version);
    report.checks.repositoryCommandRuns = true;
  }
  for (const asset of ['app/brand/artis-mark-light.svg', 'app/pdfjs/standard_fonts/FoxitDingbats.pfb']) {
    assert.equal((await fetch(base + asset)).status, 200, asset);
  }
  report.checks.appBrandAndPDFAssets = true;
  await page.screenshot({ path: path.join(path.dirname(output), 'connect.png') });
  for (const { locale, width, theme } of [{ locale: 'en', width: 390, theme: 'dark' }, { locale: 'ar', width: 390, theme: 'dark' }]) {
    const narrow = await browser.newContext({ locale, viewport: { width, height: 844 }, colorScheme: theme });
    await narrow.addInitScript(() => localStorage.setItem('artis.preferences.v1', JSON.stringify({ version: 1, theme: 'dark' })));
    const mobile = await narrow.newPage();
    await mobile.goto(base + 'app/', { waitUntil: 'domcontentloaded' });
    await mobile.locator('.connect-command').waitFor();
    assert.equal(await mobile.locator('html').getAttribute('data-theme'), 'dark');
    assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await mobile.screenshot({ path: path.join(path.dirname(output), `connect-${locale}.png`) });
    await narrow.close();
  }
  report.checks.narrowDarkAndRTL = true;
  assert.equal(errors.length, 0, errors.join('\n'));
  report.browserErrors = errors;
  await browser.close(); browser = undefined;
  await new Promise((resolve, reject) => {
    // The static site must work on a runner with no Agent executables installed.
    const missing = path.join(path.dirname(output), 'no-agent');
    const child = spawn(process.execPath, [
      'scripts/accept.mjs', 'connect', '--static', '--cli', 'apps/connect/bin/artis-connect.mjs',
      '--app-url', base + 'app/', '--report', path.join(path.dirname(output), 'connect-report.json'),
    ], {
      cwd: root, stdio: 'inherit',
      env: { ...process.env, ARTIS_AGENT_CODEX_PATH: missing, ARTIS_AGENT_AGY_PATH: missing },
    });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`Connect acceptance exited ${code}.`)));
  });
  const connect = JSON.parse(await readFile(path.join(path.dirname(output), 'connect-report.json'), 'utf8'));

  assert.equal(connect.modelCalled, false);
  report.checks.connectOnStaticProjectPath = true;
  report.passed = true;
} catch (error) {
  report.error = error.stack;
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report));
}
