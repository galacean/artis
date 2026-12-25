import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { option, appURL as resolveAppURL } from './options.mjs';
import { launchBrowser } from './browser.mjs';
import { modelFixture } from './model-fixtures.mjs';

// Uses the actual Vite modules, renderer registry and sandbox; no model/API calls.
const root = fileURLToPath(new URL('../..', import.meta.url));
const appURL = resolveAppURL();
const out = path.resolve(option('out') ?? '/tmp/artis-model-preview');
const report = { passed: false, modelCalled: false, checks: {}, screenshots: [] };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
let browser;
let page;
const temporary = await mkdtemp(path.join(root, 'packages/document-renderers/.viewer-accept-'));
await mkdir(out, { recursive: true });

async function screenshot(name, locator = page) {
  const file = path.join(out, name + '.png');
  await locator.screenshot({ path: file });
  report.screenshots.push(file);
}
async function mount(name, mode = 'model', { viewer, locale = 'zh-CN', clipName } = {}) {
  let bytes = modelFixture(name);
  if (clipName) {
    const gltf = JSON.parse(bytes.toString('utf8'));
    gltf.animations[1].name = clipName;
    bytes = Buffer.from(JSON.stringify(gltf));
  }
  await page.evaluate(async ({ name, base64, mode, viewer, sourceRoot, locale }) => {
    const source = relative => '/@fs' + sourceRoot + '/' + relative;
    window.__modelAcceptanceCleanup?.();
    document.querySelector('#model-acceptance')?.remove();
    const container = document.createElement('div');
    container.id = 'model-acceptance';
    container.style.cssText = 'position:fixed;inset:24px auto auto 24px;width:640px;height:440px;z-index:100000;';
    document.body.append(container);
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const controller = new AbortController();
    const mediaType = name.endsWith('.glb') ? 'model/gltf-binary' : 'model/gltf+json';
    const context = {
      locale, signal: controller.signal,
      document: { documentId: 'accept-model', revision: 1, contentHash: 'fixture', title: name, mediaType, entry: name, files: [{ path: name, size: bytes.length, sha256: 'fixture' }] },
      resources: { url: () => 'data:application/octet-stream;base64,' + base64, readBytes: async () => bytes, readText: async () => new TextDecoder().decode(bytes) },
    };
    if (mode === 'external') {
      const json = JSON.parse(new TextDecoder().decode(bytes));
      const geometry = Uint8Array.from(atob(json.buffers[0].uri.split(',')[1]), char => char.charCodeAt(0));
      const pixel = document.createElement('canvas'); pixel.width = pixel.height = 2;
      const brush = pixel.getContext('2d'); brush.fillStyle = '#00ff00'; brush.fillRect(0, 0, 2, 2);
      const texture = Uint8Array.from(atob(pixel.toDataURL('image/png').split(',')[1]), char => char.charCodeAt(0));
      json.buffers[0].uri = './geometry/mesh.bin';
      json.images = [{ uri: './textures/color.png' }]; json.textures = [{ source: 0 }];
      json.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 };
      const entry = 'output/triangle/scene.gltf';
      const files = new Map([[entry, new TextEncoder().encode(JSON.stringify(json))], ['output/triangle/geometry/mesh.bin', geometry], ['output/triangle/textures/color.png', texture]]);
      context.document.entry = entry;
      context.document.files = [...files].map(([path, data]) => ({ path, size: data.length, sha256: 'fixture' }));
      window.__modelAcceptanceReads = [];
      context.resources.readBytes = async path => { window.__modelAcceptanceReads.push(path); if (!files.has(path)) throw new Error('Unknown fixture file: ' + path); return files.get(path); };
    }
    const { mountDocument, mountDocumentView, DocumentRendererRegistry } = await import(source('packages/app-client/src/renderer/index.ts'));
    let cleanup;
    if (mode === 'viewer') {
      const { packageRenderer } = await import(source('apps/web/src/features/code-workspace/plugin-package.ts'));
      const { script, ...renderer } = viewer.contributes.renderers[0];
      const plugin = packageRenderer({ getPluginRenderer: async () => ({ script }) }, 'user-example', viewer.version, { ...renderer, hash: 'test' }, locale, viewer.locales);
      cleanup = await mountDocumentView(container, await (await plugin.load()).render(context));
    } else if (mode === 'invalid') {
      const { createBuiltinDocumentRenderers } = await import(source('packages/document-renderers/src/index.ts'));
      const registry = new DocumentRendererRegistry();
      for (const plugin of createBuiltinDocumentRenderers()) registry.register(plugin);
      context.resources.readBytes = async () => new Uint8Array([1, 2, 3]);
      cleanup = mountDocument(container, registry, context);
    } else {
      const { modelDocumentView } = await import(source('packages/document-renderers/src/model.ts'));
      cleanup = await mountDocumentView(container, modelDocumentView(context));
    }
    window.__modelAcceptanceCleanup = () => { controller.abort(); cleanup(); };
  }, { name, base64: bytes.toString('base64'), mode, viewer, sourceRoot: root, locale });
}

// This acceptance script requires a local Vite development server.
try {
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1280, height: 900 } });
  page = await context.newPage();
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async base => {
    window.__modelSource = relative => '/@fs' + base + '/' + relative;
    await import(window.__modelSource('packages/document-renderers/src/styles.css'));
  }, root);
  const network = [];
  page.on('request', request => { if (/cdn\.jsdelivr\.net|unpkg\.com/.test(request.url())) network.push(request.url()); });
  for (const name of ['triangle.glb', 'triangle.gltf', 'triangle-animated.glb', 'triangle-animated.gltf']) {
    await mount(name);
    const canvas = page.locator('#model-acceptance canvas');
    await canvas.waitFor();
    // Read the browser-painted screenshot, including idle renderers whose WebGL
    // drawing buffer is intentionally not preserved after compositing.
    const pixels = await page.evaluate(async base64 => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let visible = 0;
      for (let index = 0; index < data.length; index += 4) {
        if (Math.abs(data[index] - data[0]) + Math.abs(data[index + 1] - data[1]) + Math.abs(data[index + 2] - data[2]) > 30 && data[index + 2] > data[index] + 20) visible++;
      }
      image.close();
      return visible / (canvas.width * canvas.height);
    }, (await canvas.screenshot()).toString('base64'));
    assert(pixels > 0.01, `${name} produced no lit cyan pixels (${pixels}).`);
    if (name.includes('animated')) {
      const before = hash(await canvas.screenshot());
      await page.waitForTimeout(350);
      assert.notEqual(hash(await canvas.screenshot()), before, 'Playing model must change pixels.');
      await page.getByRole('button', { name: '暂停', exact: true }).click();
      await page.mouse.move(1100, 800);
      const paused = hash(await canvas.screenshot());
      await page.waitForTimeout(350);
      assert.equal(hash(await canvas.screenshot()), paused, 'Paused model must keep the same frame.');
      await page.getByRole('button', { name: '播放', exact: true }).click();
      await page.waitForTimeout(350);
      assert.notEqual(hash(await canvas.screenshot()), paused, 'Play must resume the animation.');
      await page.getByRole('button', { name: '暂停', exact: true }).click();
      await page.getByRole('button', { name: '下一段动画' }).click();
      assert.equal(await page.locator('#model-acceptance [role=status]').textContent(), 'Vertical');
    } else {
      assert.equal(await page.locator('#model-acceptance [role=status]').textContent(), '模型无内置动画');
      assert.equal(await page.getByRole('button', { name: /^(播放|暂停)$/ }).count(), 0);
    }
    report.checks[name] = { visiblePixelRatio: pixels, animation: name.includes('animated') };
  }
  const canvas = page.locator('#model-acceptance canvas');
  await page.mouse.move(320, 180);
  const initial = hash(await canvas.screenshot());
  await page.mouse.down(); await page.mouse.move(400, 230, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(600);
  assert.notEqual(hash(await canvas.screenshot()), initial);
  await page.mouse.wheel(0, 300); await page.waitForTimeout(600);
  const zoomed = hash(await canvas.screenshot());
  await page.getByRole('button', { name: '重置视角' }).click(); await page.waitForTimeout(600);
  assert.notEqual(hash(await canvas.screenshot()), zoomed);
  report.checks.orbitZoomAndReset = true;
  await screenshot('model-desktop', page.locator('#model-acceptance'));
  const clipName = 'Horizontal and vertical · ' + 'AnimationWithoutSpaces'.repeat(12);
  await mount('triangle-animated.gltf', 'model', { locale: 'en', clipName });
  const model = page.locator('#model-acceptance');
  const bar = model.locator('.model-reader-toolbar');
  await model.evaluate(root => { root.style.width = '480px'; root.style.height = '320px'; });
  await screenshot('model-english', model);
  const next = bar.getByRole('button', { name: 'Next animation' });
  const initialHeight = (await canvas.boundingBox()).height;
  await next.focus();
  await page.keyboard.press('Enter');
  assert.equal(await bar.getByRole('status').getAttribute('title'), clipName);
  assert.equal(await bar.locator('.model-reader-counter').textContent(), '2 / 2');
  for (const width of [640, 480, 440, 320, 220, 160]) {
    await model.evaluate((root, width) => { root.style.width = width + 'px'; }, width);
    const layout = await bar.evaluate(toolbar => {
      const status = toolbar.querySelector('[role=status]');
      const buttons = [...toolbar.querySelectorAll('button')];
      return {
        singleRow: buttons.length === 3 && buttons.every(button => button.offsetTop === buttons[0].offsetTop),
        noOverflow: toolbar.scrollWidth <= toolbar.clientWidth,
        ellipsis: status.scrollWidth > status.clientWidth && getComputedStyle(status).textOverflow === 'ellipsis',
      };
    });
    assert.deepEqual(layout, { singleRow: true, noOverflow: true, ellipsis: true }, `Long animation at ${width}px`);
    assert.equal((await canvas.boundingBox()).height, initialHeight, 'Changing clips must not resize the viewport.');
    if (width === 480 || width === 320) await screenshot(`model-long-name-${width}`, model);
  }
  await next.click();
  assert.equal(await bar.getByRole('status').getAttribute('title'), 'Horizontal');
  report.checks.longClipNameAndKeyboard = true;
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
    const root = document.querySelector('#model-acceptance');
    root.dir = 'rtl'; root.style.width = '320px'; root.style.height = '300px';
  });
  await page.waitForTimeout(200);
  assert(await page.locator('#model-acceptance').evaluate(root => {
    const parent = root.getBoundingClientRect();
    return root.scrollWidth <= root.clientWidth && [...root.querySelectorAll('button')].every(button => {
      const box = button.getBoundingClientRect(); return box.left >= parent.left && box.right <= parent.right && box.bottom <= parent.bottom;
    });
  }));
  await screenshot('model-narrow-dark-rtl', page.locator('#model-acceptance'));
  report.checks.narrowDarkRTL = true;
  await mount('triangle.gltf', 'external');
  await page.locator('#model-acceptance canvas').waitFor();
  assert.deepEqual(await page.evaluate(() => window.__modelAcceptanceReads), ['output/triangle/scene.gltf', 'output/triangle/geometry/mesh.bin', 'output/triangle/textures/color.png']);
  const greenTexture = await page.evaluate(async base64 => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], { type: 'image/png' }));
    const surface = new OffscreenCanvas(image.width, image.height);
    const ctx = surface.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const [r, g, b] = ctx.getImageData(image.width / 2, image.height / 2, 1, 1).data;
    image.close();
    return g > 100 && g > r + 60 && g > b + 60;
  }, (await canvas.screenshot()).toString('base64'));
  assert(greenTexture, 'The relative PNG must appear on the mesh.');
  report.checks.declaredRelativeBufferAndPNGTexture = true;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mount('triangle-animated.glb');
  await page.getByRole('button', { name: '播放', exact: true }).waitFor();
  const still = hash(await page.locator('#model-acceptance canvas').screenshot());
  await page.waitForTimeout(300);
  assert.equal(hash(await page.locator('#model-acceptance canvas').screenshot()), still);
  report.checks.reducedMotionStartsPaused = true;
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mount('triangle.glb', 'invalid');
  await page.locator('#model-acceptance .document-attachment-download').waitFor();
  report.checks.invalidModelKeepsOriginalDownload = true;
  const entry = path.join(temporary, 'viewer.js');
  const manifest = path.join(temporary, 'manifest.json');
  const packaged = path.join(temporary, 'example.artis-plugin.json');
  // A third-party viewer still bundles local modules and reads the original GLB.
  await writeFile(path.join(temporary, 'glb.js'), `export function readMeshes(bytes) {
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (data.getUint32(0, true) !== 0x46546c67 || data.getUint32(16, true) !== 0x4e4f534a) throw new Error('Invalid GLB');
    return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + data.getUint32(12, true)))).meshes;
  }`);
  await writeFile(entry, `import { readMeshes } from './glb.js';
window.renderViewer = (root, file) => {
  root.textContent = 'GLB parsed: ' + readMeshes(file.bytes).length;
  root.dataset.fileKeys = Object.keys(file).sort().join(',');
};`);
  await writeFile(manifest, JSON.stringify({ apiVersion: 1, id: 'example', name: 'Offline Model', version: '1.0.0', description: 'Offline test', contributes: { renderers: [{ id: 'read', name: 'Offline Model', mediaTypes: ['model/gltf-binary'], sample: { name: 'triangle.glb', mediaType: 'model/gltf-binary', base64: modelFixture('triangle.glb').toString('base64') }, extensions: ['.glb'] }] } }));
  execFileSync(process.execPath, [
    path.join(root, 'packages/workspace/bin/artis-workspace'), 'pack-viewer',
    '--entry', entry, '--manifest', manifest, '--out', packaged,
  ]);
  const viewer = JSON.parse(await readFile(packaged, 'utf8'));
  await mount('triangle.glb', 'viewer', { viewer });
  const custom = page.frameLocator('#model-acceptance iframe');
  await custom.locator('main[data-file-keys]').waitFor();
  assert.match(await custom.locator('main').textContent(), /^GLB parsed: [1-9]/);
  assert.equal(await custom.locator('main').getAttribute('data-file-keys'), 'bytes,mediaType,name');
  assert.equal(await custom.locator('main').evaluate(() => { try { return !!parent.document; } catch { return false; } }), false);
  report.checks.bundledCustomViewerRunsWithoutCDNOrHostAccess = true;
  assert.equal(network.length, 0, network.join('\n'));
  report.checks.noCDNRequests = true;
  await page.evaluate(() => window.__modelAcceptanceCleanup());
  assert.equal(await page.locator('#model-acceptance canvas, #model-acceptance iframe').count(), 0);
  report.checks.unmountReleasesView = true;
  report.passed = true;
} catch (error) {
  report.error = error.stack ?? String(error); process.exitCode = 1;
  if (page) await screenshot('failure').catch(() => {});
} finally {
  await browser?.close();
  await rm(temporary, { recursive: true, force: true });
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report, null, 2));
}
