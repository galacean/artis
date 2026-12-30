import { createInterface } from 'node:readline/promises';
import { AppDatabaseSchemaMismatchError } from '@galacean/artis-app-server';
import { LocalDataError, type Recovery } from '@galacean/artis-agent-daemon/connect';

const chinese = new Intl.DateTimeFormat().resolvedOptions().locale.startsWith('zh');
const choose = (en: string, zh: string) => chinese ? zh : en;

export function terminalRecovery(json: boolean): Recovery {
  return {
    async confirm({ directory, projects }) {
      if (json || !process.stdin.isTTY || !process.stderr.isTTY || (process.env.CI ?? '') !== '') {
        throw new LocalDataError('ARTIS_RECOVERY_REQUIRED', choose(
          'This folder contains pre-release Artis data. Run Connect in an interactive terminal without --json to back it up, or append --data-dir "./artis-new" to use a new, empty folder.',
          '检测到开发版项目。请在交互式终端去掉 --json 重新运行并确认备份，或在命令末尾加上 --data-dir "./artis-new" 使用新的空目录。',
        ));
      }
      const rl = createInterface({ input: process.stdin, output: process.stderr });
      const abort = new AbortController();

      rl.once('SIGINT', () => abort.abort());
      rl.once('close', () => abort.abort());
      try {
        console.error(choose(
          `Artis found ${projects} project(s) from a pre-release version in ${directory}.\nConnect can move the old data to a backup next to this folder and start fresh.\nOld projects will stay in the backup and will not appear in the new workspace.`,
          `Artis 在 ${directory} 中发现 ${projects} 个开发版项目，当前版本无法直接打开。\n可以把原数据移到同级备份目录，再创建新工作空间。旧项目会保留在备份中，不会自动导入。`,
        ));
        const answer = await rl.question(choose('Back up and continue? [y/N] ', '备份并继续启动？ [y/N] '), { signal: abort.signal });

        return /^(y|yes)$/i.test(answer.trim());
      } catch (error) {
        if (abort.signal.aborted) { return false; }
        throw error;
      } finally {
        rl.close();
      }
    },
    archived(backup) {
      console.error(choose(`Previous data saved in ${backup}`, `原有数据已备份到 ${backup}`));
    },
  };
}

export function startupFailure(error: unknown) {
  if (error instanceof AppDatabaseSchemaMismatchError || (error instanceof Error && error.message.startsWith('Invalid app.sqlite schema:'))) {
    const file = error instanceof AppDatabaseSchemaMismatchError ? error.databasePath : 'app.sqlite';

    return { code: 'APP_DATABASE_SCHEMA_MISMATCH', message: choose(
      `This version cannot open the data in ${file}. Check for a newer Artis Connect release or use the version that created the data. To start separately, append --data-dir "./artis-new" with an empty folder.`,
      `当前版本无法打开 ${file}。请升级 Artis Connect 或使用创建这些数据的版本。也可以在命令末尾加上 --data-dir "./artis-new" 指定新的空目录。`,
    ) };
  }
  if (error instanceof LocalDataError) {
    const message = error.code === 'ARTIS_RECOVERY_CANCELLED' ? choose(error.message, '已取消启动，原有数据保留在原处。') : error.message;

    return { code: error.code, message };
  }
  const failure = error as { name?: string; code?: string; errcode?: number } | undefined;

  if (failure?.name === 'DaemonDirectoryLockedError' || ['SQLITE_BUSY', 'SQLITE_LOCKED'].includes(failure?.code ?? '') || failure?.errcode === 5 || failure?.errcode === 6) {
    return { code: 'ARTIS_DATA_BUSY', message: choose(
      'This data folder is in use. Stop the other Artis service in its original terminal and retry. Keep the lock files in place.',
      '数据目录正在使用中。请先在原终端停止另一个 Artis 服务，再重试。请勿删除锁文件。',
    ) };
  }
  if (failure?.errcode === 11 || failure?.errcode === 26 || ['SQLITE_CORRUPT', 'SQLITE_NOTADB'].includes(failure?.code ?? '') || error instanceof Error && error.message.startsWith('app.sqlite integrity check failed')) {
    return { code: 'ARTIS_DATA_DAMAGED', message: choose(
      'Artis cannot read this database. Keep the original folder and restore a verified backup to a separate directory.',
      '无法读取项目数据库。请保留原目录，将可用备份恢复到其他目录。',
    ) };
  }

  return { code: 'ARTIS_START_FAILED', message: error instanceof Error ? error.message : String(error) };
}
