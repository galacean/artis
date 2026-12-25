import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseConnectLaunch } from '@galacean/artis-app-protocol';
import { launchConnector } from '../src/launcher.js';

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => { for (const cleanup of cleanups.splice(0)) { await cleanup(); } });

describe('connector ownership and persistence', () => {
  it('serializes simultaneous starts into one owned service', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-connect-concurrent-'));
    const services = await Promise.all(Array.from({ length: 3 }, () => launchConnector({ appURL: 'http://localhost:3001', dataDirectory })));

    cleanups.push(async () => { for (const service of services) { await service.close(); } await rm(dataDirectory, { recursive: true, force: true }); });
    expect(services.filter(service => !service.reused)).toHaveLength(1);
    expect(new Set(services.map(service => service.instance.instanceId)).size).toBe(1);
    await expect(readFile(path.join(dataDirectory, 'connect-starting.json'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('reuses the same owned service and keeps the data identity after a restart', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-connect-cli-'));
    const first = await launchConnector({ appURL: 'http://localhost:3001', dataDirectory });

    cleanups.push(async () => { await first.close(); await rm(dataDirectory, { recursive: true, force: true }); });
    const again = await launchConnector({ appURL: 'http://localhost:3001', dataDirectory });

    expect(again.reused).toBe(true);
    expect(again.serviceURL).toBe(first.serviceURL);
    expect(parseConnectLaunch(new URL(again.launchURL).hash)?.ticket).not.toBe(parseConnectLaunch(new URL(first.launchURL).hash)?.ticket);
    await again.close();
    expect((await fetch(first.serviceURL + '/v1/connect/info')).status).toBe(200);
    const oldId = JSON.parse(await (await fetch(first.serviceURL + '/v1/connect/info')).text()).namespace;

    await first.close();
    await expect(readFile(path.join(dataDirectory, 'connect-instance.json'))).rejects.toMatchObject({ code: 'ENOENT' });
    const next = await launchConnector({ appURL: 'http://localhost:3001', dataDirectory });

    cleanups.unshift(async () => next.close());
    const info = await (await fetch(next.serviceURL + '/v1/connect/info')).json();

    expect(info.namespace).toBe(oldId);
    expect(info.instanceId).not.toBe(first.instance.instanceId);
    expect(await readFile(path.join(dataDirectory, 'connect-id'), 'utf8')).toBe(oldId.replace('artis-local:', ''));
  });

  it('does not authorize a different website through an existing data directory', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-connect-origin-'));
    const service = await launchConnector({ appURL: 'http://localhost:3001', dataDirectory });

    cleanups.push(async () => { await service.close(); await rm(dataDirectory, { recursive: true, force: true }); });
    await expect(launchConnector({ appURL: 'http://localhost:3002', dataDirectory })).rejects.toThrow('already paired with another site');
    expect((await fetch(service.serviceURL + '/v1/connect/info')).status).toBe(200);
  });
});
