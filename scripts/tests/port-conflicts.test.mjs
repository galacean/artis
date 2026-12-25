import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { resolveServiceUnits } from '../../packages/service-host/src/index.mjs';
import { services } from '../dev/host-services.mjs';
import { configurePorts, afterDown } from '../dev/port-conflicts.mjs';

const posix = ['darwin', 'linux'].includes(process.platform);
const daemon = 'apps/daemon/dist/main.js';
const vite = 'node_modules/vite/bin/vite.js';

async function checkout(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'artis other '));
  const web = path.join(root, 'apps/web');
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const app of ['daemon', 'web']) {
    const directory = path.join(root, 'apps', app);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'package.json'), JSON.stringify({ name: '@galacean/artis-agent-' + app }));
  }
  return async (file, port = 0) => {
    const cwd = file === daemon ? root : web;
    await mkdir(path.dirname(path.join(cwd, file)), { recursive: true });
    await writeFile(path.join(cwd, file), `
      const server = require('node:net').createServer();
      server.listen(${port}, '127.0.0.1', () => console.log(server.address().port));
    `);
    const child = spawn(process.execPath, [file, '--example', vite], { cwd, stdio: ['ignore', 'pipe', 'inherit'] });
    t.after(() => { if (child.exitCode === null && !child.signalCode) child.kill(); });
    return { child, port: Number((await once(child.stdout, 'data'))[0]) };
  };
}

function local(web, backend) {
  return overrides => resolveServiceUnits(services, ['local'], {
    env: { ARTIS_WEB_PORT: String(web), ARTIS_PORT: String(backend), ...overrides }, options: {},
  });
}

test('an unregistered Artis checkout requires confirmation, scoped to the conflicting process tree', { skip: !posix }, async t => {
  const start = await checkout(t);
  const other = await start(daemon);
  const web = await start(vite);
  const resolve = local(web.port, other.port);
  const units = await resolve();
  const cli = fileURLToPath(new URL('../services.mjs', import.meta.url));
  const env = { ...process.env, CI: '1', ARTIS_WEB_PORT: String(web.port), ARTIS_PORT: String(other.port) };
  const result = await promisify(execFile)(process.execPath, [cli, 'status', '--only', 'local'], { env });
  assert.match(result.stdout, /artis other /);
  assert.ok(result.stdout.includes('PID ' + web.child.pid));
  await assert.rejects(promisify(execFile)(process.execPath, [cli, 'up', '--only', 'local'], { env }), /--auto-ports/);
  const stop = actions => {
    assert.equal(actions[0][0], 'stop');
    return 'stop';
  };
  for (const flags of [{ 'dry-run': true }, { force: true }]) await afterDown(units, flags, assert.fail);
  await assert.rejects(configurePorts(units, {}, resolve, () => 'cancel'), /取消启动/);
  process.kill(other.child.pid, 0);
  process.kill(web.child.pid, 0);
  await Promise.all([once(web.child, 'exit'), afterDown([units[1]], {}, stop)]);
  assert.throws(() => process.kill(web.child.pid, 0), { code: 'ESRCH' });
  process.kill(other.child.pid, 0);
  await Promise.all([once(other.child, 'exit'), configurePorts(units, {}, resolve, stop)]);
  assert.throws(() => process.kill(other.child.pid, 0), { code: 'ESRCH' });
});

test('a Vite argument does not grant shutdown, moving ports updates both sides of the connection', { skip: !posix }, async t => {
  const start = await checkout(t);
  const tool = await start('tool.js');
  const other = await start(daemon);
  const resolve = local(tool.port, other.port);
  const units = await resolve();
  await assert.rejects(configurePorts(units, {}, resolve, actions => {
    assert.deepEqual(actions.map(([id]) => id), ['move', 'cancel']);
    return 'cancel';
  }), /取消启动/);
  const [backend, web] = await configurePorts(units, { 'auto-ports': true }, resolve, assert.fail);
  const next = backend.specs[0], page = web.specs[0];
  assert.equal(next.requestedPort, other.port);
  assert.equal(page.requestedPort, tool.port);
  assert.equal(page.targetPort, next.port);
  assert.equal(next.origin, 'http://127.0.0.1:' + page.port);
  assert.notEqual(page.fingerprint, units[1].specs[0].fingerprint);
  assert.equal(new Set([page.port, next.port, tool.port, other.port]).size, 4);
  const sandbox = overrides => resolveServiceUnits(services, ['opensandbox'], {
    env: { OPEN_SANDBOX_DOMAIN: 'test.invalid', OPEN_SANDBOX_API_KEY: 'fixture',
      ARTIS_BACKEND_WEB_PORT: String(tool.port), ARTIS_BACKEND_PORT: String(other.port), ...overrides },
    options: {},
  });
  const [service, proxy] = await configurePorts(await sandbox(), { 'auto-ports': true }, sandbox, assert.fail);
  assert.equal(service.specs[0].origin, 'http://127.0.0.1:' + proxy.specs[0].port);
  assert.equal(proxy.specs[0].targetPort, service.specs[0].port);
  assert.notEqual(proxy.specs[0].port, tool.port);
  assert.notEqual(service.specs[0].port, other.port);
  process.kill(tool.child.pid, 0);
  process.kill(other.child.pid, 0);
});

test('a listener replaced during confirmation is left running', { skip: !posix }, async t => {
  const start = await checkout(t);
  const original = await start(daemon);
  const resolve = local(3001, original.port);
  const [unit] = await resolve();
  let replacement;
  await assert.rejects(afterDown([unit], {}, async () => {
    const exited = once(original.child, 'exit');
    original.child.kill();
    await exited;
    replacement = await start(daemon, original.port);
    return 'stop';
  }), /进程已变化/);
  process.kill(replacement.child.pid, 0);
});
