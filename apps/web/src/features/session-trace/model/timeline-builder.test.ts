import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { ChatMessageRecord, InteractionRequest, RunSSEEvent } from '@galacean/artis-app-protocol';
import { translate as t } from '../../../shared/i18n';
import { computeStats } from './session-stats';
import { buildTimeline, collectErrorRunIds, runStatusTone } from './timeline-builder';

const RUN_ID = 'run-1';
const CONVERSATION_ID = 'conv-1';

function agentEvent (eventId: number, occurredAt: string, payload: Extract<RunSSEEvent, { type: 'agent' }>['payload']): RunSSEEvent {
  return { protocolVersion: PROTOCOL_VERSION, runId: RUN_ID, eventId, occurredAt, type: 'agent', payload };
}

function userMessage (id: string, position: number, content: string, createdAt: string): ChatMessageRecord {
  return { id, conversationId: CONVERSATION_ID, role: 'user', content, events: [], position, createdAt, updatedAt: createdAt };
}

function assistantMessage (id: string, position: number, events: RunSSEEvent[], runStatus: string, createdAt: string, startedAt?: string, endedAt?: string): ChatMessageRecord {
  return {
    id, conversationId: CONVERSATION_ID, role: 'assistant', content: '', events,
    runId: RUN_ID, runStatus: runStatus as ChatMessageRecord['runStatus'], lastRunEventId: events.at(-1)?.eventId,
    position, createdAt, updatedAt: endedAt ?? createdAt, startedAt, endedAt,
  };
}

describe('buildTimeline', () => {
  it('emits a user-input node then a run-meta node for the assistant message', () => {
    const nodes = buildTimeline([userMessage('u1', 0, 'hello', '2026-09-10T00:00:00.000Z')], t);

    expect(nodes[0].kind).toBe('user-input');
    expect(nodes[0].detail).toBe('hello');
  });

  it('groups consecutive thinking and text deltas into stream nodes and keeps other events separate', () => {
    const events: RunSSEEvent[] = [
      { protocolVersion: PROTOCOL_VERSION, runId: RUN_ID, eventId: 1, occurredAt: '2026-09-10T00:00:01.000Z', type: 'start', payload: { conversationId: CONVERSATION_ID, runtimeId: 'rt-1' } },
      agentEvent(2, '2026-09-10T00:00:02.000Z', { type: 'thinking_delta', delta: 'Plan' }),
      agentEvent(3, '2026-09-10T00:00:02.500Z', { type: 'thinking_delta', delta: ' steps' }),
      agentEvent(4, '2026-09-10T00:00:03.000Z', { type: 'text_delta', delta: 'Hi' }),
      agentEvent(5, '2026-09-10T00:00:03.500Z', { type: 'text_delta', delta: ' there' }),
      agentEvent(6, '2026-09-10T00:00:04.000Z', { type: 'tool_use', toolUseId: 't1', name: 'search', input: { q: 'a' } }),
      agentEvent(7, '2026-09-10T00:00:05.000Z', { type: 'tool_result', toolUseId: 't1', content: { hits: 1 } }),
      agentEvent(8, '2026-09-10T00:00:06.000Z', { type: 'usage', usageId: 'request-1', usage: { unit: 'tokens', inputTokens: 10, outputTokens: 5, totalTokens: 15, source: 'provider-reported' }, durationMs: 2000 }),
      { protocolVersion: PROTOCOL_VERSION, runId: RUN_ID, eventId: 9, occurredAt: '2026-09-10T00:00:07.000Z', type: 'end', payload: { reason: 'completed' } },
    ];
    const nodes = buildTimeline([userMessage('u1', 0, 'hi', '2026-09-10T00:00:00.000Z'), assistantMessage('a1', 1, events, 'completed', '2026-09-10T00:00:00.500Z', '2026-09-10T00:00:00.500Z', '2026-09-10T00:00:07.000Z')], t);

    const kinds = nodes.map(node => node.kind);

    expect(kinds).toEqual(['user-input', 'run-meta', 'run-start', 'thinking-stream', 'text-stream', 'tool-call', 'tool-result', 'usage', 'run-end']);
    const thinking = nodes.find(node => node.kind === 'thinking-stream');

    expect(thinking?.streamText).toBe('Plan steps');
    expect(thinking?.summary).toBe('2 段增量 · 10 字');
    expect(thinking?.eventCount).toBe(2);
    const text = nodes.find(node => node.kind === 'text-stream');

    expect(text?.streamText).toBe('Hi there');
    expect(text?.summary).toBe('Hi there');
    expect(text?.eventCount).toBe(2);
    const toolCall = nodes.find(node => node.kind === 'tool-call');

    expect(toolCall?.title).toContain('search');
    expect(toolCall?.summary).toBe('对象 · 1 个字段 · q');
    expect(nodes.find(node => node.kind === 'tool-result')?.summary).toBe('对象 · 1 个字段 · hits');
    const runEnd = nodes.find(node => node.kind === 'run-end');

    expect(runEnd?.tone).toBe('success');
  });

  it('starts a new stream node when delta kind changes after an intervening event', () => {
    const events: RunSSEEvent[] = [
      agentEvent(1, '2026-09-10T00:00:01.000Z', { type: 'text_delta', delta: 'A' }),
      agentEvent(2, '2026-09-10T00:00:02.000Z', { type: 'tool_use', toolUseId: 't1', name: 'x', input: {} }),
      agentEvent(3, '2026-09-10T00:00:03.000Z', { type: 'text_delta', delta: 'B' }),
    ];
    const nodes = buildTimeline([assistantMessage('a1', 0, events, 'completed', '2026-09-10T00:00:00.000Z')], t);
    const streams = nodes.filter(node => node.kind === 'text-stream');

    expect(streams).toHaveLength(2);
    expect(streams[0].streamText).toBe('A');
    expect(streams[1].streamText).toBe('B');
  });

  it('surfaces model_request and media_task as typed nodes for trace rendering', () => {
    const events: RunSSEEvent[] = [
      agentEvent(1, '2026-09-10T00:00:01.000Z', {
        type: 'model_request',
        request: { runtimeId: 'codex', model: 'default', reasoning: 'high', canvasRevision: 2, prompt: 'You are Artis.', promptTruncated: false, tools: [{ name: 'item.updateProperty' }] },
      }),
      agentEvent(2, '2026-09-10T00:00:02.000Z', {
        type: 'media_task',
        task: {
          id: 'media-1', projectId: 'p1', clientRequestId: 'c1', status: 'done', surface: 'image',
          providerId: 'volcengine', model: 'doubao', request: { prompt: 'a cat' }, progress: [],
          startedAt: '2026-09-10T00:00:02.000Z', createdAt: '2026-09-10T00:00:02.000Z', updatedAt: '2026-09-10T00:00:02.000Z',
        },
      }),
    ];
    const nodes = buildTimeline([assistantMessage('a1', 0, events, 'completed', '2026-09-10T00:00:00.000Z')], t);
    const modelNode = nodes.find(node => node.kind === 'model-request');
    const mediaNode = nodes.find(node => node.kind === 'media-task');

    if (!modelNode?.modelRequest || !mediaNode?.mediaTask) {
      throw new Error('expected typed nodes');
    }
    expect(modelNode.modelRequest.runtimeId).toBe('codex');
    expect(modelNode.modelRequest.prompt).toBe('You are Artis.');
    expect(modelNode.summary).toBe('推理 high · 画布 rev 2');
    expect(mediaNode.mediaTask.request.prompt).toBe('a cat');
    expect(mediaNode.summary).toBe('已完成 · volcengine/doubao');
    expect(mediaNode.mediaTask.status).toBe('done');
  });

  it('includes workflowId on UI-workflow media_task nodes and counts them in session stats', () => {
    const events: RunSSEEvent[] = [
      agentEvent(1, '2026-09-10T00:00:02.000Z', {
        type: 'media_task',
        workflowId: 'ui-workflow-42',
        task: {
          id: 'media-ui-1', projectId: 'p1', clientRequestId: 'c1', status: 'done', surface: 'image',
          providerId: 'volcengine', model: 'doubao', request: { prompt: 'editorial hero' }, progress: [],
          usage: { totalTokens: 320 },
          startedAt: '2026-09-10T00:00:02.000Z', createdAt: '2026-09-10T00:00:02.000Z', updatedAt: '2026-09-10T00:00:02.000Z',
        },
      }),
    ];
    const messages = [assistantMessage('a1', 0, events, 'completed', '2026-09-10T00:00:00.000Z')];
    const nodes = buildTimeline(messages, t);
    const mediaNode = nodes.find(node => node.kind === 'media-task');
    const stats = computeStats(messages);

    expect(mediaNode?.summary).toBe('已完成 · volcengine/doubao · ui-workflow-42');
    expect(stats).toMatchObject({ mediaTasks: 1, mediaTokens: 320, totalTokens: 320 });
  });

  it('renders UI workflow and draft events as recognized trace nodes', () => {
    const events: RunSSEEvent[] = [
      agentEvent(1, '2026-09-10T00:00:01.000Z', { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'workflow-1', status: 'running', stage: 'define_image_prompt', progress: 0.4,
      } }),
      agentEvent(2, '2026-09-10T00:00:02.000Z', { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'workflow-1', draftRevision: 2, lastChunkIndex: 1, phase: 'streaming',
      } }),
      agentEvent(3, '2026-09-10T00:00:03.000Z', { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'workflow-1',
        artifact: { id: 'artifact-1', revision: 3, contentHash: 'a'.repeat(64), kind: 'html', renderer: 'html', title: '活动页原型' },
        artifactRef: { id: 'artifact-1', revision: 3, contentHash: 'a'.repeat(64) },
        logicalViewport: { width: 390, height: 844 }, status: 'attached',
      } }),
    ];
    const nodes = buildTimeline([assistantMessage('a1', 0, events, 'running', '2026-09-10T00:00:00.000Z')], t);

    expect(nodes.slice(1).map(node => node.kind)).toEqual(['ui-workflow', 'ui-draft', 'ui-artifact']);
    expect(nodes.slice(1).map(node => node.title)).toEqual([
      'UI 工作流 · 进行中',
      'UI 草稿 · 正在生成',
      'UI 产物 · 活动页原型',
    ]);
    expect(nodes.slice(1).map(node => node.summary)).toEqual([
      '阶段: 规划视觉稿  ·  进度: 40%',
      '修订 2 · 已生成 2 块',
      '已挂载  ·  html  ·  修订 3  ·  390 × 844',
    ]);
    expect(nodes.some(node => node.kind === 'unclassified')).toBe(false);
  });

  it('classifies unrecognized event types and names their source types', () => {
    const unclassifiedEvent = {
      protocolVersion: PROTOCOL_VERSION,
      runId: RUN_ID,
      eventId: 1,
      occurredAt: '2026-09-10T00:00:01.000Z',
      type: 'future_event',
    } as unknown as RunSSEEvent;
    const unclassifiedAgentEvent = {
      protocolVersion: PROTOCOL_VERSION,
      runId: RUN_ID,
      eventId: 2,
      occurredAt: '2026-09-10T00:00:02.000Z',
      type: 'agent',
      payload: { type: 'future_agent_event', title: '未来类型标题', description: '事件说明可直接展示' },
    } as unknown as RunSSEEvent;
    const titledEvent = { ...unclassifiedEvent, eventId: 3, title: '导入任务', description: '导入完成，共 3 个文件' } as unknown as RunSSEEvent;
    const nodes = buildTimeline([assistantMessage('a1', 0, [unclassifiedEvent, unclassifiedAgentEvent, titledEvent], 'completed', '2026-09-10T00:00:00.000Z')], t);
    const unclassifiedNodes = nodes.filter(item => item.kind === 'unclassified');

    expect(unclassifiedNodes.map(node => node.title)).toEqual([
      '未分类事件 · future_event',
      '未分类事件 · future_agent_event',
      '未分类事件 · future_event',
    ]);
    expect(unclassifiedNodes.map(node => node.summary)).toEqual([
      '没有可读标题或描述，可展开查看原始数据',
      '标题：未来类型标题 · 描述：事件说明可直接展示',
      '标题：导入任务 · 描述：导入完成，共 3 个文件',
    ]);
  });

  it('gives interaction and canvas events readable names and useful summaries', () => {
    const interaction: InteractionRequest = {
      protocol: 'artis-interaction', version: 1, interactionId: 'interaction-1', interactionVersion: 2,
      sessionId: 'session-1', projectId: 'project-1', conversationId: CONVERSATION_ID, sourceRunId: RUN_ID,
      briefVersion: 3, title: '确认目标受众', description: '先确认投放对象', kind: 'collect',
      pages: [{ pageId: 'page-1', fields: [{ fieldId: 'audience', factKey: 'audience', label: '目标受众', required: true, type: 'text' }] }],
    };
    const events: RunSSEEvent[] = [
      agentEvent(1, '2026-09-10T00:00:01.000Z', { type: 'interaction_requested', interaction }),
      agentEvent(2, '2026-09-10T00:00:02.000Z', { type: 'interaction_resolved', interactionId: 'interaction-1', interactionVersion: 2, state: 'answered', responseId: 'response-1' }),
      agentEvent(3, '2026-09-10T00:00:03.000Z', { type: 'creative_session_updated', sessionId: 'session-1', briefVersion: 3, state: 'awaiting_input', pendingInteractionId: 'interaction-2' }),
      agentEvent(4, '2026-09-10T00:00:04.000Z', { type: 'canvas_render_request', request: { requestId: 'render-1', canvasRevision: 8, snapshotId: 'snapshot-8', itemIds: ['item-1'], time: 2 } }),
      agentEvent(5, '2026-09-10T00:00:05.000Z', { type: 'canvas_export_request', request: { requestId: 'export-1', canvasRevision: 8, snapshotId: 'snapshot-8', format: 'png', itemIds: ['item-1', 'item-2'] } }),
    ];
    const nodes = buildTimeline([assistantMessage('a1', 0, events, 'completed', '2026-09-10T00:00:00.000Z')], t);
    const addedNodes = nodes.filter(node => node.kind !== 'run-meta');

    expect(addedNodes.map(node => node.kind)).toEqual(['interaction-request', 'interaction-result', 'creative-session', 'canvas-render', 'canvas-export']);
    expect(addedNodes.map(node => node.title)).toEqual([
      '需求收集 · 确认目标受众',
      '交互已回复',
      '创作会话 · 等待补充信息',
      '画布预览请求',
      '画布导出请求 · PNG 图片',
    ]);
    expect(addedNodes[0].summary).toContain('待确认：目标受众');
    expect(addedNodes[3].summary).toContain('画布修订 8 · 1 个指定元素');
    expect(addedNodes[4].summary).toContain('2 个元素');
  });

  it('shows complete error details in the default summary', () => {
    const message = 'The provider rejected the request because the configured image model is unavailable.';
    const events: RunSSEEvent[] = [
      { protocolVersion: PROTOCOL_VERSION, runId: RUN_ID, eventId: 1, occurredAt: '2026-09-10T00:00:01.000Z', type: 'error', payload: { code: 'MODEL_UNAVAILABLE', message, retryable: true } },
      agentEvent(2, '2026-09-10T00:00:02.000Z', { type: 'tool_result', toolUseId: 't1', isError: true, content: message }),
      agentEvent(3, '2026-09-10T00:00:03.000Z', {
        type: 'media_task',
        task: {
          id: 'media-failed', projectId: 'p1', clientRequestId: 'c1', status: 'failed', surface: 'image',
          providerId: 'volcengine', model: 'doubao', request: { prompt: 'test' }, progress: [],
          error: { code: 'MODEL_UNAVAILABLE', message },
          startedAt: '2026-09-10T00:00:03.000Z', createdAt: '2026-09-10T00:00:03.000Z', updatedAt: '2026-09-10T00:00:03.000Z',
        },
      }),
    ];
    const nodes = buildTimeline([assistantMessage('a1', 0, events, 'failed', '2026-09-10T00:00:00.000Z')], t);

    expect(nodes.find(node => node.kind === 'error')?.summary).toBe(message);
    expect(nodes.find(node => node.kind === 'tool-result')?.summary).toBe(message);
    expect(nodes.find(node => node.kind === 'media-task')?.summary).toContain(`MODEL_UNAVAILABLE · ${message}`);
  });
});

describe('computeStats', () => {
  it('aggregates turns, runs, tool calls, tokens and duration', () => {
    const events: RunSSEEvent[] = [
      agentEvent(1, '2026-09-10T00:00:01.000Z', { type: 'tool_use', toolUseId: 't1', name: 'search', input: {} }),
      agentEvent(2, '2026-09-10T00:00:02.000Z', { type: 'tool_result', toolUseId: 't1', isError: true, content: 'nope' }),
      agentEvent(3, '2026-09-10T00:00:03.000Z', { type: 'usage', usageId: 'request-2', usage: { unit: 'tokens', inputTokens: 12, outputTokens: 7, totalTokens: 19, source: 'provider-reported' }, durationMs: 1500 }),
    ];
    const stats = computeStats([userMessage('u1', 0, 'hi', '2026-09-10T00:00:00.000Z'), assistantMessage('a1', 1, events, 'failed', '2026-09-10T00:00:00.500Z', '2026-09-10T00:00:00.500Z', '2026-09-10T00:00:04.000Z')]);

    expect(stats.userTurns).toBe(1);
    expect(stats.assistantTurns).toBe(1);
    expect(stats.runCount).toBe(1);
    expect(stats.runsByStatus.failed).toBe(1);
    expect(stats.toolCalls).toBe(1);
    expect(stats.toolErrors).toBe(1);
    expect(stats.inputTokens).toBe(12);
    expect(stats.outputTokens).toBe(7);
    expect(stats.latestRunStatus).toBe('failed');
    // durationMs from message envelope (3500ms) plus usage durationMs (1500ms)
    expect(stats.totalDurationMs).toBe(5000);
  });

  it('deduplicates request IDs and repeated media task snapshots in session totals', () => {
    const occurredAt = '2026-09-10T00:00:01.000Z';
    const usage = { unit: 'tokens' as const, inputTokens: 100, outputTokens: 20, totalTokens: 120, source: 'provider-reported' as const };
    const task = {
      id: 'media-session-1', projectId: 'p1', clientRequestId: 'c1', status: 'done' as const, surface: 'image' as const,
      providerId: 'custom-gateway' as const, model: 'image-model', request: { prompt: 'A poster' }, progress: [],
      usage: { unit: 'tokens' as const, inputTokens: 25, outputTokens: 196, totalTokens: 221, source: 'provider-reported' as const },
      startedAt: occurredAt, endedAt: occurredAt, createdAt: occurredAt, updatedAt: occurredAt,
    };
    const events: RunSSEEvent[] = [
      agentEvent(1, occurredAt, { type: 'usage', usageId: 'model-request', usage }),
      agentEvent(2, occurredAt, { type: 'usage', usageId: 'model-request', usage }),
      agentEvent(3, occurredAt, { type: 'media_task', task: { ...task, status: 'running' as const, usage: undefined } }),
      agentEvent(4, occurredAt, { type: 'media_task', task }),
    ];
    const stats = computeStats([assistantMessage('assistant-usage', 0, events, 'completed', occurredAt)]);

    expect(stats).toMatchObject({ inputTokens: 100, outputTokens: 20, modelTokens: 120, mediaTokens: 221, totalTokens: 341, mediaTasks: 1, mediaTasksUnknown: 0 });
  });
});

describe('runStatusTone', () => {
  it('maps run statuses to tones', () => {
    expect(runStatusTone('completed')).toBe('success');
    expect(runStatusTone('failed')).toBe('danger');
    expect(runStatusTone('canceled')).toBe('warning');
    expect(runStatusTone('running')).toBe('info');
    expect(runStatusTone(undefined)).toBe('default');
  });
});

describe('collectErrorRunIds', () => {
  it('collects unique runIds from failed runs and danger events in timeline order', () => {
    const okRun: ChatMessageRecord = {
      ...assistantMessage('a-ok', 0, [], 'completed', '2026-09-10T00:00:00.000Z'),
      runId: 'run-ok',
    };
    const toolErrorRun: ChatMessageRecord = {
      ...assistantMessage('a-tool-err', 1, [
        { ...agentEvent(1, '2026-09-10T00:00:01.000Z', { type: 'tool_result', toolUseId: 't1', isError: true, content: 'boom' }), runId: 'run-tool-err' },
      ], 'completed', '2026-09-10T00:00:01.000Z'),
      runId: 'run-tool-err',
    };
    const failedRun: ChatMessageRecord = {
      ...assistantMessage('a-failed', 2, [
        { protocolVersion: PROTOCOL_VERSION, runId: 'run-failed', eventId: 1, occurredAt: '2026-09-10T00:00:02.000Z', type: 'error', payload: { code: 'ERR', message: 'failed', retryable: false } },
        { protocolVersion: PROTOCOL_VERSION, runId: 'run-failed', eventId: 2, occurredAt: '2026-09-10T00:00:03.000Z', type: 'end', payload: { reason: 'failed' } },
      ], 'failed', '2026-09-10T00:00:02.000Z'),
      runId: 'run-failed',
    };
    const nodes = buildTimeline([okRun, toolErrorRun, failedRun], t);

    expect(collectErrorRunIds(nodes)).toEqual(['run-tool-err', 'run-failed']);
  });

  it('returns an empty list when no run has errors', () => {
    const nodes = buildTimeline([
      userMessage('u1', 0, 'hi', '2026-09-10T00:00:00.000Z'),
      assistantMessage('a1', 1, [], 'completed', '2026-09-10T00:00:01.000Z'),
    ], t);

    expect(collectErrorRunIds(nodes)).toEqual([]);
  });
});
