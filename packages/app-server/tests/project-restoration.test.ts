import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inspectCanvasSchemas } from '@galacean/artis-agent-sdk/bridge';
import type { CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import { AgentDatabase } from '../src/storage/database.js';
import { AgentSessionStore } from '../src/storage/agent-session-store.js';
import { ProjectStore } from '../src/storage/project-store.js';
import { ConversationStore } from '../src/storage/conversation-store.js';
import { WorkspaceCanvasStore } from '../src/storage/workspace-canvas-store.js';
import { WorkspaceProjectHost } from '../src/workspaces/project-host.js';
import { RunService } from '../src/runs/run-service.js';
import { InMemoryRunStore } from '../src/runs/run-store.js';
import { RuntimeRegistry } from '../src/runtimes/registry.js';
import { loadBuiltInSkills } from '../src/skills/built-in-skills.js';
import { applyRuntimeCanvasContext, prepareRuntimeTurnContext, PROMPT_FORMAT_VERSION } from '../src/runtimes/agent-prompt.js';
import type { AgentCanvasContextUpdate, AgentRuntimeStartInput } from '../src/runtimes/types.js';

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) { await cleanup(); } });

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), 'artis-restore-context-'));
  const database = new AgentDatabase(directory);

  await database.initialize();
  const canvases = new WorkspaceCanvasStore(database);
  const host = new WorkspaceProjectHost(database, canvases, directory);
  const project = new ProjectStore(database).create({ title: 'Restore test', titleSource: 'user' });
  const inputs = new Map<string, AgentRuntimeStartInput>();
  const snapshots = new Map<string, CanvasSnapshot>();
  const updates: AgentCanvasContextUpdate[] = [];
  const controls: { start?: () => Promise<void> } = {};
  const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([{
    descriptor: { id: 'capture', displayName: 'Capture', protocolVersion: 1, capabilities: ['canvas-host-tools'] },
    detect: async () => ({ runtimeId: 'capture', available: true }),
    start: async input => {
      inputs.set(input.runId, input);
      snapshots.set(input.runId, input.initialCanvasSnapshot);
      await controls.start?.();

      return { receiveCanvasContext: async update => {
        updates.push(update);
        snapshots.set(input.runId, applyRuntimeCanvasContext(input, snapshots.get(input.runId)!, update));
      } };
    },
    cancel: async () => {},
  }]), {
    builtInSkills: await loadBuiltInSkills(), canvasStore: canvases, codeWorkspaces: host,
    prepareProjectDirectory: async () => {}, stageBuiltInSkills: async () => {},
    resolveProjectDirectory: () => directory,
  });

  await service.initialize();
  cleanups.push(async () => { await service.close(); await host.close(); database.close(); await rm(directory, { recursive: true, force: true }); });
  const setTitle = (text: string) => canvases.updateWorkspace(project.id, () => ({
    items: [{ id: 'title', type: 'text', name: 'Title', property: { text, width: 200, height: 40 } }], persist() {},
  }));

  await setTitle('Original');
  const create = async () => {
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'user', title: 'Conversation' })!;
    const canvas = (await canvases.get(project.id))!;
    const snapshot: CanvasSnapshot = {
      protocolVersion: 1, canvasRevision: 1, snapshotId: 'browser-reloaded', capturedAt: new Date().toISOString(),
      document: inspectCanvasSchemas(canvas.items), selection: { selectedIds: [] }, viewport: { x: 0, y: 0, zoom: 1 },
      capabilities: { commands: ['item.updateProperty'], maxCommands: 4, readOnly: false },
    };

    return service.createRun({
      protocolVersion: 1, projectId: project.id, conversationId: conversation.id, clientRequestId: conversation.id,
      runtimeId: 'capture', agentId: 'agent', task: { kind: 'agent' }, message: 'Continue',
      canvasRevision: snapshot.canvasRevision, canvasVersion: canvas.version, canvasContentHash: canvas.contentHash!, canvasSnapshot: snapshot,
    });
  };

  return { directory, database, canvases, host, project, inputs, snapshots, updates, controls, service, create, setTitle };
}

describe('project restoration context', () => {
  it('refreshes every running conversation from the committed canvas without browser messages', async () => {
    const f = await fixture();
    const checkpoint = await f.host.checkpoint(f.project.id, '活动初稿');

    await f.setTitle('Newer');
    const first = await f.create();
    const second = await f.create();
    const before = prepareRuntimeTurnContext(f.inputs.get(first.run.runId)!);

    expect(await f.host.restore(f.project.id, checkpoint.id)).toBe('restored');
    expect(f.updates).toHaveLength(2);
    for (const { run } of [first, second]) {
      const input = f.inputs.get(run.runId)!;

      expect(input.projectRestoration).toMatchObject({ epoch: 1, checkpointName: '活动初稿' });
      expect(f.snapshots.get(run.runId)?.document.elements[0].properties.text).toBe('Original');
      expect(await f.service.readCanvas(run.runId, f.project.id, { protocolVersion: 1, name: 'canvas_snapshot' })).toMatchObject({
        document: { elements: [{ properties: { text: 'Original' } }] }, projectRestoration: { epoch: 1 },
      });
      const turn = prepareRuntimeTurnContext(input, f.snapshots.get(run.runId), before.hashes);

      expect(turn.text).toContain('user restored');
      expect(prepareRuntimeTurnContext(input, f.snapshots.get(run.runId), turn.hashes).text).toBe('');
    }
    expect(await f.host.restore(f.project.id, checkpoint.id)).toBe('unchanged');
    expect(f.updates).toHaveLength(2);
    // A new browser/conversation receives the saved restore fact without a pending changed queue.
    const fresh = await f.create();

    expect(f.inputs.get(fresh.run.runId)?.projectRestoration?.epoch).toBe(1);
    expect(f.inputs.get(fresh.run.runId)?.initialCanvasSnapshot.snapshotId).toBe('browser-reloaded');
  });

  it('notifies on file-only restores and preserves the historical fact across restart, rename and deletion', async () => {
    const f = await fixture();
    const checkpoint = await f.host.checkpoint(f.project.id, 'Original name');
    const canvas = await f.canvases.get(f.project.id);

    await f.host.importResource(f.project.id, Buffer.from('new input'), 'text/plain', 'input.txt', 'test');
    const { run } = await f.create();

    await f.host.restore(f.project.id, checkpoint.id);
    expect(f.updates).toHaveLength(1);
    expect(await f.canvases.get(f.project.id)).toEqual(canvas);
    expect(f.inputs.get(run.runId)?.projectRestoration?.checkpointName).toBe('Original name');
    f.host.renameCheckpoint(f.project.id, checkpoint.id, 'Renamed');
    f.host.deleteCheckpoint(f.project.id, checkpoint.id);
    const persisted = f.host.restoration(f.project.id);
    const input = f.inputs.get(run.runId)!;
    const delivered = prepareRuntimeTurnContext(input, f.snapshots.get(run.runId));

    new AgentSessionStore(f.database).set({
      conversationId: input.conversationId, runtimeId: 'capture', providerIdentity: 'test', nativeSessionId: 'native',
      cwd: f.directory, lastAssistantMessageId: 'assistant', promptFormatVersion: PROMPT_FORMAT_VERSION,
      stablePromptHash: 'a'.repeat(64), contractHash: 'b'.repeat(64), deliveredContext: delivered.hashes,
    });
    const reopenedDatabase = new AgentDatabase(f.directory);

    await reopenedDatabase.initialize();
    const reopened = new WorkspaceProjectHost(reopenedDatabase, new WorkspaceCanvasStore(reopenedDatabase), f.directory);

    try {
      expect(reopened.restoration(f.project.id)).toEqual(persisted);
      expect(prepareRuntimeTurnContext({ ...f.inputs.get(run.runId)!, projectRestoration: reopened.restoration(f.project.id) }).text).toContain('Original name');
      const saved = new AgentSessionStore(reopenedDatabase).get(input.conversationId, 'capture', 'test')!;

      expect(prepareRuntimeTurnContext(input, f.snapshots.get(run.runId), saved.deliveredContext).text).toBe('');
    } finally { await reopened.close(); reopenedDatabase.close(); }
  });

  it('delivers a restore that occurs while an adapter is starting', async () => {
    const f = await fixture();
    const checkpoint = await f.host.checkpoint(f.project.id, 'Initial');

    await f.setTitle('Newer');
    let release!: () => void;

    f.controls.start = () => new Promise<void>(resolve => { release = resolve; });
    const creating = f.create();

    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    await f.host.restore(f.project.id, checkpoint.id);
    expect(f.updates).toHaveLength(0);
    release();
    const { run } = await creating;

    expect(f.updates).toHaveLength(1);
    expect(f.inputs.get(run.runId)?.projectRestoration?.epoch).toBe(1);
    expect(f.snapshots.get(run.runId)?.document.elements[0].properties.text).toBe('Original');
  });

  it('does not let late browser context replace restored document facts or forge restoration metadata', async () => {
    const f = await fixture();
    const checkpoint = await f.host.checkpoint(f.project.id, 'Initial');

    await f.setTitle('Before restore');
    const { run } = await f.create();
    const stale = f.snapshots.get(run.runId)!;

    await f.host.restore(f.project.id, checkpoint.id);
    const publish = (sequence: number) => f.service.submitCanvasContext(run.runId, {
      protocolVersion: 1, runId: run.runId, conversationId: run.conversationId,
      canvasRevision: stale.canvasRevision, sequence, kind: 'snapshot', snapshot: stale,
      ...{ projectRestoration: { epoch: 999, checkpointName: 'Forged' }, persistedCanvas: { version: 999, contentHash: 'forged' } },
    });

    await publish(1);
    expect(f.snapshots.get(run.runId)?.document.elements[0].properties.text).toBe('Original');
    expect(f.inputs.get(run.runId)?.projectRestoration).toMatchObject({ epoch: 1, checkpointName: 'Initial' });
    await f.setTitle('Saved after restore');
    await Promise.all([publish(2), publish(3)]);
    expect(f.snapshots.get(run.runId)?.document.elements[0].properties.text).toBe('Saved after restore');
    expect(f.updates.slice(-2).map(update => update.sequence)).toEqual([2, 3]);
  });

  it('rolls restore facts back with failed project writes and isolates notification failures', async () => {
    const f = await fixture();
    const checkpoint = await f.host.checkpoint(f.project.id, 'Initial');

    await f.setTitle('Newer');
    const notified = vi.fn(async () => { throw new Error('executor unavailable'); });

    f.host.onRestored(notified);
    f.database.db.exec("CREATE TRIGGER fail_restore BEFORE DELETE ON code_work_nodes BEGIN SELECT RAISE(ABORT, 'restore failed'); END;");
    // Ensure the trigger has a row to delete inside the restore transaction.
    f.database.db.prepare('INSERT INTO code_work_nodes VALUES(?,?,?)').run(f.project.id, 'title', 'title');
    await expect(f.host.restore(f.project.id, checkpoint.id)).rejects.toThrow('restore failed');
    expect(f.host.restoration(f.project.id)).toBeUndefined();
    expect(notified).not.toHaveBeenCalled();
    expect((await f.canvases.get(f.project.id))?.items[0]).toMatchObject({ property: { text: 'Newer' } });
    f.database.db.exec('DROP TRIGGER fail_restore');
    expect(await f.host.restore(f.project.id, checkpoint.id)).toBe('restored');
    expect(notified).toHaveBeenCalledOnce();
    expect(f.host.restoration(f.project.id)?.epoch).toBe(1);
  });
});
