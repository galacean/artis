import * as Y from 'yjs';
import { createHash } from 'node:crypto';
import { captureSharedCanvas, readSharedCanvas, canonicalSerialize } from '@galacean/artis-app-protocol';
import type {
  SharedCanvasItem,
  CanvasDocumentResponse,
  CanvasInspectRequest,
  CanvasInspectResponse,
  PutCanvasRequest,
  PutCanvasResponse,
} from '@galacean/artis-app-protocol';
import { inspectCanvasSchemas } from '@galacean/artis-agent-sdk/bridge';
import { canvasContentHash, CanvasVersionConflictError } from './canvas-repository.js';
import type { CanvasRepository } from './canvas-repository.js';
import type { AgentDatabase } from './database.js';

type Row = { state: Uint8Array; version: number; hash: string | null; saved_at: string | null };
type Room = { doc: Y.Doc; version: number; hash: string | null; savedAt?: string; listeners: Set<(event: unknown) => void>; passiveListeners?: Set<(event: unknown) => void>; tail: Promise<unknown> };
const MAX_BYTES = 32 * 1024 * 1024;

/** Canvas state, project versions and conditional commit receipts share one SQLite transaction. */
export class WorkspaceCanvasStore implements CanvasRepository {
  private readonly rooms = new Map<string, Promise<Room>>();
  constructor (private readonly database: AgentDatabase) {}

  private async room (projectId: string): Promise<Room> {
    if (this.database.db.prepare('SELECT id FROM projects WHERE id = ?').get(projectId) === undefined) {
      throw new Error('Project not found.');
    }
    let pending = this.rooms.get(projectId);

    if (!pending) {
      pending = this.load(projectId); this.rooms.set(projectId, pending);
      void pending.catch(() => {
        this.rooms.delete(projectId);
      });
    }

    return pending;
  }

  private async load (projectId: string): Promise<Room> {
    const row = this.database.db.prepare('SELECT state, version, hash, saved_at FROM workspace_canvas WHERE project_id = ?').get(projectId) as Row | undefined;
    const doc = new Y.Doc();

    if (row) {
      Y.applyUpdate(doc, row.state);

      return { doc, version: row.version, hash: row.hash, savedAt: row.saved_at ?? undefined, listeners: new Set(), tail: Promise.resolve() };
    }
    this.database.db.prepare('INSERT INTO workspace_canvas (project_id,state,version,hash,saved_at) VALUES (?,?,0,NULL,NULL)').run(projectId, Buffer.from(Y.encodeStateAsUpdate(doc)));

    return { doc, hash: null, version: 0, listeners: new Set(), tail: Promise.resolve() };
  }

  async get (projectId: string): Promise<CanvasDocumentResponse | undefined> {
    if (this.database.db.prepare('SELECT id FROM projects WHERE id = ?').get(projectId) === undefined) {
      return undefined;
    }
    const room = await this.room(projectId);

    return this.serialize(room, async () => ({
      protocolVersion: 1, projectId, exists: room.hash !== null,
      items: readSharedCanvas(room.doc),
      version: room.version, contentHash: room.hash, savedAt: room.savedAt,
    }));
  }

  async inspect (projectId: string, input: CanvasInspectRequest): Promise<CanvasInspectResponse | undefined> {
    const canvas = await this.get(projectId);

    if (canvas?.contentHash == null) {
      return undefined;
    }

    return { protocolVersion: 1, projectId, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash, document: inspectCanvasSchemas(canvas.items, input) };
  }

  async subscribe (projectId: string, listener: (event: unknown) => void, options: { presence?: boolean } = {}): Promise<() => void> {
    const room = await this.room(projectId);

    await room.tail;
    room.listeners.add(listener);
    if (options.presence === false) { (room.passiveListeners ??= new Set()).add(listener); }
    listener({ type: 'sync', update: Buffer.from(Y.encodeStateAsUpdate(room.doc)).toString('base64'), version: room.version, contentHash: room.hash });
    this.broadcast(room, { type: 'presence', peers: room.listeners.size - (room.passiveListeners?.size ?? 0) });

    return () => {
      room.listeners.delete(listener); room.passiveListeners?.delete(listener); this.broadcast(room, { type: 'presence', peers: room.listeners.size - (room.passiveListeners?.size ?? 0) });
    };
  }

  async state (projectId: string): Promise<{ update: string; version: number; contentHash: string | null }> {
    const room = await this.room(projectId);

    await room.tail;

    return { update: Buffer.from(Y.encodeStateAsUpdate(room.doc)).toString('base64'), version: room.version, contentHash: room.hash };
  }

  receipt (projectId: string, mutationId: string): PutCanvasResponse | undefined {
    const row = this.database.db.prepare('SELECT result_json FROM workspace_canvas_receipts WHERE project_id = ? AND mutation_id = ?').get(projectId, mutationId) as { result_json: string } | undefined;

    return row ? JSON.parse(row.result_json) as PutCanvasResponse : undefined;
  }

  async apply (projectId: string, update: Uint8Array): Promise<void> {
    if (update.byteLength > MAX_BYTES) {
      throw new Error('Collaboration update is too large.');
    }
    const room = await this.room(projectId);

    await this.serialize(room, async () => {
      const candidate = this.clone(room.doc);

      try {
        Y.applyUpdate(candidate, update); await this.commitDocument(projectId, room, candidate);
      } finally {
        candidate.destroy();
      }
    });
  }

  async commit (projectId: string, input: Omit<PutCanvasRequest, 'protocolVersion'>): Promise<PutCanvasResponse> {
    const room = await this.room(projectId);
    const fingerprint = createHash('sha256').update(canonicalSerialize(input)).digest('hex');

    return this.serialize(room, async () => {
      const receipt = this.database.db.prepare('SELECT project_id, fingerprint, result_json FROM workspace_canvas_receipts WHERE mutation_id = ?').get(input.mutationId) as { project_id: string; fingerprint: string; result_json: string } | undefined;

      if (receipt) {
        if (receipt.project_id !== projectId || receipt.fingerprint !== fingerprint) {
          throw new CanvasVersionConflictError(room.version, room.hash);
        }

        return JSON.parse(receipt.result_json) as PutCanvasResponse;
      }
      if (input.expectedVersion !== room.version || input.expectedHash !== room.hash) {
        throw new CanvasVersionConflictError(room.version, room.hash);
      }
      const candidate = this.clone(room.doc);

      try {
        captureSharedCanvas(candidate, readSharedCanvas(candidate), input.items as SharedCanvasItem[], 'conditional-commit');

        return await this.commitDocument(projectId, room, candidate, { mutationId: input.mutationId, fingerprint });
      } finally {
        candidate.destroy();
      }
    });
  }

  /** Project data and its canvas projection become visible in the same database transaction. */
  async readWorkspace<T>(projectId: string, read: (items: SharedCanvasItem[]) => T): Promise<T> {
    const room = await this.room(projectId);

    return this.serialize(room, async () => read(readSharedCanvas(room.doc)));
  }

  /** Returning undefined from prepare skips persistence and collaboration updates. */
  async updateWorkspace(projectId: string, prepare: (items: SharedCanvasItem[]) => { items: SharedCanvasItem[]; persist(): void } | undefined): Promise<boolean> {
    const room = await this.room(projectId);

    return this.serialize(room, async () => {
      const change = prepare(readSharedCanvas(room.doc));

      if (!change) { return false; }
      const candidate = this.clone(room.doc);

      try {
        captureSharedCanvas(candidate, readSharedCanvas(candidate), change.items, 'workspace-generation');
        await this.commitDocument(projectId, room, candidate, undefined, change.persist);

        return true;
      } finally { candidate.destroy(); }
    });
  }

  private async commitDocument (projectId: string, room: Room, candidate: Y.Doc, receipt?: { mutationId: string; fingerprint: string }, persist?: () => void): Promise<PutCanvasResponse> {
    const items = readSharedCanvas(candidate);

    if (items.length > 10000 || items.some(item => !item.id || !item.type)) {
      throw new Error('Invalid shared canvas nodes.');
    }
    const state = Y.encodeStateAsUpdate(candidate);

    if (state.byteLength > MAX_BYTES) {
      throw new Error('Collaboration document is too large.');
    }
    const hash = canvasContentHash(items);
    const changed = hash !== room.hash;
    const version = room.version + (changed ? 1 : 0);
    const savedAt = changed ? new Date().toISOString() : room.savedAt;
    const result: PutCanvasResponse = { protocolVersion: 1, status: changed ? 'saved' : 'unchanged', version, contentHash: hash, savedAt };
    const delta = Y.encodeStateAsUpdate(candidate, Y.encodeStateVector(room.doc));

    if (receipt) {
      result.collaborationUpdate = Buffer.from(delta).toString('base64');
    }

    this.database.db.transaction(() => {
      persist?.();
      this.database.db.prepare('UPDATE workspace_canvas SET state = ?,version = ?,hash = ?,saved_at = ? WHERE project_id = ?').run(Buffer.from(state), version, hash, savedAt ?? null, projectId);
      this.database.db.prepare('UPDATE projects SET canvas_version = ?,canvas_content_hash = ?,canvas_saved_at = ?,updated_at = ? WHERE id = ?').run(version, hash, savedAt === undefined ? null : Date.parse(savedAt), Date.now(), projectId);
      if (receipt) {
        this.database.db.prepare('INSERT INTO workspace_canvas_receipts (mutation_id,project_id,fingerprint,result_json) VALUES (?,?,?,?)').run(receipt.mutationId, projectId, receipt.fingerprint, JSON.stringify(result));
      }
    })();
    Y.applyUpdate(room.doc, delta); room.version = version; room.hash = hash; room.savedAt = savedAt;
    this.broadcast(room, { type: 'update', update: Buffer.from(delta).toString('base64'), version, contentHash: hash, mutationId: receipt?.mutationId });

    return result;
  }

  private clone (doc: Y.Doc): Y.Doc {
    const candidate = new Y.Doc();

    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));

    return candidate;
  }
  private serialize<T> (room: Room, operation: () => Promise<T>): Promise<T> {
    const task = room.tail.then(operation);

    room.tail = task.catch(() => undefined);

    return task;
  }
  private broadcast (room: Room, event: unknown): void {
    for (const listener of room.listeners) {
      listener(event);
    }
  }
}
