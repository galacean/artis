import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, request as forward } from 'node:http';
import { option, appURL as resolveAppURL } from './options.mjs';
import { startConnect, stopConnect, redact } from '../../scripts/dev/acceptance-connect.mjs';
import { launchBrowser } from './browser.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const web = resolveAppURL();
const output = option('report') ?? '/tmp/artis-document-http/report.json';
const directory = await mkdtemp(path.join(tmpdir(), 'artis-document-http-'));
const report = { passed: false, modelCalled: false, checks: {} };
const processes = new Set();
let browser;
let page;
let proxy;
let proxyTarget;
let injectionGeneration = 0;
const proxied = process.argv.includes('--proxy');
const start = () => startConnect(root, web, directory, processes);
const stop = child => stopConnect(child, processes);
async function connection() { return page.evaluate(async () => ({ baseURL: window.artisService.baseURL, token: await window.artisService.getAccessToken() })); }
async function open(context, ready, projectId) {
  const target = new URL(proxied ? web : ready.launchURL);
  if (projectId) target.searchParams.set('project', projectId);
  if (proxied) {
    proxyTarget = ready.serviceURL;
    if (!proxy) {
      proxy = createServer((request, response) => {
        if (!request.url.startsWith('/artis-api/')) { response.writeHead(404).end(); return; }
        const url = new URL(request.url.slice('/artis-api'.length), proxyTarget);
        const upstream = forward(url, { method: request.method, headers: { ...request.headers, host: url.host } }, result => { response.writeHead(result.statusCode, result.headers); result.pipe(response); });
        upstream.on('error', () => response.writeHead(502).end());
        request.pipe(upstream);
      });
      await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
    }
    const ticket = new URL(ready.launchURL).hash.slice(1);
    const session = await (await fetch(ready.serviceURL + '/v1/connect/pair', { method: 'POST', headers: { origin: new URL(web).origin, 'content-type': 'application/json' }, body: JSON.stringify({ protocolVersion: 1, ticket: new URLSearchParams(ticket).get('ticket') }) })).json();
    const baseURL = `http://localhost:${proxy.address().port}/artis-api${new URL(session.baseURL).pathname}`;
    await context.addInitScript(({ baseURL, token, namespace, generation }) => {
      if ((window.artisService?.acceptanceGeneration ?? 0) < generation) window.artisService = { baseURL, namespace, getAccessToken: () => token, credentials: 'omit', acceptanceGeneration: generation };
    }, { baseURL, token: session.accessToken, namespace: session.namespace, generation: ++injectionGeneration });
  }
  await page.goto(target.href, { waitUntil: 'domcontentloaded' });
}
async function api(session, route, body) {
  const response = await fetch(session.baseURL + route, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${session.token}`, origin: new URL(web).origin, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const result = await response.json();
  assert(response.ok, `${route}: ${response.status} ${JSON.stringify(result)}`);
  return result;
}
async function preview() {
  await page.locator('iframe[src*="/v1/document-previews/"]').waitFor();
  const url = await page.locator('iframe[src*="/v1/document-previews/"]').getAttribute('src');
  return page.frames().find(frame => frame.url() === url) ?? await page.waitForEvent('framenavigated', { predicate: frame => frame.url() === url, timeout: 30000 });
}
const html = '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="./styles/main.css"><script src="./scripts/classic.js" defer></script><script type="module" src="./scripts/main.js"></script></head><body><main><h1>HTTP document preview</h1><p id="state">Loading files…</p><button id="check">Run check</button><output id="result"></output><img alt="Package image" src="./images/pixel.svg"></main></body></html>';

try {
  await mkdir(path.dirname(output), { recursive: true });
  const first = await start();
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'en', viewport: { width: 1500, height: 1000 } });
  page = await context.newPage();
  const errors = [];
  const received = new Set();
  page.on('pageerror', error => errors.push(redact(error.message)));
  page.on('response', response => { if (response.ok() && response.url().includes('/v1/document-previews/')) received.add(new URL(response.url()).pathname.split('/files/')[1]); });
  await open(context, first.ready);
  await page.getByRole('button', { name: /New project|新建项目/i }).first().waitFor();
  const created = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/v1/projects'));
  await page.getByRole('button', { name: /New project|新建项目/i }).first().click();
  const { project } = await (await created).json();
  await page.locator('.app-shell canvas').first().waitFor();
  const session = await connection();
  const { conversations } = await api(session, `/v1/projects/${project.id}/conversations`);
  const route = `/v1/projects/${project.id}/code-workspaces/${conversations[0].id}`;
  await api(session, route, {});
  const files = {
    'output/site/index.html': html,
    'output/site/styles/main.css': '@import "./theme.css"; @font-face{font-family:Preview;src:url("../fonts/demo.ttf")} body{font:18px Preview, sans-serif;padding:24px;background:#f4f7f5} main{padding:24px;background-image:url("../images/pixel.svg")} h1{font-size:24px}',
    'output/site/styles/theme.css': ':root{--preview-color:green} h1{color:green}',
    'output/site/scripts/classic.js': 'window.classicLoaded=true;',
    'output/site/scripts/main.js': 'import { label } from "./utils.js";import("./lazy.js").then(async ({lazy})=>{const data=await(await fetch("./data/value.json")).json();document.querySelector("#state").textContent=[label,lazy,data.value,window.classicLoaded].join("|");document.querySelector("#check").onclick=()=>document.querySelector("#result").value=getComputedStyle(document.documentElement).getPropertyValue("--preview-color").trim();});' + '/*' + 'Large independent JavaScript file.\n'.repeat(35000) + '*/',
    'output/site/scripts/utils.js': 'export const label="module";',
    'output/site/scripts/lazy.js': 'export const lazy="dynamic";',
    'output/site/data/value.json': '{"value":"json"}',
    'output/site/images/pixel.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="#fff"/></svg>',
    'works/site.tsx': 'export default <Document id="site" title="HTTP package acceptance" src="output/site/index.html" root="output/site"/>;',
  };
  const changes = Object.entries(files).map(([path, content]) => ({ path, content, expectedHash: null }));
  const font = await readFile(path.join(root, 'apps/web/public/fonts/AlimamaShuHeiTi-Bold.ttf'));
  changes.push({ path: 'output/site/fonts/demo.ttf', content: font.toString('base64'), encoding: 'base64', expectedHash: null });
  await api(session, route + '/runtime/__artis/files', changes);
  await api(session, route + '/check', {});
  await api(session, route + '/accept', { submissionId: 'http-preview-first' });
  const frame = await preview();
  await frame.locator('#state').getByText('module|dynamic|json|true', { exact: true }).waitFor();
  await frame.evaluate(() => document.fonts.ready);
  assert.equal(await frame.locator('link[rel=stylesheet]').getAttribute('href'), './styles/main.css');
  assert.equal(await frame.locator('script[type=module]').getAttribute('src'), './scripts/main.js');
  assert.equal(await page.locator('iframe[src*="/v1/document-previews/"]').getAttribute('srcdoc'), null);
  assert.equal(await frame.evaluate(() => window.origin), 'null');
  const oldURL = frame.url();
  assert.equal(await (await fetch(oldURL)).text(), html);
  report.checks.relativeSourcePreserved = true;
  report.checks.classicModuleDynamicImportAndJSON = true;
  for (const file of ['styles/main.css', 'styles/theme.css', 'scripts/classic.js', 'scripts/main.js', 'scripts/utils.js', 'scripts/lazy.js', 'data/value.json', 'images/pixel.svg', 'fonts/demo.ttf']) assert(received.has('output/site/' + file), 'No independent HTTP response: ' + file);
  report.filesLoadedOverHTTP = [...received].sort();
  report.checks.CSSImportsImagesFontsAndLargeJS = true;
  const escaped = await frame.evaluate(async () => { try { await fetch(new URL('/v1/projects', location.href)); return true; } catch { return false; } });
  assert.equal(escaped, false);
  report.checks.projectAPIsBlockedByCSP = true;
  const box = await page.locator('iframe[src*="/v1/document-previews/"]').boundingBox();
  await page.mouse.dblclick(box.x + 40, box.y + 40);
  await frame.locator('#check').press('Enter');
  assert.equal(await frame.locator('#result').textContent(), 'green');
  report.checks.pageInteraction = true;
  await page.screenshot({ path: path.join(path.dirname(output), 'preview.png') });
  const state = await api(session, route + '/runtime/__artis/state');
  const css = state.works[0].generation.sources.find(file => file.path === 'output/site/styles/theme.css');
  await api(session, route + '/runtime/__artis/files', [{ path: css.path, expectedHash: css.hash, content: ':root{--preview-color:blue} h1{color:blue}' }]);
  await api(session, route + '/check', {});
  await api(session, route + '/accept', { submissionId: 'http-preview-css-only' });
  await page.waitForFunction(url => { const frame = document.querySelector('iframe[src*="/v1/document-previews/"]'); return frame && frame.src !== url; }, oldURL);
  const next = await preview();
  await next.locator('#state').getByText('module|dynamic|json|true', { exact: true }).waitFor();
  assert((await (await fetch(new URL('styles/theme.css', oldURL))).text()).includes('green'));
  assert((await (await fetch(new URL('styles/theme.css', next.url()))).text()).includes('blue'));
  report.checks.CSSOnlyCreatesNewSnapshotAndOldSnapshotStaysFixed = true;
  const fixed = new URL(next.url()).pathname.split('/files/')[0].split('/').pop();
  await stop(first.child);
  const restarted = await start();
  await open(context, restarted.ready, project.id);
  const reopened = await preview();
  await reopened.locator('#state').getByText('module|dynamic|json|true', { exact: true }).waitFor();
  assert.equal(new URL(reopened.url()).pathname.split('/files/')[0].split('/').pop(), fixed);
  report.checks.savedDocumentSurvivesServiceRestart = true;
  const bounds = await reopened.frameElement().then(node => node.boundingBox());
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.getByRole('button', { name: /编辑作品文件|Edit work files/i }).click({ timeout: 6000 });
  const editor = page.locator('.document-html-editor');
  const source = editor.locator('.document-source-pane > textarea');
  await source.waitFor({ timeout: 6000 });
  await page.locator('.document-editor').evaluate(async panel => {
    await Promise.all(panel.getAnimations().map(animation => animation.finished));
  });
  const picker = editor.frameLocator('iframe');
  await picker.locator('h1').waitFor({ state: 'visible', timeout: 12000 });
  // The embedded font can move the heading between pointer down and pointer up.
  await picker.locator('h1').evaluate(async node => { await node.ownerDocument.fonts.ready; });
  await picker.locator('h1').click({ timeout: 6000 });
  const field = editor.locator('fieldset textarea');
  assert.equal(await field.inputValue({ timeout: 4000 }), 'HTTP document preview');
  await field.fill('Edited in the canvas');
  assert(await editor.locator('.document-tabs button').first().isDisabled());
  const save = editor.locator('.primary-button');
  const edited = page.waitForResponse(response => response.url().endsWith('/document/edits'), { timeout: 10000 });
  await save.click();
  const result = await edited;
  assert(result.ok(), await result.text());
  await picker.getByText('Edited in the canvas', { exact: true }).waitFor({ timeout: 6000 });
  await editor.locator('.document-tabs button').first().click();
  assert((await source.inputValue()).includes('Edited in the canvas'));
  report.checks.htmlElementEditor = true;

  if (proxied) report.checks.reverseProxyPathAndOrigin = true;
  assert.equal(errors.length, 0, errors.join('\n'));
  report.browserErrors = errors;
  report.passed = true;
} catch (error) {
  report.error = redact(error.stack ?? error);
  if (page) await page.screenshot({ path: path.join(path.dirname(output), 'failure.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  for (const child of processes) await stop(child).catch(() => {});
  if (proxy) { proxy.closeAllConnections(); await new Promise(resolve => proxy.close(resolve)); }
  await rm(directory, { recursive: true, force: true });
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report));
}
