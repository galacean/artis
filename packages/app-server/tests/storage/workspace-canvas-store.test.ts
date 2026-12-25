import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { captureSharedCanvas, readSharedCanvas } from '@galacean/artis-app-protocol';
import type { SharedCanvasItem } from '@galacean/artis-app-protocol';
import { AgentDatabase } from '../../src/storage/database.js';
import { ProjectStore } from '../../src/storage/project-store.js';
import { canvasContentHash } from '../../src/storage/canvas-repository.js';
import { WorkspaceCanvasStore } from '../../src/storage/workspace-canvas-store.js';

const cleanup: { directory: string; database: AgentDatabase }[] = [];

afterEach(async () => {
  for (const item of cleanup.splice(0)) {
    item.database.close(); await rm(item.directory, { recursive: true, force: true });
  }
});
const text: SharedCanvasItem = { id: 'text-1', type: 'text', name: '保留名称', visible: true, extension: { business: { source: 'original' } }, property: { text: '原画布', position: [100, 100], width: 300, height: 48, fontSize: 40 } };

async function setup () {
  const directory = await mkdtemp(path.join(tmpdir(), 'artis-workspace-sync-'));
  const database = new AgentDatabase(directory);

  cleanup.push({ directory, database }); await database.initialize();
  const projects = new ProjectStore(database);
  const project = projects.create({ titleSource: 'user', title: 'New project' });

  return { directory, database, projects, project, store: new WorkspaceCanvasStore(database) };
}

async function seed (context: Awaited<ReturnType<typeof setup>>, items = [text]) {
  return context.store.commit(context.project.id, { mutationId: crypto.randomUUID(), expectedVersion: 0, expectedHash: null, items });
}

async function client (store: WorkspaceCanvasStore, projectId: string) {
  const doc = new Y.Doc();

  Y.applyUpdate(doc, Buffer.from((await store.state(projectId)).update, 'base64'));

  return doc;
}

describe('Yjs canvas persistence', () => {
  it('starts a new project with an empty Yjs document and no file or journal storage', async () => {
    const context = await setup();

    expect(await context.store.get(context.project.id)).toMatchObject({ exists: false, items: [], version: 0, contentHash: null });
    expect(context.database.db.prepare("SELECT name FROM sqlite_master WHERE name = 'canvas_write_journal'").get()).toBeUndefined();
    expect((await readdir(context.directory)).some(name => name === 'projects')).toBe(false);
    const recovered = new WorkspaceCanvasStore(context.database);

    expect(await recovered.get(context.project.id)).toMatchObject({ exists: false, items: [], version: 0 });
  });

  it('stores complete node fields, extension and stacking order in Yjs', async () => {
    const context = await setup();
    const original = [text, { ...text, id: 'a-card', type: 'card', extension: { ui: { revision: 7 } }, property: { cardType: 'custom', html: '<p>keep</p>' } }];

    await seed(context, original);
    const saved = await context.store.get(context.project.id);

    expect(saved?.items).toEqual(original); expect(saved?.version).toBe(1);
  });

  it('merges concurrent fields and commits matching project metadata in SQLite', async () => {
    const context = await setup();

    await seed(context);
    const a = await client(context.store, context.project.id); const b = await client(context.store, context.project.id);
    const before = readSharedCanvas(a);

    captureSharedCanvas(a, before, [{ ...text, property: { ...text.property, position: [400, 300] } }], 'A');
    captureSharedCanvas(b, before, [{ ...text, property: { ...text.property, text: 'B 编辑' } }], 'B');
    await Promise.all([context.store.apply(context.project.id, Y.encodeStateAsUpdate(a)), context.store.apply(context.project.id, Y.encodeStateAsUpdate(b))]);
    const saved = await context.store.get(context.project.id);

    expect(saved?.items[0].property).toMatchObject({ position: [400, 300], text: 'B 编辑' });
    expect(context.projects.get(context.project.id)).toMatchObject({ canvasVersion: saved?.version, canvasContentHash: saved?.contentHash });
    expect(saved?.contentHash).toBe(canvasContentHash(saved!.items));
    expect((await readdir(context.directory)).some(name => name === 'projects')).toBe(false);
    a.destroy(); b.destroy();
  });

  it('rejects stale full snapshots after a collaborator edit instead of losing that edit', async () => {
    const context = await setup(); const baseline = await seed(context);
    const doc = await client(context.store, context.project.id);

    captureSharedCanvas(doc, readSharedCanvas(doc), [{ ...text, property: { ...text.property, text: 'New human edit' } }], 'human');
    await context.store.apply(context.project.id, Y.encodeStateAsUpdate(doc));
    await expect(context.store.commit(context.project.id, { mutationId: 'stale-agent', expectedVersion: baseline.version, expectedHash: baseline.contentHash, items: [text] as never })).rejects.toMatchObject({ code: 'CANVAS_VERSION_CONFLICT' });
    expect((await context.store.get(context.project.id))?.items[0]).toMatchObject({ property: { text: 'New human edit' } }); doc.destroy();
  });

  it('broadcasts conditional Agent commits and durably deduplicates their receipts', async () => {
    const context = await setup(); const baseline = await seed(context); const events: { type?: string }[] = [];
    const leave = await context.store.subscribe(context.project.id, event => events.push(event as { type?: string }));
    const request = { mutationId: 'agent-operation', expectedVersion: baseline.version, expectedHash: baseline.contentHash, items: [{ ...text, property: { ...text.property, text: 'Agent update' } }] as never };
    const result = await context.store.commit(context.project.id, request);

    expect(events.at(-1)?.type).toBe('update');
    expect(result.collaborationUpdate).toEqual(expect.any(String));
    expect(context.store.receipt(context.project.id, request.mutationId)).toEqual(result);
    const recovered = new WorkspaceCanvasStore(context.database);

    expect(await recovered.commit(context.project.id, request)).toEqual(result);
    await expect(recovered.commit(context.project.id, { ...request, items: [] })).rejects.toMatchObject({ code: 'CANVAS_VERSION_CONFLICT' });
    leave();
  });

  it('restores the same document, version and receipts after closing and reopening SQLite', async () => {
    const context = await setup();

    await seed(context);
    const saved = await context.store.get(context.project.id);

    context.database.close();
    const database = new AgentDatabase(context.directory);

    cleanup.push({ directory: context.directory, database });
    await database.initialize();
    const recovered = new WorkspaceCanvasStore(database);

    expect(await recovered.get(context.project.id)).toEqual(saved);
    expect(database.db.prepare('SELECT COUNT(*) AS count FROM workspace_canvas_receipts WHERE project_id = ?').get(context.project.id)).toEqual({ count: 1 });
  });

  it('rolls back document, metadata and receipt together if the transaction fails', async () => {
    const context = await setup(); const first = await seed(context);
    const request = { mutationId: 'atomic-commit', expectedVersion: first.version, expectedHash: first.contentHash, items: [{ ...text, property: { ...text.property, text: 'New' } }] as never };

    context.database.db.exec("CREATE TRIGGER reject_canvas_receipt BEFORE INSERT ON workspace_canvas_receipts BEGIN SELECT RAISE(ABORT, 'simulated storage failure'); END");
    await expect(context.store.commit(context.project.id, request)).rejects.toThrow('simulated storage failure');
    expect((await context.store.get(context.project.id))?.items).toEqual([text]);
    expect(context.projects.get(context.project.id)).toMatchObject({ canvasVersion: first.version, canvasContentHash: first.contentHash });
    expect(context.store.receipt(context.project.id, request.mutationId)).toBeUndefined();
    expect((await new WorkspaceCanvasStore(context.database).get(context.project.id))?.items).toEqual([text]);
    context.database.db.exec('DROP TRIGGER reject_canvas_receipt');
    expect(await context.store.commit(context.project.id, request)).toMatchObject({ version: first.version + 1 });
  });

  it('does not advance the canvas version for identical content but retains the idempotency receipt', async () => {
    const context = await setup(); const first = await seed(context);

    expect(await context.store.commit(context.project.id, { mutationId: 'same-content', expectedVersion: first.version, expectedHash: first.contentHash, items: [text] as never })).toMatchObject({ status: 'unchanged', version: first.version, contentHash: first.contentHash });
    expect(context.store.receipt(context.project.id, 'same-content')).toMatchObject({ status: 'unchanged' });
  });

  it('does not commit malformed Yjs updates and can still accept a valid write', async () => {
    const context = await setup();

    await expect(context.store.apply(context.project.id, new Uint8Array([255, 255]))).rejects.toThrow();
    await seed(context);
    expect((await context.store.get(context.project.id))?.items).toEqual([text]);
  });
});
