import net from 'node:net';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from 'node:util';

export const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

export async function envFrom(file) {
  try { return parseEnv(await readFile(file, 'utf8')); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
}

export function portOpen(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port });
    const finish = value => {
      socket.destroy();
      resolve(value);
    };

    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(800, () => finish(false));
  });
}

export async function waitForPort(port, host = '127.0.0.1', timeout = 120_000, child) {
  const deadline = Date.now() + timeout;

  while (Date.now() < deadline) {
    if (child && (child.exitCode !== null || child.signalCode !== null || child.startError)) {
      throw new Error(`服务在端口 ${port} 就绪前已退出，请检查上面的启动错误。`);
    }
    if (await portOpen(port, host)) return;
    await delay(500);
  }

  throw new Error(`等待 ${host}:${port} 超时。`);
}

const children = new Map();
export const statuses = [];
let stopping;
let onIdle;

function display(command, args) {
  return [command, ...args].join(' ');
}

export function startProcess(label, command, args, cwd = process.cwd(), extraEnv = {}, stdout = 'inherit') {
  if (stopping) throw new Error('启动器正在退出。');
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdio: ['inherit', stdout, 'inherit'],
    detached: process.platform !== 'win32',
  });
  children.set(label, child);
  child.once('error', error => {
    child.startError = error;
    children.delete(label);
    console.error(`[${label}] ${error.message}`);
    if (!stopping) void stopAll().finally(() => process.exit(1));
  });
  child.once('exit', (code, signal) => {
    children.delete(label);
    if (!stopping && code !== 0) {
      console.error(`[${label}] 已退出：${code === null ? signal : `code ${code}`}`);
      void stopAll().finally(() => process.exit(code ?? 1));
    }
    if (children.size === 0 && !stopping) onIdle?.();
  });
  console.info(`[${label}] ${display(command, args)}`);

  return child;
}

export async function ensure(label, port, start) {
  if (await portOpen(port)) {
    statuses.push({ label, status: 'reused', port });

    return;
  }

  const child = await start();
  await waitForPort(port, '127.0.0.1', 120_000, child);
  statuses.push({ label, status: 'started', port });

  return child;
}

function stopAll() {
  // pnpm and the terminal can both forward a signal. All callers wait for the same shutdown.
  stopping ??= Promise.all([...children.values()].reverse().map(async child => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    const signal = name => {
      try {
        if (process.platform === 'win32') child.kill(name);
        else process.kill(-child.pid, name);
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    };
    const exited = new Promise(resolve => child.once('exit', resolve));
    const timeout = setTimeout(() => signal('SIGKILL'), 8000);

    try {
      signal('SIGTERM');
      await exited;
    } finally {
      clearTimeout(timeout);
    }
  }));
  return stopping;
}

/** Keep the CLI alive only for children it started. Reused listeners are never signalled. */
export async function runServices(start) {
  const shutdown = () => void stopAll().finally(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  try {
    await start();
    console.info('\n启动结果：');
    for (const entry of statuses) console.info(`  ${entry.status === 'reused' ? '复用' : '启动'} ${entry.label} (${entry.port})`);
    if (children.size) {
      console.info('\n保持当前终端运行；Ctrl+C 只停止本次脚本启动的服务。');
      await new Promise(resolve => { onIdle = resolve; });
    } else {
      console.info('\n没有新进程需要管理。');
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    await stopAll();
    process.exitCode = 1;
  } finally {
    process.removeListener('SIGINT', shutdown);
    process.removeListener('SIGTERM', shutdown);
  }
}
