import type { AgentDatabase } from '@galacean/artis-app-server/plugin';
import { assertProjectId } from '@galacean/artis-app-server/plugin';
import type { WorkspaceObjectStore } from '@galacean/artis-app-server/plugin';
import { UIFileConflictError, UIFileFormatError } from './file-system.js';

type Kind = 'workflow' | 'artifact' | 'system' | 'snapshot';
type FileRecord = { path: string; sha256: string; size: number };
type Row = { name: string; version: number; data: string };

/** The database owns visibility. Blobs are written and checked before a synchronous SQL commit. */
export class UIStorage {
  constructor (readonly database: AgentDatabase, readonly objects: WorkspaceObjectStore, readonly views?: import('@galacean/artis-app-server/plugin').PluginServices['views']) {
    database.db.exec(`
      CREATE TABLE IF NOT EXISTS ui_records (
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        kind TEXT NOT NULL, name TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL,
        PRIMARY KEY(project_id,kind,name,version)
      );
      CREATE TABLE IF NOT EXISTS ui_chunks (
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        workflow_id TEXT NOT NULL, position INTEGER NOT NULL, action_id TEXT NOT NULL, hash TEXT NOT NULL,
        PRIMARY KEY(project_id,workflow_id,position)
      );
    `);
  }

  rows (project: string, kind: Kind, name?: string): Row[] {
    assertProjectId(project);
    const sql = 'SELECT name,version,data FROM ui_records WHERE project_id=? AND kind=?';

    return (name === undefined
      ? this.database.db.prepare(sql + ' ORDER BY name,version').all(project, kind)
      : this.database.db.prepare(sql + ' AND name=? ORDER BY version').all(project, kind, name)) as Row[];
  }

  read (project: string, kind: Kind, name: string, version = 0): unknown {
    assertProjectId(project);
    const row = this.database.db.prepare('SELECT data FROM ui_records WHERE project_id=? AND kind=? AND name=? AND version=?')
      .get(project, kind, name, version) as { data: string } | undefined;

    return row && JSON.parse(row.data);
  }

  insert (project: string, kind: Kind, name: string, version: number, value: unknown): void {
    const result = this.database.db.prepare('INSERT INTO ui_records VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING')
      .run(project, kind, name, version, JSON.stringify(value));

    if (!result.changes) { throw new UIFileConflictError('This version already exists.'); }
  }

  update (project: string, kind: 'workflow', name: string, expected: number, value: unknown): void {
    const field = '$.stateVersion';
    const result = this.database.db.prepare('UPDATE ui_records SET data=? WHERE project_id=? AND kind=? AND name=? AND version=0 AND json_extract(data,?)=?')
      .run(JSON.stringify(value), project, kind, name, field, expected);

    if (!result.changes) { throw new UIFileConflictError('The saved version has changed.'); }
  }

  async putFiles (files: { path: string; content: string | Uint8Array }[], expected: FileRecord[]): Promise<void> {
    const records = new Map(expected.map(file => [file.path, file]));

    for (const file of files) {
      const bytes = Buffer.from(file.content);
      const record = records.get(file.path);

      if (record?.size !== bytes.length || await this.objects.put(bytes) !== record.sha256) {
        throw new UIFileFormatError('Dependency changed during publication.');
      }
    }
  }

  async files (records: FileRecord[]): Promise<Map<string, Buffer>> {
    const files = new Map<string, Buffer>();

    for (const record of records) {
      const bytes = await this.objects.read(record.sha256).catch(() => undefined);

      if (!bytes || bytes.length !== record.size) { throw new UIFileFormatError('Missing or damaged UI dependency: ' + record.path); }
      files.set(record.path, bytes);
    }

    return files;
  }
}
