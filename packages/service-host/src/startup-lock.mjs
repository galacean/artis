import path from 'node:path';
import { mkdir, realpath } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';

/** Serialize preflight, builds and startup. SQLite releases the lock on process exit. */
export async function withStartupLocks(roots, operation, { timeoutMs = 120_000, report = console.info } = {}) {
  const directories = [...new Set(await Promise.all(roots.map(root => realpath(root))))].sort();
  const held = [];
  try {
    for (const root of directories) {
      const directory = path.join(root, '.aa', 'services');
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const database = new DatabaseSync(path.join(directory, 'startup.sqlite'), { timeout: 0 });
      const deadline = Date.now() + timeoutMs;
      let reported = false;
      try {
        while (true) {
          try { database.exec('BEGIN EXCLUSIVE'); break; }
          catch (error) {
            if (![5, 6].includes(error.errcode & 0xff)) throw error;
            if (Date.now() >= deadline) throw new Error(`另一个启动命令仍在准备服务：${root}。请检查原启动终端后重试。`, { cause: error });
            if (!reported) { report(`另一个启动命令正在准备服务，等待完成后复用：${root}`); reported = true; }
            await delay(100);
          }
        }
        held.push(database);
      } catch (error) { database.close(); throw error; }
    }
    return await operation();
  } finally {
    for (const database of held.reverse()) {
      try { database.exec('ROLLBACK'); } finally { database.close(); }
    }
  }
}
