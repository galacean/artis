import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { loadServiceDefinitions, resolveServiceUnits, startServiceUnits } from '../src/index.mjs';

const execute = promisify(execFile);
const context = { root: '/tmp', env: {}, options: {} };

test('registration validates IDs, resolves only selected hosts and deduplicates shared listeners', async () => {
  const web = { id: 'web', root: '/tmp', after: ['backend'], specs: [{ label: 'Web', port: 3101 }] };
  const backend = { id: 'backend', root: '/tmp', specs: [{ label: 'Backend', port: 4100 }] };
  const entries = await loadServiceDefinitions([], [
    { id: 'local', resolve: () => ({ units: [web, backend] }) },
    { id: 'connector', resolve: () => ({ units: [web] }) },
    { id: 'unconfigured', resolve: () => { throw new Error('Must not resolve an unselected host'); } },
  ]);
  assert.deepEqual((await resolveServiceUnits(entries, ['local', 'connector'], context)).map(unit => unit.id), ['backend', 'web']);
  await assert.rejects(resolveServiceUnits(entries, ['unknown'], context), /未知服务/);
  await assert.rejects(loadServiceDefinitions([], [entries[0], entries[0]]), /重复/);
  const conflict = { id: 'other', resolve: () => ({ units: [{ ...web, id: 'another' }] }) };
  await assert.rejects(resolveServiceUnits([...entries, conflict], ['local', 'other'], context), /端口冲突/);
  await assert.rejects(resolveServiceUnits([{ id: 'cycle', resolve: () => ({ units: [{ ...web, after: ['web'] }] }) }], ['cycle'], context), /循环/);
});

test('build requests are batched before starting any service', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-build-batch-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const calls = [];
  const run = async targets => calls.push(targets);
  await startServiceUnits(['first', 'second'].map(id => ({ id, root, specs: [],
    prepare: () => ({ build: true }), build: { group: 'shared', targets: [id], run },
    start: async () => { calls.push(id); },
  })));
  assert.deepEqual(calls, [['first', 'second'], 'first', 'second']);
});

test('concurrent launchers with different locales build and start one listener, then reuse it', { skip: !['darwin', 'linux'].includes(process.platform), timeout: 30000 }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-concurrent-launch-'));
  const api = new URL('../src/index.mjs', import.meta.url).href;
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  await writeFile(path.join(root, 'server.mjs'), `import {createServer} from 'node:http';
    setTimeout(()=>createServer((_req,res)=>res.end('ready')).listen(${port},'127.0.0.1'),250);`);
  await writeFile(path.join(root, 'manager.mjs'), `import {serviceCLI,ensure,startProcess,runsFile} from ${JSON.stringify(api)};
    import path from 'node:path';import {appendFile} from 'node:fs/promises';
    await serviceCLI({definitions:[{id:'local',default:true,resolve:()=>({units:[{
      id:'daemon',root:process.cwd(),specs:[{label:'Local daemon',port:${port},probe:async port=>{
        if((await(await fetch('http://127.0.0.1:'+port)).text())!=='ready')throw Error('wrong listener');}}],
      identify:(entry,cwd)=>runsFile(entry,cwd,path.resolve('server.mjs'))?'Local daemon':undefined,
      build:{group:'local',targets:['daemon'],run:async()=>{await appendFile('build-count','built');await new Promise(r=>setTimeout(r,150));}},
      start:async()=>ensure('daemon',${port},()=>startProcess('daemon',process.execPath,['server.mjs'],process.cwd()))
    }]})}]});`);
  const children = [];
  const outputs = [];
  t.after(async () => {
    await Promise.all(children.map(async child => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, 'exit'); child.kill('SIGTERM'); await exited;
    }));
    await rm(root, { recursive: true, force: true });
  });
  const launches = ['C', 'zh_CN.UTF-8'].map((locale, index) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['manager.mjs'], {
      cwd: root, env: { ...process.env, LC_ALL: locale }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(child); outputs[index] = '';
    const timer = setTimeout(() => reject(new Error('Launcher readiness timed out: ' + outputs[index])), 15000);
    child.stdout.on('data', data => {
      outputs[index] += data;
      if (/Ctrl\+C|没有新进程需要管理/.test(outputs[index])) { clearTimeout(timer); resolve(); }
    });
    child.stderr.on('data', data => { outputs[index] += data; });
    child.once('exit', code => { if (code) { clearTimeout(timer); reject(new Error(outputs[index])); } });
  }));
  await Promise.all(launches);
  assert.equal(await readFile(path.join(root, 'build-count'), 'utf8'), 'built');
  assert.equal(outputs.filter(output => /启动 daemon \(/.test(output)).length, 1);
  assert.equal(outputs.filter(output => /复用 daemon \(/.test(output)).length, 1);
  assert(outputs.some(output => /等待完成后复用/.test(output)));
  assert(outputs.every(output => !/EADDRINUSE|DaemonDirectoryLockedError/.test(output)));
});

test('a port taken during a build is diagnosed before any service starts', { skip: !['darwin', 'linux'].includes(process.platform) }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-startup-conflict-'));
  const server = createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  t.after(async () => { if (server.listening) await new Promise(resolve => server.close(resolve)); await rm(root, { recursive: true, force: true }); });
  let started = false;
  await assert.rejects(startServiceUnits([{ id: 'daemon', root, specs: [{ label: 'Local daemon', port }],
    build: { group: root, targets: ['daemon'], async run() { server.listen(port, '127.0.0.1'); await once(server, 'listening'); } },
    async start() { started = true; },
  }]), error => error.message.includes(String(port)) && error.message.includes('端口被其他进程占用') && error.message.includes(`PID ${process.pid}`) && error.message.includes(process.cwd()));
  assert.equal(started, false);
  assert.equal(server.listening, true);
});

test('an external module alone enables start, reuse, status and safe shutdown', { skip: !['darwin', 'linux'].includes(process.platform), timeout: 30000 }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-external-host-'));
  const api = new URL('../src/index.mjs', import.meta.url).href;
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(root, 'server.mjs'), `import {createServer} from 'node:http';
    const server=createServer((req,res)=>res.end('external-test')).listen(${port},'127.0.0.1');
    process.once('SIGTERM',()=>server.close(()=>process.exit(0)));`);
  await writeFile(path.join(root, 'definition.mjs'), `import {ensure,startProcess,runsFile} from ${JSON.stringify(api)};
    import path from 'node:path';
    import {appendFile} from 'node:fs/promises';
    export const services=[{id:'external-test',default:true,resolve:()=>({units:[{
      id:'external-listener',root:${JSON.stringify(root)},specs:[{label:'External service',port:${port},
        probe:async port=>{if(await(await fetch('http://127.0.0.1:'+port)).text()!=='external-test'||process.env.EXTERNAL_FAIL==='1')throw Error('wrong instance');}}],
      identify:(entry,cwd)=>runsFile(entry,cwd,path.join(${JSON.stringify(root)},'server.mjs'))?'External service':undefined,
      build:{group:'external',targets:['fixture'],run:async()=>appendFile(path.join(${JSON.stringify(root)},'build-count'),'built')},
      start:async()=>{await ensure('External service',${port},()=>startProcess('external-test',process.execPath,['server.mjs'],${JSON.stringify(root)}));}
    }]})}];`);
  const runner = path.join(root, 'manager.mjs');
  await writeFile(runner, `import {serviceCLI} from ${JSON.stringify(api)};await serviceCLI();`);
  const args = [runner, '--services', path.join(root, 'definition.mjs')];
  const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  let ready = '';
  child.stderr.on('data', data => { ready += data; });
  const started = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('External host did not start: ' + ready)), 10000);
    child.stdout.on('data', data => { ready += data; if (ready.includes('Ctrl+C')) { clearTimeout(timer); resolve(); } });
    child.once('exit', code => { clearTimeout(timer); reject(new Error('External launcher exited ' + code + ': ' + ready)); });
  });
  t.after(async () => { child.kill('SIGTERM'); await rm(root, { force: true, recursive: true }); });
  await started;
  const status = await execute(process.execPath, [...args, '--status'], { cwd: root });
  assert.match(status.stdout, /运行中.*External service/);
  const reused = await execute(process.execPath, args, { cwd: root });
  assert.match(reused.stdout, /复用/);
  assert.equal(await readFile(path.join(root, 'build-count'), 'utf8'), 'built');
  const preview = await execute(process.execPath, [...args, '--down', '--dry-run'], { cwd: root });
  assert.match(preview.stdout, /External service/);
  assert.equal(await (await fetch('http://127.0.0.1:' + port)).text(), 'external-test');
  await execute(process.execPath, [...args, '--down'], { cwd: root });
  await assert.rejects(fetch('http://127.0.0.1:' + port));
  await assert.rejects(execute(process.execPath, args, { cwd: root, env: { ...process.env, EXTERNAL_FAIL: '1' } }),
    error => error.code === 1 && /wrong instance/.test(error.stderr));
  await assert.rejects(fetch('http://127.0.0.1:' + port));
});
