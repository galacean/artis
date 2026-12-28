// Use the real Web build, plugin registry, local workspace, HTTP MCP and canvas with a controlled runtime.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { launchBrowser } from './browser.mjs';
import JSZip from '../../packages/plugins/node_modules/jszip/lib/index.js';
import { createOfficialServerPlugins } from '../../packages/plugins/dist/server.js';
import { startAppServer, createHostToolRegistry } from '../../packages/app-server/dist/index.js';
import { resolveWorkspaceDirectory } from '../../packages/app-server/dist/workspace.js';
import { LocalWorkspaceProvider } from '../../packages/workspace/dist/node/index.js';
import { requireLocalRequest, createLocalRequestGuardOptions } from '../../apps/daemon/dist/http/local-request-guard.js';
import { option, appURL } from './options.mjs';

const web = appURL();
const directory = await mkdtemp(path.join(tmpdir(), 'artis-slides-'));
const output = option('output') ?? '/tmp/artis-slides-accept';
const source = option('source');
const pages = source
  ? await Promise.all((await readdir(source)).filter(name => name.endsWith('.svg')).sort(new Intl.Collator('en', { numeric: true }).compare)
    .map(name => readFile(path.join(source, name), 'utf8')))
  : ['First', 'Second', 'Third'].map((text, index) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#12243a"/><text x="80" y="360" font-size="80" fill="#cbff33">${index + 1}. ${text}</text></svg>`);
assert.equal(pages.length, 3);
const report = { passed: false, errors: [], checks: {} };
let browser, page, server, task;
try {
  await mkdir(output, { recursive: true });
  server = await startAppServer({
    dataDirectory: directory, welcomeProjects: false, plugins: createOfficialServerPlugins(), configureHostTools: createHostToolRegistry,
    accessPolicy: ({ toolTokens }) => requireLocalRequest(createLocalRequestGuardOptions([new URL(web).origin], toolTokens)),
    configure: () => ({
      workspaceProviders: { local: new LocalWorkspaceProvider(id => resolveWorkspaceDirectory(id, directory)) },
      runtimes: [{
        descriptor: { id: 'slides-fixture', kind: 'remote-agent', displayName: 'Slides fixture', protocolVersion: 1, capabilities: ['streaming'] },
        detect: async () => ({ runtimeId: 'slides-fixture', available: true }),
        start: async (input, sink, context) => { task = { input, sink, context }; return {}; },
        cancel: async () => {},
      }],
    }),
  });
  browser = await launchBrowser();
  page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => report.errors.push(error.message));
  await page.addInitScript(baseURL => { window.artisService = { baseURL, credentials: 'omit' }; }, server.url);
  await page.goto(web, { waitUntil: 'domcontentloaded' });
  await page.getByRole('textbox').first().fill('做三页中文幻灯片');
  await page.locator('.send-button').first().click();
  const deadline = Date.now() + 15000;
  while (!task && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
  assert(task);
  assert(task.context.builtInSkills.skills.some(skill => skill.id === 'slides'));
  const call = async (name, args) => {
    const response = await fetch(server.url + '/v1/mcp', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + task.context.toolEnvironment.ARTIS_TOOL_TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    const body = await response.json();
    assert.equal(body.result?.isError, false, JSON.stringify(body));
    return JSON.parse(body.result.content[0].text);
  };
  const result = await call('slides_publish', { id: 'tour', title: option('title') ?? 'Slides', pages });
  assert.equal(result.pageCount, 3);
  assert.equal(result.itemIds.length, 1);
  report.checks.published = true;
  await task.sink.end('completed');
  const deck = page.locator('[data-slide-deck]').first();
  const waitPage = index => deck.locator('img').evaluate((node, n) => new Promise((resolve, reject) => {
    const start = performance.now();
    const check = () => {
      if (node.complete && node.naturalWidth && node.alt.endsWith(' ' + n)) resolve(true);
      else if (performance.now() - start > 4000) reject(Error('Missing image ' + n));
      else requestAnimationFrame(check);
    };
    check();
  }), index);
  await waitPage(1);
  const bounds = await deck.boundingBox();
  assert(bounds?.width);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.click(x, y);
  await page.locator('.canvas-element-toolbar').getByRole('button', { name: /^(Export|导出)$/i }).click({ timeout: 5500 });
  const [zipDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    page.locator('.canvas-action-option').filter({ hasText: 'ZIP' }).click({ timeout: 5000 }),
  ]);
  assert.match(zipDownload.suggestedFilename(), /\.zip$/i);
  await page.keyboard.press('Escape');
  await page.mouse.click(x, y, { button: 'right' });
  await page.locator('.canvas-context-menu').getByText(/^(Export|导出)$/i).hover({ timeout: 5000 });
  const [pptxDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.getByRole('menuitem', { name: 'PPTX' }).first().click({ timeout: 5000 }),
  ]);
  await page.keyboard.press('Escape');
  report.checks.canvasExportActions = true;

  await page.mouse.dblclick(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await deck.getByText('→').click();
  await waitPage(2);
  await deck.press('End');
  await waitPage(3);
  await deck.press('Home');
  await waitPage(1);
  report.checks.navigation = true;
  await deck.getByText('→').click();
  await waitPage(2);
  await deck.getByRole('button', { name: /annotate|标注/i }).click({ timeout: 5000 });
  const editor = page.locator('.annotation-editor');
  await editor.locator('textarea').fill('Shorten this slide title');
  assert.match(await editor.innerText(), /page 2/);
  await page.screenshot({ path: path.join(output, 'annotation.png') });
  await editor.locator('textarea').press('Enter');
  await page.locator('.annotation-row').first().waitFor();
  const saved = await page.evaluate(() => Object.keys(sessionStorage)
    .filter(key => key.startsWith('artis.annotations.')).flatMap(key => JSON.parse(sessionStorage[key])));
  assert.equal(saved[0].subject.metadata.page, 2);
  assert.match(saved[0].subject.metadata.source, /\.svg$/);
  assert.notEqual(saved[0].elementIds[0], saved[0].subject.id);
  await page.locator('.annotation-row .icon-button').last().click();
  await page.keyboard.press('Escape');
  report.checks.requestAnnotation = true;
  await page.screenshot({ animations: 'disabled', path: path.join(output, 'canvas.png') });
  for (const format of ['PPTX', 'ZIP']) {
    const download = format === 'PPTX' ? pptxDownload : zipDownload;
    const file = path.join(output, 'slides.' + format.toLowerCase());
    await download.saveAs(file);
    const zip = await JSZip.loadAsync(await readFile(file));
    if (format === 'PPTX') {
      assert.equal(zip.file(/^ppt\/slides\/slide\d+\.xml$/).length, 3);
      assert.equal(zip.file(/^ppt\/media\/.*\.png$/).length, 3);
      for (const [index, image] of zip.file(/^ppt\/media\/.*\.png$/).entries()) {
        const data = await image.async('nodebuffer');
        assert.equal(data.readUInt32BE(16), 1920);
        await writeFile(path.join(output, 'page-' + (index + 1) + '.png'), data);
      }
    } else {
      assert.equal(zip.file(/\.svg$/).length, 3);
      assert.equal(zip.file(/deck\.json$/).length, 1);
    }
    report.checks[format] = true;
  }
  const toggle = async enabled => {
    const response = await fetch(server.url + '/v1/plugins/slides', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled }) });
    assert(response.ok);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  };
  await toggle(false);
  await deck.waitFor({ state: 'hidden' });
  await page.locator('a.document-attachment-download').first().waitFor();
  await toggle(true);
  await waitPage(1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitPage(1);
  report.checks.restore = true;
  assert.deepEqual(report.errors, []);
  report.passed = true;
} catch (error) {
  report.error = String(error.stack || error);
  if (page) await page.screenshot({ path: path.join(output, 'failed.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
  await rm(directory, { recursive: true, force: true });
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
