import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { MediaTaskRecord, RunSSEEvent } from '@galacean/artis-app-protocol';
import { foldAgentEvents } from './fold-agent-events';

function agentEvent (eventId: number, occurredAt: string, payload: Extract<RunSSEEvent, { type: 'agent' }>['payload']): RunSSEEvent {
  return { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId, occurredAt, type: 'agent', payload };
}

describe('foldAgentEvents', () => {
  it('groups thinking deltas into separate activity blocks', () => {
    const blocks = foldAgentEvents([
      agentEvent(1, '2026-09-10T00:00:00.000Z', { type: 'thinking_delta', delta: 'First' }),
      agentEvent(2, '2026-09-10T00:00:01.250Z', { type: 'thinking_delta', delta: ' block' }),
      agentEvent(3, '2026-09-10T00:00:02.000Z', { type: 'text_delta', delta: 'Answer' }),
      agentEvent(4, '2026-09-10T00:00:10.000Z', { type: 'thinking_delta', delta: 'Second' }),
    ]);

    expect(blocks).toMatchObject([
      { type: 'thinking', content: 'First block', durationMs: 1250, active: false },
      { type: 'text', content: 'Answer' },
      { type: 'thinking', content: 'Second', durationMs: 0, active: true },
    ]);
  });

  it('updates an existing media activity block as the task progresses', () => {
    const base: MediaTaskRecord = {
      id: 'media-1', projectId: 'project-1', clientRequestId: 'request-1', status: 'queued', surface: 'image', providerId: 'custom-image', model: 'configured-image-model',
      request: { prompt: 'A poster' }, progress: [], startedAt: '2026-09-10T00:00:00.000Z', createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:00.000Z',
    };
    const blocks = foldAgentEvents([
      agentEvent(1, base.createdAt, { type: 'media_task', task: base }),
      agentEvent(2, '2026-09-10T00:00:01.000Z', { type: 'media_task', task: { ...base, status: 'done', updatedAt: '2026-09-10T00:00:01.000Z', endedAt: '2026-09-10T00:00:01.000Z', file: { path: 'artis-resource:36feaddb488e3a72fd1a9cd79f95d07972d3d594f005c16e7eca2a1d4093a198.png', mimeType: 'image/png', size: 12 } } }),
    ]);

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: 'media', task: { id: 'media-1', status: 'done', file: { path: 'artis-resource:36feaddb488e3a72fd1a9cd79f95d07972d3d594f005c16e7eca2a1d4093a198.png' } } });
  });

  it('exposes a validated export download from a successful Canvas tool result', () => {
    const asset = { path: 'artis-resource:743b84c904c7468aa05f77becb92bc107879f7907356a9e8947fce928bd0d5d3.psd', fileName: 'Layers.psd', mimeType: 'application/vnd.adobe.photoshop', size: 32 };
    const blocks = foldAgentEvents([
      agentEvent(1, '2026-09-10T00:00:00.000Z', { type: 'tool_use', toolUseId: 'export-1', name: 'canvas_export', input: { format: 'psd', itemIds: ['item-1', 'item-2'] } }),
      agentEvent(2, '2026-09-10T00:00:01.000Z', { type: 'tool_result', toolUseId: 'export-1', content: { asset } }),
    ]);

    expect(blocks).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'export', asset, request: { format: 'psd', itemIds: ['item-1', 'item-2'] } })]));
    expect(foldAgentEvents([
      agentEvent(1, '2026-09-10T00:00:00.000Z', { type: 'tool_use', toolUseId: 'export-2', name: 'canvas_export', input: {} }),
      agentEvent(2, '2026-09-10T00:00:01.000Z', { type: 'tool_result', toolUseId: 'export-2', content: { asset: { ...asset, path: '../private.psd' } } }),
    ])).not.toEqual(expect.arrayContaining([expect.objectContaining({ type: 'export' })]));
  });

  it('folds UI workflow progress and artifact revisions into task-card blocks', () => {
    const artifact = {
      id: 'artifact-ui-1',
      revision: 2,
      contentHash: 'a'.repeat(64),
      kind: 'html' as const,
      renderer: 'html' as const,
      title: 'Project dashboard',
    };
    const blocks = foldAgentEvents([
      agentEvent(1, '2026-09-10T00:00:00.000Z', { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-1', status: 'running', stage: 'plan_page', progress: 0.2,
      } }),
      agentEvent(2, '2026-09-10T00:00:01.000Z', { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'workflow-1', draftRevision: 3, lastChunkIndex: 1, phase: 'streaming',
      } }),
      agentEvent(3, '2026-09-10T00:00:02.000Z', { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-1', status: 'completed', stage: 'completed', progress: 1,
      } }),
      agentEvent(4, '2026-09-10T00:00:03.000Z', { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'workflow-1', artifact, artifactRef: { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash }, logicalViewport: { width: 390, height: 844 }, status: 'planned',
      } }),
    ]);

    expect(blocks).toHaveLength(3);
    expect(blocks).toMatchObject([
      { type: 'ui-workflow', status: 'completed', progress: 1 },
      { type: 'ui-draft', lastChunkIndex: 1, phase: 'streaming' },
      { type: 'ui-artifact', artifact: { title: 'Project dashboard', revision: 2 }, logicalViewport: { width: 390, height: 844 }, status: 'planned' },
    ]);
  });
});
