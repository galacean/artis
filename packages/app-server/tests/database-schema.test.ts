import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { AgentDatabase, AppDatabaseSchemaMismatchError } from '../src/storage/database.js';

const cleanups: string[] = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});

describe('app database schema guard', () => {
  it('reports an actionable mismatch without modifying the incompatible database', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-schema-mismatch-'));

    cleanups.push(directory);
    const databasePath = path.join(directory, 'app.sqlite');
    const connection = new Database(databasePath);

    connection.pragma('user_version = 2');
    connection.exec('CREATE TABLE marker(value TEXT)');
    connection.close();

    const database = new AgentDatabase(directory);

    await expect(database.initialize()).rejects.toSatisfy(error => {
      expect(error).toBeInstanceOf(AppDatabaseSchemaMismatchError);
      expect(error).toMatchObject({ databasePath, foundVersion: 2, expectedVersion: 1, code: 'APP_DATABASE_SCHEMA_MISMATCH' });
      expect((error as Error).message).toContain('ARTIS_AGENT_DATA_DIR');

      return true;
    });

    const reopened = new Database(databasePath, { readonly: true });

    expect(reopened.pragma('user_version', { simple: true })).toBe(2);
    expect(reopened.prepare("SELECT name FROM sqlite_master WHERE name='marker'").get()).toBeDefined();
    reopened.close();
  });
});
