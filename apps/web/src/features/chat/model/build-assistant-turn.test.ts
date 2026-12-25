// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { ChatMessageRecord, RunSSEEvent } from '@galacean/artis-app-protocol';
import { translate as t } from '../../../shared/i18n';
import { buildAssistantTurn, finalizeActiveAssistantMessagesOnStop, formatDuration, splitSuggestedActions } from './build-assistant-turn';

describe('splitSuggestedActions', () => {
  it('parses the agent-authored form title, visible labels, and send messages', () => {
    expect(splitSuggestedActions('完成了。\n\n```agent-actions\n<form data-agent-actions="true"><fieldset><legend>下一步</legend><button type="submit" name="message" value="请把姓名改成 &quot;林知远&quot;">更新姓名</button><button type="submit" name="message" value="导出为 PNG">导出原型</button></fieldset></form>\n```')).toEqual({
      content: '完成了。',
      form: {
        heading: '下一步',
        actions: [
          { label: '更新姓名', message: '请把姓名改成 "林知远"' },
          { label: '导出原型', message: '导出为 PNG' },
        ],
      },
    });
  });

  it('parses the fenced_agent-actions wrapper emitted by some providers', () => {
    const response = `已完成。

<fenced_agent-actions>
<form data-agent-actions="true"><fieldset><legend>继续调整</legend><button type="submit" name="message" value="改成黑白版">做黑白版</button></fieldset></form>
</fenced_agent-actions>`;

    expect(splitSuggestedActions(response)).toEqual({
      content: '已完成。',
      form: {
        heading: '继续调整',
        actions: [{ label: '做黑白版', message: '改成黑白版' }],
      },
    });
  });

  it('parses a valid action form inside an untagged Markdown fence', () => {
    const fence = String.fromCharCode(96, 96, 96);
    const response = `已完成。\n\n${fence}\n<form data-agent-actions="true"><fieldset><legend>导出草稿</legend><button type="submit" name="message" value="导出登录页为 PNG">导出为图片</button></fieldset></form>\n${fence}`;

    expect(splitSuggestedActions(response)).toEqual({
      content: '已完成。',
      form: {
        heading: '导出草稿',
        actions: [{ label: '导出为图片', message: '导出登录页为 PNG' }],
      },
    });
  });

  it('leaves ordinary Markdown and non-final forms unchanged', () => {
    expect(splitSuggestedActions('### 下一步\n- 先检查结果')).toEqual({
      content: '### 下一步\n- 先检查结果',
    });
    expect(splitSuggestedActions('- 普通列表')).toEqual({ content: '- 普通列表' });
    expect(splitSuggestedActions('```agent-actions\n<form data-agent-actions="true"><fieldset><legend>下一步</legend></fieldset></form>\n```'))
      .toEqual({ content: '```agent-actions\n<form data-agent-actions="true"><fieldset><legend>下一步</legend></fieldset></form>\n```' });
  });
});

function event (eventId: number, payload: Extract<RunSSEEvent, { type: 'agent' }>['payload'], occurredAt = `2026-09-10T00:00:0${eventId}.000Z`): RunSSEEvent {
  return { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId, occurredAt, type: 'agent', payload };
}

function message (events: RunSSEEvent[], extra: Partial<ChatMessageRecord> = {}): ChatMessageRecord {
  return { id: 'assistant-1', conversationId: 'conversation-1', role: 'assistant', content: 'Answer', events, position: 1, createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:10.000Z', ...extra };
}

describe('buildAssistantTurn', () => {
  it('separates thinking and tools from answer content in the activity block', () => {
    const view = buildAssistantTurn(message([
      event(1, { type: 'thinking_delta', delta: 'Think' }),
      event(2, { type: 'tool_use', toolUseId: 'tool-1', name: 'read', input: { path: 'chat-pane.tsx' } }),
      event(3, { type: 'tool_result', toolUseId: 'tool-1', content: 'ok' }),
      event(4, { type: 'text_delta', delta: 'Answer' }),
    ], { runStatus: 'completed' }));

    expect(view.activity?.entries.map(entry => entry.type)).toEqual(['thinking', 'tool']);
    expect(view.content).toMatchObject([{ type: 'text', content: 'Answer' }]);
    expect(view.activity?.defaultExpanded).toBe(false);
  });

  it('uses the full event-stream run duration instead of usage or message metadata duration', () => {
    const view = buildAssistantTurn(message([
      { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId: 0, occurredAt: '2026-09-10T00:00:00.000Z', type: 'start', payload: { conversationId: 'conversation-1', runtimeId: 'openai' } },
      event(1, { type: 'usage', usageId: 'request-duration', durationMs: 8_428 }),
      event(2, { type: 'tool_use', toolUseId: 'tool-1', name: 'read', input: { path: 'index.html' } }),
      { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId: 3, occurredAt: '2026-09-10T00:00:10.000Z', type: 'end', payload: { reason: 'completed' } },
    ], { runStatus: 'completed', startedAt: '2026-09-10T00:00:00.000Z', endedAt: '2026-09-10T00:01:00.000Z' }));

    expect(view.activity?.state).toBe('completed');
    expect(view.activity?.durationMs).toBe(10_000);
    expect(formatDuration(t, 10_000)).toBe('10秒');
  });

  it('deduplicates repeated model usage IDs and media task snapshots in the run summary', () => {
    const usage = { unit: 'tokens' as const, inputTokens: 100, outputTokens: 20, totalTokens: 120, source: 'provider-reported' as const };
    const task = {
      id: 'media-1', projectId: 'project-1', clientRequestId: 'request-1', status: 'done' as const, surface: 'image' as const,
      providerId: 'custom-gateway' as const, model: 'image-model', request: { prompt: 'A poster' }, progress: [],
      usage: { unit: 'tokens' as const, inputTokens: 25, outputTokens: 196, totalTokens: 221, source: 'provider-reported' as const },
      startedAt: '2026-09-10T00:00:00.000Z', endedAt: '2026-09-10T00:00:01.000Z', createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:01.000Z',
    };
    const view = buildAssistantTurn(message([
      event(1, { type: 'usage', usageId: 'request-1', usage }),
      event(2, { type: 'media_task', task: { ...task, status: 'running' as const, usage: undefined } }),
      event(3, { type: 'usage', usageId: 'request-1', usage }),
      event(4, { type: 'media_task', task }),
    ], { content: '', runStatus: 'completed' }));

    expect(view.usage).toMatchObject({ totalTokens: 341, modelTokens: 120, mediaTokens: 221, mediaTaskCount: 1, unknownMediaTasks: 0, partial: false });
  });

  it('derives total tokens from input and output when provider omits totalTokens', () => {
    const view = buildAssistantTurn(message([
      event(1, { type: 'usage', usageId: 'request-input-output', usage: { inputTokens: 12, outputTokens: 7 } }),
    ], { runStatus: 'completed' }));

    expect(view.usage).toMatchObject({ totalTokens: 19, modelTokens: 19, partial: false });
  });

  it.each([
    ['canceled', 'canceled'],
    ['failed', 'failed'],
  ] as const)('keeps an empty %s run status visible', (reason, expectedState) => {
    const view = buildAssistantTurn(message([
      { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId: 1, occurredAt: '2026-09-10T00:00:00.000Z', type: 'start', payload: { conversationId: 'conversation-1', runtimeId: 'codex' } },
      { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId: 2, occurredAt: '2026-09-10T00:00:02.000Z', type: 'end', payload: { reason } },
    ]));

    expect(view.activity).toMatchObject({ state: expectedState, entries: [] });
  });

  it('uses a live duration for running messages', () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-09-10T00:00:03.500Z'));
    const view = buildAssistantTurn(message([
      { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId: 0, occurredAt: '2026-09-10T00:00:00.000Z', type: 'start', payload: { conversationId: 'conversation-1', runtimeId: 'codex' } },
      event(1, { type: 'thinking_delta', delta: 'Work' }),
    ], { runStatus: 'running', startedAt: '2026-09-10T00:00:00.000Z' }));

    expect(view.activity?.state).toBe('running');
    expect(view.activity?.durationMs).toBe(3_500);
    vi.restoreAllMocks();
  });

  it('shows suspended runs as waiting for a structured interaction response', () => {
    const interaction = {
      protocol: 'artis-interaction' as const, version: 1 as const, interactionId: 'interaction-1', interactionVersion: 1,
      sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
      briefVersion: 1, title: 'Choose an audience', kind: 'collect' as const,
      pages: [{ pageId: 'page-1', fields: [{
        fieldId: 'audience', factKey: 'audience', label: 'Audience', required: true,
        type: 'text' as const,
      }] }],
    };
    const view = buildAssistantTurn(message([
      { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId: 0, occurredAt: '2026-09-10T00:00:00.000Z', type: 'start', payload: { conversationId: 'conversation-1', runtimeId: 'codex' } },
      event(1, { type: 'interaction_requested', interaction }),
      { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId: 2, occurredAt: '2026-09-10T00:00:02.000Z', type: 'end', payload: { reason: 'suspended' } },
    ], { runStatus: 'suspended' }));

    expect(view.activity?.state).toBe('suspended');
    expect(view.activity?.durationMs).toBe(2_000);
    expect(view.content).toMatchObject([{ type: 'interaction', request: { interactionId: 'interaction-1' }, state: 'pending' }]);
  });

  it('updates activity and interaction_request tool status once an interaction is answered or canceled', () => {
    const interaction = {
      protocol: 'artis-interaction' as const, version: 1 as const, interactionId: 'interaction-1', interactionVersion: 1,
      sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
      briefVersion: 1, title: 'Choose an audience', kind: 'collect' as const,
      pages: [{ pageId: 'page-1', fields: [{
        fieldId: 'audience', factKey: 'audience', label: 'Audience', required: true,
        type: 'text' as const,
      }] }],
    };
    const baseEvents = [
      { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId: 0, occurredAt: '2026-09-10T00:00:00.000Z', type: 'start' as const, payload: { conversationId: 'conversation-1', runtimeId: 'codex' } },
      event(1, { type: 'tool_use', toolUseId: 'call-1', name: 'interaction_request', input: { sessionId: 'creative-1' } }),
      event(2, { type: 'interaction_requested', interaction }),
      { protocolVersion: PROTOCOL_VERSION, runId: 'run-1', eventId: 3, occurredAt: '2026-09-10T00:00:02.000Z', type: 'end' as const, payload: { reason: 'suspended' as const } },
    ];

    const answeredView = buildAssistantTurn(message([
      ...baseEvents,
      event(4, { type: 'interaction_resolved', interactionId: 'interaction-1', interactionVersion: 1, state: 'answered', responseId: 'response-1' }),
    ], { runStatus: 'suspended' }));

    expect(answeredView.activity?.state).toBe('completed');
    expect(answeredView.activity?.entries).toMatchObject([{
      type: 'tool',
      name: 'interaction_request',
      result: { interactionId: 'interaction-1', state: 'answered', responseId: 'response-1' },
    }]);

    const canceledView = buildAssistantTurn(message([
      ...baseEvents,
      event(4, { type: 'interaction_resolved', interactionId: 'interaction-1', interactionVersion: 1, state: 'canceled', responseId: 'response-2' }),
    ], { runStatus: 'suspended' }));

    expect(canceledView.activity?.state).toBe('canceled');
    expect(canceledView.activity?.entries).toMatchObject([{
      type: 'tool',
      name: 'interaction_request',
      result: { interactionId: 'interaction-1', state: 'canceled', responseId: 'response-2' },
    }]);

    const legacyStuckView = buildAssistantTurn(message(baseEvents.slice(0, 3), { runStatus: 'running' }), Date.parse('2026-09-10T00:05:00.000Z'), [{
      sessionId: 'creative-1',
      scenarioId: 'image',
      scenarioVersion: 1,
      state: 'executing',
      briefVersion: 2,
      briefHash: 'a'.repeat(64),
      brief: { schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1, facts: [] },
      interactions: [{ request: interaction, state: 'answered' }],
      updatedAt: Date.parse('2026-09-10T00:01:00.000Z'),
    }]);

    expect(legacyStuckView.activity?.state).toBe('completed');
    expect(legacyStuckView.activity?.durationMs).toBeUndefined();
    expect(legacyStuckView.activity?.entries).toMatchObject([{
      type: 'tool',
      name: 'interaction_request',
      result: { interactionId: 'interaction-1', state: 'answered' },
    }]);
  });

  it('promotes completed media into visible message content', () => {
    const task = {
      id: 'media-1', projectId: 'project-1', clientRequestId: 'request-1', status: 'done' as const, surface: 'image' as const, providerId: 'custom-image' as const, model: 'configured-image-model',
      request: { prompt: 'A poster' }, progress: [], file: { path: 'artis-resource:36feaddb488e3a72fd1a9cd79f95d07972d3d594f005c16e7eca2a1d4093a198.png', mimeType: 'image/png', size: 12 },
      startedAt: '2026-09-10T00:00:00.000Z', endedAt: '2026-09-10T00:00:01.000Z', createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:01.000Z',
    };
    const view = buildAssistantTurn(message([event(1, { type: 'media_task', task })], { runStatus: 'completed' }));

    expect(view.content).toMatchObject([{ type: 'media', task: { id: 'media-1', status: 'done' } }]);
    expect(view.activity).toBeUndefined();
  });

  it('keeps workflow-owned completed media inside activity instead of promoting duplicate chat cards', () => {
    const task = {
      id: 'media-ui-1', projectId: 'project-1', clientRequestId: 'request-ui-1', status: 'done' as const, surface: 'image' as const, providerId: 'custom-image' as const, model: 'configured-image-model',
      request: { prompt: 'A hero image' }, progress: [], file: { path: 'artis-resource:90479def5f896b0b908de0344187c1d92e4c7d98746a827bddd860d7e44e8963.png', mimeType: 'image/png', size: 12 },
      usage: { totalTokens: 180 },
      startedAt: '2026-09-10T00:00:00.000Z', endedAt: '2026-09-10T00:00:01.000Z', createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:01.000Z',
    };
    const view = buildAssistantTurn(message([
      event(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-1', status: 'completed', stage: 'completed', progress: 1 } }),
      event(2, { type: 'media_task', workflowId: 'workflow-1', task }),
      event(3, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'workflow-1', artifact: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64), kind: 'html', renderer: 'html', title: 'Prototype' }, artifactRef: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64) }, logicalViewport: { width: 1440, height: 900 }, status: 'planned' } }),
    ], { runStatus: 'completed' }));

    expect(view.content.map(block => block.type)).toEqual(['ui-artifact']);
    expect(view.activity?.entries).toMatchObject([{ type: 'media', task: { id: 'media-ui-1', status: 'done' } }]);
    expect(view.usage).toMatchObject({ mediaTokens: 180, totalTokens: 180, mediaTaskCount: 1 });
  });

  it('replaces a workflow progress and draft summary with its artifact result', () => {
    const view = buildAssistantTurn(message([
      event(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-1', status: 'completed', stage: 'completed', progress: 1 } }),
      event(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'workflow-1', draftRevision: 2, lastChunkIndex: 4, phase: 'complete' } }),
      event(3, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'workflow-1', artifact: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64), kind: 'html', renderer: 'html', title: 'Prototype' }, artifactRef: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64) }, logicalViewport: { width: 1440, height: 900 }, status: 'planned' } }),
    ], { runStatus: 'completed' }));

    expect(view.content.map(block => block.type)).toEqual(['ui-artifact']);
  });

  it('keeps independent workflows and every artifact visible', () => {
    const view = buildAssistantTurn(message([
      event(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-1', status: 'completed', stage: 'completed', progress: 1 } }),
      event(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'workflow-1', artifact: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64), kind: 'html', renderer: 'html', title: 'Prototype A' }, artifactRef: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64) }, logicalViewport: { width: 1440, height: 900 }, status: 'planned' } }),
      event(3, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'workflow-1', artifact: { id: 'artifact-2', revision: 1, contentHash: 'b'.repeat(64), kind: 'html', renderer: 'html', title: 'Prototype B' }, artifactRef: { id: 'artifact-2', revision: 1, contentHash: 'b'.repeat(64) }, logicalViewport: { width: 390, height: 844 }, status: 'planned' } }),
      event(4, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-2', status: 'running', stage: 'write_html_chunk', progress: 0.5 } }),
    ], { runStatus: 'running' }));

    expect(view.content.map(block => block.type)).toEqual(['ui-artifact', 'ui-artifact', 'ui-workflow']);
  });

  it('keeps failed workflow state visible when a partial artifact exists', () => {
    const view = buildAssistantTurn(message([
      event(1, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-1', status: 'failed', stage: 'failed', progress: 0.6 } }),
      event(2, { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'workflow-1', artifact: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64), kind: 'html', renderer: 'html', title: 'Partial prototype' }, artifactRef: { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64) }, logicalViewport: { width: 1440, height: 900 }, status: 'planned' } }),
    ], { runStatus: 'failed' }));

    expect(view.content.map(block => block.type)).toEqual(['ui-workflow', 'ui-artifact']);
  });
});

describe('finalizeActiveAssistantMessagesOnStop', () => {
  const userMessage: ChatMessageRecord = {
    id: 'user-1', conversationId: 'conversation-1', role: 'user', content: 'hi', events: [], position: 0,
    createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:00.000Z',
  };
  const endedAt = '2026-09-10T00:00:42.000Z';

  it('flips active assistant messages to canceled with an endedAt', () => {
    const active = message([], { id: 'assistant-active', runStatus: 'running', runId: 'run-1', startedAt: '2026-09-10T00:00:00.000Z' });
    const result = finalizeActiveAssistantMessagesOnStop([userMessage, active], endedAt);

    expect(result[0]).toBe(userMessage);
    expect(result[1]).toMatchObject({ id: 'assistant-active', runStatus: 'canceled', endedAt });
  });

  it('marks queued and awaiting-command-result messages too', () => {
    const queued = message([], { id: 'assistant-queued', runStatus: 'queued', runId: 'run-2' });
    const awaiting = message([], { id: 'assistant-awaiting', runStatus: 'awaiting_command_result', runId: 'run-3', startedAt: '2026-09-10T00:00:00.000Z' });
    const result = finalizeActiveAssistantMessagesOnStop([queued, awaiting], endedAt);

    expect(result.map(message => message.runStatus)).toEqual(['canceled', 'canceled']);
    expect(result.every(message => message.endedAt === endedAt)).toBe(true);
  });

  it('leaves already-terminal assistant messages untouched', () => {
    const completed = message([], { id: 'assistant-completed', runStatus: 'completed', runId: 'run-4', startedAt: '2026-09-10T00:00:00.000Z', endedAt: '2026-09-10T00:00:30.000Z' });
    const failed = message([], { id: 'assistant-failed', runStatus: 'failed', runId: 'run-5' });
    const result = finalizeActiveAssistantMessagesOnStop([completed, failed], endedAt);

    expect(result[0]).toBe(completed);
    expect(result[1]).toBe(failed);
  });

  it('skips assistant messages that already streamed an end event even without runStatus', () => {
    const ended = message(
      [{ protocolVersion: PROTOCOL_VERSION, runId: 'run-6', eventId: 7, occurredAt: '2026-09-10T00:00:30.000Z', type: 'end', payload: { reason: 'completed' } }],
      { id: 'assistant-ended-no-status', startedAt: '2026-09-10T00:00:00.000Z' },
    );
    const result = finalizeActiveAssistantMessagesOnStop([ended], endedAt);

    expect(result[0]).toBe(ended);
  });

  it('ignores user messages', () => {
    const anotherUser: ChatMessageRecord = { ...userMessage, id: 'user-2', position: 4 };
    const active = message([], { id: 'assistant-active-2', runStatus: 'running', runId: 'run-7', startedAt: '2026-09-10T00:00:00.000Z' });
    const result = finalizeActiveAssistantMessagesOnStop([anotherUser, active], endedAt);

    expect(result[0]).toBe(anotherUser);
    expect(result[1]).toMatchObject({ runStatus: 'canceled', endedAt });
  });
});
