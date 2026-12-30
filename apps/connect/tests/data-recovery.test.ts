import { createServer } from 'node:net';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { launchConnector } from '../src/launcher.js';
import { startupFailure, terminalRecovery } from '../src/recovery.js';
import { createLegacyData } from './legacy-data.js';

let root: string;
let directory: string;
let database: string;
const recovery = { confirm: vi.fn(async () => true), archived: vi.fn<(backup: string) => void>() };
const start = (port = 0) => launchConnector({ appURL: 'http://localhost:3001/', dataDirectory: directory, port, recovery });
const backups = async () => (await readdir(root)).filter(name => name.includes('-backup-schema2-'));
const readDrawing = (folder: string) => readFile(path.join(folder, 'projects/drawing.txt'), 'utf8');

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'artis-store-'));
  directory = path.join(root, 'Artis');
  database = path.join(directory, 'app.sqlite');
  vi.clearAllMocks();
  await createLegacyData(directory);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it('backs up one store once, keeps sibling services and reuses the fresh instance', async () => {
  const original = await readFile(database);

  for (const name of ['services', 'connect-demo', 'open-backend']) {
    await mkdir(path.join(directory, name));
    await writeFile(path.join(directory, name, 'marker'), name);
  }
  const owner = await start();

  try {
    expect(recovery.confirm).toHaveBeenCalledWith({ directory, projects: 1 });
    const backup = recovery.archived.mock.calls[0][0];

    expect(await readFile(path.join(backup, 'app.sqlite'))).toEqual(original);
    expect(await readDrawing(backup)).toBe('original drawing');
    expect(await readFile(path.join(backup, 'connect-id'), 'utf8')).not.toEqual(await readFile(path.join(directory, 'connect-id'), 'utf8'));
    for (const name of ['services', 'connect-demo', 'open-backend']) {
      expect(await readFile(path.join(directory, name, 'marker'), 'utf8')).toBe(name);
    }
    const again = await start();

    expect(again.reused).toBe(true);
    expect(recovery.confirm).toHaveBeenCalledOnce();
    expect(await backups()).toHaveLength(1);
  } finally { await owner.close(); }
});

it('never creates an identity for a store that cannot be opened', async () => {
  await rm(path.join(directory, 'connect-id'));
  recovery.confirm.mockResolvedValueOnce(false);
  await expect(start()).rejects.toMatchObject({ code: 'ARTIS_RECOVERY_CANCELLED' });
  expect(await readdir(directory)).not.toContain('connect-id');
});

it('declining recovery leaves the original data in place', async () => {
  recovery.confirm.mockResolvedValueOnce(false);
  const original = await readFile(database);

  await expect(start()).rejects.toMatchObject({ code: 'ARTIS_RECOVERY_CANCELLED' });
  expect(await readFile(database)).toEqual(original);
  expect(await backups()).toEqual([]);
  expect(await readDrawing(directory)).toBe('original drawing');
});

it.each(['PRAGMA user_version = 42', 'CREATE TABLE importing_projects(id)', 'DROP TABLE code_checkpoints'])(
  'does not archive an unknown layout (%s)', async sql => {
    const db = new DatabaseSync(database);

    db.exec(sql);
    db.close();
    const original = await readFile(database);

    await expect(start()).rejects.toSatisfy(error => {
      const failure = startupFailure(error);

      expect(failure.message).toContain('--data-dir');
      expect(failure.message).not.toContain('ARTIS_AGENT_DATA_DIR');

      return failure.code === 'APP_DATABASE_SCHEMA_MISMATCH';
    });
    expect(await readFile(database)).toEqual(original);
    expect(recovery.confirm).not.toHaveBeenCalled();
    expect(await backups()).toEqual([]);
  },
);

it('does not reset an unreadable database', async () => {
  await writeFile(database, 'damaged file');
  await expect(start()).rejects.toSatisfy(error => startupFailure(error).code === 'ARTIS_DATA_DAMAGED');
  expect(await readFile(database, 'utf8')).toBe('damaged file');
  expect(recovery.confirm).not.toHaveBeenCalled();
});

it('does not prompt or move a directory owned by another daemon', async () => {
  const lock = new DatabaseSync(path.join(directory, '.daemon-lock.sqlite'));

  try {
    lock.exec('BEGIN EXCLUSIVE');
    await expect(start()).rejects.toSatisfy(error => startupFailure(error).code === 'ARTIS_DATA_BUSY');
    expect(recovery.confirm).not.toHaveBeenCalled();
    expect(await backups()).toEqual([]);
  } finally { lock.close(); }
});

it('restores the previous data and identity when the new service cannot bind its port', async () => {
  const occupied = createServer().listen(0, '127.0.0.1');

  await once(occupied, 'listening');
  try {
    const address = occupied.address();
    const original = await readFile(database);
    const previousId = await readFile(path.join(directory, 'connect-id'));

    if (!address || typeof address === 'string') { throw new Error('Missing port'); }
    await expect(start(address.port)).rejects.toMatchObject({ code: 'ARTIS_RESTART_FAILED' });
    expect(await readDrawing(directory)).toBe('original drawing');
    expect(await readFile(database)).toEqual(original);
    expect(await readFile(path.join(directory, 'connect-id'))).toEqual(previousId);
  } finally { occupied.close(); }
});

it('never prompts in JSON mode', async () => {
  await expect(terminalRecovery(true).confirm({ directory, projects: 1 })).rejects.toMatchObject({ code: 'ARTIS_RECOVERY_REQUIRED' });
  expect(await backups()).toEqual([]);
});

it('stops before archiving if the project changes while confirmation is open', async () => {
  recovery.confirm.mockImplementationOnce(async () => {
    const other = new DatabaseSync(database);

    other.exec("INSERT INTO projects(id) VALUES('another')");
    other.close();

    return true;
  });

  await expect(start()).rejects.toMatchObject({ code: 'ARTIS_DATA_CHANGED' });
  expect(await backups()).toEqual([]);
  expect(await readDrawing(directory)).toBe('original drawing');
});

it('refuses an interrupted transfer even if the database was already moved', async () => {
  await rm(database);
  await writeFile(path.join(directory, '.artis-recovery'), 'backup path');
  await expect(start()).rejects.toMatchObject({ code: 'ARTIS_RECOVERY_INTERRUPTED' });
  expect(await readdir(directory)).not.toContain('app.sqlite');
  expect(recovery.confirm).not.toHaveBeenCalled();
});

it('retains the original database if a backup cannot be started', async () => {
  const original = await readFile(database);

  recovery.confirm.mockImplementationOnce(async () => {
    await writeFile(path.join(directory, '.artis-recovery'), 'existing recovery');

    return true;
  });
  await expect(start()).rejects.toMatchObject({ code: 'ARTIS_BACKUP_FAILED' });
  expect(await readFile(database)).toEqual(original);
  expect(await readDrawing(directory)).toBe('original drawing');
  expect(recovery.archived).not.toHaveBeenCalled();
});
