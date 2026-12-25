import { randomUUID } from 'node:crypto';
import type { TitleInput, ProjectRecord } from '@galacean/artis-app-protocol';
import type { AgentDatabase } from './database.js';

type ProjectRow = {
  id: string;
  title: string;
  title_source: ProjectRecord['titleSource'];
  canvas_version: number;
  canvas_content_hash: string | null;
  canvas_saved_at: number | null;
  created_at: number;
  updated_at: number;
}

type ProjectListRow = ProjectRow & { conversation_count: number }

function iso (value: number): string {
  return new Date(value).toISOString();
}

function toProjectRecord (row: ProjectRow, conversationCount?: number): ProjectRecord {
  return {
    id: row.id,
    title: row.title,
    titleSource: row.title_source,
    canvasVersion: row.canvas_version,
    ...(row.canvas_content_hash ? { canvasContentHash: row.canvas_content_hash } : {}),
    ...(row.canvas_saved_at ? { canvasSavedAt: iso(row.canvas_saved_at) } : {}),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    ...(conversationCount !== undefined ? { conversationCount } : {}),
  };
}

export class ProjectStore {
  constructor (private readonly database: AgentDatabase) { }

  list (): ProjectRecord[] {
    const rows = this.database.db.prepare('SELECT p.*, COUNT(c.id) AS conversation_count FROM projects p LEFT JOIN conversations c ON c.project_id = p.id WHERE p.id NOT IN (SELECT project_id FROM importing_projects) GROUP BY p.id ORDER BY p.updated_at DESC, p.id ASC').all() as ProjectListRow[];

    return rows.map(row => toProjectRecord(row, row.conversation_count));
  }

  get (projectId: string): ProjectRecord | undefined {
    const row = this.database.db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as ProjectRow | undefined;

    return row && toProjectRecord(row);
  }

  create (input: TitleInput): ProjectRecord {
    const now = Date.now();
    const id = `project-${randomUUID()}`;

    this.database.db.prepare('INSERT INTO projects (id, title, title_source, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, input.title.trim(), input.titleSource, now, now);

    return this.get(id)!;
  }

  /** Publish a project only once its assets, views and first checkpoint are complete. */
  beginImport (title: string): ProjectRecord {
    return this.database.db.transaction(() => {
      const project = this.create({ title, titleSource: 'user' });

      this.database.db.prepare('INSERT INTO importing_projects VALUES (?)').run(project.id);

      return project;
    })();
  }

  finishImport (projectId: string, complete: () => void): void {
    this.database.db.transaction(() => {
      this.database.db.prepare('DELETE FROM importing_projects WHERE project_id=?').run(projectId);
      complete();
    })();
  }

  update (projectId: string, title: string): ProjectRecord | undefined {
    this.database.db.prepare('UPDATE projects SET title = ?, title_source = \'user\', updated_at = ? WHERE id = ?').run(title.trim(), Date.now(), projectId);

    return this.get(projectId);
  }

  delete (projectId: string): boolean {
    return this.database.db.prepare('DELETE FROM projects WHERE id = ?').run(projectId).changes > 0;
  }
}
