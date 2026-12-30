import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { startConnectedDaemon, startWithDataRecovery, type Recovery } from '@galacean/artis-agent-daemon/connect';
import {
  connectURL,
  CONNECT_PROTOCOL_VERSION,
  createConnectLaunchURL,
  parseConnectAppURL,
  parseConnectServiceURL,
} from '@galacean/artis-app-protocol';
import type { ConnectInfo } from '@galacean/artis-app-protocol';

export const CONNECTOR_VERSION = (JSON.parse(readFileSync(path.join(import.meta.dirname, '../package.json'), 'utf8')) as { version: string }).version;
type Instance = {
  protocolVersion: number;
  serviceURL: string;
  instanceId: string;
  controlToken: string;
  pid: number;
};

export function defaultDataDirectory(): string {
  if (process.env.ARTIS_CONNECT_DATA_DIR !== undefined && process.env.ARTIS_CONNECT_DATA_DIR !== '') { return path.resolve(process.env.ARTIS_CONNECT_DATA_DIR); }
  if (process.platform === 'darwin') { return path.join(os.homedir(), 'Library/Application Support/Artis'); }
  if (process.platform === 'win32') { return path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'Artis'); }

  return path.join(process.env.XDG_DATA_HOME ?? path.join(os.homedir(), '.local/share'), 'artis');
}

async function atomicJSON(file: string, value: unknown): Promise<void> {
  const temporary = `${file}.${randomUUID()}.tmp`;

  try { await writeFile(temporary, JSON.stringify(value), { mode: 0o600 }); await rename(temporary, file); } finally { await rm(temporary, { force: true }); }
}

async function persistentId(directory: string) {
  const file = path.join(directory, 'connect-id');
  const id = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') { throw error; }
  });

  if (id === undefined) { return { id: randomUUID(), file }; }
  if (!/^[0-9a-f-]{36}$/.test(id.trim())) { throw new Error('Invalid service ID. Check the connect-id file in the selected data directory.'); }

  return { id: id.trim() };
}

async function reuse(file: string, appURL: URL) {
  let entry: Instance;

  try { entry = JSON.parse(await readFile(file, 'utf8')) as Instance; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined; } throw new Error('Invalid connection record. Check connect-instance.json in the data directory.', { cause: error }); }
  try {
    parseConnectServiceURL(entry.serviceURL);
    const response = await fetch(connectURL(entry.serviceURL, 'info'), { signal: AbortSignal.timeout(1500) });

    if (!response.ok) { return undefined; }
    const info = await response.json().catch(() => undefined) as ConnectInfo | undefined;

    if (!info || info.instanceId !== entry.instanceId) { return undefined; }
    if (info.protocolVersion !== CONNECT_PROTOCOL_VERSION) { throw new Error('The running version of Artis Connect is incompatible. Stop it in the original terminal and try again.'); }
    if (info.appOrigin !== appURL.origin) { throw new Error('This data directory is already paired with another site. Stop the running service or choose a different --data-dir.'); }
    const paired = await fetch(connectURL(entry.serviceURL, 'tickets'), {
      method: 'POST', headers: { authorization: `Bearer ${entry.controlToken}` }, signal: AbortSignal.timeout(3000),
    });

    if (!paired.ok) { throw new Error('Could not reuse the running service. Stop it in the original terminal and try again.'); }
    const { ticket } = await paired.json() as { ticket: string };

    return { instance: entry, launchURL: createConnectLaunchURL(appURL.href, { protocolVersion: CONNECT_PROTOCOL_VERSION, serviceURL: entry.serviceURL, ticket }) };
  } catch (error) {
    if (error instanceof TypeError || error instanceof DOMException) { return undefined; }
    throw error;
  }
}

/** Serialize first starts so two CLIs cannot open the same project store as owners. */
async function startupLock(directory: string): Promise<() => Promise<void>> {
  const file = path.join(directory, 'connect-starting.json');
  const owner = JSON.stringify({ pid: process.pid, id: randomUUID() });
  const deadline = Date.now() + 15_000;

  while (true) {
    try {
      await writeFile(file, owner, { flag: 'wx', mode: 0o600 });

      return async () => {
        if (await readFile(file, 'utf8').catch(() => '') === owner) { await rm(file, { force: true }); }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') { throw error; }
    }
    const previous = await readFile(file, 'utf8').catch(() => '');

    try {
      const record = JSON.parse(previous) as { pid?: unknown };

      if (typeof record.pid === 'number' && Number.isSafeInteger(record.pid) && record.pid > 0) {
        try { process.kill(record.pid, 0); } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ESRCH' && await readFile(file, 'utf8').catch(() => '') === previous) {
            await rm(file, { force: true });
          }
        }
      }
    } catch { /* A concurrent launcher may still be writing its ownership record. */ }
    if (Date.now() >= deadline) { throw new Error(`Artis Connect is already starting with this data directory. Try again shortly. Startup record: ${file}`); }
    await setTimeout(100);
  }
}

type LaunchOptions = { appURL: string; dataDirectory?: string; port?: number; recovery?: Recovery };

export async function launchConnector(options: LaunchOptions) {
  parseConnectAppURL(options.appURL);
  const directory = path.resolve(options.dataDirectory ?? defaultDataDirectory());

  await mkdir(directory, { recursive: true, mode: 0o700 });
  const release = await startupLock(directory);
  const start = () => launchUnlocked({ ...options, dataDirectory: directory });

  try {
    return options.recovery ? await startWithDataRecovery(directory, start, options.recovery) : await start();
  } finally {
    await release();
  }
}

async function launchUnlocked(options: LaunchOptions & { dataDirectory: string }) {
  const appURL = parseConnectAppURL(options.appURL);
  const { dataDirectory } = options;
  const registry = path.join(dataDirectory, 'connect-instance.json');
  const existing = await reuse(registry, appURL);

  if (existing) {
    if (options.port !== undefined && options.port !== 0 && Number(new URL(existing.instance.serviceURL).port || 80) !== options.port) {
      throw new Error('Artis Connect is already using this data directory on another port. Stop the running service before changing ports.');
    }

    return { ...existing, serviceURL: existing.instance.serviceURL, dataDirectory, reused: true, close: async (): Promise<void> => {} };
  }
  const { id, file } = await persistentId(dataDirectory);
  const daemon = await startConnectedDaemon({ appURL: appURL.href, dataDirectory, port: options.port ?? 0, persistentId: id, version: CONNECTOR_VERSION });
  const instance: Instance = { protocolVersion: CONNECT_PROTOCOL_VERSION, serviceURL: daemon.url, instanceId: daemon.instanceId, controlToken: daemon.controlToken, pid: process.pid };

  try {
    // A refused startup must not assign a new identity to an old store.
    if (file !== undefined) { await writeFile(file, id, { flag: 'wx', mode: 0o600 }); }
    await atomicJSON(registry, instance);
  } catch (error) {
    await daemon.close();
    throw error;
  }

  return {
    instance, serviceURL: daemon.url, launchURL: daemon.launchURL(), dataDirectory, reused: false,
    close: async (): Promise<void> => {
      try { await daemon.close(); } finally {
        const current = await readFile(registry, 'utf8').then(value => JSON.parse(value) as Instance).catch(() => undefined);

        if (current?.instanceId === instance.instanceId) { await rm(registry, { force: true }); }
      }
    },
  };
}
