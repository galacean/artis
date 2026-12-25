import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { option, appURL as resolveAppURL } from './options.mjs';
import { launchBrowser } from './browser.mjs';
import { startAppServer } from '../../packages/app-server/dist/server.js';
import { LocalWorkspaceProvider } from '../../packages/workspace/dist/node/providers.js';
import { resolveWorkspaceDirectory } from '../../packages/app-server/dist/storage/project-directory.js';
import { requireLocalRequest, createLocalRequestGuardOptions } from '../../apps/daemon/dist/http/local-request-guard.js';

const web = resolveAppURL();
const out = option('out') ?? '/tmp/artis-file-upload';
const directory = await mkdtemp(path.join(tmpdir(), 'artis-upload-'));
const require = createRequire(new URL('../../packages/document-renderers/package.json', import.meta.url));
const ExcelJS = require('exceljs');
const workbook = new ExcelJS.Workbook();
workbook.addWorksheet('Budget').addRow(['Budget', 42]);
const sheet = Buffer.from(await workbook.xlsx.writeBuffer());
const pdfObjects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 180] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
];
const content = 'BT /F1 18 Tf 25 100 Td (Upload acceptance) Tj ET';
pdfObjects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
let pdf = '%PDF-1.4\n';
const offsets = [0];
pdfObjects.forEach((body, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
const xref = pdf.length;
pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n ').join('\n')}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
const files = [
  { name: '需求说明.md', mimeType: 'text/markdown', buffer: Buffer.from('# Upload requirements\nUse the original files.') },
  { name: 'budget.xlsx', mimeType: 'application/octet-stream', buffer: sheet },
  { name: 'brief.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) },
  { name: 'download.xyz', mimeType: 'application/octet-stream', buffer: Buffer.from([0, 1, 2, 3]) },
  { name: 'demo.html', mimeType: 'text/html', buffer: Buffer.from('<!doctype html><h1>Uploaded HTML</h1><script>document.body.dataset.ready="yes"</script>') },
];
let server;
let browser;
let page;
let host;
const runs = [];
const report = { passed: false, modelCalled: false, checks: {} };
const until = async fn => {
  const deadline = Date.now() + 25000;
  while (!await fn()) {
    if (Date.now() > deadline) throw new Error('Acceptance condition timed out');
    await new Promise(resolve => setTimeout(resolve, 50));
  }
};
async function start() {
  return await startAppServer({
    port: 0, host: '127.0.0.1', dataDirectory: directory,
    accessPolicy: ({ toolTokens }) => requireLocalRequest(createLocalRequestGuardOptions([new URL(web).origin], toolTokens)),
    configure: context => {
      host = context.workspaces;
      return { workspaceProviders: { local: new LocalWorkspaceProvider(identity => resolveWorkspaceDirectory(identity, directory)) }, runtimes: [
        { descriptor: { id: 'file-fixture', kind: 'remote-agent', displayName: 'File fixture', protocolVersion: 1, capabilities: ['file-workspace'] },
          preparation: { workspace: { provider: 'local', instructionFormat: 'AGENTS.md' } },
          detect: async () => ({ runtimeId: 'file-fixture', available: true }),
          start: async (input, sink, context) => { runs.push({ input, context }); await sink.emit({ type: 'text_delta', delta: 'File references received.' }); await sink.end('completed'); return {}; }, cancel: async () => {},
        },
        { descriptor: { id: 'text-fixture', kind: 'api', displayName: 'Text fixture', protocolVersion: 1, capabilities: [] },
          detect: async () => ({ runtimeId: 'text-fixture', available: true }),
          start: async (input, sink) => { runs.push({ input }); await sink.end('completed'); return {}; }, cancel: async () => {},
        },
      ] };
    },
  });
}
const api = async (route, body, method = body === undefined ? 'GET' : 'POST') => {
  const response = await fetch(server.url + route, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const result = await response.json(); assert(response.ok, JSON.stringify(result)); return result;
};
try {
  await mkdir(out, { recursive: true });
  server = await start();
  const { project } = await api('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'Uploaded materials' });
  browser = await launchBrowser();
  page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1500, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let currentURL = server.url;
  await page.addInitScript(baseURL => { window.artisService = { baseURL, credentials: 'omit' }; }, currentURL);
  const url = new URL(web); url.searchParams.set('project', project.id);
  const uploads = [];
  page.on('response', async response => {
    if (response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/files') && response.ok()) uploads.push((await response.json()).asset);
  });
  let injectedFailure = true;
  await page.route('**/files?name=download.xyz', async route => {
    if (injectedFailure) { injectedFailure = false; await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'TEST_UPLOAD_FAILED', message: 'Temporary upload failure' }) }); }
    else await route.continue();
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.locator('.app-shell canvas').first().waitFor();
  await page.getByRole('button', { name: '添加元素', exact: true }).click();
  await page.getByRole('menuitem', { name: '上传文件', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '上传文件', exact: true });
  await dialog.locator('input[type=file]').setInputFiles(files);
  await dialog.getByRole('button', { name: '添加到画布', exact: true }).click();
  await dialog.getByRole('button', { name: '重试未完成项', exact: true }).waitFor({ state: 'visible' });
  await until(() => dialog.getByRole('button', { name: '重试未完成项', exact: true }).isEnabled());
  assert.equal(await dialog.getByText('已添加', { exact: true }).count(), 4);
  await dialog.getByRole('button', { name: '重试未完成项', exact: true }).click();
  await until(async () => await dialog.getByText('已添加', { exact: true }).count() === files.length);
  assert.equal(uploads.length, files.length);
  await dialog.screenshot({ path: path.join(out, 'upload-results.png') });
  await dialog.locator('.modal-close-button').click();
  report.checks.mixedBatchAndPartialRetryWithoutDuplicateUploads = true;
  let canvas = await api(`/v1/projects/${project.id}/canvas`);
  assert.equal(canvas.items.length, files.length);
  assert(canvas.items.every(item => item.property.cardType === 'artis.document' && !item.extension.artisWorkspace));
  await page.locator('.markdown-reader h1').filter({ hasText: 'Upload requirements' }).waitFor();
  await page.locator('.sheet-scroll td').filter({ hasText: 'Budget' }).waitFor();
  await page.locator('.pdf-page canvas').waitFor();
  const unknown = canvas.items.find(item => item.name === 'download.xyz');
  const unknownCard = page.locator(`.artis-card-html-overlay[data-item-id="${unknown.id}"]`);
  await unknownCard.locator('.document-attachment-download').waitFor();
  assert.equal(await unknownCard.locator('.document-attachment-download').getAttribute('download'), 'download.xyz');
  const downloading = page.waitForEvent('download');
  await page.locator('.canvas-element-toolbar').getByRole('button', { name: '下载', exact: true }).click();
  const download = await downloading;
  assert.equal(download.suggestedFilename(), 'download.xyz');
  assert.deepEqual(await readFile(await download.path()), Buffer.from([0, 1, 2, 3]));
  const html = page.frames().find(frame => frame.url().includes('/document-previews/'));
  assert(html); await html.getByRole('heading', { name: 'Uploaded HTML' }).waitFor();
  report.checks.renderersAndOriginalFilenameFallback = true;
  const { conversations } = await api(`/v1/projects/${project.id}/conversations`);
  assert.equal(host.find(project.id, conversations[0].id), undefined, 'Uploading must not start a workspace.');
  const workspace = await host.open(project.id, conversations[0].id, 'local');
  for (const asset of uploads) {
    await assert.rejects(readFile(path.join(workspace.rootPath, host.inputPath(project.id, asset.path))), { code: 'ENOENT' });
  }
  assert.deepEqual(await (await import('node:fs/promises')).readdir(path.join(workspace.rootPath, 'works')), []);
  report.checks.referencesMappedWithoutJSX = true;
  const markdown = canvas.items.find(item => item.name === '需求说明.md');
  await page.evaluate(itemId => {
    window.__ARTIS_WORKSPACE__.artis.command.execute('selection.set', { newSelectedIds: [itemId] });
    window.__ARTIS_WORKSPACE__.artis.command.execute('viewport.fitToItems', { itemIds: [itemId] });
  }, markdown.id);
  await page.getByRole('button', { name: '添加到对话', exact: true }).click();
  await page.getByRole('textbox', { name: '给 Artis 的消息', exact: true }).fill('Read this referenced file');
  await until(() => page.locator('.send-button').isEnabled());
  await page.locator('.send-button').click();
  await page.getByText('File references received.', { exact: true }).waitFor();
  assert(runs.at(-1).input.message.includes('需求说明.md'));
  const selected = runs.at(-1).input.attachments.find(file => file.path.startsWith('references/'));
  assert(selected);
  assert.deepEqual(await readFile(path.join(workspace.rootPath, selected.path)), files.find(file => file.name === markdown.name).buffer);
  assert.deepEqual(await (await import('node:fs/promises')).readdir(path.join(workspace.rootPath, 'references')), [path.basename(selected.path)]);
  const link = page.locator('.user-attachment').filter({ hasText: '需求说明.md' });
  assert.equal(await link.getAttribute('download'), '需求说明.md');
  report.checks.canvasReferenceDeliveredAsReadableAttachment = true;
  const count = runs.length;
  await page.locator('.composer input[type=file]').setInputFiles({ name: 'chat-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Chat material') });
  await page.getByRole('textbox', { name: '给 Artis 的消息', exact: true }).fill('Read this chat file');
  await until(() => page.locator('.send-button').isEnabled());
  await page.locator('.send-button').click();
  await until(() => runs.length === count + 1);
  assert(runs.at(-1).input.message.includes('chat-notes.txt'));
  assert.equal((await api(`/v1/projects/${project.id}/canvas`)).items.length, files.length);
  report.checks.chatUploadsFilesWithoutAddingCanvasCards = true;
  const fixtureRun = async (runtimeId, attachment) => {
    canvas = await api(`/v1/projects/${project.id}/canvas`);
    const request = { protocolVersion: 1, projectId: project.id, conversationId: conversations[0].id, clientRequestId: crypto.randomUUID(),
      runtimeId, agentId: 'agent', task: { kind: 'agent' }, message: 'Read attachment', attachments: [attachment],
      canvasRevision: 0, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash,
      canvasSnapshot: { protocolVersion: 1, canvasRevision: 0, snapshotId: 'file-read', capturedAt: new Date().toISOString(), document: { elements: [] },
        selection: { selectedIds: [] }, viewport: { x: 0, y: 0, zoom: 1 }, capabilities: { commands: [], readOnly: false, maxCommands: 0 } } };
    return await fetch(server.url + '/v1/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) });
  };
  const fileRun = await fixtureRun('file-fixture', uploads.find(asset => asset.fileName === 'brief.pdf'));
  assert(fileRun.ok, await fileRun.clone().text());
  assert(runs.at(-1).input.attachments[0].path.startsWith('references/'));
  const textRun = await fixtureRun('text-fixture', uploads.find(asset => asset.fileName === '需求说明.md'));
  assert(textRun.ok, await textRun.text());
  assert(runs.at(-1).input.message.includes('Upload requirements'));
  const unsupported = await fixtureRun('text-fixture', uploads.find(asset => asset.fileName === 'brief.pdf'));
  assert.equal(unsupported.status, 422);
  assert.equal((await unsupported.json()).code, 'ATTACHMENT_READER_UNAVAILABLE');
  report.checks.fileRuntimeReceivesPathAndAPIRuntimeGetsTextOrExplicitError = true;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.workspace-document-host').first().waitFor();
  assert.equal((await api(`/v1/projects/${project.id}/canvas`)).items.length, files.length);
  await page.screenshot({ path: path.join(out, 'desktop.png') });
  await page.getByRole('button', { name: '添加元素', exact: true }).click();
  await page.getByRole('menuitem', { name: '上传文件', exact: true }).click();
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles({ name: 'long-file-name-'.repeat(8) + '.txt', mimeType: 'text/plain', buffer: Buffer.from('Preview layout') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.dir = 'rtl'; });
  await page.screenshot({ path: path.join(out, 'narrow-dark-rtl.png') });
  await page.getByRole('dialog').locator('.modal-close-button').click();
  report.checks.reloadAndNarrowDarkRTL = true;
  const saved = await host.checkpoint(project.id, 'Uploaded files');
  canvas = await api(`/v1/projects/${project.id}/canvas`);
  await api(`/v1/projects/${project.id}/canvas`, { protocolVersion: 1, mutationId: 'remove-test-cards', expectedVersion: canvas.version, expectedHash: canvas.contentHash, items: [] }, 'PUT');
  await host.restore(project.id, saved.id);
  assert.equal((await api(`/v1/projects/${project.id}/canvas`)).items.length, files.length);
  await server.close(); server = await start();
  assert.equal((await api(`/v1/projects/${project.id}/canvas`)).items.length, files.length);
  for (const asset of uploads) {
    const hash = asset.path.match(/[a-f0-9]{64}/)[0];
    const response = await fetch(server.url + `/v1/projects/${project.id}/resources/${hash}`);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), asset.fileName === 'chat-notes.txt' ? Buffer.from('Chat material') : files.find(file => file.name === asset.fileName).buffer);
  }
  assert((await host.checkpoints(project.id)).some(checkpoint => checkpoint.id === saved.id));
  report.checks.savedFilesAndSnapshotsSurviveServiceRestart = true;
  report.browserErrors = errors;
  assert.equal(errors.length, 0, JSON.stringify(errors));
  report.passed = true;
} catch (error) { report.error = error.stack ?? String(error); process.exitCode = 1; await page?.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {}); }
finally {
  await browser?.close(); await server?.close(); await rm(directory, { recursive: true, force: true });
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2)); console.info(JSON.stringify(report));
}
