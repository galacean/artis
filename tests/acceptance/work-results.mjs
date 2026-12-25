import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { canonicalSerialize } from '../../packages/app-protocol/dist/index.mjs';
import { option, appURL as resolveAppURL } from './options.mjs';
import { startAppServer } from '../../packages/app-server/dist/index.js';
import { LocalWorkspaceProvider } from '../../packages/workspace/dist/node/index.js';
import { WorkspaceClient } from '../../packages/workspace/dist/client.js';
import { launchBrowser } from './browser.mjs';

const appURL = resolveAppURL();
const out = path.resolve(option('out') ?? '/tmp/artis-work-results');
const directory = await mkdtemp(path.join(tmpdir(), 'artis-work-results-'));
const report = { passed: false, modelCalled: false, checks: {} };
let server;
let browser;
let page;

async function declare(root, id, text) {
  await writeFile(path.join(root, `output/${id}.txt`), text);
  await writeFile(path.join(root, `works/${id}.tsx`), `export default <Document id="${id}" title="${id}" src="output/${id}.txt"/>;`);
}
async function api(route, body, headers = {}) {
  const response = await fetch(server.url + route, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const result = await response.json();

  assert(response.ok, `${route}: ${response.status} ${JSON.stringify(result)}`);

  return result;
}
async function run(projectId, conversationId, message) {
  const canvas = await api(`/v1/projects/${projectId}/canvas`);

  return api('/v1/runs', {
    protocolVersion: 1, projectId, conversationId, clientRequestId: message, message,
    runtimeId: 'codex', agentId: 'agent', task: { kind: 'agent' }, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash, canvasRevision: 0,
    canvasSnapshot: { protocolVersion: 1, canvasRevision: 0, snapshotId: message, capturedAt: new Date().toISOString(), document: { elements: [] }, selection: { selectedIds: [] }, viewport: { x: 0, y: 0, zoom: 1 }, capabilities: { commands: [], readOnly: false, maxCommands: 0 } },
  });
}

try {
  await mkdir(out, { recursive: true });
  const provider = new LocalWorkspaceProvider(identity => path.join(directory, identity.projectId, identity.workspaceId));

  server = await startAppServer({
    dataDirectory: directory, defaultWorkspaceProvider: 'local',
    accessPolicy: () => (request, response, next) => {
      response.setHeader('Access-Control-Allow-Origin', new URL(appURL).origin);
      response.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Artis-Project-Id, X-Artis-Conversation-Id');
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      if (request.method === 'OPTIONS') { response.sendStatus(204); } else { next(); }
    },
    configure: ({ workspaces }) => ({ workspaceProviders: { local: provider }, runtimes: [{
      descriptor: { id: 'codex', displayName: 'Work results fixture', protocolVersion: 1, capabilities: ['file-workspace'] },
      preparation: { workspace: { provider: 'local', instructionFormat: 'AGENTS.md' } },
      detect: async () => ({ runtimeId: 'codex', available: true }), cancel: async () => {},
      start: async (input, sink, context) => {
        const root = context.projectCwd;
        const client = new WorkspaceClient(workspaces.connection(input.projectId, input.conversationId).connection);

        if (input.message === 'partial') {
          await declare(root, 'budget', 'Saved budget');
          await writeFile(path.join(root, 'works/page.tsx'), 'export default <Document id="page" src="output/missing.html"/>;');
          try { await context.finalizeWorkspace(); } catch { await sink.fail('WORKSPACE_FINALIZE_FAILED', 'A work needs correction.'); }
        } else if (input.message === 'repair') {
          await declare(root, 'page', 'Repaired page');
          await context.finalizeWorkspace(); await sink.end('completed');
        } else if (input.message.startsWith('package-')) {
          const pkg = JSON.parse(await readFile(new URL('../../skills/create-artis-plugin/references/combined.json', import.meta.url), 'utf8'));

          pkg.version = input.message === 'package-first' ? '1.0.0' : '2.0.0';
          await writeFile(path.join(root, 'output/checklist.artis-plugin.json'), canonicalSerialize(pkg));
          await writeFile(path.join(root, 'works/checklist.tsx'), 'export default <Document id="checklist" title="Checklist" src="output/checklist.artis-plugin.json"/>;');
          await context.finalizeWorkspace();
          await sink.end('completed');
        } else if (input.message === 'stop') {
          await declare(root, 'saved-before-stop', 'Saved before stop');
          await context.finalizeWorkspace();
          await writeFile(path.join(root, 'works/unfinished.tsx'), 'export default <Document id="unfinished" src="output/not-created.html"/>;');
          await client.check();
        } else { await sink.end('completed'); }

        return {};
      },
    }] }),
  });
  const { project } = await api('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'Work result acceptance' });
  const { conversation } = await api(`/v1/projects/${project.id}/conversations`, { protocolVersion: 1, titleSource: 'user', title: 'File work results' });
  const initialized = await fetch(server.url + `/v1/projects/${project.id}/canvas`, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ protocolVersion: 1, mutationId: 'initial-canvas', expectedVersion: 0, expectedHash: null, items: [] }),
  });

  assert(initialized.ok);
  const first = await run(project.id, conversation.id, 'partial');

  assert.equal(first.run.status, 'failed');
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 1000 } });

  await context.addInitScript(baseURL => {
    window.artisService = { baseURL, namespace: 'work-results-acceptance', getAccessToken: () => undefined, credentials: 'omit' };
  }, server.url);
  page = await context.newPage();
  const browserErrors = [];
  page.on('pageerror', error => browserErrors.push(error.message));
  report.browserErrors = browserErrors;
  const target = new URL(appURL); target.searchParams.set('project', project.id);

  await page.goto(target.href, { waitUntil: 'domcontentloaded' });
  const cards = page.locator('.work-results-card');
  const firstCard = cards.first();

  await firstCard.getByText('budget', { exact: true }).waitFor();
  assert((await firstCard.innerText()).includes('page'));
  await firstCard.locator('summary').click();
  await firstCard.locator('details[open]').waitFor();
  assert((await firstCard.locator('details').innerText()).includes('missing.html'));
  await firstCard.getByRole('button', { name: '定位画布' }).click();
  await page.waitForFunction(() => window.__ARTIS_WORKSPACE__?.artis.operations.getActiveItemIds().includes('node-budget'));
  report.checks.partialSaveDetailsAndCanvasLocation = true;
  await page.screenshot({ path: path.join(out, 'partial-results.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '对话', exact: true }).click();
  await firstCard.getByRole('button', { name: '定位画布' }).click();
  await page.locator('.canvas-pane.is-mobile-active').waitFor({ state: 'visible' });
  report.checks.mobileLocationOpensCanvas = true;
  await page.setViewportSize({ width: 1440, height: 1000 });

  const repaired = await run(project.id, conversation.id, 'repair');
  assert.equal(repaired.run.status, 'completed');
  await page.reload();
  await cards.nth(1).waitFor();
  assert((await cards.nth(1).innerText()).includes('page'));
  assert(!(await cards.nth(1).innerText()).includes('budget'));
  report.checks.repairReportsOnlyItsOwnWorkAndHistoryReplays = true;

  const publish = async message => {
    const result = await run(project.id, conversation.id, message);
    assert.equal(result.run.status, 'completed');
    await page.reload();
    await page.locator('.plugin-package[data-package-state="available"]').waitFor({timeout:9000});
  };
  await publish('package-first');
  const attachment = page.locator('.plugin-package');
  const install = page.locator('.work-package-button');
  const review = page.locator('.plugin-review');
  await install.first().click({timeout:5000});
  await review.getByText('checklist · 1.0.0').waitFor();
  await review.getByText('取消',{exact:true}).click();
  assert.equal((await api('/v1/plugins')).installed.length,0);
  await publish('package-second');
  await attachment.getByText('checklist · 2.0.0').waitFor();
  await install.first().click();
  await review.getByText('checklist · 1.0.0').waitFor();
  await review.getByText('取消',{exact:true}).click();
  report.checks.chatKeepsPublishedVersion = true;
  await install.last().locator('..').getByText('定位画布',{exact:true}).click();
  const toolbar = page.locator('.canvas-element-toolbar');
  await toolbar.waitFor();
  await page.screenshot({path:path.join(out,'package-ready.png'), animations:'disabled'});
  await attachment.screenshot({path:path.join(out,'package-card.png'), animations:'disabled'});
  const box = await attachment.boundingBox();
  const center = [box.x + box.width/2, box.y + box.height/2];
  await page.mouse.dblclick(...center);
  const [download] = await Promise.all([
    page.waitForEvent('download',{timeout:6000}),
    attachment.getByText('下载',{exact:true}).click({timeout:6000}),
  ]);
  assert.equal(download.suggestedFilename(),'checklist.artis-plugin.json');
  assert.equal(JSON.parse(await readFile(await download.path(),'utf8')).version,'2.0.0');
  await attachment.getByText('安装插件',{exact:true}).click({timeout:6000});
  await review.getByText('checklist · 2.0.0').waitFor();
  await review.getByText('取消',{exact:true}).click();
  await page.keyboard.press('Escape');
  await page.mouse.click(...center);
  report.checks.directCardReviewAndDownload = true;
  await page.locator('.canvas-element-toolbar').getByRole('button',{name:'安装插件',exact:true}).click({timeout:5000});
  await review.getByText('checklist · 2.0.0').waitFor();
  await review.screenshot({path:path.join(out,'package-review.png')});
  await review.getByText('仅安装',{exact:true}).click();
  await attachment.getByText('已安装，尚未启用').waitFor();
  assert.equal((await api('/v1/plugins')).enabled.length,0);
  await install.first().click();
  await review.getByRole('alert').waitFor();
  assert.equal(await review.getByText('安装并启用',{exact:true}).count(),0);
  await page.keyboard.press('Escape');
  await install.last().click();
  await review.getByText('启用插件',{exact:true}).click();
  await attachment.getByText('已安装并启用').waitFor();
  await page.screenshot({path:path.join(out,'package-active.png')});
  assert.equal((await api('/v1/plugins')).enabled[0].version,'2.0.0');
  report.checks.installAndEnableFromCardAndChat = true;
  await page.mouse.dblclick(...center);
  await attachment.getByText('设置',{exact:true}).click({timeout:5000});
  await page.locator('[data-plugin-config="user-checklist"]').waitFor({timeout:5000});
  await page.keyboard.press('Escape');
  report.checks.cardOpensPluginConfig = true;
  const stopped = await run(project.id, conversation.id, 'stop');
  await api(`/v1/runs/${stopped.run.runId}/cancel`, {}, { 'x-artis-conversation-id': conversation.id });
  await page.reload();
  await cards.nth(4).waitFor();
  assert((await cards.nth(4).innerText()).includes('saved-before-stop'));
  assert((await cards.nth(4).innerText()).includes('unfinished'));
  report.checks.stoppedTaskPreservesSavedAndUnresolvedResults = true;
  const empty = await run(project.id, conversation.id, 'ordinary-question');
  assert.equal(empty.run.status, 'completed');
  await page.reload();
  await cards.nth(4).waitFor();
  assert.equal(await cards.count(), 5);
  report.checks.ordinaryQuestionDoesNotAddResults = true;

  // A missing item is not silently recreated by its historical result button.
  await page.waitForFunction(() => window.__ARTIS_WORKSPACE__?.artis);
  await page.evaluate(() => window.__ARTIS_WORKSPACE__.artis.command.execute('item.delete', { itemIds: ['node-budget'] }));
  await firstCard.getByRole('button', { name: '定位画布' }).click();
  await firstCard.getByText('作品已不在当前画布中。', { exact: true }).waitFor();
  report.checks.deletedItemIsReportedWithoutRecreation = true;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '对话', exact: true }).click();
  await firstCard.scrollIntoViewIfNeeded();
  await page.evaluate(async () => {
    const { i18n, loadLocale } = await import('/src/shared/i18n/index.ts');

    await loadLocale('ar');
    await i18n.changeLanguage('ar');
    document.documentElement.dataset.theme = 'dark'; document.documentElement.dir = 'rtl';
  });
  assert(await firstCard.isVisible());
  assert(await firstCard.evaluate(card => card.clientWidth > 0 && card.scrollWidth <= card.clientWidth));
  await page.screenshot({ path: path.join(out, 'narrow-dark-rtl.png') });
  report.checks.narrowDarkRTL = true;
  assert.deepEqual(browserErrors, []);
  report.passed = true;
} catch (error) {
  report.error = error.stack ?? String(error); process.exitCode = 1;
  await page?.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
} finally {
  await browser?.close();
  await server?.close();
  await rm(directory, { recursive: true, force: true });
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report, null, 2));
}
