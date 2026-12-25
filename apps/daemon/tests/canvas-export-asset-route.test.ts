import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { parseResourceReference } from '@galacean/artis-app-protocol';
import { RuntimeRegistry } from '@galacean/artis-app-server/runtimes/registry';
import { startDaemonServer } from '../src/server.js';

it('stores exports as project resources and serves authorized downloads through the standard server', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-export-route-'));
  const daemon = await startDaemonServer({ dataDirectory: root, runtimeRegistry: new RuntimeRegistry([]) });

  try {
    const create = async () => (await (await fetch(`${daemon.url}/v1/projects`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ protocolVersion: 1, title: 'Export', titleSource: 'user' }),
    })).json()).project.id as string;
    const projectId = await create();

    const bytes = Buffer.from([0x38, 0x42, 0x50, 0x53, 0, 1, 0, 0]);
    const uploaded = await fetch(`${daemon.url}/v1/projects/${projectId}/exports/binary?name=Layers.psd`, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes,
    });

    expect(uploaded.status).toBe(201);
    const body = await uploaded.json() as { asset: { path: string; mimeType: string; size: number } };
    const hash = parseResourceReference(body.asset.path)!.hash;

    expect(body.asset).toMatchObject({ mimeType: 'application/vnd.adobe.photoshop', size: bytes.length });
    expect(body.asset.path).toMatch(/^artis-resource:[a-f0-9]{64}\.psd$/);
    const response = await fetch(`${daemon.url}/v1/projects/${projectId}/resources/${hash}?download=1&name=Layers.psd`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain('attachment;');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
    const other = await create();

    expect((await fetch(`${daemon.url}/v1/projects/${other}/resources/${hash}`)).status).toBe(404);
    expect((await fetch(`${daemon.url}/v1/projects/${projectId}/assets/exports/old.psd`)).status).toBe(404);
  } finally { await daemon.close(); await rm(root, { recursive: true, force: true }); }
});
