import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { portOpen, startProcess, statuses } from '../../packages/service-host/src/process-launcher.mjs';
import { inspectServices } from './service-inspector.mjs';

export function connectSpec(url, instanceId, options) {
  const address = new URL(url);
  const port = Number(address.port || 80);
  if (address.origin !== url || address.protocol !== 'http:' || address.hostname !== '127.0.0.1'
    || typeof instanceId !== 'string' || !instanceId) throw new Error('Connect 实例地址无效。');
  if (options.port && options.port !== port) throw new Error('此数据目录的 Connect 服务已使用其他端口，请先停止原服务。');
  return { label: 'Connect CLI', port, instanceId, dataDirectory: options.directory, origin: options.origin,
    async probe() {
      const response = await fetch(new URL('/v1/connect/info', url), { redirect: 'error', signal: AbortSignal.timeout(3000) });
      const info = response.ok && await response.json();
      if (!info || info.protocolVersion !== 1 || info.instanceId !== instanceId || info.appOrigin !== options.origin) {
        throw Object.assign(new Error('Connect 实例或配对站点不一致'), { mismatch: true });
      }
    },
  };
}

export async function currentConnectSpec(options) {
  let entry;
  try { entry = JSON.parse(await readFile(join(options.directory, 'connect-instance.json'), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  if (!Number.isInteger(entry.pid) || entry.pid < 1) return;
  try { process.kill(entry.pid, 0); } catch (error) { if (error.code === 'ESRCH') return; throw error; }
  return connectSpec(entry.serviceURL, entry.instanceId, { ...options, port: 0 });
}

export async function existingConnect(context, options) {
  let entry;
  try {
    entry = JSON.parse(await readFile(join(options.directory, 'connect-instance.json'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (entry) {
    if (!Number.isInteger(entry.pid) || entry.pid < 1) return false;
    try { process.kill(entry.pid, 0); } catch { return false; }
    const spec = connectSpec(entry.serviceURL, entry.instanceId, { ...options, port: 0 });
    if (await portOpen(spec.port)) {
      if (options.port && options.port !== spec.port) throw new Error('此数据目录的 Connect 服务已使用其他端口，请先停止原服务。');
      const [row] = await inspectServices(context, [spec]);
      if (row.owners.length && row.owners[0].pid !== entry.pid) throw new Error('Connect 实例进程已变化。');
      return true;
    }
  }
  if (options.port && await portOpen(options.port)) throw new Error(`Connect 端口 ${options.port} 已被占用。`);
  return false;
}

export async function startConnect(context, options) {
  const args = ['--json', '--app-url', options.origin, '--data-dir', options.directory, '--port', String(options.port)];
  if (options.noOpen) args.push('--no-open');
  if (!options.bin) args.unshift('apps/connect/bin/artis-connect.mjs');
  const child = startProcess('artis-connect', options.bin || process.execPath, args, context.root, {}, 'pipe');
  const output = createInterface({ input: child.stdout });
  const timer = setTimeout(() => output.close(), 30_000);
  try {
    for await (const line of output) {
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      if (event.event !== 'ready') continue;
      const spec = connectSpec(event.serviceURL, event.instanceId, options);
      await inspectServices(context, [spec], { register: true });
      statuses.push({ label: spec.label, status: event.reused ? 'reused' : 'started', port: spec.port });
      if (event.reused) await new Promise((resolve, reject) => {
        const done = code => code === 0 ? resolve() : reject(new Error('Connect 未能完成配对。'));
        if (child.exitCode !== null) done(child.exitCode);
        else child.once('exit', done);
      });
      console.info(`配对页面：${event.launchURL}`);
      return;
    }
    throw new Error('Connect 未返回就绪事件，请检查 CLI 和数据目录。');
  } finally {
    clearTimeout(timer);
    output.close();
  }
}
