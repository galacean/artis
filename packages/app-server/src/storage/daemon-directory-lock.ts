import { chmod, mkdir } from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';

export class DaemonDirectoryLockedError extends Error {
  constructor () {
    super('Another daemon already owns this data directory.');
    this.name = 'DaemonDirectoryLockedError';
  }
}

export class DaemonDirectoryLock {
  private constructor (private readonly database: Database.Database) { }

  static async acquire (dataDirectory: string): Promise<DaemonDirectoryLock> {
    await mkdir(dataDirectory, { recursive: true, mode: 0o700 });
    await chmod(dataDirectory, 0o700);
    const lockPath = path.join(dataDirectory, '.daemon-lock.sqlite');
    const database = new Database(lockPath, { timeout: 0 });

    try {
      database.pragma('journal_mode = DELETE');
      database.exec('BEGIN EXCLUSIVE');
      database.exec('CREATE TABLE IF NOT EXISTS daemon_lock (pid INTEGER NOT NULL, started_at TEXT NOT NULL)');
      database.exec('DELETE FROM daemon_lock');
      database.prepare('INSERT INTO daemon_lock (pid, started_at) VALUES (?, ?)').run(process.pid, new Date().toISOString());
      await chmod(lockPath, 0o600);

      return new DaemonDirectoryLock(database);
    } catch (error) {
      database.close();
      if (error instanceof Error && 'code' in error && (error.code === 'SQLITE_BUSY' || error.code === 'SQLITE_LOCKED')) {
        throw new DaemonDirectoryLockedError();
      }
      throw error;
    }
  }

  async release (): Promise<void> {
    try {
      if (this.database.inTransaction) {
        this.database.exec('ROLLBACK');
      }
    } finally {
      this.database.close();
    }
  }
}
