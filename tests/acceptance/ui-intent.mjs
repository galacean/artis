import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createOfficialServerPlugins } from '../../packages/plugins/dist/server.js';
import { option, appURL as resolveAppURL } from './options.mjs';
import { launchBrowser } from './browser.mjs';
import { startAppServer } from '../../packages/app-server/dist/server.js';
import { createHostToolRegistry } from '../../packages/app-server/dist/runtimes/host-tool-definitions.js';
import { requireLocalRequest, createLocalRequestGuardOptions } from '../../apps/daemon/dist/http/local-request-guard.js';

// Exercise the actual App and HTTP/MCP boundary. The controlled runtime emits
// replies only when the test releases them; it does not classify user messages.
const web = resolveAppURL();
const core = option('core-web');
const output = option('report') ?? '/tmp/artis-ui-intent/report.json';
const directory = await mkdtemp(path.join(tmpdir(), 'artis-ui-intent-'));
const entries = [];
const report = { passed: false, modelCalled: false, controlledRuntime: true, checks: {} };
let server;
let browser;
let held;
const startupGates = new Set();
const until = async predicate => {
  const deadline = Date.now() + 20000;
  while (!await predicate()) {
    if (Date.now() > deadline) throw new Error('Acceptance condition timed out.');
    await new Promise(resolve => setTimeout(resolve, 50));
  }
};
try {
  await mkdir(path.dirname(output), { recursive: true });
  server = await startAppServer({
    plugins: createOfficialServerPlugins(),
    port: 0, host: '127.0.0.1', dataDirectory: directory,
    accessPolicy: ({ toolTokens }) => requireLocalRequest(createLocalRequestGuardOptions([new URL(web).origin, ...(core ? [new URL(core).origin] : [])], toolTokens)),
    configure: () => ({ runtimes: [{
      descriptor: { id: 'intent-fixture', kind: 'remote-agent', displayName: 'Intent fixture', protocolVersion: 1, capabilities: ['streaming'] },
      detect: async () => ({ runtimeId: 'intent-fixture', available: true }),
      start: async (input, sink, context) => {
        const entry = { input, sink, context };
        entries.push(entry);
        if (held) { const gate = held; held = undefined; await gate.promise; }
        return {};
      },
      cancel: async () => {},
    }] }),
    configureHostTools: services => createHostToolRegistry(services),
  });
  const api = async (route, body, headers = {}) => {
    const response = await fetch(server.url + route, {
      method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const result = await response.json();
    assert(response.ok, JSON.stringify(result));
    return result;
  };
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1450, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(baseURL => { window.artisService = { baseURL, credentials: 'omit' }; }, server.url);
  const settings = new URL(web);
  settings.searchParams.set('settings', 'plugins');
  await page.goto(settings.href, { waitUntil: 'domcontentloaded' });
  const dialog = page.getByRole('dialog');
  const togglePlugin = async name => {
    const control = dialog.getByRole('switch', { name, exact: true });
    await control.waitFor({ timeout: 6000 });
    const checked = await control.getAttribute('aria-checked');
    await control.focus();
    await control.press('Space');
    await until(async () => (await control.getAttribute('aria-checked')) !== checked);
  };
  const checkLayout = async () => {
    const overflow = await dialog.locator('.settings-row, .settings-row-copy, .settings-body').evaluateAll(nodes =>
      nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.className));
    assert.deepEqual(overflow, []);
  };
  await dialog.getByRole('switch', { name: 'Media Generation' }).waitFor();
  await checkLayout();
  await page.screenshot({ animations: 'disabled', path: path.join(path.dirname(output), 'plugins.png') });
  await togglePlugin('Media Generation');
  assert.equal((await api('/v1/plugins')).enabled.some(entry => entry.id === 'media-generation'), false);
  await dialog.locator('[data-testid="settings-nav-media"]').click();
  await dialog.locator('[data-testid="settings-nav-plugins"]').click();
  await togglePlugin('UI Design');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: /Task type/i }).count(), 0);
  assert.equal(await page.locator('.home-example').count(), 0);
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (new URL(page.url()).searchParams.get('settings') !== 'plugins') await page.goto(settings.href, { waitUntil: 'domcontentloaded' });
  await dialog.getByRole('switch', { name: 'Media Generation' }).waitFor();
  await togglePlugin('Media Generation');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.dir = 'rtl'; });
  await page.evaluate(() => document.fonts.ready);
  await checkLayout();
  await page.screenshot({ animations: 'disabled', path: path.join(path.dirname(output), 'plugins-narrow-dark-rtl.png') });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: /Task type/i }).count(), 0);
  assert.equal(await page.locator('.home-example').count(), 2);
  await page.setViewportSize({ width: 1450, height: 1000 });
  await page.goto(settings.href, { waitUntil: 'domcontentloaded' });
  await togglePlugin('UI Design');
  await dialog.locator('[data-plugin-settings="ui-design"]').click();
  await dialog.getByRole('button', { name: /Default device/ }).click();
  await page.getByRole('option', { name: 'Mobile', exact: true }).click();
  await dialog.locator('.plugin-config button[type=submit]').click();
  await dialog.locator('.plugin-config').waitFor({ state: 'hidden' });
  assert.deepEqual((await api('/v1/plugin-settings'))['ui-design'].service.values, { device: 'mobile' });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.home-example').count(), 5);
  report.checks.onlyEnabledModesAppear = true;
  await page.goto(web, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Task type/i }).first().click();
  await page.getByRole('option', { name: /UI design/i }).click();
  const mobileDevice = page.locator('.ui-design-device-select .avatar-agent-trigger');
  await until(async () => /Mobile/i.test(await mobileDevice.getAttribute('aria-label')));
  await page.locator('.ui-design-system-select').click();
  await page.locator('.ui-design-system-list [role=option]').nth(1).hover();
  await page.locator('.ui-design-system-sample').waitFor();
  await page.keyboard.press('Escape');
  report.checks.designSystemPreview = true;
  const composer = page.getByRole('textbox').first();
  await composer.fill('保留未发送内容');
  const setDesignEnabled = async enabled => {
    const response = await fetch(server.url + '/v1/plugins/ui-design', {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled }),
    });
    assert.equal(response.ok, true);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  };
  await setDesignEnabled(false);
  await page.locator('.ui-design-composer').waitFor({ state: 'hidden' });
  assert.equal(await composer.inputValue(), '保留未发送内容');
  await setDesignEnabled(true);
  await page.locator('.ui-design-composer').waitFor({ state: 'visible' });
  assert.equal(await composer.inputValue(), '保留未发送内容');
  report.checks.switchingPluginsKeepsUnsentText = true;
  await composer.fill('你好');
  await until(() => page.locator('.send-button').isEnabled());
  await page.locator('.send-button').click();
  await until(() => entries.length === 1);
  const greeting = entries[0];
  const { projectId, conversationId } = greeting.input;
  const project = '/v1/projects/' + projectId;
  const recovery = () => api(`${project}/conversations/${conversationId}/ui/workflows/recoverable`);
  const history = entry => api('/v1/runs/' + entry.input.runId + '/history?all=true', undefined, { 'x-artis-conversation-id': conversationId });
  assert.equal(greeting.input.agentId, 'agent');
  assert.equal(greeting.input.task.kind, 'agent');
  assert.equal(greeting.input.task.pluginPreferences['ui-design'].output, 'html');
  assert.equal(greeting.input.task.pluginPreferences['ui-design'].device, 'mobile');
  assert.deepEqual((await api('/v1/plugin-settings?projectId=' + projectId))['ui-design'].project.values, {});
  report.checks.homeAndNewProjectInheritServiceDevice = true;
  await greeting.sink.emit({ type: 'text_delta', delta: '你好，有什么可以帮你？' });
  await greeting.sink.end('completed');
  await page.getByText('你好，有什么可以帮你？', { exact: true }).waitFor();
  await until(async () => await page.locator('.send-button.stop').count() === 0);
  assert.equal((await recovery()).workflows.length, 0);
  assert.equal((await history(greeting)).events.some(e => e.type === 'agent' && e.payload.type === 'plugin' && e.payload.pluginId === 'ui-design'), false);
  assert.equal((await api(project + '/canvas')).items.length, 0);
  assert.equal(await page.locator('.composer-ui-recovery').count(), 0);
  report.checks.homeUIModeGreetingStaysConversational = true;

  const chat = page.getByRole('textbox', { name: /Message for/i });
  const send = async text => {
    const count = entries.length;
    await chat.fill(text);
    await until(() => page.locator('.send-button').isEnabled());
    await page.locator('.send-button').click();
    await until(() => entries.length === count + 1);
    return entries.at(-1);
  };
  const changeDeviceDefault = async device => {
    const url = '/v1/plugin-settings?projectId=' + projectId;
    const current = (await api(url))['ui-design'];
    const response = await fetch(server.url + '/v1/plugins/ui-design/settings?projectId=' + projectId, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identity: current.identity, project: { revision: current.project.revision, values: { device } } }),
    });
    assert(response.ok);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  };
  const deviceControl = page.locator('.ui-design-device-select .avatar-agent-trigger');
  await chat.fill('Keep this pending prompt');
  await changeDeviceDefault('mobile');
  await until(async () => /Mobile/i.test(await deviceControl.getAttribute('aria-label')));
  assert.equal(await chat.inputValue(), 'Keep this pending prompt');
  await deviceControl.click();
  await page.getByRole('menuitemradio',{ name: /Desktop/i }).click();
  let design = await send('Create a login page');
  assert.equal(design.input.task.pluginPreferences['ui-design'].device, 'desktop');
  await until(async () => /Mobile/i.test(await deviceControl.getAttribute('aria-label')));
  await changeDeviceDefault('desktop');
  await until(async () => /Desktop/i.test(await deviceControl.getAttribute('aria-label')));
  report.checks.oneRequestOverrideResetsToProjectDefault = true;
  assert.equal(design.input.task.kind, 'agent');
  const tool = async (name, args) => {
    const body = await api('/v1/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, {
      authorization: 'Bearer ' + design.context.toolEnvironment.ARTIS_TOOL_TOKEN,
    });
    assert.equal(body.result.isError, false, JSON.stringify(body));
    return JSON.parse(body.result.content[0].text);
  };
  let result = await tool('ui_workflow_start', { message: design.input.message, request: { output: 'html', device: 'desktop' } });
  const workflowId = result.workflow.workflowId;
  assert.deepEqual(result.workflow.request.viewport, design.input.task.pluginPreferences['ui-design'].viewport);
  assert.equal((await api(project + '/canvas')).items.length, 0);
  for (const response of [
    { decision: 'ready', summary: 'A login page' },
    { title: 'Login', summary: 'Login', sections: [{ id: 'main', title: 'Login', description: 'A login form' }], imageNeeds: [] },
    { content: '<main><h1>Login</h1></main>', done: false },
  ]) result = await tool('ui_workflow_agent_response', { workflowId, actionId: result.action.actionId, stateVersion: result.action.stateVersion, response });
  await design.sink.end('completed');
  await page.getByRole('button', { name: 'Resume', exact: true }).waitFor();
  const draftEvents = (await history(design)).events.filter(e => e.type === 'agent' && e.payload.type === 'plugin' && e.payload.name === 'ui_draft');
  assert.equal(draftEvents.at(-1).payload.data.phase, 'paused');
  assert.equal((await recovery()).workflows[0].workflowId, workflowId);
  report.checks.toolStartsDesignAndRealDraftCanResume = true;
  const count = entries.length;
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await until(() => entries.length === count + 1);
  assert.equal(entries.at(-1).input.task.input.workflowId, workflowId);
  await page.locator('.send-button.stop').click();
  await until(async () => (await recovery()).workflows.length === 0);
  await until(async () => (await api(project + '/canvas')).items.length === 0);
  await until(async () => await page.getByText('In progress', { exact: true }).count() === 0);
  report.checks.resumeKeepsWorkflowAndStopReleasesComposer = true;

  const gate = Promise.withResolvers();
  startupGates.add(gate);
  held = gate;
  const startup = await send('Controlled slow startup');
  await page.locator('.send-button.stop').click();
  await chat.fill('谢谢');
  await until(() => page.locator('.send-button').isEnabled());
  gate.resolve();
  startupGates.delete(gate);
  await until(async () => (await api('/v1/runs/' + startup.input.runId, undefined, { 'x-artis-conversation-id': conversationId })).run.status === 'canceled');
  assert.equal(await chat.inputValue(), '谢谢');
  report.checks.stopDuringStartupCancelsLateRunAndKeepsNewDraft = true;
  const final = await send('谢谢');
  await final.sink.emit({ type: 'text_delta', delta: '不客气。' });
  await final.sink.end('completed');
  await page.getByText('不客气。', { exact: true }).waitFor();
  assert.equal((await recovery()).workflows.length, 0);
  design = await send('Create a newsletter signup page');
  const next = await tool('ui_workflow_start', { message: design.input.message, request: { output: 'html', device: 'desktop' } });
  let action = next.action;
  const respond = async response => {
    const step = await tool('ui_workflow_agent_response', {
      workflowId: next.workflow.workflowId, actionId: action.actionId, stateVersion: action.stateVersion, response,
    });
    action = step.action;
    return step.artifact;
  };
  await respond({ decision: 'ready', summary: 'Signup' });
  await respond({ title: 'Signup', summary: 'Newsletter signup', sections: [{ id: 'main', title: 'Join', description: 'Signup form' }], imageNeeds: [] });
  await respond({ content: '<main><h1>Newsletter</h1>', done: false });
  const cards = async () => (await api(project + '/canvas')).items.filter(item => item.extension?.uiDesign);
  // Live drafts are transient. Assert the rendered frame, then verify the committed item.
  const draft = { id: 'ui-draft-' + next.workflow.workflowId, property: { position: [0, 0], width: 1440, height: 900 } };
  const findFrame = async () => {
    for (const frame of page.frames().slice(1)) {
      if (await frame.locator('h1').filter({ hasText: 'Newsletter' }).count().catch(() => 0)) return frame;
    }
  };
  await until(findFrame);
  const frame = await findFrame();
  const checkViewport = async (view, name) => {
    const element = await view.frameElement();
    const image = await element.evaluate(async iframe => {
      if (iframe.contentDocument || iframe.sandbox.contains('allow-same-origin')) throw new Error('Expected an isolated UI Design card');
      const { port1, port2 } = new MessageChannel();
      const result = new Promise(resolve => {
        port1.onmessage = event => resolve(event.data);
        setTimeout(() => resolve(null), 4000);
      });
      iframe.contentWindow.postMessage({ type: 'artis.capture.v1', viewport: true, pixelRatio: 1 }, '*', [port2]);
      const bitmap = await result;
      port1.close();
      if (!(bitmap instanceof ImageBitmap)) throw new Error('No UI Design screenshot');
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      if (!pixels.some((v, i) => i % 4 === 0 && v < 150 && pixels[i + 3] === 255)) throw new Error('Missing content');
      return canvas.toDataURL().split(',')[1];
    });
    await writeFile(path.join(path.dirname(output), name + '.png'), Buffer.from(image, 'base64'));
    report.checks[name] = true;
  };
  await frame.evaluate(() => { window.firstHeading = document.querySelector('h1'); });
  await checkViewport(frame, 'draftViewport');
  await setDesignEnabled(false);
  await page.locator('.composer-agent-select').waitFor({ state: 'hidden' });
  assert.equal((await fetch(server.url + project + '/ui/context')).status, 404);
  await respond({ content: '<button>Join now</button></main>', done: true });
  await until(async () => frame.locator('button').filter({ hasText: 'Join now' }).count());
  assert.equal(await frame.evaluate(() => window.firstHeading === document.querySelector('h1')), true);
  report.checks.secondChunkPreservesFrameAndHeading = true;
  report.checks.disabledWorkflowStillPreviews = true;
  const published = await respond({});
  await design.sink.end('completed');
  await until(async () => (await cards())[0]?.extension.uiDesign.artifactRef.id === published.id);
  const [publishedCard] = await cards();
  assert.equal(publishedCard.id, draft.id);
  for (const key of ['position', 'width', 'height']) assert.deepEqual(publishedCard.property[key], draft.property[key]);
  assert.equal((await cards()).length, 1);
  report.checks.publicationPreservesCardPositionAndSize = true;

  await page.reload({ waitUntil: 'domcontentloaded' });
  await until(findFrame);
  assert.equal((await cards())[0].id, draft.id);
  await checkViewport(await findFrame(), 'publishedViewport');
  const file = server.url + project + '/views/' + published.id + '/revisions/1?file=index.html';
  assert.match(await (await fetch(file)).text(), /Join now/);
  await setDesignEnabled(true);
  await until(async () => (await api('/v1/plugins')).enabled.some(plugin => plugin.id === 'ui-design'));
  assert.equal((await cards()).length, 1);
  assert.equal((await cards())[0].id, draft.id);
  report.checks.disabledReloadPreservesPreviewAndDownload = true;
  const publishedView = await findFrame();
  const heading = publishedView.locator('h1').first();
  const original = await heading.evaluate(el => getComputedStyle(el).fontSize);
  await page.locator('.canvas-left-toolbar [aria-pressed]').first().click();
  await page.locator('.annotation-layer').waitFor();
  const titleBox = await (await publishedView.frameElement()).boundingBox();
  const [u, v] = await heading.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return [(rect.x + 64) / innerWidth, (rect.y + rect.height / 2) / innerHeight];
  });
  await page.mouse.click(titleBox.x + u * titleBox.width, titleBox.y + v * titleBox.height);
  const editor = page.locator('.annotation-editor');
  await editor.locator('input[type="range"]:enabled').waitFor({ timeout: 5000 });
  const appearance = () => heading.evaluate(el => {
    const { color, fontWeight, textAlign } = getComputedStyle(el);
    return { color, fontWeight, textAlign };
  });
  const before = await appearance();
  await editor.locator('textarea').fill('Adjust only this title');
  await editor.locator('input[type="color"]').fill('#186252');
  await editor.getByRole('switch').click();
  await editor.locator('.annotation-select').click();
  await page.getByRole('option').nth(1).click();
  await until(async () => {
    const after = await appearance();
    return after.color === 'rgb(24, 98, 82)' && after.fontWeight !== before.fontWeight && after.textAlign === 'center';
  });
  await editor.locator('input[type="range"]').press('ArrowRight');
  const size = () => heading.evaluate(el => getComputedStyle(el).fontSize);
  await until(async () => (await size()) !== original);
  const compare = editor.getByRole('button', { name: 'Show original' });
  await compare.focus();
  await page.keyboard.down('Space');
  await until(async () => (await size()) === original);
  await page.keyboard.up('Space');
  await until(async () => (await size()) !== original);
  await page.screenshot({ path: path.join(path.dirname(output), 'controls.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.dir = 'rtl'; });
  await until(async () => {
    const box = await editor.boundingBox();
    return box && box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844;
  });
  assert.equal(await editor.locator('input[type="range"]').count(), 1);
  await page.screenshot({ path: path.join(path.dirname(output), 'controls-narrow.png') });
  await page.setViewportSize({ width: 1450, height: 1000 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; document.documentElement.dir = 'ltr'; });
  await editor.locator('textarea').press('Enter');
  await until(async () => (await size()) === original);
  await page.locator('.annotation-row').first().waitFor();
  const saved = await page.evaluate(() => Object.keys(sessionStorage)
    .filter(key => key.startsWith('artis.annotations.')).flatMap(key => JSON.parse(sessionStorage[key])));
  assert.equal(saved[0].subject.label, 'Newsletter');
  assert.equal(saved[0].controls.length, 4);
  assert.deepEqual(await appearance(), before);
  assert.equal(saved[0].elementIds[0], publishedCard.id);
  await page.keyboard.press('Escape');
  const run = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/v1/runs'));
  const feedback = await send('Only change the heading.');
  const body = (await run).postDataJSON();
  assert.equal(body.annotations.notes[0].subject.label, 'Newsletter');
  const changes = Object.fromEntries(body.annotations.notes[0].controls.map(change => [change.id, change]));
  assert.equal(changes['font-size'].previous, parseFloat(original));
  assert.equal(changes['font-size'].value, parseFloat(original) + 1);
  assert.equal(changes.color.value, '#186252');
  assert.equal(changes['text-align'].value, 'center');
  assert.equal(changes['font-weight'].value, false);
  assert.equal(body.annotations.schematic, false);
  assert(body.annotationPreview.startsWith('iVBORw0K'));
  assert(!JSON.stringify(body.annotations).includes('applyControl'));
  await feedback.sink.end('completed');
  await page.locator('.annotation-list.sent .annotation-detail').first().waitFor();
  await page.waitForFunction(() => document.querySelector('.annotation-thumbnail img')?.naturalWidth > 0);
  await page.screenshot({ path: path.join(path.dirname(output), 'submitted.png') });
  report.checks.annotationControls = true;
  if (core) {
    const corePage = await browser.newPage({ locale: 'en-US', viewport: { width: 1450, height: 1000 } });
    corePage.on('pageerror', error => errors.push(error.message));
    await corePage.addInitScript(baseURL => { window.artisService = { baseURL, credentials: 'omit' }; }, server.url);
    await corePage.goto(new URL(new URL(page.url()).search, core).href, { waitUntil: 'domcontentloaded' });
    await until(async () => {
      for (const frame of corePage.frames().slice(1)) {
        if (await frame.locator('h1').filter({ hasText: 'Newsletter' }).count().catch(() => 0)) return true;
      }
      return false;
    });
    assert.equal(await corePage.locator('.composer-agent-select').count(), 0);
    assert.equal(await corePage.locator('.ui-design-composer').count(), 0);
    await corePage.screenshot({ animations: 'disabled', path: path.join(path.dirname(output), 'core.png') });
    const zip = corePage.getByText(/Download file.*ZIP/).first();
    const bounds = await zip.boundingBox({ timeout: 4000 });

    assert(bounds);
    await corePage.mouse.dblclick(bounds.x + bounds.width / 2, bounds.y - 60);
    const [archive] = await Promise.all([
      corePage.waitForEvent('download', { timeout: 10000 }),
      zip.click({ timeout: 6000 }),
    ]);
    assert.match(archive.suggestedFilename(), /\.zip$/);
    await corePage.close();
    report.checks.coreBuildOpensPublishedWork = true;
  }

  await page.screenshot({ path: path.join(path.dirname(output), 'workspace.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.dir = 'rtl'; });
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await page.screenshot({ path: path.join(path.dirname(output), 'narrow-dark-rtl.png') });
  await page.setViewportSize({ width: 1450, height: 1000 });
  // Install the exact package that the authoring skill gives to an Agent.
  const example = await readFile(new URL('../../skills/create-artis-plugin/references/skill-only.json', import.meta.url));
  await page.goto(settings.href);
  await dialog.getByRole('button', { name: 'Install plugin', exact: true }).click();
  await dialog.locator('input[type=file]').setInputFiles({ name: 'meeting.artis-plugin.json', mimeType: 'application/json', buffer: example });
  // Delay only the new plugin's initial settings. The user's text must remain editable.
  const { promise: settingsReady, resolve: releaseSettings } = Promise.withResolvers();
  await page.route('**/v1/plugin-settings*', async route => {
    const response = await route.fetch();
    const data = await response.json();
    if (data['user-meeting-actions']) await settingsReady;
    await route.fulfill({ response });
  });
  await dialog.getByRole('button', { name: 'Install and enable', exact: true }).click();
  await dialog.getByRole('switch', { name: 'Meeting actions' }).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: /Task type/i }).first().click();
  await page.getByRole('option', { name: /Meeting actions/i }).click();
  await composer.fill('Pat will review the proposal on Tuesday');
  assert.equal(await page.locator('.home-composer .send-button').isDisabled(), true);
  releaseSettings();
  const controls = page.locator('.composer-plugin-controls');
  await controls.waitFor();
  await page.unroute('**/v1/plugin-settings*');
  await until(() => page.locator('.home-composer .send-button').isEnabled());
  report.checks.waitsForSettingsBeforeSubmitting = true;
  await controls.getByRole('button', { name: /Output format/i }).click();
  await page.getByRole('option', { name: 'List', exact: true }).click();
  await controls.getByRole('checkbox').uncheck();
  await controls.getByRole('spinbutton').fill('21');
  assert.equal(await page.locator('.send-button').isDisabled(), true);
  await controls.getByRole('spinbutton').fill('3');
  const switchMode = async name => {
    await page.getByRole('button', { name: /Task type/i }).first().click();
    await page.getByRole('option', { name }).click();
  };
  await switchMode(/^Agent\b/);
  await switchMode(/Meeting actions/i);
  assert.equal(await controls.getByRole('spinbutton').inputValue(), '3');
  assert.equal(await controls.getByRole('checkbox').isChecked(), false);
  report.checks.restoresUnsentChoicesOnModeSwitch = true;

  const preferences = await page.context().newPage();
  await preferences.addInitScript(baseURL => { window.artisService = { baseURL, credentials: 'omit' }; }, server.url);
  await preferences.goto(settings.href);
  await preferences.locator('[data-testid="settings-nav-general"]').click();
  await preferences.getByLabel('Display language', { exact: true }).click();
  await preferences.getByRole('option', { name: '简体中文', exact: true }).click();
  await page.getByPlaceholder('粘贴会议记录').waitFor();
  await controls.getByText('列表', { exact: true }).waitFor();
  assert.equal(await controls.getByRole('spinbutton', { name: '最多条数' }).inputValue(), '3');
  assert.equal(await controls.getByRole('checkbox', { name: '显示负责人' }).isChecked(), false);
  await page.locator('.home-composer').screenshot({ path: path.join(path.dirname(output), 'meeting-zh.png') });
  await preferences.getByLabel('显示语言', { exact: true }).click();
  await preferences.getByRole('option', { name: 'English', exact: true }).click();
  await preferences.close();
  await page.getByPlaceholder('Paste your meeting notes').waitFor();
  assert.equal(await composer.inputValue(), 'Pat will review the proposal on Tuesday');
  report.checks.translatesModeWithoutLosingChoices = true;
  await page.locator('.home-composer').screenshot({ path: path.join(path.dirname(output), 'meeting.png') });
  const meetingCount = entries.length;
  await page.locator('.send-button').click();
  await until(() => entries.length === meetingCount + 1);
  const meeting = entries.at(-1);
  assert.deepEqual(meeting.input.task.pluginPreferences, { 'user-meeting-actions': { format: 'list', limit: 3, owners: false } });
  assert.match(meeting.input.pluginInstructions, /user-meeting-actions--extract/);
  await meeting.sink.end('completed');
  await until(async () => await page.locator('.send-button.stop').count() === 0);
  await controls.getByRole('spinbutton').fill('7');
  const again = await send('Chris will schedule another review');
  assert.deepEqual(again.input.task.pluginPreferences, { 'user-meeting-actions': { format: 'table', limit: 7, owners: true } });
  await again.sink.end('completed');
  await until(async () => (await controls.getByRole('spinbutton').inputValue()) === '5');
  await chat.fill('Keep this text');
  const toggle = await fetch(server.url + '/v1/plugins/user-meeting-actions', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: false }),
  });
  assert(toggle.ok);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await controls.waitFor({ state: 'detached' });
  assert.equal(await chat.inputValue(), 'Keep this text');
  const normal = await send('Continue');
  assert.equal(normal.input.task.pluginPreferences, undefined);
  assert.doesNotMatch(normal.input.pluginInstructions, /user-meeting-actions/);
  await normal.sink.end('completed');
  report.checks.installedModeRoutesValidatedPreferencesAndDisables = true;
  assert.equal(errors.length, 0, JSON.stringify(errors));
  report.browserErrors = errors;
  report.passed = true;
} catch (error) {
  report.error = error.stack ?? String(error);
  const failed = browser?.contexts()[0]?.pages()[0];
  if (failed) await failed.screenshot({ path: path.join(path.dirname(output), 'failed.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  held?.resolve();
  for (const gate of startupGates) gate.resolve();
  await browser?.close();
  await server?.close();
  await rm(directory, { recursive: true, force: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report));
}
