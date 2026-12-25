import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stopAppServices } from '../services.mjs';
import { appServiceStatus } from '../dev/local-processes.mjs';

test('stops this checkout and its children, preserves data and another checkout, and supports repeated stops', { skip: !['darwin', 'linux'].includes(process.platform) }, async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'artis-stop-'));
  const root = path.join(directory, 'checkout with spaces');
  const other = path.join(directory, 'other-checkout');
  const children = [];

  t.after(async () => {
    for (const child of children) { try { child.kill('SIGKILL'); } catch {} }
    await rm(directory, { recursive: true, force: true });
  });
  const source = `import { spawn } from 'node:child_process';
    import { createServer } from 'node:net';
    const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});
    createServer().listen(0,'127.0.0.1',function(){
      console.log(JSON.stringify({pid:process.pid,child:child.pid,port:this.address().port}));
    });`;
  const start = async (checkout, entrypoint = 'apps/daemon/dist/main.js', args = []) => {
    const file = path.join(checkout, entrypoint);

    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, source);
    const child = spawn(process.execPath, [entrypoint, ...args], { cwd: checkout, stdio: ['ignore', 'pipe', 'inherit'] });

    children.push(child);
    const entry = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Fixture startup timed out.')), 5000);

      child.once('error', reject);
      child.stdout.once('data', value => { clearTimeout(timer); resolve(JSON.parse(String(value))); });
    });

    t.after(() => { try { process.kill(entry.child, 'SIGKILL'); } catch {} });

    return { ...entry, process: child };
  };
  const owned = await start(root);
  const unrelated = await start(other);
  const sameRoot = await start(root, 'dist/main.js');
  const similarName = await start(root, 'tools/dist/main.js');
  const connector = await start(root, 'bin/artis-connect');
  const externalProxy = await start(root, 'scripts/start-service-app.mjs', ['--token-file', path.join(other, 'access-token'), '--port', '0']);
  const saved = path.join(root, 'project.txt');

  await writeFile(saved, 'saved project');
  const preview = await stopAppServices({ root, dryRun: true, report() {} });

  assert(preview.some(entry => entry.pid === owned.pid));
  assert(preview.some(entry => entry.pid === owned.child));
  assert(preview.some(entry => entry.pid === connector.pid));
  assert(preview.some(entry => entry.pid === connector.child));
  for (const foreign of [unrelated, sameRoot, similarName]) {
    assert(!preview.some(entry => entry.pid === foreign.pid || entry.pid === foreign.child));
  }
  assert(!preview.some(entry => entry.pid === externalProxy.pid || entry.pid === externalProxy.child));
  const ports = [[owned.port, 'Owned daemon'], [unrelated.port, 'Other checkout']];
  const before = appServiceStatus({ root, ports });

  assert.equal(before[0].status, 'running');
  assert.equal(before[1].status, 'foreign');
  assert(before[1].owners.some(entry => entry.pid === unrelated.pid && !entry.owned));
  assert.equal(before.find(entry => entry.label === 'Connect CLI').status, 'running');
  process.kill(owned.pid, 0);
  const exited = Promise.all([once(owned.process, 'exit'), once(connector.process, 'exit')]);

  await stopAppServices({ root, report() {} });
  await exited;
  assert.throws(() => process.kill(owned.pid, 0), { code: 'ESRCH' });
  assert.throws(() => process.kill(connector.pid, 0), { code: 'ESRCH' });
  process.kill(unrelated.pid, 0);
  process.kill(sameRoot.pid, 0);
  process.kill(similarName.pid, 0);
  process.kill(externalProxy.pid, 0);
  assert.equal(await readFile(saved, 'utf8'), 'saved project');
  assert.deepEqual(await stopAppServices({ root, report() {} }), []);
  const after = appServiceStatus({ root, ports });

  assert.equal(after[0].status, 'stopped');
  assert.equal(after[1].status, 'foreign');
  assert.equal(after.find(entry => entry.label === 'Connect CLI').status, 'stopped');
});
