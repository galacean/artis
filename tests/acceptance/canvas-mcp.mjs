import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { option } from './options.mjs';
import { backendConfig, localConfig } from '../../scripts/service-config.mjs';
import { launchBrowser } from './browser.mjs';

const fixture = process.argv.includes('--fixture');
const local = process.argv.includes('--local');
const verifyExport = process.argv.includes('--export');
if (!fixture && !process.argv.includes('--real')) throw new Error('This check calls a real model. Pass --real explicitly, or use --fixture for browser integration only.');
const config = local ? localConfig() : backendConfig();
let base = option('url') ?? (local ? config.daemonURL : config.backendURL);
const web = option('web') ?? (local ? config.webURL : config.backendWebURL);
const token = fixture ? randomUUID() : local ? '' : (await readFile(option('token-file') ?? '.aa/open-backend/access-token', 'utf8')).trim();
const reportPath = option('report') ?? '/tmp/artis-canvas-mcp/report.json';
await mkdir(path.dirname(reportPath), { recursive: true });
const report = { startedAt: new Date().toISOString(), passed: false, runtimeId: fixture ? 'canvas-fixture' : option('runtime') ?? (local ? 'codex' : 'opensandbox-codex'), execution: fixture ? 'browser-fixture' : 'real-model', exportRequired: verifyExport };
let conversationId;
let runId;
let browser;
let fixtureServer;
let fixtureDirectory;
let fixtureSink;
let fixtureToken;
const api = async (route, body, method = body === undefined ? 'GET' : 'POST') => {
  let response;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      response = await fetch(base + route, {
        method,
        headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), origin: new URL(web).origin, 'content-type': 'application/json', ...(conversationId ? { 'x-artis-conversation-id': conversationId } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(30000),
      });
      break;
    } catch (error) {
      if (method !== 'GET' || attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  const result = await response.json();
  assert(response.ok, `${route}: ${response.status} ${JSON.stringify(result)}`);
  return result;
};
try {
  if (fixture) {
    const { startAppServer, createCanvasHostTools, createTokenAccessPolicy } = await import('../../packages/app-server/dist/index.js');
    fixtureDirectory = await mkdtemp(path.join(tmpdir(), 'canvas-browser-integration-'));
    fixtureServer = await startAppServer({
      dataDirectory: fixtureDirectory,
      accessPolicy: createTokenAccessPolicy(token, [new URL(web).origin]),
      configure: () => ({ runtimes: [{
        descriptor: { id: report.runtimeId, displayName: 'Canvas integration fixture', kind: 'remote-agent', protocolVersion: 1, capabilities: ['canvas-host-tools'] },
        detect: async () => ({ runtimeId: report.runtimeId, available: true }),
        start: async (_input, sink, context) => { fixtureSink = sink; fixtureToken = context.toolEnvironment.ARTIS_TOOL_TOKEN; return {}; },
        cancel: async () => {},
      }] }),
      configureHostTools: createCanvasHostTools,
    });
    base = fixtureServer.url;
  }
  const runtime = (await api('/v1/runtimes')).runtimes.find(item => item.runtimeId === report.runtimeId);
  assert(runtime?.available, `${report.runtimeId} is unavailable: ${runtime?.reason ?? 'not registered'}`);
  const { project } = await api('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'Remote Canvas MCP verification' });
  report.projectId = project.id;
  const text = `MCP-${randomUUID().slice(0, 8)}`;
  const originalMarkup = `${text} <i>Artis</i>`;
  const expectedMarkup = `<b>MCP</b>${text.slice(3)} <i>Artis</i>`;
  await api(`/v1/projects/${project.id}/canvas`, { protocolVersion: 1, mutationId: `seed-${project.id}`, expectedVersion: 0, expectedHash: null, items: [{
    id: 'mcp-title', type: 'richtext', name: 'MCP title', property: { text: originalMarkup, position: [80, 80], width: 600, height: 96, fontFamily: 'sans-serif', fontSize: 40, lineHeight: 54, color: [0, 0, 0, 1] },
  }] }, 'PUT');
  const { conversation } = await api(`/v1/projects/${project.id}/conversations`, { protocolVersion: 1, titleSource: 'user', title: 'MCP tools' });
  conversationId = conversation.id;
  report.conversationId = conversationId;
  browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  await page.addInitScript(({ web, runtimeId, serviceURL, serviceToken, localNamespace }) => {
    if (serviceURL) window.artisService = {
      baseURL: serviceURL, getAccessToken: () => serviceToken,
      credentials: serviceToken ? 'omit' : 'include',
    };
    const namespace = serviceURL ?? localNamespace ?? new URL('/artis-api', web).href;
    localStorage.setItem(`artis.preferences.v1:${namespace}`, JSON.stringify({
      version: 1, runtimeId, runtimeModelByRuntime: { [runtimeId]: { reasoning: 'low' } },
    }));
  }, { web, runtimeId: report.runtimeId, serviceURL: fixture || option('url') ? base : undefined, serviceToken: fixture || option('url') ? token : undefined, localNamespace: local ? config.localNamespace : undefined });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${web}/?project=${project.id}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ARTIS_WORKSPACE__?.bridge, null, { timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  let previous = '';
  let stable = 0;
  for (let attempt = 0; attempt < 20 && stable < 3; attempt += 1) {
    const key = await page.evaluate(async () => {
      const snapshot = await window.__ARTIS_WORKSPACE__.bridge.getSnapshot();
      return JSON.stringify([snapshot.canvasRevision, snapshot.snapshotId]);
    });
    stable = key === previous ? stable + 1 : 0;
    previous = key;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert(stable >= 3, 'Canvas hydration did not settle.');
  const message = '这是一轮 Canvas 宿主工具验收。只用结构化画布工具，不要修改工作区文件。先用 canvas_snapshot 读取 mcp-title 的完整文本，最终回复原样包含以 MCP- 开头的随机编号。用 canvas_render 对标题截图。然后用 canvas_command_proposal 提交 item.updateProperty，只把标题开头的 MCP 加粗，保留完整编号、空格和末尾 Artis 的斜体。收到 applied 回执后再次截图。如果截图返回 CANVAS_STALE，重新读取快照后再试。' + (verifyExport ? '然后用 canvas_export 将标题导出为 PNG，等待导出成功后回复。' : '最后简短回复。') + '不要调用媒体生成或其它收费生成工具。';
  const pending = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/v1/runs'), { timeout: 30000 });
  const editor = page.getByRole('textbox', { name: /给.*消息|Message/i }).first();
  await editor.fill(message);
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => /发送|Send/i.test(button.getAttribute('aria-label') ?? '') && !button.disabled));
  await editor.press('Enter');
  const response = await pending;
  const created = await response.json();
  assert(response.ok(), JSON.stringify(created));
  runId = created.run.runId;
  report.runId = runId;
  console.log(JSON.stringify({ phase: 'started', projectId: project.id, runId }));
  let fixtureTask;
  if (fixture) {
    report.initialSnapshot = response.request().postDataJSON().canvasSnapshot;
    report.browserSnapshot = await page.evaluate(() => window.__ARTIS_WORKSPACE__.bridge.getSnapshot());
    fixtureTask = (async () => {
      const callTool = async (name, args = {}) => {
        const response = await fetch(base + '/v1/mcp', { method: 'POST', headers: { authorization: `Bearer ${fixtureToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: randomUUID(), method: 'tools/call', params: { name, arguments: args } }) });
        const body = await response.json();
        assert(response.ok, JSON.stringify(body));
        return body.result;
      };
      const state = JSON.parse((await callTool('canvas_snapshot')).content[0].text);
      const title = state.document.elements.find(item => item.id === 'mcp-title');
      const observed = title.properties.text;
      assert.equal(observed, originalMarkup, 'Expected complete markup from the Canvas snapshot.');
      const callArtifact = async (name, args) => {
        for (let attempt = 0; attempt < 5; attempt++) {
          const result = await callTool(name, args);
          const receipt = JSON.parse(result.content.find(item => item.type === 'text')?.text ?? '{}');

          if (receipt.errorCode !== 'CANVAS_STALE') return result;
          // Retry rejected reads/exports only; never replay the mutation.
          await callTool('canvas_snapshot');
          await new Promise(resolve => setTimeout(resolve, 250));
        }
        throw new Error(`${name} could not obtain a current Canvas snapshot.`);
      };
      const render = async () => {
        const result = await callArtifact('canvas_render', { itemIds: ['mcp-title'] });
        assert(result.content.some(item => item.type === 'image'), JSON.stringify(result));
        report.mcpResults ??= [];
        report.mcpResults.push({ tool: 'canvas_render', contentTypes: ['image'] });
      };
      await render();
      const result = JSON.parse((await callTool('canvas_command_proposal', {
        intent: 'Bold MCP', risk: 'low', requiresConfirmation: false,
        commands: [{ commandId: 'item.updateProperty', args: {
          itemId: title.id, property: { text: observed.replace(/^MCP/, '<b>MCP</b>') },
        } }],
      })).content[0].text);
      assert.equal(result.receipt.status, 'applied');
      await render();
      if (verifyExport) {
        const result = await callArtifact('canvas_export', { format: 'png', itemIds: ['mcp-title'] });
        assert(JSON.parse(result.content[0].text).asset, JSON.stringify(result));
      }
      await fixtureSink.emit({ type: 'text_delta', delta: observed });
      await fixtureSink.end('completed');
    })().catch(error => fixtureSink.fail('BROWSER_INTEGRATION_FAILED', error.message));
  }
  const deadline = Date.now() + Number(option('timeout-ms') ?? 600000);
  while (Date.now() < deadline) {
    const run = (await api(`/v1/runs/${runId}`)).run;
    report.runStatus = run.status;
    if (['completed', 'failed', 'canceled', 'suspended'].includes(run.status)) break;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  const events = (await api(`/v1/runs/${runId}/history?all=true`)).events;
  await fixtureTask;
  report.failures = events.filter(event => event.type === 'error').map(event => event.payload);
  report.toolCalls = events.filter(event => event.type === 'agent' && event.payload.type === 'tool_use').map(event => event.payload.name);
  report.mcpResults = fixture ? report.mcpResults ?? [] : events.filter(event => event.type === 'agent' && event.payload.type === 'tool_result' && event.payload.content?.tool).map(event => event.payload.content);
  report.appliedReceipts = events.filter(event => event.type === 'agent' && event.payload.type === 'tool_result' && event.payload.content?.status === 'applied').length;
  report.renderCount = events.filter(event => event.type === 'agent' && event.payload.type === 'canvas_render_request').length;
  report.exportCount = events.filter(event => event.type === 'agent' && event.payload.type === 'canvas_export_request').length;
  report.exports = events.filter(event => event.type === 'agent' && event.payload.type === 'tool_result' && event.payload.content?.asset).map(event => event.payload.content.asset);
  const finalText = events.filter(event => event.type === 'agent' && event.payload.type === 'text_delta').map(event => event.payload.delta).join('');
  report.readProof = finalText.includes(text);
  const canvas = await api(`/v1/projects/${project.id}/canvas`);
  report.richTextUpdated = canvas.items.some(item => item.id === 'mcp-title' && item.property.text === expectedMarkup);
  report.browserErrors = errors;
  await page.screenshot({ path: path.join(path.dirname(reportPath), 'canvas.png') });
  assert.equal(report.runStatus, 'completed', JSON.stringify(report.failures));
  assert(report.readProof, 'The reply did not contain the random Canvas text.');
  assert(report.renderCount >= 2, 'Expected Canvas renders before and after the edit.');
  assert(report.appliedReceipts >= 1 && report.richTextUpdated, 'Expected only MCP to be bold, with the original ID, spacing and italic suffix preserved.');
  if (fixture || report.runtimeId === 'opensandbox-codex') assert(report.mcpResults.filter(result => result.tool === 'canvas_render' && result.contentTypes.includes('image')).length >= 2, 'Expected image content from actual MCP calls before and after the edit.');
  if (verifyExport) {
    const asset = report.exports.find(asset => asset.mimeType === 'image/png' && asset.size > 0);
    assert(report.exportCount >= 1 && asset, 'Expected a stored PNG export.');
    const hash = /^artis-resource:([a-f0-9]{64})/.exec(asset.path)?.[1];
    assert(hash, 'Expected a project resource identity.');
    const response = await fetch(`${base}/v1/projects/${report.projectId}/resources/${hash}`, { headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), origin: new URL(web).origin }, signal: AbortSignal.timeout(30000) });
    const pixels = Buffer.from(await response.arrayBuffer());
    assert(response.ok && pixels.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')), 'Exported PNG could not be downloaded from the project.');
    report.exportDownloaded = true;
    await writeFile(path.join(path.dirname(reportPath), 'export.png'), pixels);
  }
  assert.equal(errors.length, 0, JSON.stringify(errors));
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  if (runId && !['completed', 'failed', 'canceled', 'suspended'].includes(report.runStatus)) await api(`/v1/runs/${runId}/cancel`, {}).catch(() => {});
  await browser?.close();
  await fixtureServer?.close();
  if (fixtureDirectory) await rm(fixtureDirectory, { recursive: true, force: true });
  report.finishedAt = new Date().toISOString();
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ report: reportPath, passed: report.passed, execution: report.execution, runStatus: report.runStatus, readProof: report.readProof, renderCount: report.renderCount, appliedReceipts: report.appliedReceipts, error: report.error }));
}
