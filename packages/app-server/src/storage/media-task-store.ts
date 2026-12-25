import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, closeSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, rmSync } from 'node:fs';
import path from 'node:path';
import { canonicalSerialize } from '@galacean/artis-app-protocol';
import type { CreateMediaTaskRequest, MediaTaskRecord, MediaTaskStatus } from '@galacean/artis-app-protocol';
import type { AgentDatabase } from './database.js';
import { resolveAgentDataDirectory } from './data-directory.js';
import { redactSecrets } from './secret-redaction.js';
import type { CreativeExecutionContext } from '../creative/creative-session-service.js';

type MediaTaskRow = {
  id: string; project_id: string; client_request_id: string; status: MediaTaskStatus; surface: MediaTaskRecord['surface']; provider_id: MediaTaskRecord['providerId']; model: string;
  creative_session_id: string | null; creative_brief_version: number | null; request_json: string; file_json: string | null; error_json: string | null; usage_json: string | null; started_at: number; ended_at: number | null; created_at: number; updated_at: number;
}
type ProgressEntry = MediaTaskRecord['progress'][number]

const iso = (value: number): string => new Date(value).toISOString();
const parse = <T> (value: string | null, fallback: T): T => {
  try {
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
};

function isSafeTaskId (taskId: string): boolean {
  return taskId.length > 0
    && taskId.length <= 200
    && taskId !== '.'
    && taskId !== '..'
    && !taskId.includes('/')
    && !taskId.includes('\\')
    && !taskId.includes('\0');
}

export class MediaRequestConflictError extends Error { }

export class MediaTaskStore {
  constructor (private readonly database: AgentDatabase, private readonly dataDirectory?: string) { }

  reconcileInterrupted (): void {
    const now = Date.now();

    const transaction = this.database.db.transaction(() => {
      this.database.db.prepare('UPDATE media_tasks SET status = \'interrupted\', error_json = ?, ended_at = ?, updated_at = ? WHERE status IN (\'queued\', \'running\')')
        .run(JSON.stringify({ code: 'DAEMON_RESTARTED', message: 'The daemon restarted before media generation completed.' }), now, now);
    });

    transaction();
  }

  /**
   * Garbage-collect terminal task rows older than `terminalTtlMs`. Queued or
   * running rows have already been flipped to `interrupted` by
   * `reconcileInterrupted`, so this pass deletes any rows still hanging
   * around long after they reached a terminal state. Progress files on disk
   * are also removed. Returns the count of rows actually deleted.
   */
  reconcileTerminal (terminalTtlMs: number, now = Date.now()): number {
    const cutoff = now - terminalTtlMs;
    const stale = this.database.db.prepare('SELECT id FROM media_tasks WHERE status IN (\'done\', \'failed\', \'interrupted\', \'cancelled\') AND COALESCE(ended_at, updated_at) < ?').all(cutoff) as { id: string }[];

    for (const { id } of stale) {
      this.removeProgressFile(id);
    }

    return this.database.db.prepare('DELETE FROM media_tasks WHERE status IN (\'done\', \'failed\', \'interrupted\', \'cancelled\') AND COALESCE(ended_at, updated_at) < ?').run(cutoff).changes;
  }

  create (projectId: string, input: CreateMediaTaskRequest, creativeExecution?: CreativeExecutionContext): { task: MediaTaskRecord; created: boolean } | undefined {
    if (!this.database.db.prepare('SELECT 1 FROM projects WHERE id = ?').get(projectId)) {
      return undefined;
    }
    const request = redactSecrets({ prompt: input.prompt, assetName: input.assetName, inputAssetPaths: input.inputAssetPaths, maskAssetPath: input.maskAssetPath, options: input.options });
    const requestHash = createHash('sha256').update(canonicalSerialize({ ...input, protocolVersion: undefined })).digest('hex');
    const existing = this.database.db.prepare('SELECT * FROM media_tasks WHERE project_id = ? AND client_request_id = ?').get(projectId, input.clientRequestId) as MediaTaskRow | undefined;

    if (existing) {
      const storedHash = (this.database.db.prepare('SELECT request_hash FROM media_tasks WHERE id = ?').get(existing.id) as { request_hash: string }).request_hash;

      if (storedHash !== requestHash) {
        throw new MediaRequestConflictError('clientRequestId was already used for a different media request.');
      }

      return { task: this.record(existing), created: false };
    }
    const now = Date.now();
    const id = `media-${randomUUID()}`;

    this.database.db.prepare(`INSERT INTO media_tasks
      (id, project_id, client_request_id, request_hash, status, surface, provider_id, model, creative_session_id, creative_brief_version, request_json, started_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, projectId, input.clientRequestId, requestHash, input.surface, input.providerId, input.model,
        creativeExecution?.sessionId ?? null, creativeExecution?.briefVersion ?? null, JSON.stringify(request), now, now, now);

    return { task: this.get(id)!, created: true };
  }

  get (taskId: string): MediaTaskRecord | undefined {
    const row = this.database.db.prepare('SELECT * FROM media_tasks WHERE id = ?').get(taskId) as MediaTaskRow | undefined;

    return row && this.record(row);
  }

  list (projectId: string): MediaTaskRecord[] {
    return (this.database.db.prepare('SELECT * FROM media_tasks WHERE project_id = ? ORDER BY updated_at DESC').all(projectId) as MediaTaskRow[]).map(row => this.record(row));
  }

  listActiveIdsByCreativeExecution (sessionId: string, briefVersion: number): string[] {
    return (this.database.db.prepare(`SELECT id FROM media_tasks
      WHERE creative_session_id = ? AND creative_brief_version = ? AND status IN ('queued', 'running')`)
      .all(sessionId, briefVersion) as { id: string }[]).map(row => row.id);
  }

  listIdsByConversation (projectId: string, conversationId: string): string[] {
    return (this.database.db.prepare(`SELECT m.id FROM media_tasks m JOIN creative_sessions s ON s.id = m.creative_session_id
      WHERE s.project_id = ? AND s.conversation_id = ?`).all(projectId, conversationId) as { id: string }[]).map(row => row.id);
  }

  deleteProjectProgress (projectId: string): void {
    const rows = this.database.db.prepare('SELECT id FROM media_tasks WHERE project_id = ?').all(projectId) as { id: string }[];

    for (const row of rows) {
      this.removeProgressFile(row.id);
    }
  }

  setStatus (taskId: string, status: MediaTaskStatus, extra: { file?: MediaTaskRecord['file']; error?: MediaTaskRecord['error']; usage?: MediaTaskRecord['usage'] } = {}): MediaTaskRecord | undefined {
    const now = Date.now();
    const terminal = ['done', 'failed', 'interrupted', 'cancelled'].includes(status);
    // Direct-write semantics so a follow-up transition (e.g. repoll flips
    // `failed` -> `running` -> `done`) clears the stale field that no longer
    // applies, instead of letting the previous error or file linger across
    // the now-resolved status.
    const fileJSON = extra.file ? JSON.stringify(extra.file) : (extra.error ? null : undefined);
    const errorJSON = extra.error ? JSON.stringify(redactSecrets(extra.error)) : (extra.file ? null : undefined);
    const usageJSON = extra.file || extra.error ? (extra.usage ? JSON.stringify(extra.usage) : null) : undefined;
    const fileColumn = fileJSON === undefined ? 'file_json' : '?';
    const errorColumn = errorJSON === undefined ? 'error_json' : '?';
    const usageColumn = usageJSON === undefined ? 'usage_json' : '?';
    const params: unknown[] = [status];

    if (fileJSON !== undefined) {
      params.push(fileJSON);
    }
    if (errorJSON !== undefined) {
      params.push(errorJSON);
    }
    if (usageJSON !== undefined) {
      params.push(usageJSON);
    }
    params.push(terminal ? now : null, now, taskId);
    const transaction = this.database.db.transaction(() => {
      this.database.db.prepare(`UPDATE media_tasks SET status = ?, file_json = ${fileColumn}, error_json = ${errorColumn}, usage_json = ${usageColumn}, ended_at = ?, updated_at = ? WHERE id = ?`).run(...params);
    });

    transaction();

    return this.get(taskId);
  }

  appendProgress (taskId: string, message: string, percent?: number, externalTaskId?: string): MediaTaskRecord | undefined {
    const task = this.database.db.prepare('SELECT status FROM media_tasks WHERE id = ?').get(taskId) as Pick<MediaTaskRow, 'status'> | undefined;

    if (!task) {
      return undefined;
    }
    const entry: ProgressEntry = {
      occurredAt: new Date().toISOString(),
      message: message.slice(0, 500),
      stage: task.status,
      ...(percent === undefined ? {} : { percent }),
      ...(externalTaskId === undefined ? {} : { externalTaskId }),
    };

    this.appendProgressEntry(taskId, entry);
    this.database.db.prepare('UPDATE media_tasks SET updated_at = ? WHERE id = ?').run(Date.now(), taskId);

    return this.get(taskId);
  }

  private record (row: MediaTaskRow): MediaTaskRecord {
    return {
      id: row.id, projectId: row.project_id, clientRequestId: row.client_request_id, status: row.status, surface: row.surface,
      providerId: row.provider_id, model: row.model, request: parse(row.request_json, { prompt: '' }), progress: this.readProgress(row.id),
      ...(row.usage_json !== null ? { usage: parse<MediaTaskRecord['usage']>(row.usage_json, undefined) } : {}),
      ...(row.file_json ? { file: parse<MediaTaskRecord['file'] | undefined>(row.file_json, undefined) } : {}), ...(row.error_json ? { error: parse<MediaTaskRecord['error'] | undefined>(row.error_json, undefined) } : {}),
      startedAt: iso(row.started_at), ...(row.ended_at ? { endedAt: iso(row.ended_at) } : {}), createdAt: iso(row.created_at), updatedAt: iso(row.updated_at),
    };
  }

  private progressPath (taskId: string): string {
    if (!isSafeTaskId(taskId)) {
      throw new Error('Media task ID must be a safe path segment.');
    }
    const base = this.dataDirectory ?? resolveAgentDataDirectory();

    return path.join(base, 'media', taskId, 'progress.jsonl');
  }

  private readProgress (taskId: string): ProgressEntry[] {
    try {
      const lines = readFileSync(this.progressPath(taskId), 'utf8').split('\n');
      const entries: ProgressEntry[] = [];

      for (const line of lines) {
        const trimmed = line.trim();

        if (!trimmed) {
          continue;
        }
        try {
          entries.push(JSON.parse(trimmed) as ProgressEntry);
        } catch (error) {
          console.warn(`[MediaTaskStore] Ignoring damaged progress entry for ${taskId}`, error);
        }
      }

      return entries;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  private appendProgressEntry (taskId: string, entry: ProgressEntry): void {
    const filePath = this.progressPath(taskId);

    mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
    const handle = openSync(filePath, 'a+', 0o600);

    try {
      const { size } = fstatSync(handle);
      const tail = Buffer.alloc(1);
      const needsSeparator = size > 0 && readSync(handle, tail, 0, 1, size - 1) === 1 && tail[0] !== 10;

      appendFileSync(handle, `${needsSeparator ? '\n' : ''}${JSON.stringify(entry)}\n`, 'utf8');
    } finally {
      closeSync(handle);
    }
  }

  private removeProgressFile (taskId: string): void {
    try {
      rmSync(path.dirname(this.progressPath(taskId)), { recursive: true, force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
}
