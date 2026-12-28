import { checkAlignment } from './annotation-alignment.mjs';
import { option } from './options.mjs';
import assert from 'node:assert/strict';
import { startConnect, stopConnect, redact } from '../../scripts/dev/acceptance-connect.mjs';
import { mkdtemp, mkdir, readFile, stat, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser.mjs';
import { createServer } from 'node:http';

const root = fileURLToPath(new URL('../..', import.meta.url));
const runtime = option('agent');
const remote = runtime === 'opensandbox-codex';
const vision = process.argv.includes('--vision');
if (vision) assert(runtime, '--vision requires --agent and calls a real model.');

async function openWeb() {
  if (remote) {
    // Use the normal same-origin Artis proxy. Native image loads cannot set a bearer header.
    const url = new URL(option('web') ?? 'http://127.0.0.1:4031/');
    assert(
      ['http:', 'https:'].includes(url.protocol) &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash,
      'Use a dedicated local Artis App proxy.'
    );
    return { web: url.href };
  }
  const dist = path.join(root, 'apps/web/dist');
  // A standalone Web build uses relative URLs. Pages builds use the configured App subpath.
  const entry = (await readFile(path.join(dist, 'index.html'), 'utf8')).match(/<script\b[^>]*type="module"[^>]*\bsrc="([^"]+)"/)?.[1];
  assert(entry, 'Missing Web entry module');
  const basePath = new URL('../', new URL(entry, 'http://localhost/')).pathname;
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://localhost');
      if (!pathname.startsWith(basePath)) {
        response.writeHead(404).end();
        return;
      }
      let file = path.resolve(dist, pathname.slice(basePath.length));
      if (file !== dist && !file.startsWith(dist + path.sep)) {
        response.writeHead(404).end();
        return;
      }
      if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
      response.setHeader(
        'Content-Type',
        {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.mjs': 'text/javascript',
          '.css': 'text/css',
          '.svg': 'image/svg+xml',
          '.json': 'application/json',
        }[path.extname(file)] ?? 'application/octet-stream'
      );
      response.end(await readFile(file));
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  return { server, web: `http://localhost:${server.address().port}${basePath}` };
}

const { server, web } = await openWeb();

const output = option('report') ?? '/tmp/artis-annotation/report.json';
const directory = await mkdtemp(path.join(tmpdir(), 'artis-annotation-'));
const report = {
  passed: false,
  scenario: vision ? 'vision' : 'annotation',
  mode: remote ? 'opensandbox' : 'connect',
  modelCalled: false,
  checks: {},
};
const processes = new Set();
let browser;
let page;
const start = () => startConnect(root, web, directory, processes);
const stop = (child) => stopConnect(child, processes);
async function connection() {
  if (remote) {
    const baseURL = new URL('/artis-api', web).href;

    return { baseURL, namespace: baseURL };
  }
  return page.evaluate(async () => ({ baseURL: window.artisService.baseURL, token: await window.artisService.getAccessToken() }));
}
async function api(session, route, body, method = body === undefined ? 'GET' : 'POST', extra = {}) {
  const response = await fetch(session.baseURL + route, {
    method,
    headers: {
      ...(session.token ? { authorization: `Bearer ${session.token}` } : {}),
      origin: new URL(web).origin,
      'content-type': 'application/json',
      ...extra,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(remote ? 120000 : 20000),
  });
  const result = await response.json();
  assert(response.ok, `${route}: ${response.status} ${JSON.stringify(result)}`);
  return result;
}

async function selectRuntime(page, session, runtimes, runtimeId) {
  assert(
    runtimes.some((runtime) => runtime.runtimeId === runtimeId && runtime.available),
    `${runtimeId} is unavailable.`
  );
  await page.evaluate(
    ({ namespace, runtimeId }) => {
      const key = `artis.preferences.v1:${namespace}`;
      const current = JSON.parse(localStorage.getItem(key) ?? '{"version":1}');
      localStorage.setItem(
        key,
        JSON.stringify({
          ...current,
          runtimeId,
          runtimeModelByRuntime: { ...current.runtimeModelByRuntime, [runtimeId]: { reasoning: 'low' } },
        })
      );
    },
    { namespace: session.namespace, runtimeId }
  );
}

// Store the actual annotation fields alongside the exact PNG. Exclude the
// full canvas snapshot, auth headers and duplicate base64 data from reports.
function recordSubmission(request, before, image, after) {
  const { clientRequestId, message, canvasElementIds, annotations } = request;
  const png = Buffer.from(request.annotationPreview, 'base64');

  report.submission = {
    before, after, payload: { clientRequestId, message, canvasElementIds, annotations },
    annotationPreview: { image, bytes: png.length, width: png.readUInt32BE(16), height: png.readUInt32BE(20) },
  };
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
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  const events = (await api(session, `/v1/runs/${run.runId}/history?all=true`, undefined, 'GET', headers)).events;
  const start = events.find(e => e.type === 'start');
  const end = events.findLast(e => e.type === 'end');

  if (start && end) {
    report.agent.durationMs = Date.parse(end.occurredAt) - Date.parse(start.occurredAt);
    report.agent.appliedAtMs = events.filter(e => e.payload?.content?.status === 'applied')
      .map(e => Date.parse(e.occurredAt) - Date.parse(start.occurredAt));
  }
  report.agent.errors = events.filter((event) => event.type === 'error').map((event) => event.payload);
  assert.equal(report.agent.status, 'completed', JSON.stringify(report.agent.errors));

  return events;
}

async function checkCardPreview(folder, payload, scrolled = false, file = 'numbered.png') {
  const { annotationPreview, annotations } = payload;
  assert.equal(annotations.schematic, false);
  assert(annotations.notes.every(note => !('frames' in note) && note.elementIds[0] === 'node-tour'));
  await writeFile(path.join(folder, scrolled ? 'scroll.png' : file), Buffer.from(annotationPreview, 'base64'));
  const colors = await page.evaluate(async encoded => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + encoded;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const first = new Set(), second = new Set();
    const pin = getComputedStyle(document.querySelector('.annotation-index')).backgroundColor.match(/\d+/g).map(Number);
    for (let i = 0; i < pixels.length; i += 4) {
      const bottom = i >= pixels.length / 2;
      // The selected artwork is tinted by the translucent region overlay.
      const colors = bottom ? second : first;
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      if (r === pin[0] && g === pin[1] && b === pin[2]) colors.add('pin');
      else if (r < 40 && g >= 90 && g <= 115 && b >= 70 && b <= 100) colors.add('green');
      else if (r > 180 && g >= 80 && g < 110 && b < 24) colors.add('orange');
      else if (r > 225 && g < 25 && b > 225) colors.add('magenta');
    }
    return [[...first], [...second]];
  }, annotationPreview);
  assert(colors.flat().includes('green'), 'The original green area must be visible in the preview.');
  if (scrolled) {
    assert(colors[0].includes('green') && colors[0].includes('pin'), 'Pin one belongs on the first viewport.');
    assert(colors[1].includes('orange') && colors[1].includes('pin'), 'Pin two belongs on the scrolled viewport.');
    assert(!colors.flat().includes('magenta'), 'The live page at submission must not replace either viewport.');
  }
}

async function checkPage(session, project, route, conversationId) {
  await api(session, route + '/runtime/__artis/files', [
    {
      path: 'output/tour/index.html',
      content:
        '<!doctype html><meta charset="utf-8"><style>body{margin:0;font-family:system-ui;background:#faf3df;padding:22px;color:#234d42}h1{font-size:34px}button{border:0;border-radius:30px;background:#186252;color:white;padding:13px 24px}</style><h1>夏日骑行</h1><p>7 月 19 日 · 西湖</p><button>立即报名</button>',
      expectedHash: null,
    },
    {
      path: 'works/tour.tsx',
      content: 'export default <Document id="tour" title="夏日骑行" src="output/tour/index.html" root="output/tour"/>;',
      expectedHash: null,
    },
  ]);
  await api(session, route + '/check', {});
  await api(session, route + '/accept', { submissionId: 'annotation-fixture' });
  const iframe = page.locator('iframe[src*="/v1/document-previews/"]').first();
  const folder = path.dirname(output);
  await iframe.waitFor();
  if (runtime) {
    const runtimes = (await api(session, '/v1/runtimes')).runtimes;
    await selectRuntime(page, session, runtimes, runtime);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await iframe.waitFor();
  }
  assert(await iframe.evaluate(node => !node.contentDocument && !node.sandbox.contains('allow-same-origin')));
  const original = await api(session, '/v1/projects/' + project.id + '/canvas');
  await page.locator('.canvas-left-toolbar [aria-pressed]').first().click();
  await page.locator('.annotation-layer').waitFor();
  let frame = await iframe.boundingBox();
  assert(frame);
  const note = async (a, b, message) => {
    await page.mouse.move(frame.x + a[0] * frame.width, frame.y + a[1] * frame.height);
    await page.mouse.down();
    if (b) await page.mouse.move(frame.x + b[0] * frame.width, frame.y + b[1] * frame.height, { steps: 10 });
    await page.mouse.up();
    const field = page.locator('.annotation-editor textarea');
    await field.fill(message);
    await field.press('Enter');
    await field.waitFor({ state: 'hidden' });
  };
  const frozen = count => page.waitForFunction(n => Object.keys(sessionStorage)
    .filter(key => key.startsWith('artis.annotations.') && !key.endsWith('.pending'))
    .flatMap(key => JSON.parse(sessionStorage[key])).filter(note => note.frames?.[0]?.hash).length === n, count);
  await note([0.34, 0.21], null, '把标题文字改成「湖边骑行」');
  await note([0.032, 0.42], [0.28, 0.61], '把报名按钮的背景色改成橙色 #ff8800');
  await frozen(2);
  assert.equal(await page.locator('.annotation-row').count(), 2);
  await page.screenshot({ path: path.join(folder, 'notes.png') });
  const drafts = await page.evaluate(() =>
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith('artis.annotations.'))
      .flatMap((key) => JSON.parse(sessionStorage[key]))
  );
  assert.equal(drafts.length, 2);
  assert(!JSON.stringify(drafts).includes('data:image/'));
  assert(drafts.every((note) => note.elementIds[0] === 'node-tour'));
  assert.equal(drafts[1].points.length, 4);
  assert(Math.abs(drafts[0].points[0][0] - 0.34) < 0.01);
  const before = await api(session, '/v1/projects/' + project.id + '/canvas');
  await page.locator('.annotation-pin').first().click();
  const editField = page.locator('.annotation-editor textarea');
  const revised = '切换工具后还要继续编辑的内容';
  await editField.fill(revised);
  await page.locator('.canvas-left-toolbar > button').nth(1).click();
  await page.locator('.annotation-resume').waitFor();
  await page.screenshot({ path: path.join(folder, 'resume.png') });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await iframe.waitFor();
  await page.locator('.annotation-resume .annotation-jump').click();
  assert.equal(await editField.inputValue(), revised);
  report.checks.editorRecovered = true;
  await page.keyboard.press('Escape');
  await page.locator('.annotation-editor').waitFor({ state: 'hidden' });
  assert.equal(
    await page
      .locator('.annotation-row')
      .first()
      .innerText()
      .then((text) => text.includes('湖边骑行')),
    true
  );
  await page.keyboard.press('Escape');
  await page.locator('.annotation-layer').waitFor({ state: 'hidden' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await iframe.waitFor();
  await page.locator('.annotation-list .annotation-row').nth(1).waitFor();
  const after = await api(session, '/v1/projects/' + project.id + '/canvas');
  assert.deepEqual(
    after.items.map((item) => item.id),
    before.items.map((item) => item.id)
  );
  assert.equal(before.contentHash, original.contentHash);
  report.checks.draftIsolatedFromCanvas = true;
  await page.locator('.annotation-jump').first().click();
  await page.locator('.annotation-editor textarea').waitFor();
  await page.screenshot({ path: path.join(folder, 'edit.png') });
  await page.keyboard.press('Escape');
  await page.locator('.annotation-editor').waitFor({ state: 'hidden' });
  if (runtime) {
    // Simulate the server accepting the run, but the page never receiving its response.
    const started = Promise.withResolvers();
    let posts = 0;

    await page.route('**/v1/runs', async (route) => {
      posts++;
      const request = route.request().postDataJSON();

      try {
        const response = await route.fetch({ timeout: 30000 });

        await route.abort('connectionreset');
        started.resolve({ request, response });
      } catch (error) {
        started.reject(error);
      }
    });
    await page.locator('.chat-pane .send-button').click();
    const { request, response } = await started.promise;
    const receipt = await api(
      session,
      `/v1/projects/${project.id}/conversations/${conversationId}/run-requests/${request.clientRequestId}`
    );

    assert.equal(receipt.run.runId, (await response.json()).run.runId);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await iframe.waitFor();
    await page.locator('.annotation-list.sent').waitFor();
    await page.locator('.chat-bottom-stack .annotation-row').first().waitFor({ state: 'hidden' });
    assert.equal(posts, 1);
    report.checks.lostAcknowledgement = true;
    assert(request.annotationPreview.startsWith('iVBORw0KGgo'));
    recordSubmission(request, 'notes.png', 'numbered.png', 'result.png');
    await checkCardPreview(folder, request);
    assert.equal(request.canvasElementIds.length, 1);
    assert.equal(request.annotations.notes.length, 2);
    assert.equal(request.attachments?.length ?? 0, 0);
    await waitForRun(session, response, runtime);
    await page.frameLocator('iframe[src*="/v1/document-previews/"]').first().getByText('湖边骑行', { exact: true }).waitFor();
    const result = page.frameLocator('iframe[src*="/v1/document-previews/"]').first();
    assert.equal(
      await result.getByText('立即报名', { exact: true }).evaluate((node) => getComputedStyle(node).backgroundColor),
      'rgb(255, 136, 0)'
    );
    await result.getByText('7 月 19 日 · 西湖', { exact: true }).waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await iframe.waitFor();
    await page.locator('.annotation-list.sent').waitFor();
    assert.equal(await page.locator('.annotation-list.sent .annotation-row').count(), 2);
    await page.waitForFunction(() => document.querySelector('.annotation-thumbnail img')?.naturalWidth > 0);
    const preview = await page.locator('.annotation-thumbnail img').evaluate(async (img) => {
      const blob = await (await fetch(img.src)).blob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      return bytes.toBase64();
    });
    assert.equal(preview, request.annotationPreview);
    await page.screenshot({ path: path.join(folder, 'result.png') });
    assert.equal(posts, 1);
    assert.equal(await page.locator('.annotation-list.sent').count(), 1);
    report.checks.singleSubmission = true;
    report.checks.historyPreviewMatches = true;
    report.checks.agent = true;
  } else {
    const uploads = [];
    const attempts = [];
    const lookups = [];
    page.on('request', (req) => {
      if (req.url().includes('/run-requests/')) lookups.push(new URL(req.url()).pathname.split('/').pop());
    });
    const summary = '保留日期与地点';
    const prompt = page.locator('.chat-pane textarea').last();

    await prompt.fill(summary);
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/files')) uploads.push(request.url());
    });
    await page.route('**/v1/runs', async (route) => {
      attempts.push(route.request().postDataJSON());
      await route.fulfill({ status: 409, json: { error: { code: 'UNAVAILABLE', message: 'Fixture' } } });
    });
    const doc = page.frameLocator('iframe[src*="/v1/document-previews/"]').first().locator('body');
    // The draft has been restored from fingerprints only. A changed page
    // must not be substituted, even if the work and item IDs are unchanged.
    await doc.evaluate(body => { body.style.background = '#ff00ff'; });
    await page.locator('.chat-pane .send-button:not(:disabled)').click();
    await page.locator('.annotation-row [role="alert"]').first().waitFor();
    assert.equal(attempts.length, 0);
    await doc.evaluate(body => { body.style.background = ''; });
    report.checks.changedViewBlocked = true;
    for (let i = 0; i < 2; ++i) {
      const pending = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/v1/runs'));
      await page.locator('.chat-pane .send-button:not(:disabled)').click();
      await pending;
      await page.locator('.chat-pane .send-button:not(:disabled)').waitFor();
      await page.locator('.annotation-list.sent').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('.chat-bottom-stack .annotation-row').count(), 2);
    }
    assert.deepEqual(attempts[0], attempts[1]);
    assert.equal(attempts[0].clientRequestId, attempts[1].clientRequestId);
    assert(attempts[0].annotationPreview.startsWith('iVBORw0KGgo'));
    recordSubmission(attempts[0], 'notes.png', 'numbered.png');
    await checkCardPreview(folder, attempts[0]);
    report.checks.sandboxCapture = true;
    assert.equal(attempts[0].annotations.notes.length, 2);
    assert.equal(uploads.length, 0);
    assert.deepEqual(lookups, [attempts[0].clientRequestId]);
    report.checks.retry = true;

    await page.reload({ waitUntil: 'domcontentloaded' });
    await iframe.waitFor();
    await page.locator('.chat-bottom-stack .annotation-row').nth(1).waitFor();
    assert.equal(await prompt.inputValue(), summary);
    const retry = page.locator('.chat-pane .send-button:not(:disabled)');
    await page.route('**/run-requests/*', (r) => r.abort(), { times: 1 });
    const lookupFailed = page.waitForEvent('requestfailed', (request) => request.url().includes('/run-requests/'));
    await retry.click();
    await lookupFailed;
    await retry.waitFor();
    assert.equal(attempts.length, 2);
    const retried = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/v1/runs'));
    await retry.click();
    await retried;
    await retry.waitFor();
    await page.locator('.annotation-list.sent').waitFor({ state: 'hidden' });
    assert.equal(attempts.length, 3);
    assert.equal(attempts[2].clientRequestId, attempts[0].clientRequestId);
    assert.deepEqual(lookups, Array(3).fill(attempts[0].clientRequestId));
    assert.deepEqual(attempts[2].annotations, attempts[0].annotations);
    report.checks.retryAfterReload = true;

    // A lost acknowledgement can leave the draft pending even though the
    // original run is already complete. No further POST is allowed.
    const confirmPrevious = () => page.route(
      '**/run-requests/*',
      (r) =>
        r.fulfill({
          json: {
            protocolVersion: 1,
            run: { projectId: project.id, conversationId: conversationId, status: 'completed', runId: 'recovered' },
          },
        }),
      { times: 1 }
    );
    await confirmPrevious();
    await retry.click();
    await page.locator('.chat-bottom-stack .annotation-row').first().waitFor({ state: 'hidden' });
    assert.equal(attempts.length, 3);
    report.checks.alreadyAccepted = true;

    await page.locator('.canvas-left-toolbar [aria-pressed]').first().click();
    await page.locator('.annotation-layer').waitFor();
    frame = await iframe.boundingBox();
    await note([0.34, 0.21], null, '调整标题');
    await frozen(1);
    await doc.evaluate(body => {
      const more = document.createElement('section');
      more.style.cssText = 'position:absolute;inset:100vh 0 auto;box-sizing:border-box;height:100vh;background:#faf3df;padding:22px';
      more.innerHTML = '<h1>活动报名</h1><p>集合地点 · 西湖断桥</p><button style="background:#cc5500">确认参加</button>';
      body.append(more);
      window.scrollTo(0, innerHeight);
    });
    await note([0.032, 0.42], [0.28, 0.61], '调整按钮');
    await frozen(2);
    await doc.evaluate(body => {
      window.scrollTo(0, 0);
      body.style.background = '#ff00ff';
    });
    const submitted = page.waitForResponse(r => r.url().endsWith('/v1/runs'));
    await retry.click();
    await submitted;
    await retry.waitFor();
    await page.locator('.annotation-list.sent').waitFor({ state: 'hidden' });
    await checkCardPreview(folder, attempts.at(-1), true);
    report.checks.frozenScroll = true;
    await doc.evaluate(body => {
      body.style.background = '';
      body.querySelector('section').remove();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.annotation-pin').last().click();
    await page.locator('.annotation-snapshot image').waitFor();
    assert.equal(await page.locator('.annotation-pin').count(), 1);
    const field = page.locator('.annotation-editor textarea');
    await field.fill('保留标题和时间，只调整报名按钮的背景色与按钮中的文字排版。');
    const popover = await page.locator('.annotation-editor').boundingBox();
    const area = await page.locator('.annotation-outline.editing polygon').boundingBox();
    assert(
      popover.y + popover.height <= area.y ||
        popover.y >= area.y + area.height ||
        popover.x >= area.x + area.width ||
        popover.x + popover.width <= area.x
    );
    assert(popover.x >= 0 && popover.x + popover.width <= 390);
    await page.screenshot({ path: path.join(folder, 'narrow.png') });
    await field.press('Enter');
    await page.locator('.mobile-switcher button').last().click();
    await page.locator('.annotation-row .icon-button').last().click();
    assert.equal(await page.locator('.annotation-row').count(), 1);
    await page.evaluate(() => {
      document.documentElement.dir = 'rtl';
      document.documentElement.dataset.theme = 'dark';
    });
    await page.screenshot({ path: path.join(folder, 'rtl.png') });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    report.checks.narrowRTL = true;
    await page.locator('.annotation-row .icon-button').last().click();
    await page.setViewportSize({ width: 1366, height: 850 });
    await page.evaluate(() => {
      document.documentElement.dir = 'ltr';
    });
    // A custom viewer can decline the request or try to send a URL.
    // Neither is a valid bitmap and no network request should follow.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await doc.evaluate(() => {
      window.addEventListener('message', event => {
        if (event.data?.type === 'artis.capture.v1') {
          event.stopImmediatePropagation();
          event.ports[0].postMessage('https://invalid.example/view.png');
        }
      }, true);
    });
    let fetched = false;
    await page.route('https://invalid.example/**', route => { fetched = true; return route.abort(); });
    await page.locator('.canvas-left-toolbar [aria-pressed]').first().click();
    await page.locator('.annotation-layer').waitFor();
    frame = await iframe.boundingBox();
    await note([0.34, 0.21], null, '检查标题');
    await page.locator('.annotation-list small').first().waitFor();
    const fallback = page.waitForResponse(r => r.url().endsWith('/v1/runs'));
    await retry.click();
    const outline = (await fallback).request().postDataJSON();
    assert.equal(outline.annotations.schematic, true);
    assert.equal(fetched, false);
    await retry.waitFor();
    await page.locator('.annotation-list.sent').waitFor({ state: 'hidden' });
    await page.locator('.annotation-row .icon-button').last().click();
    report.checks.viewerFallback = true;
    const tour = async () => (await api(session, route + '/runtime/__artis/state')).works.find(w => w.workId === 'tour');
    const html = await tour();
    await api(session, route + '/runtime/__artis/files', [
      { path: 'output/notes.md', content: '# Riding instructions', expectedHash: null },
      { path: 'works/tour.tsx', content: 'export default <Document id="tour" src="output/notes.md" />;',
        expectedHash: html.generation.sources.find(file => file.path === 'works/tour.tsx').hash },
    ]);
    await api(session, route + '/check', {});
    await api(session, route + '/accept', { submissionId: 'markdown-card-test' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const heading = page.locator('.markdown-reader h1').first();
    await heading.waitFor();
    await heading.evaluate(el => { el.style.backgroundColor = '#186252'; el.style.color = 'white'; });
    await page.locator('.canvas-left-toolbar [aria-pressed]').first().click();
    await page.locator('.annotation-layer').waitFor();
    frame = await heading.boundingBox();
    await note([0.5, 0.5], null, '调整标题字号');
    const sent = page.waitForResponse(r => r.url().endsWith('/v1/runs'));
    await retry.click();
    const markdown = (await sent).request().postDataJSON();
    await checkCardPreview(folder, markdown, false, 'markdown.png');
    await retry.waitFor();
    await page.locator('.annotation-list.sent').waitFor({ state: 'hidden' });
    await page.locator('.annotation-row .icon-button').last().click();
    report.checks.domCard = true;
    const work = await tour();
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 320;
      const context = canvas.getContext('2d');
      context.fillStyle = '#216dad';
      context.fillRect(0, 0, 480, 320);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await api(session, route + '/runtime/__artis/files', [
      { path: 'output/sky.png', content: png, encoding: 'base64', expectedHash: null },
      {
        path: 'works/tour.tsx',
        content: 'export default <Image id="tour" src="output/sky.png" />;',
        expectedHash: work.generation.sources.find((file) => file.path === 'works/tour.tsx').hash,
      },
    ]);
    await api(session, route + '/check', {});
    await api(session, route + '/accept', { submissionId: 'native-test' });
    await iframe.waitFor({ state: 'detached' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const toggle = page.locator('.canvas-left-toolbar [aria-pressed]').first();
    await toggle.click();
    const layer = page.locator('.annotation-layer');
    await layer.click({ position: await layer.evaluate((node) => ({ x: node.clientWidth / 2, y: node.clientHeight / 2 })) });
    await page.locator('.annotation-editor textarea').fill('调浅这一块');
    await page.locator('.annotation-editor textarea').press('Enter');
    const pending = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/v1/runs'));
    await page.locator('.chat-pane .send-button:not(:disabled)').click();
    const payload = (await pending).request().postDataJSON();
    const image = Buffer.from(payload.annotationPreview, 'base64');

    assert(image.length > 100);
    await writeFile(path.join(folder, 'native.png'), image);
    assert.equal(uploads.length, 0);
    assert.equal(payload.annotations.notes[0].elementIds[0], 'node-tour');
    assert.equal(payload.annotations.schematic, false);
    report.checks.native = true;

    await retry.waitFor();
    await page.locator('.annotation-list.sent').waitFor({ state: 'hidden' });
    const fileInput = page.locator('.chat-pane input[type=file]').first();
    const files = Array.from({ length: 8 }, (_, i) => ({
      name: 'ref-' + i + '.txt', mimeType: 'text/plain', buffer: Buffer.from('file ' + i),
    }));
    const feedback = page.locator('.chat-pane .composer-feedback[role=alert]');
    const fileChips = page.locator('.chat-pane .composer-attachments > span');
    const pendingCount = attempts.length;
    const draftCount = await page.locator('.chat-bottom-stack .annotation-row').count();

    // A receipt for an earlier submission cannot consume a newly selected file.
    await fileInput.setInputFiles([files[0]]);
    await confirmPrevious();
    await retry.click();
    await feedback.filter({ hasText: '尚未发送' }).waitFor();
    assert.equal(await fileChips.count(), 1);
    assert.equal(await page.locator('.chat-bottom-stack .annotation-row').count(), draftCount);
    assert.equal(attempts.length, pendingCount);
    assert.equal(uploads.length, 0);
    report.checks.changedDraftRetained = true;

    const resolvedLookups = lookups.length;
    await fileInput.setInputFiles(files.slice(1));
    await retry.click();
    await feedback.filter({ hasText: '最多 7 个' }).waitFor();
    assert.equal(await fileChips.count(), 8);
    assert.equal(uploads.length, 0);
    assert.equal(attempts.length, pendingCount);
    assert.equal(lookups.length, resolvedLookups);
    report.checks.limitBeforeUpload = true;

    await fileChips.last().locator('button').click();
    const changed = page.waitForResponse(r => r.url().endsWith('/v1/runs'));
    await retry.click();
    const next = (await changed).request().postDataJSON();
    assert.equal(uploads.length, 7);
    assert.equal(next.attachments.length, 7);
    assert(next.annotationPreview);
    assert.notEqual(next.clientRequestId, payload.clientRequestId);
    assert.equal(lookups.length, resolvedLookups);
    report.checks.correctedDraftSent = true;
  }
}

async function checkVision(session, route) {
  const folder = path.dirname(output);
  const png = await page.evaluate(() => {
    const drawCode = () => Array.from({ length: 5 }, () => '23456789'[Math.floor(Math.random() * 8)]).join('');
    const left = drawCode();
    let right = drawCode();
    while (left === right) right = drawCode();
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#faf5eb';
    ctx.fillRect(0, 0, 480, 320);
    for (const [i, code] of [left, right].entries()) {
      ctx.fillStyle = i ? '#23634b' : '#393a91';
      ctx.fillRect(16 + i * 236, 32, 212, 256);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 48px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(code, 122 + i * 236, 185);
    }
    return { data: canvas.toDataURL('image/png').split(',')[1], expected: [right, left] };
  });
  await api(session, route + '/runtime/__artis/files', [
    { path: 'output/card.png', expectedHash: null, encoding: 'base64', content: png.data },
    { path: 'works/card.tsx', expectedHash: null, content: 'export default <Image id="card" src="output/card.png"/>;' },
  ]);
  await api(session, route + '/check', {});
  await api(session, route + '/accept', { submissionId: 'read-pins' });
  await selectRuntime(page, session, (await api(session, '/v1/runtimes')).runtimes, runtime);
  // Check asset access before asking the agent to interpret any pixels.
  const loaded = page.waitForResponse((r) => new URL(r.url()).pathname.includes('/resources/') && r.status() === 200);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await loaded;
  await page.locator('.canvas-left-toolbar [aria-pressed]').first().click();
  const layer = page.locator('.annotation-layer');
  await layer.waitFor();
  const { width, height } = await layer.boundingBox();
  // Mark the right block first. Neither the text nor the file name contains the codes.
  const dx = Math.min(width * 0.14, height * 0.19);
  for (const sign of [1, -1]) {
    await layer.click({ position: { x: width / 2 + sign * dx, y: height / 2 - dx * 0.55 } });
    const field = page.locator('.annotation-editor textarea');
    await field.fill('读取这个标注所在色块里的五位数字。');
    await field.press('Enter');
    await field.waitFor({ state: 'hidden' });
  }
  await page
    .locator('.chat-pane textarea')
    .last()
    .fill('请用 view_image 打开本轮提供的 scratch/previews 标注图，按标注 1、2 的顺序只回复两个五位数字，用空格分隔。请保留作品不变。');
  await page.screenshot({ path: path.join(folder, 'image-notes.png') });
  await page.locator('.annotation-row').nth(1).waitFor();
  const pending = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/v1/runs'));
  await page.locator('.chat-pane .send-button:not(:disabled)').click();
  const submission = await pending;
  const request = submission.request().postDataJSON();
  assert.equal(request.annotations.notes.length, 2);
  assert.equal(request.annotations.schematic, false);
  assert.deepEqual(request.canvasElementIds, ['node-card']);
  assert(request.annotations.notes[0].points[0][0] > 0.5 && request.annotations.notes[1].points[0][0] < 0.5);
  await writeFile(path.join(folder, 'numbered.png'), Buffer.from(request.annotationPreview, 'base64'));
  recordSubmission(request, 'image-notes.png', 'numbered.png', 'image-result.png');
  const events = await waitForRun(session, submission, runtime);
  const answer = events
    .filter((e) => e.payload?.type === 'text_delta')
    .map((e) => e.payload.delta)
    .join('');
  report.vision = { expected: png.expected, read: answer.match(/\b[0-9]{5}\b/g)?.slice(-2) ?? [] };
  await page.screenshot({ path: path.join(folder, 'image-result.png') });
  assert.deepEqual(report.vision.read, report.vision.expected);
  report.checks.pinOrder = true;
}

try {
  await mkdir(path.dirname(output), { recursive: true });
  const first = remote ? undefined : await start();
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1366, height: 850 } });
  page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(remote ? 45000 : 10000);
  page.on('pageerror', (error) => errors.push(redact(error.message)));
  await page.goto(first?.ready.launchURL ?? web, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('button', { name: /New project|新建项目/i })
    .first()
    .waitFor();
  const created = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/v1/projects')
  );
  await page
    .getByRole('button', { name: /New project|新建项目/i })
    .first()
    .click();
  const { project } = await (await created).json();
  await page.locator('.app-shell canvas').first().waitFor();
  const session = await connection();
  report.projectId = project.id;
  const { conversations } = await api(session, `/v1/projects/${project.id}/conversations`);
  const route = `/v1/projects/${project.id}/code-workspaces/${conversations[0].id}`;
  const opened = await api(session, route, {});

  if (remote) {
    assert.equal(opened.workspace.provider, 'opensandbox');
    const state = await api(session, route + '/runtime/__artis/state');
    assert.equal(state.workspaceId, opened.workspace.id);
    report.workspaceId = state.workspaceId;
    report.checks.remoteWorkspace = true;
  }

  if (vision) await checkVision(session, route);
  else await checkPage(session, project, route, conversations[0].id);

  if (remote) {
    const remaining = await api(session, route + '/runtime/__artis/source-files?directory=scratch%2Fpreviews');
    assert.deepEqual(remaining, [], 'Temporary annotations must be removed after the run.');
    report.checks.temporaryPreviewReleased = true;
  }
  const other = await api(session, `/v1/projects/${project.id}/conversations`, {
    protocolVersion: 1,
    title: 'Check inputs',
    titleSource: 'user',
  });
  const anotherRoute = `/v1/projects/${project.id}/code-workspaces/${other.conversation.id}`;

  await api(session, anotherRoute, {});
  for (const workspace of [route, anotherRoute]) {
    const { inputs } = await api(session, workspace + '/runtime/__artis/context?view=inputs');
    assert(!inputs.some((input) => input.names.includes('artis-annotations.png')));
  }
  if (!runtime) {
    report.alignment = {};
    const request = (route, body, method) => api(session, route, body, method);
    for (const theme of ['light', 'dark']) {
      report.alignment[theme] = await checkAlignment(page, request, path.dirname(output), theme);
    }
    report.checks.alignment = true;
  }
  report.checks.previewIsMessageOnly = true;
  report.checks.notes = true;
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
  server?.closeAllConnections();
  server?.close();
  await rm(directory, { recursive: true, force: true });
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report));
}
