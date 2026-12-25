import { afterEach, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalWorkspaceProvider } from '@galacean/artis-workspace/node';
import { parseResourceReference } from '@galacean/artis-app-protocol';
import { startAppServer } from '../src/server.js';
import type { AppServer } from '../src/server.js';
import { AppClient } from '../../app-client/src/client.js';
import { AppTransport } from '../../app-client/src/transport.js';
import type { WorkspaceProjectHost } from '../src/workspaces/project-host.js';

let server: AppServer | undefined;
let directory: string | undefined;

afterEach(async () => { await server?.close(); if (directory) { await rm(directory, { recursive: true, force: true }); } });

it('persists mixed files, synchronizes references, protects active drafts and serves uploaded HTML without JSX', async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'artis-project-files-'));
  let host!: WorkspaceProjectHost;

  server = await startAppServer({
    dataDirectory: directory, defaultWorkspaceProvider: 'local',
    accessPolicy: () => (req, res, next) => { if (req.headers.authorization === 'Bearer owner') { next(); } else { res.sendStatus(401); } },
    configure: context => {
      host = context.workspaces;

      return { runtimes: [], workspaceProviders: { local: new LocalWorkspaceProvider(identity => path.join(directory!, 'workspaces', identity.workspaceId)) } };
    },
  });
  const transport = new AppTransport({ baseURL: server.url, getAccessToken: () => 'owner' });
  const client = new AppClient(transport);
  const { project } = await client.createProject({ titleSource: 'user', title: 'Materials' });
  const { conversation } = await client.createConversation(project.id, { titleSource: 'user', title: 'Files' });
  const upload = async (name: string, bytes: string | Uint8Array) => (await client.uploadProjectFile(project.id, new File([bytes as BlobPart], name))).asset;
  const original = await upload('需求说明.md', '# Requirements\nA login page');
  const second = await upload('需求说明.md', '# Different');

  expect(original.fileName).toBe('需求说明.md');
  expect(second.path).not.toBe(original.path);
  expect(host.find(project.id, conversation.id)).toBeUndefined();
  expect((await upload('unknown.xyz', new Uint8Array([0, 1, 2]))).mimeType).toBe('application/octet-stream');
  expect((await upload('empty.txt', '')).size).toBe(0);
  expect((await upload('fake.pdf', 'not a PDF')).mimeType).toBe('application/octet-stream');
  const workspace = await host.open(project.id, conversation.id);
  const input = host.inputPath(project.id, original.path);

  await expect(readFile(path.join(workspace.rootPath!, input))).rejects.toMatchObject({ code: 'ENOENT' });
  await host.prepareRun(project.id, conversation.id, 'run-test');
  expect(await host.deliverInput(project.id, conversation.id, 'run-test', original.path)).toBe(input);
  expect(await readFile(path.join(workspace.rootPath!, input), 'utf8')).toContain('Requirements');
  const late = await upload('late.txt', 'late input');
  const latePath = host.inputPath(project.id, late.path);

  await expect(readFile(path.join(workspace.rootPath!, latePath))).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await host.deliverInput(project.id, conversation.id, 'run-test', late.path)).toBe(latePath);
  await writeFile(path.join(workspace.rootPath!, input), 'my draft');
  host.releaseRun(project.id, conversation.id, 'run-test');
  await upload('new.txt', 'new data');
  expect(await readFile(path.join(workspace.rootPath!, input), 'utf8')).toBe('my draft');
  const html = await upload('demo.html', '<!doctype html><h1>Saved file</h1><script>document.body.dataset.ready="yes"</script>');
  const resource = parseResourceReference(html.path)!;
  const entry = host.inputPath(project.id, html.path);
  const saved = await client.getCanvas(project.id);
  const response = await transport.fetch(`/v1/projects/${project.id}/canvas`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    protocolVersion: 1, mutationId: 'file-card', expectedVersion: saved.version, expectedHash: saved.contentHash,
    items: [{ id: 'file-card', type: 'card', name: html.fileName, extension: { artisFile: html }, property: { cardType: 'artis.document', width: 480, height: 320 } }],
  }) });

  expect(response.ok).toBe(true);
  const descriptor = await client.getDocument(project.id, 'file-card');

  expect(descriptor).toMatchObject({
    documentId: 'file-card', entry, fileName: html.fileName, mediaType: html.mimeType,
    files: [{ path: entry, sha256: resource.hash, size: html.size }],
  });
  const preview = await client.createDocumentPreview(project.id, 'file-card', entry, [{ path: entry, hash: resource.hash }]);

  expect(await (await fetch(preview.entryURL)).text()).toContain('Saved file');
  expect(await readdir(path.join(workspace.rootPath!, 'works'))).toEqual([]);
  const download = await transport.fetch(`/v1/projects/${project.id}/resources/${resource.hash}?download=1&name=demo.html`);

  expect(download.headers.get('content-disposition')).toContain('demo.html');
  const { project: other } = await client.createProject({ titleSource: 'user', title: 'Other' });

  const otherCanvas = await client.getCanvas(other.id);

  await client.putCanvas(other.id, {
    protocolVersion: 1, mutationId: 'cross-project', expectedVersion: otherCanvas.version, expectedHash: otherCanvas.contentHash,
    items: [{ id: 'copy', type: 'card', property: { cardType: 'artis.document' }, extension: { artisFile: html } }],
  });
  await expect(client.getDocument(other.id, 'copy')).rejects.toMatchObject({ status: 404, code: 'RESOURCE_MISSING' });
  expect((await transport.fetch(`/v1/projects/${other.id}/resources/${resource.hash}`)).status).toBe(404);
  expect((await fetch(server.url + `/v1/projects/${project.id}/files?name=no.txt`, { method: 'POST', body: 'test' })).status).toBe(401);
  expect((await transport.fetch(`/v1/projects/${project.id}/files?name=../bad.txt`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: 'test' })).status).toBe(400);
  await expect(host.objects.ingest(Readable.from([Buffer.alloc(5)]), 4)).rejects.toThrow('limit');
  expect(await readdir(path.join(directory, 'objects/.uploads'))).toEqual([]);
}, 45000);
