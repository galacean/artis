import type { ChatMessageRecord, RunSSEEvent } from '@galacean/artis-app-protocol';
import { describe, expect, it } from 'vitest';
import { findCanvasUIDrafts, findLatestCanvasUIDraft } from './canvas-ui-draft';
import type { CanvasUIDraft } from './canvas-ui-draft';

function message (events: RunSSEEvent[]): ChatMessageRecord {
  return {
    id: 'message-1',
    conversationId: 'conversation-1',
    role: 'assistant',
    content: '',
    events,
    position: 1,
    createdAt: '2026-10-14T00:00:00.000Z',
    updatedAt: '2026-10-14T00:00:00.000Z',
  };
}

function agentEvent (eventId: number, payload: Extract<RunSSEEvent, { type: 'agent' }>['payload']): RunSSEEvent {
  return {
    protocolVersion: 1,
    runId: 'run-1',
    eventId,
    occurredAt: '2026-10-14T00:00:00.000Z',
    type: 'agent',
    payload,
  };
}

describe('findLatestCanvasUIDraft', () => {
  it('keeps every workflow in event order and stabilizes unchanged entries', () => {
    const first = agentEvent(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-1', draftRevision: 1, lastChunkIndex: 0, phase: 'complete' } });
    const second = agentEvent(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-2', draftRevision: 1, lastChunkIndex: 0, phase: 'complete' } });
    const initial = findCanvasUIDrafts([message([first, second])]);
    const updated = findCanvasUIDrafts([message([first, second])], initial);

    expect(initial.map(draft => draft.workflowId)).toEqual(['ui-1', 'ui-2']);
    expect(updated).toBe(initial);
  });

  it('tracks a published image without an HTML draft', () => {
    const artifact = {
      id: 'artifact-image', revision: 1, contentHash: 'a'.repeat(64),
      kind: 'image' as const, renderer: 'image' as const, title: 'Welcome',
    };
    const events = [agentEvent(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'ui-image', artifact, artifactRef: { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash },
      logicalViewport: { width: 390, height: 844 }, status: 'planned',
    } })];
    const result = findLatestCanvasUIDraft([message(events)]);

    expect(result).toMatchObject({
      workflowId: 'ui-image', phase: 'complete', artifact,
      logicalViewport: { width: 390, height: 844 },
    });
    expect(findLatestCanvasUIDraft([message(structuredClone(events))], result)).toBe(result);
  });

  it('tracks an empty draft before the first HTML chunk arrives', () => {
    expect(findLatestCanvasUIDraft([message([
      agentEvent(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-1', draftRevision: 0, lastChunkIndex: -1, phase: 'streaming' } }),
    ])])).toMatchObject({ workflowId: 'ui-1', lastChunkIndex: -1, phase: 'streaming' });
  });

  it('keeps paused drafts recoverable and removes explicitly discarded previews', () => {
    const events = [
      agentEvent(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-paused', draftRevision: 1, lastChunkIndex: 0, phase: 'streaming' } }),
      agentEvent(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'ui-paused', status: 'paused', stage: 'write_html_chunk', progress: 0.4 } }),
    ];

    expect(findCanvasUIDrafts([message(events)])).toMatchObject([{ workflowId: 'ui-paused', phase: 'paused' }]);
    expect(findCanvasUIDrafts([message(events)], [], ['ui-paused'])).toMatchObject([{ workflowId: 'ui-paused', phase: 'canceled' }]);
  });

  it('returns the latest active draft cursor', () => {
    expect(findLatestCanvasUIDraft([message([
      agentEvent(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-1', draftRevision: 1, lastChunkIndex: 0, phase: 'streaming' } }),
      agentEvent(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-1', draftRevision: 2, lastChunkIndex: 1, phase: 'complete' } }),
    ])])).toEqual({
      workflowId: 'ui-1',
      draftRevision: 2,
      lastChunkIndex: 1,
      phase: 'complete',
    });
  });

  it('preserves draft identity across unrelated chat and render events', () => {
    const draftEvent = agentEvent(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-1', draftRevision: 4, lastChunkIndex: 0, phase: 'streaming',
    } });
    const previous = findLatestCanvasUIDraft([message([draftEvent])]);
    const events = [
      draftEvent,
      agentEvent(2, { type: 'tool_result', toolUseId: 'read-1', content: { canvasRevision: 18 } }),
      agentEvent(3, { type: 'canvas_render_request', request: {
        requestId: 'render-1', canvasRevision: 18, snapshotId: 'snapshot-18',
      } }),
    ];

    for (let length = 1; length <= events.length; length += 1) {
      const nextMessage = { ...message(structuredClone(events.slice(0, length))), content: 'Streaming reply'.repeat(length) };

      expect(findLatestCanvasUIDraft([nextMessage], previous)).toBe(previous);
    }
    expect(findLatestCanvasUIDraft([], previous)).toBeUndefined();
  });

  it.each([
    { workflowId: 'ui-2' },
    { draftRevision: 5 },
    { lastChunkIndex: 1 },
    { phase: 'complete' as const },
    { phase: 'error' as const },
  ])('resynchronizes when draft state changes: %j', change => {
    const previous = {
      workflowId: 'ui-1', draftRevision: 4, lastChunkIndex: 0, phase: 'streaming',
    } satisfies CanvasUIDraft;
    const next = findLatestCanvasUIDraft([message([
      agentEvent(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { ...previous, ...change } }),
    ])], previous);

    expect(next).not.toBe(previous);
    expect(next).toMatchObject(change);
  });

  it('stabilizes completed artifacts but resynchronizes for changed artifact metadata', () => {
    const draft = agentEvent(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-1', draftRevision: 8, lastChunkIndex: 1, phase: 'complete',
    } });
    const artifact = {
      id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64),
      kind: 'html' as const, renderer: 'html' as const, title: 'Prototype',
    };
    const artifactEvent = agentEvent(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'ui-1', artifact, artifactRef: { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash }, status: 'planned',
    } });
    const previous = findLatestCanvasUIDraft([message([draft, artifactEvent])]);
    const beforeArtifact = findLatestCanvasUIDraft([message([draft])]);
    const completed = findLatestCanvasUIDraft([message([draft, artifactEvent])], beforeArtifact);

    expect(findLatestCanvasUIDraft([message(structuredClone([draft, artifactEvent]))], previous)).toBe(previous);
    expect(completed).not.toBe(beforeArtifact);
    expect(completed?.artifact).toEqual(artifact);
    for (const change of [
      { id: 'artifact-2' }, { revision: 2 }, { contentHash: 'b'.repeat(64) }, { title: 'Updated prototype' },
      { kind: 'design-system' as const }, { renderer: 'design-system' as const },
    ]) {
      expect(findLatestCanvasUIDraft([message([
        draft,
        agentEvent(3, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'ui-1', artifact: { ...artifact, ...change },
          artifactRef: { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash }, status: 'planned',
        } }),
      ])], previous)).not.toBe(previous);
    }
  });

  it('keeps draft identity for final-card promotion and marks canceled drafts for cleanup', () => {
    const draft = agentEvent(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-1', draftRevision: 1, lastChunkIndex: 0, phase: 'streaming' } });

    expect(findLatestCanvasUIDraft([message([
      draft,
      agentEvent(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: {
        workflowId: 'ui-1',
        artifact: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64), kind: 'html', renderer: 'html', title: 'Prototype' },
        artifactRef: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64) },
        status: 'planned',
      } }),
    ])])).toMatchObject({
      workflowId: 'ui-1',
      phase: 'complete',
      artifact: { id: 'artifact-1', revision: 1 },
    });
    expect(findLatestCanvasUIDraft([message([
      draft,
      agentEvent(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'ui-1', status: 'canceled', stage: 'canceled', progress: 0.4 } }),
    ])])).toMatchObject({ workflowId: 'ui-1', phase: 'canceled' });
    expect(findLatestCanvasUIDraft([message([
      draft,
      agentEvent(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-1', draftRevision: 2, lastChunkIndex: 1, phase: 'error' } }),
    ])])).toMatchObject({ workflowId: 'ui-1', phase: 'error' });
  });
});
