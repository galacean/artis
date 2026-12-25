import { createHash } from 'node:crypto';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { UIArtifactFileStore } from '@galacean/artis-plugins/ui-design/server/artifact-file-store';
import { UIProjectFileStore } from '@galacean/artis-plugins/ui-design/server/project-file-store';
import type { UIWorkflowState } from '@galacean/artis-plugins/ui-design/server/project-file-store';
import { createUIAgentAction } from '@galacean/artis-plugins/ui-design/server/action-registry';
import { canonicalSerialize } from '@galacean/artis-app-protocol';
import { uiStorage } from '../ui-storage-fixture.js';

describe('UI artifact file store', () => {
  let dataDirectory: string | undefined;

  afterEach(async () => {
    if (dataDirectory) {
      await rm(dataDirectory, { recursive: true, force: true });
      dataDirectory = undefined;
    }
  });

  it('rejects a quality report bound to different HTML or token CSS before reserving publication', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-quality-'));
    const workflows = new UIProjectFileStore(await uiStorage(dataDirectory));
    const artifacts = new UIArtifactFileStore(await uiStorage(dataDirectory));

    await workflows.createWorkflow(createWorkflow());
    const input = {
      ...publishInput(),
      files: [{ path: 'index.html', content: '<main>Actual page</main>' }, { path: 'styles/tokens.css', content: ':root {}' }],
      quality: {
        schemaVersion: 1 as const, rulesetVersion: '1', findings: [],
        sourceHash: createHash('sha256').update(canonicalSerialize({ html: '<main>Another page</main>', tokenCSS: ':root {}' })).digest('hex'),
        designSystem: { id: 'builtin:notion', revision: 1, contentHash: 'a'.repeat(64) },
      },
    };

    await expect(artifacts.publishRevision(input, workflows)).rejects.toThrow('does not match the published sources');
    expect((await workflows.getWorkflow('project-1', 'workflow-1'))?.stateVersion).toBe(0);
    expect(await artifacts.listRevisions('project-1', 'artifact-1')).toEqual([]);
  });

  it('publishes immutable revisions, verifies dependencies, and deduplicates committed actions', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-artifacts-'));
    const workflows = new UIProjectFileStore(await uiStorage(dataDirectory));
    const artifacts = new UIArtifactFileStore(await uiStorage(dataDirectory));

    await workflows.createWorkflow(createWorkflow());
    const input = publishInput();
    const published = await artifacts.publishRevision(input, workflows);

    expect(published.manifest.revision).toBe(1);
    expect(published.manifest.kind).toBe('html');
    expect(published.manifest.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect((await workflows.getWorkflow('project-1', 'workflow-1'))?.status).toBe('completed');
    expect((await artifacts.readRevision('project-1', 'artifact-1', 1))?.files.get('index.html')?.toString()).toBe('<main>Hello</main>');
    expect((await artifacts.publishRevision(input, workflows)).replayed).toBe(true);
    expect(await artifacts.listRevisions('project-1', 'artifact-1')).toHaveLength(1);

    const secondInput = {
      ...input,
      expectedStateVersion: 1,
      actionId: 'publish-2',
      inputHash: createHash('sha256').update('publish action 2').digest('hex'),
      title: 'Updated page',
      files: [{ path: 'index.html', content: '<main>Updated</main>' }],
    };
    const second = await artifacts.publishRevision(secondInput, workflows);

    expect(second.manifest.revision).toBe(2);
    expect((await artifacts.readRevision('project-1', 'artifact-1', 1))?.files.get('index.html')?.toString()).toBe('<main>Hello</main>');
    expect((await artifacts.readRevision('project-1', 'artifact-1', 2))?.files.get('index.html')?.toString()).toBe('<main>Updated</main>');

    workflows.storage.database.close();
    await workflows.storage.database.initialize();
    expect(artifacts.listIndexed('project-1')).toHaveLength(2);
    await expect(readFile(path.join(dataDirectory, 'projects/project-1/artifacts/ui/artifact-1/r1/manifest.json'))).rejects.toMatchObject({ code: 'ENOENT' });
    const file = workflows.storage.objects.file(published.manifest.files[0].sha256);

    await chmod(file, 0o600);
    await writeFile(file, 'bad');
    await expect(artifacts.readRevision('project-1', 'artifact-1', 1)).rejects.toThrow('damaged');
  });

  it('rolls back the revision if writing the receipt fails and permits one retry', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-atomic-'));
    const storage = await uiStorage(dataDirectory);
    const workflows = new UIProjectFileStore(storage);
    const artifacts = new UIArtifactFileStore(storage);

    await workflows.createWorkflow(createWorkflow());
    storage.database.db.exec("CREATE TRIGGER fail_receipt BEFORE UPDATE ON ui_records WHEN NEW.kind='workflow' BEGIN SELECT RAISE(ABORT,'interrupted'); END");
    await expect(artifacts.publishRevision(publishInput(), workflows)).rejects.toThrow('interrupted');
    expect(artifacts.listIndexed('project-1')).toEqual([]);
    expect((await workflows.getWorkflow('project-1', 'workflow-1'))?.stateVersion).toEqual(0);
    storage.database.db.exec('DROP TRIGGER fail_receipt');
    const retry = await artifacts.publishRevision(publishInput(), workflows);

    expect(retry.manifest.revision).toBe(1);
    expect((await artifacts.publishRevision(publishInput(), workflows)).replayed).toBe(true);
    expect(artifacts.listIndexed('project-1')).toHaveLength(1);
    storage.database.db.prepare('DELETE FROM projects WHERE id=?').run('project-1');
    expect(artifacts.listIndexed('project-1')).toEqual([]);
    expect(workflows.listWorkflows('project-1')).toEqual([]);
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

function publishInput () {
  return {
    projectId: 'project-1',
    workflowId: 'workflow-1',
    expectedStateVersion: 0,
    actionId: 'publish-1',
    inputHash: createHash('sha256').update('publish action').digest('hex'),
    artifactId: 'artifact-1',
    kind: 'html' as const,
    renderer: 'html' as const,
    title: 'Hello page',
    entry: 'index.html',
    nextPhase: { status: 'completed', stage: 'completed', pendingAction: null } as const,
    files: [{ path: 'index.html', content: '<main>Hello</main>' }],
  };
}
