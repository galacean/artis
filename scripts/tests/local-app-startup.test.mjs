import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, readFile, rm, access, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { assertLocalDataAvailable, prepareLocalDataDirectory } from '../dev/local-processes.mjs';
import { appServiceStatus, discoverAppProcesses } from '../dev/local-processes.mjs';
import { stopAppServices } from '../services.mjs';

test('detects a stdin daemon holding the data lock on a custom port and preserves its data after shutdown', { skip: !['darwin', 'linux'].includes(process.platform) }, async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artis-custom-daemon-'));
  const data = path.join(root, '.aa');

  await mkdir(data);
  await writeFile(path.join(data, 'saved-project.txt'), 'saved project');
  const child = spawn(process.execPath, ['--input-type=module', '-'], { cwd: root, stdio: ['pipe', 'pipe', 'inherit'] });

  t.after(async () => { try { child.kill('SIGKILL'); } catch {} await rm(root, { force: true, recursive: true }); });
  const packageFile = fileURLToPath(new URL('../../packages/app-server/package.json', import.meta.url));
  child.stdin.end(`
    import { createRequire } from 'node:module';
    import net from 'node:net';
    const Database = createRequire(${JSON.stringify(packageFile)})('better-sqlite3');
    const db = new Database(${JSON.stringify(path.join(data, '.daemon-lock.sqlite'))});
    db.exec('BEGIN EXCLUSIVE');
    const server = net.createServer().listen(0, '127.0.0.1', () => console.log(JSON.stringify({ port: server.address().port })));
    process.once('SIGTERM', () => { db.exec('ROLLBACK'); db.close(); server.close(() => process.exit(0)); });
  `);
  const info = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Custom daemon did not start.')), 5000);

    child.once('error', reject);
    child.stdout.once('data', data => { clearTimeout(timer); resolve(JSON.parse(String(data))); });
  });
  const actualData = await realpath(data);

  assert(discoverAppProcesses(root).some(entry => entry.pid === child.pid && entry.dataDirectory === actualData));
  const status = appServiceStatus({ root, ports: [] });

  assert(status.some(entry => entry.owners.some(owner => owner.pid === child.pid) && String(entry.port).includes(String(info.port))));
  assert.throws(() => assertLocalDataAvailable(data, root), error => error.message.includes(String(child.pid)) && error.message.includes('pnpm app:down'));
  const exited = once(child, 'exit');

  await stopAppServices({ root, report() {} });
  await exited;
  assert.doesNotThrow(() => assertLocalDataAvailable(data, root));
  await access(path.join(data, '.daemon-lock.sqlite'));
  assert.equal(await readFile(path.join(data, 'saved-project.txt'), 'utf8'), 'saved project');
});


test('moves an incompatible local database to a timestamped backup before startup', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artis-schema-recovery-'));
  const data = path.join(root, '.aa');
  const packageFile = fileURLToPath(new URL('../../packages/app-server/package.json', import.meta.url));
  const Database = createRequire(packageFile)('better-sqlite3');

  try {
    await mkdir(data, { recursive: true });
    const database = new Database(path.join(data, 'app.sqlite'));

    database.pragma('user_version = 2');
    database.exec('CREATE TABLE marker(value TEXT)');
    database.close();
    await writeFile(path.join(data, 'saved-project.txt'), 'preserve me');

    const backup = await prepareLocalDataDirectory(data, root);

    assert(backup?.includes('.aa-schema2-backup-'));
    assert.equal(await readFile(path.join(backup, 'saved-project.txt'), 'utf8'), 'preserve me');
    const fresh = new Database(path.join(data, 'app.sqlite'));

    fresh.close();
    await rm(backup, { force: true, recursive: true });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
