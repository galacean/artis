import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { get } from 'node:http';
import { RuntimeRegistry } from '@galacean/artis-app-server/runtimes/registry';
import { parseConnectLaunch } from '@galacean/artis-app-protocol';
import type { ConnectSession } from '@galacean/artis-app-protocol';
import { startConnectedDaemon } from '../../src/connect/server.js';

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => { for (const cleanup of cleanups.splice(0)) { await cleanup(); } });

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), 'artis-connect-server-'));
  const server = await startConnectedDaemon({ appURL: 'http://localhost:3001', dataDirectory: directory, runtimeRegistry: new RuntimeRegistry([]) });

  cleanups.push(async () => { await server.close(); await rm(directory, { recursive: true, force: true }); });
  const call = (route: string, body?: unknown, headers: Record<string, string> = {}, method = body === undefined ? 'GET' : 'POST') => fetch(server.url + route, {
    method, headers: { origin: 'http://localhost:3001', 'content-type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const launch = parseConnectLaunch(new URL(server.launchURL()).hash)!;
  const pair = () => call('/v1/connect/pair', { ticket: launch.ticket, protocolVersion: 1 });

  return { server, call, pair };
}

describe('paired local App Service', () => {
  it('proxies workspace output with resource permission while denying source and control access', async () => {
    const { pair } = await fixture();
    const session = await (await pair()).json() as ConnectSession;
    const headers = { authorization: `Bearer ${session.accessToken}`, origin: 'http://localhost:3001', 'content-type': 'application/json' };
    const post = async (route: string, body: unknown) => {
      const response = await fetch(session.baseURL + route, { method: 'POST', headers, body: JSON.stringify(body) });

      expect(response.ok).toBe(true);

      return response.json();
    };
    const { project } = await post('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'Workspace resources' });
    const { conversation } = await post(`/v1/projects/${project.id}/conversations`, { protocolVersion: 1, titleSource: 'user', title: 'Output' });
    const route = `/v1/projects/${project.id}/code-workspaces/${conversation.id}`;

    await post(route, {});
    await post(route + '/runtime/__artis/files', [
      { path: 'output/page.html', expectedHash: null, content: '<h1>Local preview</h1>' },
      { path: 'works/page.tsx', expectedHash: null, content: 'export default <Document id="page" src="output/page.html"/>;' },
    ]);
    await post(route + '/check', {});
    const state = await (await fetch(session.baseURL + route + '/runtime/__artis/state', { headers })).json();
    const resource = state.works[0].generation.resources.find((file: { path: string }) => file.path === 'output/page.html');
    const outputURL = session.baseURL + route + '/runtime/__artis/files/output/page.html?hash=' + resource.hash;
    const preview = await fetch(outputURL);

    expect(preview.status).toBe(200);
    expect(await preview.text()).toContain('Local preview');
    expect((await fetch(outputURL, { headers: { range: 'bytes=0-3' } })).status).toBe(206);
    expect((await fetch(session.baseURL + route + '/runtime/__artis/files/works/page.tsx')).status).toBe(401);
    expect((await fetch(session.baseURL + route + '/runtime/__artis/state')).status).toBe(401);
    expect((await fetch(outputURL, { method: 'PUT', body: 'changed' })).status).toBe(401);
  });

  it('requires pairing for project APIs while enforcing origin and protocol boundaries', async () => {
    const { server, call } = await fixture();

    expect((await call('/v1/projects')).status).toBe(401);
    expect((await call('/v1/connect/info', undefined, { origin: 'https://other.test' })).status).toBe(403);
    expect((await call('/v1/projects', undefined, {}, 'OPTIONS')).status).toBe(204);
    const launch = parseConnectLaunch(new URL(server.launchURL()).hash)!;

    expect((await call('/v1/connect/pair', { ticket: launch.ticket, protocolVersion: 2 })).status).toBe(409);
    const response = await call('/v1/connect/pair', { ticket: launch.ticket, protocolVersion: 1 });
    const session = await response.json() as ConnectSession;

    expect(response.status).toBe(200);
    expect((await call('/v1/connect/pair', { ticket: launch.ticket, protocolVersion: 1 })).status).toBe(410);
    const headers = { authorization: `Bearer ${session.accessToken}` };

    expect((await call('/v1/projects', undefined, headers)).status).toBe(200);
    expect((await call('/v1/projects', undefined, { ...headers, origin: 'https://other.test' })).status).toBe(403);
    expect((await call('/v1/connect/tickets', {}, headers)).status).toBe(401);
    const rejectedHost = await new Promise<number>(resolve => {
      get(server.url + '/v1/projects', { headers: { host: 'other.test', origin: 'http://localhost:3001', ...headers } }, result => {
        result.resume(); resolve(result.statusCode!);
      });
    });

    expect(rejectedHost).toBe(403);
  });

  it('supports native PNG/HTML resource URLs without granting their URL write or metadata access', async () => {
    const { server, pair } = await fixture();
    const session = await (await pair()).json() as ConnectSession;
    const auth = { authorization: `Bearer ${session.accessToken}`, origin: 'http://localhost:3001', 'content-type': 'application/json' };
    const request = (route: string, body?: unknown) => fetch(session.baseURL + route, { method: body === undefined ? 'GET' : 'POST', headers: auth, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const { project } = await (await request('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'Paired project' })).json();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZxkAAAAASUVORK5CYII=', 'base64');
    const upload = await fetch(`${session.baseURL}/v1/projects/${project.id}/assets/binary?name=test.png`, { method: 'POST', headers: { ...auth, 'content-type': 'application/octet-stream' }, body: png });
    const { asset } = await upload.json();

    expect(upload.status).toBe(201);
    const hash = /^artis-resource:([a-f0-9]{64})/.exec(asset.path)![1];
    const resourceURL = `${session.baseURL}/v1/projects/${project.id}/resources/${hash}`;
    const image = await fetch(resourceURL);

    expect(image.status).toBe(200);
    expect((await fetch(session.baseURL + '/v1/projects/' + project.id + '/assets/renders/' + hash + '.png')).status).toBe(401);
    expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
    expect((await fetch(resourceURL, { headers: { origin: 'https://other.test' } })).status).toBe(403);
    expect((await fetch(`${session.baseURL}/v1/projects`)).status).toBe(401);
    expect((await fetch(`${session.baseURL}/v1/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status).toBe(401);
    expect((await fetch(`${session.baseURL}/v1/projects/${project.id}/code-workspaces/conversation-1/runtime/__artis/state`)).status).toBe(401);
    expect((await fetch(server.url + '/v1/connect/disconnect', { method: 'POST', headers: auth })).status).toBe(204);
    expect((await fetch(resourceURL)).status).toBe(401);
    expect((await request('/v1/projects')).status).toBe(401);
  });
});
