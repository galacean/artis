import { randomUUID } from 'node:crypto';
import { canonicalSerialize } from '@galacean/artis-app-protocol';
import type { SharedCanvasItem } from '@galacean/artis-app-protocol';
import { parseJSON, WorkspaceError } from '@galacean/artis-workspace';
import type { CanvasItem, SourceFile } from '@galacean/artis-workspace';
import type { AgentDatabase } from '../storage/database.js';
import { contentHash } from './object-store.js';

export type CheckpointSnapshot = {
  pluginSettings: import('../storage/plugin-settings.js').ProjectPluginSettings;
  files: Record<string, SourceFile>;
  items: CanvasItem[];
  hidden: string[];
  canvas: SharedCanvasItem[];
  works: { work_id: string; hash: string; generation_json: string; deleted: number; presented: number }[];
  bindings: { node_id: string; work_id: string }[];
};

export type Checkpoint = { id: string; name: string; createdAt: string; isCurrent: boolean };

/** A completed restore remains meaningful after its checkpoint is renamed or deleted. */
export type ProjectRestoration = { epoch: number; checkpointId: string; checkpointName: string; restoredAt: string };

// BaseItem.toSchema fills these defaults when an Agent-created card first goes
// through the editor. Compare that round trip without rewriting the saved canvas.
function comparableItem(item: SharedCanvasItem): SharedCanvasItem {
  const property = { rotation: [0, 0, 0], scale: [1, 1], ...item.property };

  // Fitting the viewport after zooming can round unit scale to 1.000000000000075.
  // Ignore this only in the comparison, preserving the stored transform.
  if (Array.isArray(property.scale)) {
    property.scale = property.scale.map(value => typeof value === 'number' && Math.abs(value - 1) <= 1e-12 ? 1 : value);
  }

  return {
    schemaVersion: 1, duration: 999, delay: 0, endBehavior: 5, // EndBehavior.freeze
    visible: true, isLocked: false, isCoreEditable: true,
    ...item,
    property,
  };
}

export function snapshotHash(snapshot: CheckpointSnapshot): string {
  // SQL row order and hidden ID order are incidental. Canvas order determines stacking.
  return contentHash(canonicalSerialize({
    pluginSettings: snapshot.pluginSettings,
    files: snapshot.files,
    items: snapshot.items,
    hidden: [...snapshot.hidden].sort(),
    canvas: snapshot.canvas.map(comparableItem),
    works: Object.fromEntries(snapshot.works.map(row => [row.work_id, {
      hash: row.hash, generation: parseJSON(row.generation_json), deleted: row.deleted, presented: row.presented,
    }])),
    bindings: Object.fromEntries(snapshot.bindings.map(row => [row.node_id, row.work_id])),
  }));
}

function checkpointName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';

  if (!name || name.length > 120) { throw new WorkspaceError('CHECKPOINT_NAME', '请输入至多 120 字的存档名称。'); }

  return name;
}

function missing(): WorkspaceError {
  return new WorkspaceError('CHECKPOINT_MISSING', '存档不存在。', 404);
}

export class CheckpointStore {
  constructor(private readonly db: AgentDatabase['db']) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS code_project_checkpoints (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        content_hash TEXT NOT NULL CHECK(length(content_hash) = 64),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS code_project_checkpoints_by_date ON code_project_checkpoints(project_id, created_at);
      CREATE INDEX IF NOT EXISTS code_project_checkpoints_by_content ON code_project_checkpoints(project_id, content_hash);
      CREATE TABLE IF NOT EXISTS code_project_restorations(project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, epoch INTEGER NOT NULL, checkpoint_id TEXT NOT NULL, checkpoint_name TEXT NOT NULL, restored_at TEXT NOT NULL);
    `);
  }

  save(projectId: string, value: unknown, snapshot: CheckpointSnapshot, hash = snapshotHash(snapshot)): Checkpoint {
    const name = checkpointName(value);
    const id = `checkpoint-${randomUUID()}`;
    const createdAt = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO code_project_checkpoints (id, project_id, name, snapshot_json, content_hash, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, projectId, name, JSON.stringify(snapshot), hash, createdAt);

    return { id, name, createdAt, isCurrent: true };
  }

  hasContent(projectId: string, hash: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM code_project_checkpoints WHERE project_id=? AND content_hash=? LIMIT 1').get(projectId, hash));
  }

  restoration(projectId: string): ProjectRestoration | undefined {
    return this.db.prepare('SELECT epoch, checkpoint_id AS checkpointId, checkpoint_name AS checkpointName, restored_at AS restoredAt FROM code_project_restorations WHERE project_id=?').get(projectId) as ProjectRestoration | undefined;
  }

  recordRestoration(projectId: string, id: string, epoch: number): void {
    const checkpoint = this.db.prepare('SELECT name FROM code_project_checkpoints WHERE project_id=? AND id=?').get(projectId, id) as { name: string } | undefined;

    if (!checkpoint) { throw missing(); }
    this.db.prepare('INSERT OR REPLACE INTO code_project_restorations VALUES(?,?,?,?,?)').run(projectId, epoch, id, checkpoint.name, new Date().toISOString());
  }

  readForRestore(projectId: string, id: string, currentHash: string): CheckpointSnapshot | undefined {
    const row = this.db.prepare(`
      SELECT CASE WHEN content_hash <> ? THEN snapshot_json END AS snapshot
      FROM code_project_checkpoints WHERE id=? AND project_id=?
    `).get(currentHash, id, projectId) as { snapshot: string | null } | undefined;

    if (!row) { throw missing(); }

    return row.snapshot === null ? undefined : parseJSON<CheckpointSnapshot>(row.snapshot);
  }

  list(projectId: string, currentHash: string): Checkpoint[] {
    const rows = this.db.prepare(`
      SELECT id, name, created_at AS createdAt, content_hash AS hash
      FROM code_project_checkpoints WHERE project_id=? ORDER BY created_at DESC, rowid DESC
    `).all(projectId) as { id: string; name: string; createdAt: string; hash: string }[];

    return rows.map(({ id, name, createdAt, hash }) => ({ id, name, createdAt, isCurrent: hash === currentHash }));
  }

  rename(projectId: string, id: string, value: unknown): { id: string; name: string } {
    const name = checkpointName(value);

    if (!this.db.prepare('UPDATE code_project_checkpoints SET name=? WHERE id=? AND project_id=?').run(name, id, projectId).changes) { throw missing(); }

    return { id, name };
  }

  delete(projectId: string, id: string): void {
    if (!this.db.prepare('DELETE FROM code_project_checkpoints WHERE id=? AND project_id=?').run(id, projectId).changes) { throw missing(); }
  }
}
