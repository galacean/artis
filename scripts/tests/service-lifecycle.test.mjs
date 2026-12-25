import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { WORKSPACE_PROTOCOL_VERSION } from '../../packages/workspace/src/protocol-version.ts';
import { checkHealth, inspectServices } from '../dev/service-inspector.mjs';
import { registerService, registeredServices } from '../../packages/service-host/src/instance-registry.mjs';
import { existingConnect } from '../dev/connect-launch.mjs';

const run = promisify(execFile);
const startup = fileURLToPath(new URL('../services.mjs', import.meta.url));
const posix = ['darwin', 'linux'].includes(process.platform);

test('only the implicit sandbox is optional', async () => {
  const env = { ...process.env, OPEN_SANDBOX_DOMAIN: '', OPEN_SANDBOX_API_KEY: '', ARTIS_BACKEND_PORT: '65419' };
  await assert.rejects(run(process.execPath, [startup, 'up', '--only', 'opensandbox'], { env }),
    error => error.code === 1 && /OPEN_SANDBOX_DOMAIN/.test(error.stderr));
});

test('a reused daemon must report the expected workspace protocol separately from the App API', async t => {
  let workspaceProtocolVersion;
  const server = createServer((_req, res) => {
    res.end(JSON.stringify({ environment: { dataDirectory: '/daemon' }, protocolVersion: 1, workspaceProtocolVersion }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const spec = { port: server.address().port };

  for (workspaceProtocolVersion of [undefined, WORKSPACE_PROTOCOL_VERSION - 1, WORKSPACE_PROTOCOL_VERSION + 1]) {
    await assert.rejects(checkHealth(spec), /工作区协议版本不匹配/);
  }
  workspaceProtocolVersion = WORKSPACE_PROTOCOL_VERSION;
  await checkHealth(spec);
});

test('a local listener cannot impersonate an authenticated backend or receive its token', async t => {
  const calls = [];
  const server = createServer((req, res) => {
    calls.push(req.headers.authorization);
    res.end(JSON.stringify({ environment: { dataDirectory: '/daemon' }, workspaceProtocolVersion: WORKSPACE_PROTOCOL_VERSION }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const spec = { port: server.address().port, runtime: 'opensandbox-codex', token: 'sentinel' };
  await assert.rejects(checkHealth(spec), /访问策略/);
  assert.deepEqual(calls, [undefined]);
});

test('a stale PID or malformed record cannot confer ownership', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-stale-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  registerService(root, { label: 'Web', port: 3100, token: 'secret', launchURL: 'ticket' }, { pid: 1001, started: 'old' });
  const directory = path.join(root, '.aa/services');
  const raw = await readFile(path.join(directory, '3100.json'), 'utf8');
  assert.doesNotMatch(raw, /secret|ticket/);
  await writeFile(path.join(directory, '3300.json'), 'incomplete');
  const previous = [{ pid: 1001, started: 'old' }];
  assert.equal(registeredServices(root, previous).size, 1);
  assert.equal(registeredServices(root, [{ pid: 1001, started: 'new' }], true).size, 0);
  assert.equal(registeredServices(root, previous).size, 0);
});

test('a verified Connect instance retains its random port without rebuilding', { skip: !posix }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-connect-check-'));
  const directory = path.join(root, 'demo');
  await mkdir(directory);
  await mkdir(path.join(root, 'bin'));
  await writeFile(path.join(root, 'bin/artis-connect'), `
    const fs = require('node:fs');
    const fd = fs.openSync('demo/.daemon-lock.sqlite', 'w');
    const server = require('node:http').createServer((request, response) => response.end(JSON.stringify({
      protocolVersion: 1, instanceId: 'first', appOrigin: 'http://localhost:3101',
    })));
    server.listen(0, '127.0.0.1', () => console.log(server.address().port));
  `);
  const child = spawn(process.execPath, ['bin/artis-connect'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(async () => { child.kill(); await rm(root, { recursive: true, force: true }); });
  const port = Number((await once(child.stdout, 'data'))[0].toString());
  const spec = { label: 'Connect CLI', connect: true, port, instanceId: 'first', dataDirectory: directory, origin: 'http://localhost:3101' };
  await writeFile(path.join(directory, 'connect-instance.json'), JSON.stringify({ pid: child.pid, instanceId: 'first', serviceURL: 'http://127.0.0.1:' + port }));
  await inspectServices({ root }, [spec], { register: true });
  const reuse = await existingConnect({ root }, { directory, origin: spec.origin, port: 0 });
  assert.equal(reuse, true);
  const rows = await inspectServices({ root }, [], { status: true });
  assert(rows.some(row => row.label === 'Connect CLI' && row.status === 'running' && row.port === port));
  await assert.rejects(existingConnect({ root }, { directory, origin: 'http://localhost:3102' }), /配对站点/);
  await assert.rejects(inspectServices({ root }, [{ ...spec, label: 'OpenSandbox backend' }]), /登记的服务/);
});
