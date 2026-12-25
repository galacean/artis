import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { withStartupLocks } from '../src/startup-lock.mjs';

async function directory(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-startup-lock-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('overlapping checkout locks serialize callers in a stable order', async t => {
  const a = await directory(t), b = await directory(t);
  const release = Promise.withResolvers();
  const acquired = Promise.withResolvers();
  const calls = [];
  const first = withStartupLocks([a, b], async () => {
    calls.push('first'); acquired.resolve(); await release.promise; calls.push('released');
  });
  await acquired.promise;
  const waited = Promise.withResolvers();
  const second = withStartupLocks([b, a], async () => calls.push('second'), { report: () => waited.resolve() });
  await waited.promise;
  assert.deepEqual(calls, ['first']);
  release.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(calls, ['first', 'released', 'second']);
});

test('a terminated launcher releases its lock without deleting a lock file', async t => {
  const root = await directory(t);
  const module = new URL('../src/startup-lock.mjs', import.meta.url).href;
  const child = spawn(process.execPath, ['--input-type=module', '-'], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  child.stdin.end(`import {withStartupLocks} from ${JSON.stringify(module)};
    await withStartupLocks([${JSON.stringify(root)}],async()=>{
      console.log('locked');await new Promise(()=>setInterval(()=>{},1000));
    });`);
  await once(child.stdout, 'data');
  await assert.rejects(withStartupLocks([root], async () => {}, { timeoutMs: 30, report() {} }), /另一个启动命令仍在准备服务/);
  const exited = once(child, 'exit');
  child.kill('SIGKILL');
  await exited;
  let ran = false;
  await withStartupLocks([root], async () => { ran = true; }, { timeoutMs: 1000 });
  assert.equal(ran, true);
});
