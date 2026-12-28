import { randomUUID } from 'node:crypto';
import { truncateTitle } from '@galacean/artis-app-protocol';
import type { AssetAttachment, ChatMessageRecord, RunSSEEvent, RunStatus } from '@galacean/artis-app-protocol';
import type { AgentDatabase } from './database.js';

type MessageRow = {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  run_id: string | null;
  run_status: RunStatus | null;
  last_run_event_id: number | null;
  runtime_id: string | null;
  provider_profile_id: string | null;
  client_request_id: string | null;
  position: number;
  created_at: number;
  updated_at: number;
  started_at: number | null;
  ended_at: number | null;
  attachments_json: string | null;
  canvas_element_ids_json: string | null;
  annotations_json: string | null;
}

const iso = (value: number): string => new Date(value).toISOString();

function foldText (events: RunSSEEvent[]): string {
  return events.flatMap(event => event.type === 'agent' && event.payload.type === 'text_delta' ? [event.payload.delta] : []).join('');
}

function parseAssetAttachments (value: string | null): AssetAttachment[] | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(value);

    return Array.isArray(parsed) ? parsed as AssetAttachment[] : undefined;
  } catch {
    return undefined;
  }
}

function parseStringArray (value: string | null): string[] | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(value);

    return Array.isArray(parsed) ? parsed as string[] | undefined : undefined;
  } catch {
    return undefined;
  }
}

function record (row: MessageRow): ChatMessageRecord & { runId?: string } {
  const runId = row.run_id ?? undefined;
  const runStatus = row.run_status ?? undefined;
  const lastRunEventId = row.last_run_event_id ?? undefined;
  const runtimeId = row.runtime_id ?? undefined;
  const providerProfileId = row.provider_profile_id ?? undefined;
  const clientRequestId = row.client_request_id ?? undefined;
  const startedAt = row.started_at === null ? undefined : iso(row.started_at);
  const endedAt = row.ended_at === null ? undefined : iso(row.ended_at);
  const attachments = parseAssetAttachments(row.attachments_json);
  const canvasElementIds = parseStringArray(row.canvas_element_ids_json);

  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    events: [],
    ...(runId === undefined ? {} : { runId }),
    ...(runStatus === undefined ? {} : { runStatus }),
    ...(lastRunEventId === undefined ? {} : { lastRunEventId }),
    ...(runtimeId === undefined ? {} : { runtimeId }),
    ...(providerProfileId === undefined ? {} : { providerProfileId }),
    ...(clientRequestId === undefined ? {} : { clientRequestId }),
    position: row.position,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(endedAt === undefined ? {} : { endedAt }),
    ...(attachments === undefined ? {} : { attachments }),
    ...(row.annotations_json ? { annotations: JSON.parse(row.annotations_json) as ChatMessageRecord['annotations'] } : {}),
    ...(canvasElementIds === undefined ? {} : { canvasElementIds }),
  };
}

/**
 * MessageStore persists conversation rows (user + assistant turns) in SQLite.
 * Run-event history is NOT persisted here; the run directory's `events.jsonl`
 * is the single source of truth, accessed via the injected `eventsForRun`
 * resolver. `list` hydrates raw SSE events into each assistant turn on demand,
 * so the SQLite row stays a tiny metadata-only record instead of a multi-MB
 * events blob.
 */
export class MessageStore {
  constructor (
    private readonly database: AgentDatabase,
    private readonly eventsForRun?: (runId: string) => Promise<RunSSEEvent[]>,
  ) { }

  conversationExists (projectId: string, conversationId: string): boolean {
    return Boolean(this.database.db.prepare('SELECT 1 FROM conversations WHERE id = ? AND project_id = ?').get(conversationId, projectId));
  }

  createTurn (input: { projectId: string; conversationId: string; clientRequestId: string; message: string; omitUserMessage?: boolean; attachments?: AssetAttachment[]; runId: string; runtimeId: string; providerProfileId?: string; canvasElementIds?: string[]; annotations?: ChatMessageRecord['annotations']; annotationPreview?: Buffer }): { assistantMessageId: string; created: boolean } | undefined {
    const db = this.database.db;
    const transaction = db.transaction(() => {
      const conversation = db.prepare('SELECT title_source FROM conversations WHERE id = ? AND project_id = ?').get(input.conversationId, input.projectId) as { title_source: string } | undefined;

      if (!conversation) {
        return undefined;
      }
      const existing = db.prepare('SELECT id FROM messages WHERE conversation_id = ? AND client_request_id = ? AND role = \'assistant\'').get(input.conversationId, input.clientRequestId) as { id: string } | undefined;

      if (existing) {
        return { assistantMessageId: existing.id, created: false };
      }
      const position = (db.prepare('SELECT COALESCE(MAX(position), -1) AS value FROM messages WHERE conversation_id = ?').get(input.conversationId) as { value: number }).value + 1;
      const now = Date.now();
      const userId = `message-${randomUUID()}`;
      const assistantId = `message-${randomUUID()}`;

      if (!input.omitUserMessage) {
        db.prepare(`INSERT INTO messages (id, conversation_id, role, content, attachments_json, canvas_element_ids_json, annotations_json, client_request_id, position, created_at, updated_at, ended_at)
           VALUES (?, ?, 'user', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(userId, input.conversationId, input.message, input.attachments ? JSON.stringify(input.attachments) : null, input.canvasElementIds ? JSON.stringify(input.canvasElementIds) : null, input.annotations ? JSON.stringify({ ...input.annotations, hasPreview: !!input.annotationPreview }) : null, input.clientRequestId, position, now, now, now);
        if (input.annotationPreview) {
          db.prepare('INSERT INTO message_annotation_previews (message_id, png) VALUES (?, ?)').run(userId, input.annotationPreview);
        }
      }
      db.prepare(`INSERT INTO messages (id, conversation_id, role, run_id, run_status, runtime_id, provider_profile_id, client_request_id, position, created_at, updated_at, started_at)
        VALUES (?, ?, 'assistant', ?, 'queued', ?, ?, ?, ?, ?, ?, ?)`)
        .run(assistantId, input.conversationId, input.runId, input.runtimeId, input.providerProfileId ?? null, input.clientRequestId, input.omitUserMessage ? position : position + 1, now, now, now);
      const title = conversation.title_source === 'default' && !input.omitUserMessage
        ? truncateTitle((input.message.trim() || input.annotations?.notes[0]?.text || '').replace(/\s+/g, ' ').trim(), 40)
        : '';

      if (title) {
        db.prepare("UPDATE conversations SET title = ?, title_source = 'prompt', updated_at = ? WHERE id = ? AND title_source = 'default'").run(title, now, input.conversationId);
        db.prepare("UPDATE projects SET title = ?, title_source = 'prompt', updated_at = ? WHERE id = ? AND title_source = 'default'").run(title, now, input.projectId);
      } else {
        db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now, input.conversationId);
      }
      db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now, input.projectId);

      return { assistantMessageId: assistantId, created: true };
    });

    return transaction();
  }

  // Load image bytes only for a specific user turn, never in history or transcript queries.
  annotationPreview(projectId: string, conversationId: string, clientRequestId: string): Buffer | undefined {
    const row = this.database.db.prepare(`SELECT p.png FROM message_annotation_previews p
      JOIN messages m ON m.id = p.message_id JOIN conversations c ON c.id = m.conversation_id
      WHERE c.project_id = ? AND c.id = ? AND m.role = 'user' AND m.client_request_id = ?`)
      .get(projectId, conversationId, clientRequestId) as { png: Buffer } | undefined;

    return row?.png;
  }

  setRunStatus (runId: string, status: RunStatus): void {
    this.database.db.prepare('UPDATE messages SET run_status = ?, updated_at = ? WHERE run_id = ?').run(status, Date.now(), runId);
  }

  recordInteractionResolution (event: RunSSEEvent): void {
    this.database.db.prepare(`UPDATE messages SET last_run_event_id = ?, updated_at = ?
      WHERE run_id = ? AND run_status = 'suspended' AND COALESCE(last_run_event_id, 0) < ?`)
      .run(event.eventId, Date.parse(event.occurredAt), event.runId, event.eventId);
  }

  assistantMessageId (runId: string): string | undefined {
    return (this.database.db.prepare('SELECT id FROM messages WHERE run_id = ?').get(runId) as { id: string } | undefined)?.id;
  }

  latestCompletedAssistantId (conversationId: string): string | undefined {
    return (this.database.db.prepare(`SELECT id FROM messages WHERE conversation_id = ? AND role = 'assistant'
      AND run_status = 'completed' ORDER BY position DESC LIMIT 1`).get(conversationId) as { id: string } | undefined)?.id;
  }

  /**
   * Finalize a run's assistant message: nothing is stored on the SQLite row
   * other than metadata. Pass the run's full event list (already persisted to
   * the run's `events.jsonl` by the run store); we compute the final folded
   * text + last event id and write only those columns back to the message row.
   */
  materializeTerminal (runId: string, status: RunStatus, events: RunSSEEvent[]): void {
    const id = this.assistantMessageId(runId);

    if (!id) {
      return;
    }
    const sorted = [...events].sort((left, right) => left.eventId - right.eventId);
    const terminal = sorted.findLast(event => event.type === 'end');
    const endedAt = terminal ? Date.parse(terminal.occurredAt) : Date.now();

    this.database.db.prepare('UPDATE messages SET content = ?, run_status = ?, last_run_event_id = ?, updated_at = ?, ended_at = ? WHERE id = ?')
      .run(foldText(sorted), status, sorted.at(-1)?.eventId ?? null, endedAt, endedAt, id);
  }

  /**
   * Sync helper returning raw message metadata rows (events: []). Use this on
   * hot paths that only need content/status — e.g. `transcript`, project and
   * conversation deletes.
   */
  listMessages (projectId: string, conversationId: string): ChatMessageRecord[] | undefined {
    const belongs = this.database.db.prepare('SELECT 1 FROM conversations WHERE id = ? AND project_id = ?').get(conversationId, projectId);

    if (!belongs) {
      return undefined;
    }
    const rows = this.database.db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY position').all(conversationId) as MessageRow[];

    return rows.map(row => record(row));
  }

  listPage (projectId: string, conversationId: string, options: { before?: number; limit?: number } = {}): { messages: ChatMessageRecord[]; nextBeforePosition?: number } | undefined {
    if (!this.conversationExists(projectId, conversationId)) {
      return undefined;
    }
    const limit = options.limit ?? 50;

    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
        options.before !== undefined && (!Number.isSafeInteger(options.before) || options.before < 0)) {
      throw new RangeError('Message page cursor or limit is invalid.');
    }
    const rows = this.database.db.prepare(`SELECT * FROM messages WHERE conversation_id = ?
      AND (? IS NULL OR position < ?) ORDER BY position DESC LIMIT ?`)
      .all(conversationId, options.before ?? null, options.before ?? null, limit + 1) as MessageRow[];
    const messages = rows.slice(0, limit).reverse().map(row => record(row));

    return {
      messages,
      ...(rows.length > limit ? { nextBeforePosition: messages[0].position } : {}),
    };
  }

  /**
   * Listing endpoint: lazily hydrates each run-backed assistant turn's events
   * via the injected `eventsForRun` resolver (typically bound to the run
   * store's `events.jsonl`). User turns and runs without a resolver stay with
   * an empty `events` array.
   */
  async list (projectId: string, conversationId: string): Promise<ChatMessageRecord[] | undefined> {
    const messages = this.listMessages(projectId, conversationId);

    if (!messages) {
      return undefined;
    }
    if (!this.eventsForRun) {
      return messages;
    }
    const eventsForRun = this.eventsForRun;

    return Promise.all(messages.map(async message => {
      if (!message.runId) {
        return message;
      }
      const events = await eventsForRun(message.runId);
      const sorted = [...events].sort((left, right) => left.eventId - right.eventId);
      const content = message.role === 'assistant' && sorted.length > 0 ? foldText(sorted) : message.content;
      const lastRunEventId = sorted.at(-1)?.eventId ?? message.lastRunEventId;

      return { ...message, events: sorted, content, lastRunEventId };
    }));
  }

  transcript (projectId: string, conversationId: string): { role: 'user' | 'assistant'; content: string }[] {
    return (this.listMessages(projectId, conversationId) ?? [])
      .filter(message => message.role === 'user' || message.content.trim())
      .map(message => ({
        role: message.role,
        content: message.annotations
          ? [message.content, ...message.annotations.notes.map((note, i) => `#${i + 1} [${note.elementIds.join(', ')}] ${note.text}`)].join('\n')
          : message.content,
      }));
  }
}
