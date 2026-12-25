import { afterEach, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { LocalWorkspaceProvider } from '@galacean/artis-workspace/node';
import type { WorkspaceProvider } from '@galacean/artis-workspace/node';
import { WORKSPACE_PROTOCOL_VERSION } from '@galacean/artis-workspace';
import { WorkspaceClient } from '@galacean/artis-workspace/client';
import { startAppServer } from '../src/server.js';
import type { AppServer } from '../src/server.js';
import { AppClient } from '../../app-client/src/client.js';
import { AppTransport } from '../../app-client/src/transport.js';

let server: AppServer | undefined;
let directory: string | undefined;

afterEach(async () => { await server?.close(); if (directory) { await rm(directory, { recursive: true, force: true }); } });

it('hosts an injected executor and workspace through the same authenticated API', async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'artis-host-contract-'));
  const local = new LocalWorkspaceProvider(identity => path.join(directory!, identity.projectId, identity.workspaceId));
  const provider: WorkspaceProvider = {
    open: async identity => ({ ...await local.open(identity), provider: 'external' }),
    ensureRuntime: workspace => local.ensureRuntime(workspace),
    stopRuntime: runtime => local.stopRuntime(runtime),
    inspect: runtime => local.inspect(runtime), close: () => local.close(),
  };

  server = await startAppServer({
    dataDirectory: directory, defaultWorkspaceProvider: 'external',
    accessPolicy: () => (request, response, next) => { if (request.headers.authorization !== 'Bearer test') { response.sendStatus(401); } else { next(); } },
    configure: () => ({ workspaceProviders: { external: provider }, runtimes: [{
      descriptor: { id: 'external', displayName: 'External Agent', protocolVersion: 1, capabilities: ['file-workspace'] },
      detect: async () => ({ runtimeId: 'external', available: true }),
      start: async (_input, sink) => {
 await sink.end('completed');

 return {};
}, cancel: async () => {},
    }] }),
  });
  expect((await fetch(`${server.url}/v1/projects`)).status).toBe(401);
  const transport = new AppTransport({ baseURL: server.url, getAccessToken: () => 'test' });
  const client = new AppClient(transport);

  expect(await client.getHealth()).toMatchObject({ protocolVersion: 1, workspaceProtocolVersion: WORKSPACE_PROTOCOL_VERSION });
  expect((await client.getRuntimes()).runtimes.map(runtime => runtime.runtimeId)).toEqual(['external']);
  const { project } = await client.createProject({ titleSource: 'user', title: 'Contract project' });
  const { conversation } = await client.createConversation(project.id, { titleSource: 'user', title: 'Agent A' });
  const route = `/v1/projects/${project.id}/code-workspaces/${conversation.id}`;
  const opened = await (await transport.fetch(route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();

  expect(opened.connection.token).toBe('');
  expect(opened.connection.baseUrl).toBe(`${route}/runtime`);
  const workspace = new WorkspaceClient({ ...opened.connection, baseUrl: transport.url(opened.connection.baseUrl) }, transport.fetch.bind(transport));

  expect(await workspace.state()).toMatchObject({ workspaceId: opened.workspace.id, protocolVersion: WORKSPACE_PROTOCOL_VERSION });
  await writeFile(path.join(opened.workspace.rootPath, 'output/page.html'), '<!doctype html><h1>Hello</h1>');
  await workspace.putFile('works/page.tsx', null, new TextEncoder().encode('export default <Document id="page" src="output/page.html"/>;'));
  const state = await workspace.check();

  expect(state.status).toBe('ready');
  expect(state.works[0].generation?.protocolVersion).toBe(WORKSPACE_PROTOCOL_VERSION);
  const accepted = await transport.fetch(`${route}/accept`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });

  expect(accepted.status).toBe(200);
  expect((await client.getCanvas(project.id)).items.some(item => (item.extension?.artisWorkspace as { workId?: string } | undefined)?.workId === 'page')).toBe(true);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZxkAAAAASUVORK5CYII=', 'base64');
  const uploaded = await client.uploadProjectBinaryAsset(project.id, new File([png], 'reference.png', { type: 'image/png' }));
  const hash = uploaded.asset.path.match(/[a-f0-9]{64}/)![0];

  expect(Buffer.from(await (await transport.fetch(`/v1/projects/${project.id}/resources/${hash}`)).arrayBuffer())).toEqual(png);
  expect(await readFile(path.join(directory, 'objects', hash.slice(0, 2), hash))).toEqual(png);
}, 45000);
