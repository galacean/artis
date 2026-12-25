import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scaffoldWorkspace, startWorkspaceRuntime } from '../src/node/index.js';
import { WORKSPACE_PROTOCOL_VERSION } from '../src/protocol-version.js';
import { WorkspaceClient } from '../src/client.js';
import type { WorkspaceRuntime } from '../src/node/runtime.js';

const cleanup: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) {
    await close();
  }
});
async function fixture(enabled = true) {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-transport-'));

  cleanup.push(() => rm(root, { recursive: true, force: true }));
  await scaffoldWorkspace(root);
  const runtime: WorkspaceRuntime = await startWorkspaceRuntime({ root, workspaceId: 'remote-test', transportEnvelope: enabled });

  cleanup.push(() => runtime.close());
  const request = (packet: unknown, signal?: AbortSignal) =>
    fetch(`${runtime.url}/__artis/transport`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(packet),
      signal,
    });

  return { root, runtime, request };
}

describe('optional gateway carrier', () => {
  it('requires opt-in and the existing workspace control token', async () => {
    const { runtime, request } = await fixture(false);

    expect((await request({ token: runtime.token, path: '/__artis/state', method: 'GET' })).status).toBe(401);
    const enabled = await fixture();

    expect((await enabled.request({ token: 'wrong', path: '/__artis/state', method: 'GET' })).status).toBe(401);
    expect((await enabled.request({ token: enabled.runtime.token, path: '/__artis/state', method: 'GET' })).status).toBe(200);
    for (const input of [
      { path: '/__artis/transport', method: 'POST' },
      { path: '/outside', method: 'GET' },
      { path: '/__artis/state', method: 'DELETE' },
    ]) {
      expect((await enabled.request({ token: enabled.runtime.token, ...input })).status).toBe(422);
    }
  });
  it('preserves binary payloads and conditional write conflicts', async () => {
    const { root, runtime, request } = await fixture();
    const bytes = Buffer.from([0, 128, 255, 10]);
    const packet = {
      token: runtime.token,
      path: '/__artis/upload/output/binary.bin',
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Expected-Hash': 'missing' },
      body: bytes.toString('base64'),
    };

    expect((await request(packet)).status).toBe(200);
    expect(await readFile(path.join(root, 'output/binary.bin'))).toEqual(bytes);
    expect((await request(packet)).status).toBe(200);
    expect((await request({ ...packet, body: Buffer.from('stale replacement').toString('base64') })).status).toBe(409);
  });
  it('streams the normal event route without exposing another API', async () => {
    const { runtime, request } = await fixture();
    const controller = new AbortController();

    try {
      const response = await request({ token: runtime.token, path: '/__artis/events', method: 'GET' }, controller.signal);

      expect(response.headers.get('content-type')).toContain('text/event-stream');
      const reader = response.body!.getReader();
      const first = await reader.read();

      expect(new TextDecoder().decode(first.value)).toContain('remote-test');
      await reader.cancel();
    } finally {
      controller.abort();
    }
  });
});

describe('state polling fallback', () => {
  it('skips unchanged states and stops polling on abort', async () => {
    const controller = new AbortController();
    let calls = 0;
    const client = new WorkspaceClient(
      { baseUrl: 'https://workspace.test', token: 'control', pollIntervalMs: 1 },
      async (url, init) => {
        expect(url).toBe('https://workspace.test/__artis/state');
        expect(init?.headers).toMatchObject({ 'X-Artis-Workspace-Token': 'control' });
        calls++;

        return Response.json({
          protocolVersion: WORKSPACE_PROTOCOL_VERSION,
          instanceId: 'instance',
          workspaceId: 'test',
          status: calls < 3 ? 'starting' : 'ready',
          works: [],
          diagnostics: [],
        });
      },
    );
    const events = client.subscribe(controller.signal)[Symbol.asyncIterator]();

    expect((await events.next()).value?.state.status).toBe('starting');
    expect((await events.next()).value?.state.status).toBe('ready');
    expect(calls).toBe(3);
    controller.abort();
    expect((await events.next()).done).toBe(true);
    expect(calls).toBe(3);
  });
});
