import { lstatSync, mkdtempSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AppDatabaseSchemaMismatchError } from '@galacean/artis-app-server';

export type LegacyData = { directory: string; projects: number };
export type Recovery = {
  confirm: (data: LegacyData) => Promise<boolean>;
  archived: (backup: string) => void;
};

export class LocalDataError extends Error {
  readonly code: string;
  constructor(code: string, message: string, cause?: unknown) {
    super(message, { cause });
    this.code = code;
  }
}

// Before v1, the desktop build used user_version 2. Future databases can also
// use 2. Require the old project/checkpoint layout and reject v1-era tables.
function legacyProjects(db: import('node:sqlite').DatabaseSync): number | undefined {
  if (db.prepare('PRAGMA user_version').get()?.user_version !== 2) { return; }
  const tables = new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(row => row.name));

  if (tables.has('importing_projects') || tables.has('app_plugin_settings') || tables.has('message_annotation_previews')) { return; }
  const layouts = {
    projects: 'id,title,title_source,canvas_version,canvas_content_hash,canvas_saved_at,created_at,updated_at',
    workspace_canvas: 'project_id,state,version,hash,saved_at',
    code_projects: 'project_id,revision,epoch,files_json,items_json,hidden_json',
    code_checkpoints: 'id,project_id,name,snapshot_json,created_at',
    code_checkpoint_hashes: 'checkpoint_id,content_hash',
  };
  const columns = db.prepare('SELECT name FROM pragma_table_info(?) ORDER BY cid');

  for (const [name, expected] of Object.entries(layouts)) {
    if (!tables.has(name) || columns.all(name).map(row => row.name).join(',') !== expected) { return; }
  }
  if (db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok') {
    throw new LocalDataError('ARTIS_DATA_DAMAGED', 'The local Artis database failed its integrity check. Restore a verified backup.');
  }

  return Number(db.prepare('SELECT COUNT(*) AS count FROM projects').get()?.count);
}

// Keep the directory itself and the startup/daemon locks in place. Other
// services sharing the development .aa directory own their own subdirectories.
const isStoreEntry = (name: string) => [
  'app.sqlite', 'app.sqlite-wal', 'app.sqlite-shm', 'app.sqlite-journal',
  'projects', 'objects', 'runs', 'tmp', 'example-cache', 'provider-profiles.json',
  'media-config.json', 'connect-id', 'connect-instance.json',
].includes(name);

function moveStore(from: string, to: string) {
  const entries = readdirSync(from).filter(isStoreEntry);
  const moved: string[] = [];

  try {
    for (const name of entries) {
      if (lstatSync(path.join(to, name), { throwIfNoEntry: false })) {
        throw new Error('Refusing to overwrite ' + path.join(to, name));
      }
      renameSync(path.join(from, name), path.join(to, name));
      moved.push(name);
    }
  } catch (error) {
    for (const name of moved.reverse()) { renameSync(path.join(to, name), path.join(from, name)); }
    throw error;
  }
}

async function withDirectoryLock<T>(directory: string, action: () => T | Promise<T>): Promise<T> {
  const { DatabaseSync } = await import('node:sqlite');
  const lock = new DatabaseSync(path.join(directory, '.daemon-lock.sqlite'));

  try {
    lock.exec('BEGIN EXCLUSIVE');

    return await action();
  } finally {
    lock.close();
  }
}

async function confirmLegacyStore(error: AppDatabaseSchemaMismatchError, recovery: Recovery) {
  const { databasePath } = error;
  const directory = path.dirname(databasePath);
  const { DatabaseSync } = await import('node:sqlite');
  const before = lstatSync(databasePath);
  const db = new DatabaseSync(databasePath, { readOnly: true });

  try {
    const revision = () => db.prepare('PRAGMA data_version').get()?.data_version;
    const initial = revision();
    const projects = legacyProjects(db);

    if (projects === undefined) { throw error; }
    if (!await recovery.confirm({ directory, projects })) {
      throw new LocalDataError('ARTIS_RECOVERY_CANCELLED', 'Recovery cancelled. Your existing data is still in place.');
    }
    const after = lstatSync(databasePath);

    if (before.dev !== after.dev || before.ino !== after.ino || initial !== revision()) {
      throw new LocalDataError('ARTIS_DATA_CHANGED', 'The data changed during confirmation. Check the folder and try again.');
    }
  } finally {
    db.close();
  }
}

// A process killed between renames must never start with half of a store.
function transfer(directory: string, marker: string, backup: string, restore = false) {
  writeFileSync(marker, backup, { flag: 'wx', mode: 0o600 });
  try {
    if (restore) {
      moveStore(directory, mkdtempSync(directory + '-failed-start-'));
      moveStore(backup, directory);
    } else {
      moveStore(directory, backup);
    }
  } catch (error) {
    if (!restore && readdirSync(backup).length === 0) { unlinkSync(marker); }
    throw error;
  }
  unlinkSync(marker);
}

/** Only the host opts into recovery. The App Server remains strict. */
export async function startWithDataRecovery<T>(directory: string, start: () => Promise<T>, recovery: Recovery): Promise<T> {
  const marker = path.join(directory, '.artis-recovery');

  if (lstatSync(marker, { throwIfNoEntry: false })) {
    throw new LocalDataError('ARTIS_RECOVERY_INTERRUPTED',
      'Recovery was interrupted. Check the backup path recorded in ' + marker + ' before restarting.');
  }
  let backup: string;

  try {
    return await start();
  } catch (error) {
    if (!(error instanceof AppDatabaseSchemaMismatchError) || error.foundVersion !== 2 ||
      error.databasePath !== path.join(directory, 'app.sqlite') || lstatSync(directory).isSymbolicLink() ||
      !lstatSync(error.databasePath).isFile()) { throw error; }
    backup = await withDirectoryLock(directory, async () => {
      await confirmLegacyStore(error, recovery);
      const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
      let destination: string | undefined;

      try {
        destination = mkdtempSync(directory + '-backup-schema2-' + stamp + '-');
        transfer(directory, marker, destination);

        return destination;
      } catch (cause) {
        const paths = destination !== undefined ? directory + ' and ' + destination : directory;

        throw new LocalDataError('ARTIS_BACKUP_FAILED', 'Backup failed. Startup stopped. Check ' + paths, cause);
      }
    });
  }

  try {
    recovery.archived(backup);

    return await start();
  } catch (failure) {
    try {
      await withDirectoryLock(directory, () => transfer(directory, marker, backup, true));
    } catch (rollback) {
      throw new LocalDataError('ARTIS_RESTORE_FAILED', 'Startup failed. Check your original data at ' + backup + ' and ' + directory, rollback);
    }
    const reason = failure instanceof Error ? failure.message : String(failure);

    throw new LocalDataError('ARTIS_RESTART_FAILED', 'Restored the original data at ' + directory + '. Startup failed. ' + reason, failure);
  }
}
