import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { option, appURL as resolveAppURL, connectCLI, expectedConnectExecutable } from './options.mjs';
import { launchBrowser } from './browser.mjs';

const web = resolveAppURL();
const cli = option('cli') ?? connectCLI;
const staticBuild = process.argv.includes('--static');
const output = option('report') ?? '/tmp/artis-connect-acceptance/report.json';
const directory = await mkdtemp(path.join(tmpdir(), 'artis-connect-accept-'));
const report = { startedAt: new Date().toISOString(), passed: false, modelCalled: false, appURL: web, checks: {} };
const processes = new Set();
let browser;
let page;
const redact = value => String(value).replace(/\/_artis\/connect\/[A-Za-z0-9_-]+/g, '/_artis/connect/[resource-access]').replace(/ticket=[A-Za-z0-9_-]+/g, 'ticket=[invitation]');

async function start() {
  const child = spawn(cli, ['--app-url', web, '--data-dir', directory, '--no-open', '--json'], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  processes.add(child);
  let stderr = '';
  child.stderr.on('data', data => { stderr += data; });
  const ready = await new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error('CLI startup timed out: ' + redact(stderr))), 30000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`CLI exited ${code}: ${redact(stderr)}`)); });
    child.stdout.on('data', data => {
      buffer += data;
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index); buffer = buffer.slice(index + 1);
        try { const value = JSON.parse(line); if (value.event === 'ready') { clearTimeout(timer); resolve(value); } } catch {}
      }
    });
  });
  return { child, ready };
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) { processes.delete(child); return; }
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('CLI did not stop cleanly.')); }, 15000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    child.kill('SIGINT');
  });
  processes.delete(child);
}

async function connection() {
  return page.evaluate(async () => ({ baseURL: window.artisService.baseURL, token: await window.artisService.getAccessToken(), namespace: window.artisService.namespace }));
}

async function workspaceReady() {
  if (staticBuild) await page.locator('.app-shell canvas').first().waitFor();
  else await page.waitForFunction(() => window.__ARTIS_WORKSPACE__?.bridge);
}

async function api(session, route, body, method = body === undefined ? 'GET' : 'POST', extra = {}) {
  const response = await fetch(session.baseURL + route, {
    method, headers: { authorization: `Bearer ${session.token}`, origin: new URL(web).origin, 'content-type': 'application/json', ...extra },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  assert(response.ok, `${route}: ${response.status} ${JSON.stringify(result)}`);
  return result;
}

async function selectRuntime(page, session, runtimes, runtimeId) {
  assert(runtimes.some(runtime => runtime.runtimeId === runtimeId && runtime.available), `${runtimeId} is unavailable.`);
  await page.evaluate(({ namespace, runtimeId }) => {
    const key = `artis.preferences.v1:${namespace}`;
    const current = JSON.parse(localStorage.getItem(key) ?? '{"version":1}');
    localStorage.setItem(key, JSON.stringify({ ...current, runtimeId, runtimeModelByRuntime: { ...current.runtimeModelByRuntime, [runtimeId]: { reasoning: 'low' } } }));
  }, { namespace: session.namespace, runtimeId });
}

async function waitForRun(session, created, runtimeId) {
  const { run } = await created.json();
  assert(created.ok(), 'Agent run could not start.');
  report.modelCalled = true;
  assert.equal(run.runtimeId, runtimeId);
  report.agent = { runtimeId, runId: run.runId, conversationId: run.conversationId };
  console.log(JSON.stringify({ phase: 'agent-started', runId: run.runId, runtimeId }));
  const headers = { 'x-artis-conversation-id': run.conversationId };
  const deadline = Date.now() + Number(option('agent-timeout-ms') ?? 900000);
  while (Date.now() < deadline) {
    const state = (await api(session, `/v1/runs/${run.runId}`, undefined, 'GET', headers)).run;
    report.agent.status = state.status;
    if (['completed', 'failed', 'canceled', 'suspended'].includes(state.status)) break;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  const events = (await api(session, `/v1/runs/${run.runId}/history?all=true`, undefined, 'GET', headers)).events;
  report.agent.errors = events.filter(event => event.type === 'error').map(event => event.payload);
  assert.equal(report.agent.status, 'completed', JSON.stringify(report.agent.errors));

  return run;
}

try {
  await mkdir(path.dirname(output), { recursive: true });
  const first = await start();
  report.serviceURL = first.ready.serviceURL;
  assert.equal((await fetch(first.ready.serviceURL + '/v1/projects')).status, 401);
  report.checks.pairingRequired = true;
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, locale: 'zh-CN' });
  page = await context.newPage();
  const errors = [];
  let paired = false;
  let premature = false;
  page.on('pageerror', error => errors.push(redact(error.message)));
  page.on('response', response => { if (new URL(response.url()).pathname.endsWith('/v1/connect/pair') && response.ok()) paired = true; });
  page.on('request', request => { if (new URL(request.url()).pathname.endsWith('/v1/projects') && !paired) premature = true; });
  await page.goto(first.ready.launchURL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.artisService?.baseURL.includes('/_artis/connect/'));
  await page.getByRole('button', { name: /新建项目|创建项目|New project|Create project/i }).first().waitFor({ timeout: 30000 });
  assert.equal(await page.evaluate(() => location.hash), '');
  assert.equal(premature, false, 'App called project APIs before pairing.');
  report.checks.pairedBeforeAppLoaded = true;
  report.checks.invitationRemovedFromAddress = true;
  // Check the first visit, before a project can load any workspace-only styles.
  const homeLayout = await page.locator('.home-composer .composer-shell').evaluate(shell => {
    const input = shell.querySelector('textarea');
    const attach = shell.querySelector('.composer-attach').getBoundingClientRect();
    const send = shell.querySelector('.send-button').getBoundingClientRect();
    return {
      inputWidth: input.getBoundingClientRect().width, innerWidth: shell.clientWidth,
      resize: getComputedStyle(input).resize,
      toolbarOffset: Math.abs(attach.top + attach.height / 2 - send.top - send.height / 2),
      buttonDistance: Math.abs(send.left - attach.left),
    };
  });
  assert(homeLayout.inputWidth > 0 && Math.abs(homeLayout.inputWidth - homeLayout.innerWidth) <= 1, JSON.stringify(homeLayout));
  assert.equal(homeLayout.resize, 'none');
  assert(homeLayout.toolbarOffset < 2 && homeLayout.buttonDistance > homeLayout.innerWidth / 2, JSON.stringify(homeLayout));
  report.checks.firstVisitComposerLayout = true;
  const agentIcon = page.locator('.home-composer .avatar-agent-trigger img').first();
  if (await agentIcon.count()) {
    await agentIcon.evaluate(image => image.decode());
    const runtimes = (await api(await connection(), '/v1/runtimes')).runtimes;
    const iconSource = await agentIcon.getAttribute('src');

    assert(runtimes.some(runtime => runtime.icon === iconSource));
    report.checks.homeAgentIconLoaded = true;
  }
  const created = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/v1/projects'));
  await page.getByRole('button', { name: /新建项目|创建项目|New project|Create project/i }).first().click();
  const project = (await (await created).json()).project;
  report.projectId = project.id;
  await workspaceReady();
  const session = await connection();
  const { conversation } = await api(session, `/v1/projects/${project.id}/conversations`, { protocolVersion: 1, titleSource: 'user', title: 'CLI acceptance' });
  const workspaceRoute = `/v1/projects/${project.id}/code-workspaces/${conversation.id}`;
  await api(session, workspaceRoute, {});
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 240; canvas.height = 150;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#137f60'; ctx.fillRect(0, 0, 240, 150);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('Artis Connect', 24, 82);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await api(session, workspaceRoute + '/runtime/__artis/files', [
    { path: 'output/connect.png', expectedHash: null, encoding: 'base64', content: png },
    { path: 'output/page.html', expectedHash: null, content: '<!doctype html><html><body><h1>Connect preview is available</h1><p>Saved on this computer.</p></body></html>' },
    { path: 'works/image.tsx', expectedHash: null, content: 'export default <Image id="image" src="output/connect.png"/>;' },
    { path: 'works/page.tsx', expectedHash: null, content: 'export default <Document id="page" src="output/page.html"/>;' },
  ]);
  await api(session, workspaceRoute + '/check', {});
  await api(session, workspaceRoute + '/accept', { submissionId: 'connect-acceptance' });
  const canvas = await api(session, `/v1/projects/${project.id}/canvas`);
  assert.equal(canvas.items.length, 2);
  report.checks.filesAcceptedAndCanvasUpdated = true;
  if (staticBuild) await page.frameLocator('iframe').getByRole('heading', { name: 'Connect preview is available' }).waitFor();
  else await page.waitForFunction(async () => (await window.__ARTIS_WORKSPACE__.bridge.getSnapshot()).document.elements.length === 2);
  report.checks.browserCanvasSynced = true;
  const canvasLink = new URL(await page.locator('.header-collaboration-status').getAttribute('href'), web);
  assert.equal(canvasLink.pathname, new URL(web).pathname);
  const anotherCanvas = await context.newPage();
  await anotherCanvas.goto(canvasLink.href, { waitUntil: 'domcontentloaded' });
  await anotherCanvas.locator('.app-shell canvas').first().waitFor();
  assert.equal(await anotherCanvas.evaluate(() => window.artisService.namespace), session.namespace);
  await anotherCanvas.close();
  report.checks.secondCanvasStaysInApp = true;
  const runtimes = (await api(session, '/v1/runtimes')).runtimes;
  report.runtimes = runtimes.map(runtime => ({ id: runtime.runtimeId, available: runtime.available }));
  report.checks.runtimeDiscoveryAvailable = true;
  const state = await api(session, workspaceRoute + '/runtime/__artis/state');
  const image = state.works.find(work => work.workId === 'image').generation.resources.find(file => file.path.endsWith('.png'));
  const imageURL = `${session.baseURL}/v1/projects/${project.id}/resources/${image.hash}`;
  const bytes = await fetch(imageURL);
  assert(bytes.ok && Buffer.from(await bytes.arrayBuffer()).equals(Buffer.from(png, 'base64')));
  assert.equal((await fetch(session.baseURL + '/v1/projects')).status, 401);
  assert.equal((await fetch(session.baseURL + workspaceRoute + '/runtime/__artis/state')).status, 401);
  report.checks.resourceURLIsReadOnly = true;
  report.checks.nativeImageLoaded = await page.evaluate(url => new Promise(resolve => {
    const image = new Image(); image.onload = () => resolve(image.naturalWidth > 0); image.onerror = () => resolve(false); image.src = url;
  }), imageURL);
  assert(report.checks.nativeImageLoaded);
  const html = state.works.find(work => work.workId === 'page').generation.resources.find(file => file.path.endsWith('.html'));
  const htmlURL = `${session.baseURL}/v1/projects/${project.id}/resources/${html.hash}`;
  await page.evaluate(url => { const frame = document.createElement('iframe'); frame.dataset.connectAcceptance = 'true'; frame.src = url; frame.title = 'Connect HTML preview'; frame.style.cssText = 'position:fixed;left:30px;bottom:30px;width:450px;height:180px;z-index:999'; document.body.append(frame); }, htmlURL);
  await page.frameLocator('iframe[data-connect-acceptance]').getByRole('heading', { name: 'Connect preview is available' }).waitFor();
  report.checks.nativeHTMLLoaded = true;
  if (option('agent')) {
    const runtimeId = option('agent');
    await selectRuntime(page, session, runtimes, runtimeId);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await workspaceReady();
    const pendingRun = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/v1/runs'), { timeout: 30000 });
    const editor = page.getByRole('textbox', { name: /给.*消息|Message/i }).first();
    await editor.fill('这是 Artis Connect 的真实 Agent 验收。请只把已保存 page 网页 output/page.html 中可见的主标题 <h1>Connect preview is available</h1> 改为 <h1>Artis Connect Agent Ready</h1>，保留 image 和 page 两件作品及其身份。只修改已有网页文件，不要生成媒体，不要创建额外作品，不要修改平台工具。完成后简短回复。');
    await editor.press('Enter');
    const created = await pendingRun;
    const run = await waitForRun(session, created, runtimeId);
    const state = await api(session, `/v1/projects/${project.id}/code-workspaces/${run.conversationId}/runtime/__artis/state`);
    const resource = state.works.find(work => work.workId === 'page').generation.resources.find(file => file.path === 'output/page.html');
    const saved = await fetch(`${session.baseURL}/v1/projects/${project.id}/resources/${resource.hash}`);
    assert(saved.ok && (await saved.text()).includes('Artis Connect Agent Ready'), 'The Agent change was not saved as a project resource.');
    assert.equal((await api(session, `/v1/projects/${project.id}/canvas`)).items.length, 2);
    report.checks.realAgentSavedExistingWork = true;
    await page.locator('iframe').evaluateAll(frames => frames.filter(frame => frame.dataset.connectAcceptance).forEach(frame => frame.remove()));
    await page.waitForFunction(() => Array.from(document.querySelectorAll('iframe')).some(frame => {
      try { return frame.contentDocument?.body?.textContent?.includes('Artis Connect Agent Ready'); } catch { return false; }
    }), undefined, { timeout: 1000 }).catch(async () => {
      await Promise.any(page.frames().filter(frame => frame !== page.mainFrame()).map(frame => frame.getByRole('heading', { name: 'Artis Connect Agent Ready' }).waitFor({ timeout: 30000 })));
    });
    report.checks.realAgentChangeVisibleInCanvas = true;
  }
  await page.screenshot({ path: path.join(path.dirname(output), 'paired.png') });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await workspaceReady();
  assert.equal((await connection()).namespace, session.namespace);
  report.checks.reloadUsesStoredPairing = true;
  const secondTab = await context.newPage();
  await secondTab.goto(web, { waitUntil: 'domcontentloaded' });
  await secondTab.waitForFunction(() => window.artisService?.baseURL.includes('/_artis/connect/'));
  assert.equal(await secondTab.evaluate(() => window.artisService.namespace), session.namespace);
  await secondTab.getByRole('button', { name: /新建项目|创建项目|New project|Create project/i }).first().waitFor();
  report.checks.newTabUsesStoredPairing = true;
  const homePrompt = secondTab.locator('.home-composer textarea');
  assert.equal(await homePrompt.inputValue(), '');
  report.checks.emptyHomePrompt = true;
  const draft = 'My own unsent request';
  await homePrompt.fill(draft);
  await secondTab.waitForFunction(text => sessionStorage.getItem('artis.composer.home') === text, draft);
  await secondTab.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(await homePrompt.inputValue(), draft);
  report.checks.homeDraftRestored = true;
  const trace = await context.newPage();
  await trace.goto(new URL('session-trace.html', web).href, { waitUntil: 'domcontentloaded' });
  await trace.waitForFunction(() => window.artisService?.baseURL.includes('/_artis/connect/'));
  assert.equal(await trace.evaluate(() => window.artisService.namespace), session.namespace);
  await trace.locator('.session-trace-root').waitFor();
  report.checks.traceUsesStoredPairing = true;
  await trace.close();
  const reused = await start();
  assert.equal(reused.ready.reused, true);
  assert.equal(reused.ready.instanceId, first.ready.instanceId);
  report.checks.secondCLIReusesService = true;
  await stop(reused.child);
  await stop(first.child);
  await page.getByRole('heading', { name: /本地连接已断开|Local connection lost/i }).waitFor({ timeout: 15000 });
  report.checks.disconnectShown = true;
  const expectedCommand = expectedConnectExecutable() + ' --app-url ' + new URL('.', web).href;
  assert.equal(await page.locator('.connect-command').innerText(), expectedCommand);
  await page.locator('.connect-terminal button').waitFor();
  report.checks.disconnectedCommandAvailable = true;
  await secondTab.getByRole('heading', { name: /本地连接已断开|Local connection lost/i }).waitFor({ timeout: 15000 });
  report.checks.idleHomepageDisconnectShown = true;
  await secondTab.close();
  const restarted = await start();
  await page.goto(restarted.ready.launchURL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.artisService?.baseURL.includes('/_artis/connect/'));
  await page.getByRole('button', { name: /新建项目|创建项目|New project|Create project/i }).first().waitFor();
  const next = await connection();
  assert.equal(next.namespace, session.namespace);
  assert.equal((await api(next, `/v1/projects/${project.id}/canvas`)).items.length, 2);
  report.checks.projectRetainedAfterRestart = true;
  const invalid = await context.newPage();
  const wrong = new URL(restarted.ready.launchURL); wrong.hash = wrong.hash.replace('artis-connect=1', 'artis-connect=99');
  await invalid.goto(wrong.href, { waitUntil: 'domcontentloaded' });
  await invalid.getByText(/版本不兼容|versions are incompatible/i).waitFor();
  report.checks.versionMismatchShown = true;
  await invalid.goto(restarted.ready.launchURL, { waitUntil: 'domcontentloaded' });
  await invalid.getByText(/已过期或已使用|expired or was already used/i).waitFor();
  report.checks.usedInvitationRejected = true;
  assert.equal(await invalid.locator('.connect-command').innerText(), expectedCommand);
  report.checks.invalidInvitationOffersNewCommand = true;
  assert.equal(errors.length, 0, JSON.stringify(errors));
  report.browserErrors = errors;
  report.passed = true;
} catch (error) {
  report.error = redact(error instanceof Error ? error.stack : error);
  if (page) await page.screenshot({ path: path.join(path.dirname(output), 'failure.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  for (const child of processes) await stop(child).catch(error => { report.cleanupError = redact(error.message); });
  await rm(directory, { recursive: true, force: true });
  report.finishedAt = new Date().toISOString();
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
