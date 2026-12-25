import { existsSync, realpathSync } from 'node:fs';
import { mkdir, rename } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverAppProcesses as discover, appServiceStatus as status } from '../../packages/service-host/src/processes.mjs';
import { servicePorts } from '../service-config.mjs';
import { identifyService } from './process-identity.mjs';
export const repository = fileURLToPath(new URL('../../', import.meta.url));
export const discoverAppProcesses = (root = repository, identify = identifyService) => discover(root, identify);
export const appServiceStatus = (options = {}) => {
  const rows = status({ root: repository, identify: identifyService, ports: servicePorts(), ...options });
  if (options.includeConnect !== false && !rows.some(row => row.label === 'Connect CLI')) rows.push({ label: 'Connect CLI', port: '随机端口', status: 'stopped', owners: [] });
  return rows;
};

const require = createRequire(new URL('../../packages/app-server/package.json', import.meta.url));

/** Check the real SQLite exclusion lock, not the existence of a leftover lock file. */
export function assertLocalDataAvailable(dataDirectory, root = repository) {
  const file = path.join(dataDirectory, '.daemon-lock.sqlite');

  if (!existsSync(file)) return;
  const Database = require('better-sqlite3');
  const database = new Database(file, { timeout: 0 });

  try {
    database.exec('BEGIN EXCLUSIVE; ROLLBACK;');
  } catch (error) {
    if (!['SQLITE_BUSY', 'SQLITE_LOCKED'].includes(error.code)) throw error;
    const holders = ['darwin', 'linux'].includes(process.platform)
      ? discoverAppProcesses(root).filter(entry => entry.dataDirectory === realpathSync(dataDirectory))
      : [];
    const detail = holders.map(entry => `PID ${entry.pid}`).join(', ');

    throw new Error(`[local] 数据目录正被另一个服务占用：${dataDirectory}${detail ? `（${detail}）` : ''}。先运行 pnpm app:status 查看，包括自定义端口；关闭原启动终端或运行 pnpm app:down 后再启动。不要删除锁文件。`, { cause: error });
  } finally {
    database.close();
  }
}


/**
 * Prepare a local data directory for the current v1 service. An incompatible
 * database is moved aside with its original schema in the directory name.
 * The application database itself remains strict and never migrates schemas.
 */
export async function prepareLocalDataDirectory (dataDirectory, root = repository) {
  assertLocalDataAvailable(dataDirectory, root);
  const databaseFile = path.join(dataDirectory, 'app.sqlite');

  if (!existsSync(databaseFile)) {
    return undefined;
  }
  const Database = require('better-sqlite3');
  const database = new Database(databaseFile, { readonly: true, fileMustExist: true });
  let version;

  try {
    version = Number(database.pragma('user_version', { simple: true }));
  } finally {
    database.close();
  }
  if (version === 0 || version === 1) {
    return undefined;
  }

  const timestamp = new Date().toISOString().replaceAll(/[-:.TZ]/g, '').slice(0, 14);
  let backup = `${dataDirectory}-schema${version}-backup-${timestamp}`;
  let suffix = 0;

  while (existsSync(backup)) {
    suffix += 1;
    backup = `${dataDirectory}-schema${version}-backup-${timestamp}-${suffix}`;
  }
  await rename(dataDirectory, backup);
  await mkdir(dataDirectory, { recursive: true, mode: 0o700 });
  console.warn(`[local] 数据目录 schema ${version} 与当前版本 schema 1 不兼容。旧数据已备份到 ${backup}，将使用新的空数据目录启动。`);

  return backup;
}
