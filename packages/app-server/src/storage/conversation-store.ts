import { randomUUID } from 'node:crypto';
import type { TitleInput, ConversationSummary, RunStatus } from '@galacean/artis-app-protocol';
import type { AgentDatabase } from './database.js';

type ConversationRow = { id: string; project_id: string; title: string; title_source: ConversationSummary['titleSource']; message_count: number; run_status: string | null; created_at: number; updated_at: number }
const iso = (value: number): string => new Date(value).toISOString();

function record (row: ConversationRow): ConversationSummary {
  return { id: row.id, projectId: row.project_id, title: row.title, titleSource: row.title_source, messageCount: row.message_count, ...(row.run_status !== null ? { runStatus: row.run_status as RunStatus } : {}), createdAt: iso(row.created_at), updatedAt: iso(row.updated_at) };
}

const LATEST_RUN_STATUS = '(SELECT r.run_status FROM messages r WHERE r.conversation_id = c.id AND r.run_id IS NOT NULL ORDER BY r.position DESC LIMIT 1) AS run_status';
const SELECT = `SELECT c.*, COUNT(m.id) AS message_count, ${LATEST_RUN_STATUS} FROM conversations c LEFT JOIN messages m ON m.conversation_id = c.id`;

export class ConversationStore {
  constructor (private readonly database: AgentDatabase) { }

  list (projectId: string): ConversationSummary[] {
    return (this.database.db.prepare(`${SELECT} WHERE c.project_id = ? GROUP BY c.id ORDER BY c.updated_at DESC, c.id ASC`).all(projectId) as ConversationRow[]).map(record);
  }

  get (projectId: string, conversationId: string): ConversationSummary | undefined {
    const row = this.database.db.prepare(`${SELECT} WHERE c.project_id = ? AND c.id = ? GROUP BY c.id`).get(projectId, conversationId) as ConversationRow | undefined;

    return row === undefined ? undefined : record(row);
  }

  create (projectId: string, input: TitleInput): ConversationSummary | undefined {
    if (this.database.db.prepare('SELECT 1 FROM projects WHERE id = ?').get(projectId) === undefined) {
      return undefined;
    }
    const now = Date.now();
    const id = `conversation-${randomUUID()}`;

    this.database.db.prepare('INSERT INTO conversations (id, project_id, title, title_source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, projectId, input.title.trim(), input.titleSource, now, now);

    return this.get(projectId, id);
  }

  update (projectId: string, conversationId: string, title: string): ConversationSummary | undefined {
    this.database.db.prepare('UPDATE conversations SET title = ?, title_source = \'user\', updated_at = ? WHERE id = ? AND project_id = ?').run(title.trim(), Date.now(), conversationId, projectId);

    return this.get(projectId, conversationId);
  }

  delete (projectId: string, conversationId: string): boolean {
    return this.database.db.prepare('DELETE FROM conversations WHERE id = ? AND project_id = ?').run(conversationId, projectId).changes > 0;
  }
}
