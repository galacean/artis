import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { option, appURL as resolveAppURL } from './options.mjs';
import { launchBrowser } from './browser.mjs';
import { startDaemonServer } from '../../apps/daemon/dist/server.js';
import { createCodexAppServerRuntime } from '../../apps/daemon/dist/runtimes/codex/index.js';
import { createAgyRuntime } from '../../apps/daemon/dist/runtimes/agy/index.js';
import { RuntimeRegistry } from '../../packages/app-server/dist/runtimes/registry.js';

const web = resolveAppURL();
const output = option('report') ?? '/tmp/artis-runtime-discovery/report.json';
const directory = await mkdtemp(path.join(os.tmpdir(), 'artis-discovery-'));
const report = { passed: false, modelCalled: false, controlledSlowAgent: true, checks: {}, timingsMs: {}, probes: {} };
const releaseSlow = Promise.withResolvers();
let server;
let browser;

try {
  await mkdir(path.dirname(output), { recursive: true });
  const adapters = [createCodexAppServerRuntime(), createAgyRuntime()].map(adapter => ({
    ...adapter,
    ...(adapter.listModels ? {
      listModels: async () => {
        report.probes.models = (report.probes.models ?? 0) + 1;

        return adapter.listModels();
      },
    } : {}),
    detect: async () => {
      const id = adapter.descriptor.id;

      report.probes[id] = (report.probes[id] ?? 0) + 1;
      if (id === 'agy') await releaseSlow.promise;
      const start = performance.now();
      const result = await adapter.detect();

      report.timingsMs[id + 'NativeProbe'] = Math.round(performance.now() - start);

      return result;
    },
  }));
  server = await startDaemonServer({ port: 0, host: '127.0.0.1', dataDirectory: directory, runtimeRegistry: new RuntimeRegistry(adapters), allowedOrigins: [new URL(web).origin] });
  const started = performance.now();
  const health = await fetch(server.url + '/health', { signal: AbortSignal.timeout(2000) });

  assert(health.ok, 'Health must respond while the slow Agent is still blocked.');
  report.timingsMs.health = Math.round(performance.now() - started);
  const response = await fetch(server.url + '/v1/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ protocolVersion: 1, titleSource: 'user', title: 'Discovery acceptance' }) });
  const { project } = await response.json();

  assert(response.ok);
  browser = await launchBrowser();
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1400, height: 900 } });
  const errors = [];
  let healthRequests = 0;

  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url() === server.url + '/health') healthRequests++; });
  await page.route(/https:\/\/(?:fonts\.|cdnjs\.)/, route => route.abort());
  await page.addInitScript(serviceURL => { window.artisService = { baseURL: serviceURL, credentials: 'omit' }; }, server.url);
  const homeStarted = performance.now();

  await page.goto(web, { waitUntil: 'domcontentloaded' });
  const composer = page.getByRole('textbox', { name: /创作需求|创作描述|Creative brief/i }).first();

  await composer.fill('验收输入，不发送模型任务。');
  await page.waitForFunction(() => {
    const button = document.querySelector('button.send-button');

    return button && !button.disabled;
  }, undefined, { timeout: 30000 });
  report.timingsMs.homeReadyIncludingPageLoad = Math.round(performance.now() - homeStarted);
  report.checks.homeReadyWhileOtherAgentBlocked = true;
  assert.equal(report.probes.agy, 1);
  const healthBeforeNavigation = healthRequests;
  const navigationStarted = performance.now();

  await page.getByRole('link').filter({ hasText: 'Discovery acceptance' }).click();
  await page.waitForFunction(() => window.__ARTIS_WORKSPACE__?.bridge, undefined, { timeout: 30000 });
  const chat = page.getByRole('textbox', { name: /给.*消息|Message/i }).first();

  await chat.fill('验收输入，不发送。');
  await page.waitForFunction(() => {
    const button = document.querySelector('button.send-button');

    return button && !button.disabled;
  });
  report.timingsMs.projectReadyIncludingCanvasLoad = Math.round(performance.now() - navigationStarted);
  assert.equal(healthRequests, healthBeforeNavigation, 'Workspace must reuse Home discovery.');
  assert.equal(report.probes.codex, 1);
  report.checks.workspaceReusesReadyDiscovery = true;
  releaseSlow.resolve();
  const completed = await fetch(server.url + '/v1/runtimes', { signal: AbortSignal.timeout(20000) });
  const { runtimes } = await completed.json();

  assert(runtimes.find(runtime => runtime.runtimeId === 'codex')?.available);
  assert(runtimes.every(runtime => !runtime.detecting));
  assert.equal(report.probes.codex, 1);
  assert.equal(report.probes.agy, 1);
  report.checks.probesDeduplicated = true;
  assert.equal(report.probes.models ?? 0, 0, 'Discovery must not query model catalogs.');
  const codex = runtimes.find(runtime => runtime.runtimeId === 'codex');
  const agy = runtimes.find(runtime => runtime.runtimeId === 'agy');
  const icon = page.locator('.avatar-agent-trigger img').first();

  await icon.evaluate(image => image.decode());
  assert.equal(await icon.getAttribute('src'), codex.icon);
  report.checks.hostIconLoaded = true;
  if (agy?.available) {
    assert(agy.modelsOnDemand && !agy.models);
    await icon.click();
    const popover = page.locator('.avatar-popover').filter({ has: page.locator('.avatar-runtime-item') });

    await popover.getByRole('button', { name: /模型与提供商|Models? (and|&) Providers?/i }).click();
    const card = page.locator('.local-cli-card').filter({ hasText: agy.displayName });

    await card.locator('img').evaluate(image => image.decode(), undefined, { timeout: 5000 });
    assert.equal(await card.locator('img').getAttribute('src'), agy.icon);
    assert.equal(report.probes.models ?? 0, 0);
    const requested = page.waitForResponse(response => response.url() === server.url + '/v1/runtimes/agy/models');

    await card.click();
    const models = await requested;

    assert(models.ok());
    assert((await models.json()).models.length > 0);
    await page.locator('.local-cli-source').waitFor();
    assert.equal(await icon.getAttribute('src'), agy.icon);
    await page.screenshot({ path: path.join(path.dirname(output), 'settings.png') });
    await page.keyboard.press('Escape');
    assert.equal(report.probes.models, 1);
    assert.equal(report.probes.agy, 1);
    report.checks.modelsOnDemand = true;
  }
  report.browserErrors = errors;
  assert.equal(errors.length, 0, JSON.stringify(errors));
  await page.screenshot({ path: path.join(path.dirname(output), 'workspace.png') });
  report.passed = true;
} catch (error) {
  report.error = error.stack ?? String(error);
  process.exitCode = 1;
} finally {
  releaseSlow.resolve();
  await browser?.close();
  await server?.close();
  await rm(directory, { recursive: true, force: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report));
}
