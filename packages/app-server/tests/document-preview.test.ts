import { afterEach, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { LocalWorkspaceProvider } from '@galacean/artis-workspace/node';
import type { WorkspaceProvider } from '@galacean/artis-workspace/node';
import { WorkspaceClient } from '@galacean/artis-workspace/client';
import { describeDocument } from '@galacean/artis-app-protocol';
import { startAppServer } from '../src/server.js';
import type { AppServer } from '../src/server.js';
import { AppClient } from '../../app-client/src/client.js';
import { createProjectDocumentResources } from '../../app-client/src/renderer/index.js';
import { AppTransport } from '../../app-client/src/transport.js';
import { DocumentPreviews } from '../src/workspaces/document-preview.js';

let server: AppServer | undefined;
let directory: string | undefined;

afterEach(async () => { try { await server?.close(); } finally { server = undefined; if (directory) { await rm(directory, { recursive: true, force: true }); directory = undefined; } } });

it('serves immutable relative files from objects with a document-scoped capability', async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'artis-document-preview-'));
  const local = new LocalWorkspaceProvider(identity => path.join(directory!, 'workspaces', identity.workspaceId));
  let stopped = false;
  const provider: WorkspaceProvider = {
    open: identity => local.open(identity), ensureRuntime: workspace => local.ensureRuntime(workspace), inspect: runtime => local.inspect(runtime),
    stopRuntime: runtime => stopped ? Promise.resolve() : local.stopRuntime(runtime), close: () => stopped ? Promise.resolve() : local.close(),
  };

  server = await startAppServer({ dataDirectory: directory, defaultWorkspaceProvider: 'local', accessPolicy: () => (req, res, next) => { if (req.headers.authorization !== 'Bearer owner') { res.sendStatus(401); } else { next(); } }, configure: () => ({ workspaceProviders: { local: provider }, runtimes: [] }) });
  const transport = new AppTransport({ baseURL: server.url, getAccessToken: () => 'owner' });
  const client = new AppClient(transport);
  const { project } = await client.createProject({ titleSource: 'user', title: 'HTTP document' });
  const { conversation } = await client.createConversation(project.id, { titleSource: 'user', title: 'Files' });
  const route = `/v1/projects/${project.id}/code-workspaces/${conversation.id}`;
  const opened = await (await transport.fetch(route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
  const workspace = new WorkspaceClient({ ...opened.connection, baseUrl: transport.url(opened.connection.baseUrl) }, transport.fetch.bind(transport));
  const folder = path.join(opened.workspace.rootPath, 'output/site');

  await mkdir(folder, { recursive: true });
  const html = '<!doctype html><html><head><link rel="stylesheet" href="./style.css"><script type="module" src="./main.js"></script></head><body>Saved HTML</body></html>';

  await writeFile(path.join(folder, 'index.html'), html);
  await writeFile(path.join(folder, 'style.css'), 'body{color:green}');
  await writeFile(path.join(folder, 'main.js'), 'document.body.dataset.loaded="yes";');
  await workspace.putFile('works/site.tsx', null, new TextEncoder().encode('export default <Document id="site" src="output/site/index.html" root="output/site"/>;'));
  await workspace.check();
  expect((await transport.fetch(route + '/accept', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).ok).toBe(true);
  const get = async () => {
    const item = (await client.getCanvas(project.id)).items[0];
    const metadata = item.extension?.artisWorkspace as { source: string; resources: { path: string; hash: string }[] };

    return { item, metadata, preview: await client.createDocumentPreview(project.id, item.id!, metadata.source, metadata.resources.map(file => ({ path: file.path, hash: file.hash }))) };
  };
  const first = await get();
  const descriptor = await client.getDocument(project.id, first.item.id!);

  expect(descriptor).toEqual(describeDocument(first.item));
  const resources = createProjectDocumentResources(client, project.id, descriptor);

  expect(await resources.readText(descriptor.entry)).toBe(html);
  expect(await resources.previewURL?.()).toBe(first.preview.entryURL);
  await expect(resources.readBytes('output/another-project.html')).rejects.toThrow('not declared');
  await expect(new AppClient(server.url).getDocument(project.id, first.item.id!)).rejects.toMatchObject({ status: 401 });
  await expect(client.getDocument(project.id, 'missing')).rejects.toMatchObject({ status: 404 });
  const response = await fetch(first.preview.entryURL);

  expect(response.status).toBe(200);
  expect(await response.text()).toBe(html);
  expect(response.headers.get('content-security-policy')).toContain('sandbox allow-scripts');
  expect(response.headers.get('content-security-policy')).not.toContain('allow-same-origin');
  expect(response.headers.get('content-security-policy')).toContain(first.preview.entryURL.slice(0, first.preview.entryURL.indexOf('output/site/')));
  const navigation = await fetch(first.preview.entryURL, { headers: { 'sec-fetch-dest': 'iframe', 'if-none-match': response.headers.get('etag')! } });

  expect(navigation.headers.get('content-security-policy')).toEqual(response.headers.get('content-security-policy'));
  expect(navigation.headers.get('cache-control')).toBe('no-store');
  expect(navigation.headers.has('etag')).toBe(false);
  expect(navigation.headers.get('vary')).toContain('Sec-Fetch-Dest');
  const entry = await navigation.text();

  expect(entry.startsWith(html)).toBe(true);
  expect(entry).toContain('artis.capture.v1');
  const module = await fetch(first.preview.entryURL + '?__artis_capture=v1');

  expect(module.headers.get('content-type')).toContain('javascript');
  expect(await module.text()).toContain('snapdom');
  const cssURL = new URL('style.css', first.preview.entryURL);
  const css = await fetch(cssURL, { headers: { origin: 'null' } });

  expect(css.headers.get('access-control-allow-origin')).toBe('*');
  expect(css.headers.get('content-type')).toContain('text/css');
  expect(await css.text()).toBe('body{color:green}');
  expect((await fetch(cssURL, { method: 'HEAD' })).status).toBe(200);
  expect((await fetch(cssURL, { headers: { range: 'bytes=0-3' } })).status).toBe(206);
  expect((await fetch(cssURL, { headers: { 'if-none-match': css.headers.get('etag')! } })).status).toBe(304);
  expect((await fetch(new URL('missing.js', first.preview.entryURL))).status).toBe(404);
  expect((await fetch(new URL('../../works/site.tsx', first.preview.entryURL))).status).toBe(404);
  expect((await fetch(cssURL, { method: 'PUT', body: 'overwritten' })).status).toBe(405);
  expect((await fetch(server.url + '/v1/projects')).status).toBe(401);
  const invalid = new URL(first.preview.entryURL);

  invalid.pathname = invalid.pathname.replace(/document-previews\/[\w-]+/, 'document-previews/' + 'x'.repeat(43));
  expect((await fetch(invalid)).status).toBe(401);
  expect((await fetch(invalid.href + '?__artis_capture=v1')).status).toBe(401);
  await writeFile(path.join(folder, 'style.css'), 'body{color:blue}');
  await workspace.check();
  await transport.fetch(route + '/accept', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  const second = await get();

  expect((await client.getDocument(project.id, first.item.id!)).contentHash).not.toBe(descriptor.contentHash);
  expect(second.preview.snapshotId).not.toBe(first.preview.snapshotId);
  expect(await (await fetch(cssURL)).text()).toBe('body{color:green}');
  expect(await (await fetch(new URL('style.css', second.preview.entryURL))).text()).toBe('body{color:blue}');
  expect(await (await fetch(second.preview.entryURL)).text()).toBe(html);
  await expect(client.createDocumentPreview(project.id, first.item.id!, first.metadata.source, first.metadata.resources)).rejects.toMatchObject({ code: 'DOCUMENT_STALE' });
  await local.close();
  stopped = true;
  await rm(path.join(directory, 'workspaces'), { force: true, recursive: true });
  expect(await (await fetch(new URL('main.js', second.preview.entryURL))).text()).toContain('dataset.loaded');
  expect(await readFile(path.join(directory, 'objects', second.metadata.resources[0].hash.slice(0, 2), second.metadata.resources[0].hash))).toBeDefined();
}, 45000);

it('expires capabilities and binds them to one complete snapshot', () => {
  let now = 1000;
  const previews = new DocumentPreviews(() => now, 100);
  const snapshot = { projectId: 'P', entry: 'output/index.html', files: [{ path: 'output/index.html', hash: 'a'.repeat(64), size: 1, mediaType: 'text/html' }] };
  const result = previews.issue(snapshot, { baseURL: 'https://app.test/proxy', entry: snapshot.entry, files: snapshot.files });
  const token = new URL(result.entryURL).pathname.split('/')[4];

  expect(previews.resolve(token, result.snapshotId, snapshot.entry).file.hash).toBe('a'.repeat(64));
  expect(() => previews.resolve(token, 'b'.repeat(64), snapshot.entry)).toThrow('expired');
  now += 101;
  expect(() => previews.resolve(token, result.snapshotId, snapshot.entry)).toThrow('expired');
});
