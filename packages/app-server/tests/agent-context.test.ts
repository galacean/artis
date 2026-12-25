import { describe, expect, it } from 'vitest';
import type { CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { RunTask } from '@galacean/artis-app-protocol';
import type { UIDesignRequest } from '@galacean/artis-plugins/ui-design/protocol';
import { prepareRuntimeTurnContext as prepare, applyRuntimeCanvasContext } from '../src/runtimes/agent-prompt.js';
import { CANVAS_SNAPSHOT_TOOL_NAME, readCanvasRuntime } from '../src/runtimes/canvas-prompt.js';
import type { AgentRuntimeStartInput } from '../src/runtimes/types.js';

const snapshot: CanvasSnapshot = {
  protocolVersion: 1, canvasRevision: 1, snapshotId: 'empty', capturedAt: '2026-12-15T05:52:48Z',
  document: { elements: [] }, selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
  capabilities: { commands: ['item.create'], readOnly: false, maxCommands: 4, resourceUrlPolicy: { allowedDomains: [] } },
  canvas: { readOnly: false, playing: true, currentTime: 0.0505, background: { type: 'color', value: '#ffffff' } },
  history: { canUndo: false, canRedo: false },
};
const input: AgentRuntimeStartInput = {
  projectId: 'project', conversationId: 'conversation', runId: 'run', agentId: 'agent', task: { kind: 'agent' },
  canvasVersion: 1, canvasContentHash: 'a'.repeat(64), initialCanvasSnapshot: snapshot,
  commandCapabilities: snapshot.capabilities.commands, message: 'Continue', transcript: [],
};
const preferences = {
  output: 'html', device: 'mobile', viewport: { width: 390, height: 844 },
  designSystem: { id: 'coffee', revision: 3, contentHash: 'b'.repeat(64) },
} as const;

function summary(text: string): unknown {
  const line = text.split('\n').find(value => value.startsWith('{'));

  return line ? JSON.parse(line) : undefined;
}

describe('model-visible context', () => {
  it('delivers durable restore facts independently per session and only when they change', () => {
    const restoration = { epoch: 1, checkpointId: 'internal-checkpoint', checkpointName: '活动初稿', restoredAt: '2026-12-17T00:00:00Z' };
    const restored = { ...input, projectRestoration: restoration };
    const before = prepare(input);
    const first = prepare(restored, snapshot, before.hashes);

    expect(summary(first.text)).toEqual({ projectRestoration: { epoch: 1, checkpointName: '活动初稿', restoredAt: restoration.restoredAt } });
    expect(first.text).toContain('canvas_snapshot and canvas_inspect');
    expect(first.text).toContain('reread the relevant files');
    expect(first.text).toContain('name is only a label');
    expect(first.text).not.toContain(restoration.checkpointId);
    // Context hashes live on the service, not in the browser. A reload can reuse them.
    expect(prepare(restored, snapshot, JSON.parse(JSON.stringify(first.hashes))).text).toBe('');
    expect(prepare(restored, snapshot, before.hashes).text).toContain('user restored');
    expect(prepare(restored).text).toContain('user restored');
    expect(prepare({ ...restored, projectRestoration: { ...restoration, epoch: 2 } }, snapshot, first.hashes).text).toContain('user restored');
  });

  it('updates restore facts and canvas identity on the existing runtime channel', () => {
    const mutableInput = { ...input };
    const projectRestoration = { epoch: 2, checkpointId: 'checkpoint', checkpointName: '初稿', restoredAt: '2026-12-17T00:00:00Z' };
    const current = { ...snapshot, snapshotId: 'restored', document: { elements: [], totalElementCount: 0 } };
    const updated = applyRuntimeCanvasContext(mutableInput, snapshot, {
      protocolVersion: 1, runId: input.runId, conversationId: input.conversationId,
      kind: 'snapshot', canvasRevision: snapshot.canvasRevision, snapshot: current,
      projectRestoration, persistedCanvas: { version: 5, contentHash: 'b'.repeat(64) },
    });

    expect(updated.snapshotId).toBe('restored');
    expect(mutableInput).toMatchObject({ projectRestoration, canvasVersion: 5, canvasContentHash: 'b'.repeat(64) });
    expect(prepare(mutableInput, updated, prepare(input).hashes).text).toContain('初稿');
  });

  it('ignores a running clock in both the prompt and the checkpoint, keeping the snapshot available to tools', () => {
    const first = prepare(input);
    const next = { ...snapshot, canvas: { ...snapshot.canvas!, currentTime: 7.354799999982111 } };

    expect(first.text).not.toContain('currentTime');
    expect(prepare(input, next, first.hashes)).toEqual({ text: '', hashes: first.hashes });
    expect(readCanvasRuntime(CANVAS_SNAPSHOT_TOOL_NAME, next, {})).toMatchObject({ canvas: { currentTime: 7.354799999982111 } });
    expect(snapshot.canvas?.currentTime).toBe(0.0505);
  });

  it('sends paused seeks, preserves unknown playback state and replaces the paused group when resuming', () => {
    const playing = prepare(input);
    const at = (currentTime: number, playing?: boolean) => ({ ...snapshot, canvas: { readOnly: false, currentTime, playing } });
    const paused = prepare(input, at(5, false), playing.hashes);
    const seek = prepare(input, at(8, false), paused.hashes);
    const resumed = prepare(input, at(9, true), seek.hashes);

    expect(summary(paused.text)).toEqual({ canvas: { canvas: at(5, false).canvas } });
    expect(summary(seek.text)).toEqual({ canvas: { canvas: at(8, false).canvas } });
    expect(summary(resumed.text)).toEqual({ canvas: { canvas: { readOnly: false, playing: true } } });
    expect(prepare(input, at(12, true), resumed.hashes).text).toBe('');
    expect(summary(prepare(input, at(0), resumed.hashes).text)).toEqual({ canvas: { canvas: { readOnly: false, currentTime: 0 } } });
    const changed = { ...snapshot, canvas: { ...snapshot.canvas!, readOnly: true, background: { type: 'color', value: '#000000' } } };

    expect(summary(prepare(input, changed, playing.hashes).text)).toEqual({
      canvas: { canvas: { playing: true, readOnly: true, background: changed.canvas.background } },
    });
  });

  it('does not forward new nested SDK or task properties or let them trigger updates', () => {
    const extra = { internalOnly: 'sentinel' };
    const extended = {
      ...snapshot, ...extra,
      selection: { ...snapshot.selection, ...extra }, viewport: { ...snapshot.viewport, ...extra },
      canvas: { ...snapshot.canvas!, ...extra, background: { ...snapshot.canvas!.background!, ...extra } },
      history: { ...snapshot.history!, ...extra },
      capabilities: { ...snapshot.capabilities, ...extra, resourceUrlPolicy: { allowedDomains: [], ...extra } },
    };
    const agent = { ...input, task: { kind: 'agent' as const, pluginPreferences: { 'ui-design': preferences } } };
    const withExtra = { ...agent, initialCanvasSnapshot: extended, task: { ...agent.task, ...extra } };
    const first = prepare(agent);

    expect(prepare(withExtra)).toEqual(first);
    expect(prepare(withExtra, extended, first.hashes).text).toBe('');
  });

  it('delivers UI defaults once, updates and clears them independently of task identity', () => {
    const agent = { ...input, task: { kind: 'agent' as const, pluginPreferences: { 'ui-design': preferences } } };
    const first = prepare(agent);
    const desktop = { output: 'html', device: 'desktop' } as const;
    const changed = prepare({ ...input, task: { kind: 'agent', pluginPreferences: { 'ui-design': desktop } } }, snapshot, first.hashes);
    const cleared = prepare(input, snapshot, changed.hashes);

    expect(summary(first.text)).toMatchObject({ pluginPreferences: { 'ui-design': preferences } });
    expect(first.text.match(/"pluginPreferences":/g)).toHaveLength(1);
    expect(summary(changed.text)).toEqual({ pluginPreferences: { 'ui-design': desktop } });
    expect(summary(cleared.text)).toEqual({ pluginPreferences: null });
    expect(prepare(input, snapshot, cleared.hashes).text).toBe('');
    expect(agent.task.pluginPreferences).toEqual({ 'ui-design': preferences });
  });

  it('preserves explicit revisions, workflow steps and regeneration targets without forwarding internal metadata', () => {
    const request: UIDesignRequest = {
      ...preferences, targetArtifact: { id: 'page', revision: 1 }, revisionMode: 'replace-selected', sourceWorkflowId: 'prior',
      qualityRevision: { sourceHash: 'c'.repeat(64), findingIndexes: [1] }, referenceArtifactIds: ['cover'], referenceAssetPaths: ['assets/a.png'],
    };
    const workflow = {
      workflowId: 'active', stateVersion: 3, status: 'running', stage: 'plan_page', draftCursor: 0,
      pendingAction: { actionId: 'step', type: 'plan_page', stateVersion: 3 },
    } as const;
    const task = { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { ...request } } as const;
    const first = prepare({ ...input, task, pluginContext: workflow });

    expect(summary(first.text)).toMatchObject({ task, workflow });
    expect(prepare({ ...input, task, pluginContext: workflow }, snapshot, first.hashes).text).toBe('');
    const tasks: RunTask[] = [
      { kind: 'plugin', pluginId: 'ui-design', action: 'resume', input: { workflowId: 'active' } },
      { kind: 'agent', regenerateExport: { format: 'png', itemIds: ['cover'] } },
      { kind: 'plugin', pluginId: 'media-generation', action: 'regenerate', input: { taskId: 'photo' } },
    ];

    for (const next of tasks) {
      expect(summary(prepare({ ...input, task: next }, snapshot, first.hashes).text)).toEqual({ task: next, workflow: null });
    }
  });
});
