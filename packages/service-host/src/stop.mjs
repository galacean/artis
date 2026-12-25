#!/usr/bin/env node
import { setTimeout as delay } from 'node:timers/promises';

import { registeredServices } from './instance-registry.mjs';
import { discoverAppProcesses, processes, repository } from './processes.mjs';
export { discoverAppProcesses } from './processes.mjs';

export async function stopAppServices({ root = repository, identify, dryRun = false, force = false, timeoutMs = 8000, report = console.info } = {}) {
  if (!['darwin', 'linux'].includes(process.platform)) throw new Error('app:down 当前支持 macOS/Linux；其它系统请在启动终端按 Ctrl+C。');
  const targets = discoverAppProcesses(root, identify);

  const registered = [...registeredServices(root, targets, !dryRun).values()];
  if (!targets.length) { report('当前 worktree 没有运行中的 App 服务。'); return []; }
  for (const entry of targets) {
    const services = registered.filter(record => record.pid === entry.pid).map(record => `${record.label}:${record.port}`);
    report(`${dryRun ? '将停止' : '停止'} ${services.join('、') || entry.label} (PID ${entry.pid})`);
  }
  if (dryRun) return targets;
  await stopServiceProcesses(targets, { force, timeoutMs });
  const restarted = discoverAppProcesses(root, identify);

  registeredServices(root, restarted, true);
  if (restarted.length) throw new Error(`停机后仍发现 App 进程，可能被外部监听器重新启动：${restarted.map(entry => entry.pid).join(', ')}。请检查对应启动终端。`);
  report('App 服务已停止，项目数据保留。');
  return targets;
}

// Only pass verified snapshots. Never expand the selection after the user confirms.
export async function stopServiceProcesses(targets, { force = false, timeoutMs = 8000 } = {}) {
  const stillRunning = () => {
    const live = new Map(processes().map(entry => [entry.pid, entry]));

    return targets.filter(entry => live.get(entry.pid)?.started === entry.started && live.get(entry.pid)?.command === entry.command);
  };
  const signal = (entries, name) => {
    for (const entry of entries) {
      try { process.kill(entry.pid, name); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    }
  };

  // Stop launchers/watchers before children so they cannot restart a stopped service.
  const ordered = [...targets].sort((a, b) => targets.some(entry => entry.parent === b.pid) - targets.some(entry => entry.parent === a.pid));
  const alive = new Set(stillRunning().map(entry => entry.pid));

  signal(ordered.filter(entry => alive.has(entry.pid)), 'SIGTERM');
  const deadline = Date.now() + timeoutMs;
  let remaining;

  while ((remaining = stillRunning()).length && Date.now() < deadline) await delay(150);
  if (remaining.length && force) {
    signal(remaining, 'SIGKILL');
    await delay(300);
    remaining = stillRunning();
  }
  if (remaining.length) throw new Error(`仍有进程未退出：${remaining.map(entry => entry.pid).join(', ')}。可重试 pnpm app:down -- --force。`);
}
