import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { UIFileConflictError, UIFileFormatError } from '@galacean/artis-plugins/ui-design/server/file-system';
import { createUIAgentAction } from '@galacean/artis-plugins/ui-design/server/action-registry';
import { UIProjectFileStore } from '@galacean/artis-plugins/ui-design/server/project-file-store';
import type { UIWorkflowState } from '@galacean/artis-plugins/ui-design/server/project-file-store';
import { uiStorage } from '../ui-storage-fixture.js';

describe('UI project file store', () => {
  let dataDirectory: string | undefined;

  afterEach(async () => {
    if (dataDirectory) {
      await rm(dataDirectory, { recursive: true, force: true });
      dataDirectory = undefined;
    }
  });

  it('rejects workflow stages that do not match their status and pending action', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-invalid-phase-'));
    const store = new UIProjectFileStore(await uiStorage(dataDirectory));
    const invalid = { ...createWorkflow(), stage: 'plan_page' } as unknown as UIWorkflowState;

    await expect(store.createWorkflow(invalid)).rejects.toMatchObject({ message: 'Initial workflow state has an unsupported format.' });
  });

  it('rejects a workflow with a mismatched phase without rewriting or deleting its bytes', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-invalid-phase-file-'));
    const store = new UIProjectFileStore(await uiStorage(dataDirectory));
    const original = { ...createWorkflow(), stage: 'plan_page', pendingAction: null };

    store.storage.insert('project-1', 'workflow', 'workflow-1', 0, original);
    await expect(store.createWorkflow(createWorkflow())).rejects.toBeInstanceOf(UIFileFormatError);
    expect(store.storage.read('project-1', 'workflow', 'workflow-1')).toEqual(original);
  });

  it('writes config with CAS and atomically checkpoints actions and draft cursors', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-project-files-'));
    const store = new UIProjectFileStore(await uiStorage(dataDirectory));
    const config = await store.updateConfig('project-1', 0, {
      output: 'html',
      device: 'mobile',
      designSystem: { id: 'builtin:linear', revision: 1, contentHash: 'a'.repeat(64) },
    });

    expect(config.configVersion).toBe(1);
    await expect(store.updateConfig('project-1', 0, { output: 'html', device: 'desktop' })).rejects.toBeInstanceOf(UIFileConflictError);
    const configRaces = await Promise.allSettled([
      store.updateConfig('project-1', 1, { output: 'html', device: 'desktop' }),
      store.updateConfig('project-1', 1, { output: 'image', device: 'mobile' }),
    ]);

    expect(configRaces.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(configRaces.filter(result => result.status === 'rejected')).toHaveLength(1);
    expect((await store.getConfig('project-1')).configVersion).toBe(2);

    const initial = createWorkflow();
    const created = await store.createWorkflow(initial);
    const updated = await store.updateWorkflow('project-1', 'workflow-1', created.stateVersion, { activeRunId: 'run-2' });

    expect(updated.stateVersion).toBe(1);
    await expect(store.updateWorkflow('project-1', 'workflow-1', 1, {
      status: 'running', stage: 'plan_page', pendingAction: createUIAgentAction('mismatched', 'write_html_chunk', 2),
    } as never)).rejects.toBeInstanceOf(UIFileFormatError);
    expect((await store.getWorkflow('project-1', 'workflow-1'))?.stateVersion).toBe(1);
    await expect(store.updateWorkflow('project-1', 'workflow-1', 0, { stage: 'stale' } as never)).rejects.toBeInstanceOf(UIFileConflictError);

    const action = {
      expectedVersion: 1,
      actionId: 'plan-1',
      inputHash: 'b'.repeat(64),
      result: { accepted: true },
      patch: {
        status: 'running' as const, stage: 'write_html_chunk' as const,
        pendingAction: createUIAgentAction('html-1', 'write_html_chunk', 2),
      },
    };
    const committed = await store.commitAction('project-1', 'workflow-1', action);

    expect(committed.replayed).toBe(false);
    expect((await store.commitAction('project-1', 'workflow-1', action)).replayed).toBe(true);
    await expect(store.commitAction('project-1', 'workflow-1', { ...action, result: { accepted: false } })).resolves.toMatchObject({ replayed: true });
    await expect(store.commitAction('project-1', 'workflow-1', { ...action, inputHash: 'c'.repeat(64) })).rejects.toBeInstanceOf(UIFileConflictError);

    const chunk = await store.writeDraftChunk('project-1', 'workflow-1', {
      actionId: 'html-1',
      chunkIndex: 0,
      baseCursor: -1,
      content: '<main>hello</main>',
    });

    expect(chunk.contentHash).toBe(createHash('sha256').update(chunk.content).digest('hex'));
    expect((await store.writeDraftChunk('project-1', 'workflow-1', {
      actionId: 'html-1',
      chunkIndex: 0,
      baseCursor: -1,
      content: '<main>hello</main>',
    })).contentHash).toBe(chunk.contentHash);
    await expect(store.writeDraftChunk('project-1', 'workflow-1', {
      actionId: 'different-action',
      chunkIndex: 0,
      baseCursor: -1,
      content: '<main>different</main>',
    })).rejects.toBeInstanceOf(UIFileConflictError);

    store.storage.database.close();
    await store.storage.database.initialize();
    expect(store.listWorkflows('project-1')).toHaveLength(1);
    expect(store.listWorkflows('project-1')[0]?.draftCursor).toBe(0);
    expect(await store.readDraftChunks('project-1', 'workflow-1')).toEqual([chunk]);
    expect((await store.getConfig('project-1')).configVersion).toBe(2);
  });
});

function createWorkflow (): UIWorkflowState {
  const timestamp = new Date().toISOString();

  return {
    schemaVersion: 1,
    workflowId: 'workflow-1',
    projectId: 'project-1',
    originConversationId: 'conversation-1',
    activationRequestHash: 'a'.repeat(64),
    activationSource: 'explicit-task',
    request: { output: 'html', device: 'desktop' },
    skillVersion: '1',
    status: 'running',
    stage: 'resolve_request',
    pendingAction: createUIAgentAction('action-1', 'resolve_request', 0),
    actionReceipts: {},
    draftCursor: -1,
    stateVersion: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
