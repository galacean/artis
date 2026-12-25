import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { option, appURL as resolveAppURL } from './options.mjs';
import { launchBrowser } from './browser.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const appURL = resolveAppURL();
const out = path.resolve(option('out') ?? '/tmp/artis-viewer-packages');
const report = { passed: false, modelCalled: false, checks: {} };
const metadata = { apiVersion: 1, id: 'offline', name: 'Offline Viewer', version: '1.0.0', mediaTypes: ['text/plain'], extensions: ['.txt'] };
let browser;
let page;
let resourceRequests = 0;
const resources = createServer((_request, response) => { resourceRequests++; response.end('unexpected external resource'); });
await new Promise(resolve => resources.listen(0, '127.0.0.1', resolve));

try {
  await mkdir(out, { recursive: true });
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1280, height: 900 } });
  page = await context.newPage();
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async ({ root, metadata }) => {
    const moduleURL = file => '/@fs' + root + '/' + file;
    const { packageRenderer, readPluginPackage } = await import(moduleURL('apps/web/src/features/code-workspace/plugin-package.ts'));
    const { DocumentRendererRegistry, mountDocument } = await import(moduleURL('packages/app-client/src/renderer/index.ts'));
    const { translate: t } = await import(moduleURL('apps/web/src/shared/i18n/index.ts'));
    await import(moduleURL('packages/document-renderers/src/styles.css'));
    const target = document.createElement('section');

    target.id = 'viewer-acceptance';
    target.style.cssText = 'position:fixed;inset:20px auto auto 20px;width:560px;height:360px;z-index:100000;background:var(--panel)';
    document.body.append(target);
    const bytes = new TextEncoder().encode('Complete local viewer');
    const file = { documentId: 'fixture', revision: 1, contentHash: 'fixture', title: 'Viewer acceptance', mediaType: 'text/plain', entry: 'demo.txt', files: [{ path: 'demo.txt', size: bytes.length, sha256: 'fixture' }] };
    let stop = () => {};

    window.__viewerAcceptance = {
      readPluginPackage,
      dependencyMessage: t('settings:viewers.dependencyUnavailable'),
      mount(script) {
        stop();
        const registry = new DocumentRendererRegistry();
        const plugin = packageRenderer({ getPluginRenderer: async () => ({ script }) }, 'user-test', '1', { ...metadata, hash: 'test' }, 'zh-CN');

        registry.register(plugin);
        stop = mountDocument(target, registry, {
          document: file, locale: 'zh-CN',
          resources: { url: () => 'data:text/plain,original', readBytes: async () => bytes, readText: async () => new TextDecoder().decode(bytes) },
          attachmentLabels: { downloadOriginal: t('settings:viewers.downloadOriginal'), previewUnavailable: t('settings:viewers.previewUnavailable'), dependencyUnavailable: t('settings:viewers.dependencyUnavailable') },
        }, { rendererId: plugin.id });
      },
      stop() { stop(); },
    };
  }, { root, metadata });
  const host = page.locator('#viewer-acceptance');
  const mount = script => page.evaluate(script => window.__viewerAcceptance.mount(script), script);
  const currentFrame = () => host.frameLocator('iframe');
  const dependencyMessage = await page.evaluate(() => window.__viewerAcceptance.dependencyMessage);

  // Installation downloads a complete snapshot; the installed script never fetches its distribution URL.
  let downloads = 0;
  await page.route('https://distribution.test/viewer.json', async route => {
    downloads++;
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({apiVersion:1,id:'offline',version:'1',name:'Offline',description:'Reader',contributes:{renderers:[{id:'text',name:'Text',mediaTypes:['text/plain'],sample:{name:'test.txt',mediaType:'text/plain',text:'test'},script:'window.renderViewer = (root,file) => root.textContent = new TextDecoder().decode(file.bytes);'}]}}) });
  });
  const script = await page.evaluate(async () => (await window.__viewerAcceptance.readPluginPackage('https://distribution.test/viewer.json')).contributes.renderers[0].script);
  assert.equal(downloads, 1);
  await mount(script);
  await host.locator('iframe').waitFor();
  await currentFrame().getByText('Complete local viewer', { exact: true }).waitFor();
  assert.equal(downloads, 1);
  report.checks.packageURLIsDistributionOnly = true;
  await mount('window.renderViewer = async root => { root.textContent = await (await fetch("data:text/plain,embedded")).text(); };');
  await host.locator('iframe').waitFor();
  await currentFrame().getByText('embedded', { exact: true }).waitFor();
  report.checks.embeddedDataRemainsUsable = true;

  const computedURL = JSON.stringify(['http:', '', '127.0.0.1:' + resources.address().port, 'library']) + '.join("/")';
  await mount(`window.renderViewer = async root => { await fetch(${computedURL}); };`);
  await host.getByRole('alert').waitFor();
  assert.equal(await host.getByRole('alert').textContent(), dependencyMessage);
  assert.equal(await host.locator('iframe').count(), 0);
  assert.equal(await host.locator('a[download]').count(), 1);
  report.checks.startupDependencyFailureHasMessageAndOriginalDownload = true;

  for (const [name, load] of [
    ['fetch', `fetch(${computedURL}).catch(() => {});`],
    ['script', `const element=document.createElement('script');element.src=${computedURL};document.body.append(element);`],
    ['style', `const element=document.createElement('link');element.rel='stylesheet';element.href=${computedURL};document.head.append(element);`],
  ]) {
    await mount(`window.renderViewer = root => { const button=document.createElement('button');button.textContent='Load dependency';button.onclick=()=>{${load}};root.append(button); };`);
    await host.locator('iframe').waitFor();
    const frame = currentFrame();

    await frame.getByRole('button', { name: 'Load dependency' }).waitFor();
    await frame.getByRole('button', { name: 'Load dependency' }).press('Enter');
    await host.getByRole('alert').waitFor();
    assert.equal(await host.getByRole('alert').textContent(), dependencyMessage);
    assert.equal(await host.locator('a[download]').count(), 1);
    report.checks['late-' + name + '-failure'] = true;
  }
  assert.equal(resourceRequests, 0, 'The external resource server must receive no request.');
  report.checks.runtimeNetworkRemainsBlocked = true;
  await page.screenshot({ path: path.join(out, 'dependency-error.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await host.evaluate(element => { element.style.width = '350px'; element.dir = 'rtl'; document.documentElement.dataset.theme = 'dark'; });
  assert(await host.evaluate(element => element.scrollWidth <= element.clientWidth));
  await page.screenshot({ path: path.join(out, 'dependency-error-narrow-dark-rtl.png') });
  report.checks.narrowDarkRTL = true;
  await mount(`window.renderViewer = root => { const button=document.createElement('button');button.textContent='Fail';button.onclick=()=>Promise.reject(new Error('delayed'));root.append(button); };`);
  await host.locator('iframe').waitFor();
  await currentFrame().getByRole('button', { name: 'Fail', exact: true }).press('Enter');
  await host.getByRole('alert').waitFor();
  assert.notEqual(await host.getByRole('alert').textContent(), dependencyMessage);
  report.checks.lateRenderingErrorKeepsOriginalDownload = true;
  await page.evaluate(() => window.__viewerAcceptance.stop());
  assert.equal(await host.locator('iframe,a').count(), 0);
  report.checks.cleanupRemovesPreviewAndFallback = true;
  report.passed = true;
} catch (error) {
  report.error = error.stack ?? String(error);
  process.exitCode = 1;
  await page?.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
} finally {
  await browser?.close();
  resources.closeAllConnections();
  await new Promise(resolve => resources.close(resolve));
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report, null, 2));
}
