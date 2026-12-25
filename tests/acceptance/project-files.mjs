import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile, stat, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { option } from './options.mjs';
import { launchBrowser } from './browser.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const output = option('report') ?? '/tmp/artis-project-files/report.json';
const directory = await mkdtemp(path.join(tmpdir(), 'artis-project-files-'));
const report = { passed: false, modelCalled: false, checks: {} };
const children = new Set();
let browser;
let page;
const dist = path.join(root, 'apps/web/dist');
// A standalone Web build uses relative URLs. Pages builds use the configured App subpath.
const entry = (await readFile(path.join(dist, 'index.html'), 'utf8')).match(/<script\b[^>]*type="module"[^>]*\bsrc="([^"]+)"/)?.[1];
assert(entry, 'Missing Web entry module');
const basePath = new URL('../', new URL(entry, 'http://localhost/')).pathname;
const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (!pathname.startsWith(basePath)) { response.writeHead(404).end(); return; }
    let file = path.resolve(dist, pathname.slice(basePath.length));
    if (file !== dist && !file.startsWith(dist + path.sep)) { response.writeHead(404).end(); return; }
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    response.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' })[path.extname(file)] ?? 'application/octet-stream');
    response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const web = `http://localhost:${server.address().port}${basePath}`;
async function start() {
  const child = spawn(process.execPath, ['apps/connect/bin/artis-connect.mjs', '--app-url', web, '--data-dir', directory, '--no-open', '--json'], { cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CLI readiness timed out.')), 20000);
    let buffer = '';
    child.once('error', reject);
    child.once('exit', code => { if (code) { clearTimeout(timer); reject(new Error(`CLI exited ${code}.`)); } });
    child.stdout.on('data', data => {
      buffer += data;
      for (const line of buffer.split('\n')) {
        try { const value = JSON.parse(line); if (value.event === 'ready') { clearTimeout(timer); resolve(value); } } catch {}
      }
    });
  });
}
const heading = async name => { await page.frameLocator('iframe').getByRole('heading', { name, exact: true }).waitFor(); };
async function snapshots() {
  await page.locator('.brand-menu-trigger').click();
  await page.getByRole('menuitem', { name: /项目存档|Project snapshots/ }).click();
  await page.locator('.project-checkpoints').waitFor();
}
try {
  await mkdir(path.dirname(output), { recursive: true });
  const ready = await start();
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1500, height: 1000 } });
  page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(ready.launchURL, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /新建项目|New project/ }).first().waitFor();
  const created = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/v1/projects'));
  await page.getByRole('button', { name: /新建项目|New project/ }).first().click();
  const { project } = await (await created).json();
  await page.locator('.app-shell canvas').first().waitFor();
  assert.equal(await page.getByRole('button', { name: 'JSX', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: '打开代码工作区', exact: true }).count(), 0);
  report.checks.declarationEditorRemoved = true;
  const session = await page.evaluate(async () => ({ baseURL: window.artisService.baseURL, token: await window.artisService.getAccessToken() }));
  const api = async (route, body) => {
    const response = await fetch(session.baseURL + route, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${session.token}`, origin: new URL(web).origin, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const result = await response.json();
    assert(response.ok, JSON.stringify(result));
    return result;
  };
  const { conversations } = await api(`/v1/projects/${project.id}/conversations`);
  const route = `/v1/projects/${project.id}/code-workspaces/${conversations[0].id}`;
  const before = await api(route);
  assert(!before.workspace);
  await snapshots();
  await page.locator('#checkpoint-name').fill('手动画布初稿');
  await page.locator('.project-checkpoint-form button').click();
  const initial = page.getByRole('group', { name: '手动画布初稿' });
  await initial.getByText('当前版本').waitFor();
  assert.equal(await initial.getByRole('button', { name: '恢复' }).count(), 0);
  await initial.getByRole('button', { name: '重命名' }).click();
  await page.locator('#checkpoint-new-name').fill('  画布初稿  ');
  await page.getByRole('dialog', { name: '重命名' }).getByRole('button', { name: '保存' }).click();
  await page.getByRole('group', { name: '画布初稿', exact: true }).getByText('当前版本').waitFor();
  report.checks.currentAndRename = true;
  await page.locator('.project-checkpoints .modal-close-button').click();
  assert(!(await api(route)).workspace, 'Snapshot UI must not create an Agent workspace.');
  report.checks.snapshotNeedsNoWorkspace = true;
  await api(route, {});
  await api(route + '/runtime/__artis/files', [
    { path: 'output/page.html', expectedHash: null, content: '<!doctype html><h1>Saved work</h1>' },
    { path: 'works/page.tsx', expectedHash: null, content: 'export default <Document id="page" src="output/page.html"/>;' },
  ]);
  await api(route + '/check', {});
  await api(route + '/accept', { submissionId: 'project-files-ui' });
  await heading('Saved work');
  // The card's outer shell handles selection while the inner page stays a document.
  const bounds = await page.locator('.artis-card-html-overlay').first().boundingBox();
  assert(bounds);
  await page.mouse.click(bounds.x + 40, bounds.y + 50);
  await page.getByRole('button', { name: '作品信息', exact: true }).click();
  await page.locator('.work-sync-status').getByRole('status').filter({ hasText: '已同步到项目与画布' }).waitFor();
  await page.screenshot({ path: path.join(path.dirname(output), 'work-status.png') });
  await page.locator('.canvas-info-panel .modal-close-button').click();
  report.checks.selectedWorkStatusAvailable = true;
  const edit = page.getByRole('button', { name: '编辑作品文件', exact: true }).first();
  await edit.waitFor();
  await edit.click();
  await page.getByRole('textbox', { name: '文件源码', exact: true }).waitFor();
  const text = await page.getByRole('textbox', { name: '文件源码', exact: true }).inputValue();
  assert(text.includes('Saved work'));
  await page.locator('.document-editor .modal-close-button').click();
  report.checks.fileEditorRemainsAvailable = true;
  await snapshots();
  await page.locator('#checkpoint-name').fill('文件初稿');
  await page.locator('.project-checkpoint-form button').click();
  await page.locator('.project-checkpoint-row').filter({ hasText: '文件初稿' }).waitFor();
  await page.screenshot({ path: path.join(path.dirname(output), 'snapshots.png') });
  await page.locator('.project-checkpoints .modal-close-button').click();
  await edit.click();
  await page.getByRole('textbox', { name: '文件源码', exact: true }).fill('<!doctype html><h1>Edited work</h1>');
  await page.getByRole('button', { name: '保存文档修改', exact: true }).click();
  await page.getByRole('status').filter({ hasText: '已保存为修订' }).waitFor();
  await page.locator('.document-editor .modal-close-button').click();
  await heading('Edited work');
  report.checks.fileEditSavedToCanvas = true;
  await snapshots();
  const row = page.locator('.project-checkpoint-row').filter({ hasText: '文件初稿' });
  await row.getByRole('button', { name: '恢复', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '取消', exact: true }).click();
  await row.getByRole('button', { name: '恢复', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '恢复', exact: true }).click();
  await page.getByRole('status').filter({ hasText: '项目已恢复' }).waitFor();
  await row.getByText('当前版本').waitFor();
  const checkpointRoute = `/v1/projects/${project.id}/code-checkpoints`;
  const list = await api(checkpointRoute);
  assert.equal(list.length, 3);
  assert.equal(list.filter(entry => entry.name === '恢复前自动存档').length, 1);
  const current = list.find(entry => entry.isCurrent);
  assert.equal(current.name, '文件初稿');
  assert.deepEqual(await api(`${checkpointRoute}/${current.id}/restore`, {}), { status: 'unchanged' });
  assert.deepEqual(await api(checkpointRoute), list);
  report.checks.repeatedRestoreSkipped = true;
  const remove = page.getByRole('group', { name: '画布初稿', exact: true }).getByRole('button', { name: '删除' });
  await remove.click();
  await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
  assert.deepEqual(await api(checkpointRoute), list);
  await remove.click();
  await page.getByRole('alertdialog').getByRole('button', { name: '删除' }).click();
  await page.getByRole('status').filter({ hasText: '存档已删除' }).waitFor();
  assert.deepEqual(await api(checkpointRoute), list.filter(entry => entry.name !== '画布初稿'));
  report.checks.deleteConfirmed = true;
  await page.locator('.project-checkpoints .modal-close-button').click();
  await heading('Saved work');
  report.checks.restoreConfirmedAndVisible = true;
  await page.screenshot({ path: path.join(path.dirname(output), 'workspace.png') });
  const next = await start();
  const rtl = await browser.newContext({ locale: 'ar', viewport: { width: 390, height: 844 } });
  await rtl.addInitScript(() => localStorage.setItem('artis.preferences.v1', JSON.stringify({ version: 1, theme: 'dark' })));
  const mobile = await rtl.newPage();
  const url = new URL(next.launchURL); url.searchParams.set('project', project.id);
  await mobile.goto(url.href, { waitUntil: 'domcontentloaded' });
  await mobile.locator('.brand-menu-trigger').waitFor();
  await mobile.locator('.brand-menu-trigger').click();
  await mobile.getByRole('menuitem').filter({ hasText: 'لقطات المشروع' }).click();
  await mobile.locator('.project-checkpoint-row').first().waitFor();
  await mobile.getByRole('group', { name: '文件初稿' }).locator('.project-checkpoint-current').waitFor();
  assert.equal((await api(checkpointRoute)).find(entry => entry.isCurrent)?.id, current.id);
  report.checks.currentAfterReopen = true;
  assert(await mobile.locator('.project-checkpoints').evaluate(element => element.scrollWidth <= element.clientWidth));
  await mobile.screenshot({ path: path.join(path.dirname(output), 'snapshots-rtl-dark.png') });
  await mobile.locator('.project-checkpoints .modal-close-button').click();
  const mobileBounds = await mobile.locator('.artis-card-html-overlay').first().boundingBox();
  assert(mobileBounds);
  await mobile.mouse.click(Math.max(20, mobileBounds.x + 40), Math.max(100, mobileBounds.y + 50));
  await mobile.getByRole('button', { name: 'تحرير الملفات', exact: true }).click();
  await mobile.locator('.document-editor textarea').waitFor();
  assert(await mobile.locator('.document-editor').evaluate(element => element.scrollWidth <= element.clientWidth));
  await mobile.screenshot({ path: path.join(path.dirname(output), 'editor-rtl-dark.png') });
  await rtl.close();
  report.checks.narrowDarkAndRTL = true;
  assert.equal(errors.length, 0, JSON.stringify(errors));
  report.browserErrors = errors;
  report.passed = true;
} catch (error) {
  report.error = error.stack;
  if (page) await page.screenshot({ path: path.join(path.dirname(output), 'failure.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    await new Promise(resolve => { const timer = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 10000); child.once('exit', () => { clearTimeout(timer); resolve(); }); child.kill('SIGINT'); });
  }
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  await rm(directory, { recursive: true, force: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report));
}
