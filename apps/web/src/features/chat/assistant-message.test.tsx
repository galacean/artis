// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { ChatMessageRecord, RunTask } from '@galacean/artis-app-protocol';
import type { UIArtifactSummary } from '@galacean/artis-plugins/ui-design/protocol';
import { i18n, loadLocale, translate } from '../../shared/i18n';
import { AssistantMessage } from './assistant-message';
import { PluginBlocks } from '../plugins/session';
import { designBlocks } from '../plugins/design-session';

describe('AssistantMessage', () => {
  it('requests a revision of the inspected artifact with only selected suggestions and no source metrics in user copy', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const occurredAt = '2026-10-27T10:00:00.000Z';
    const artifact: UIArtifactSummary = {
      id: 'artifact-quality', revision: 3, contentHash: 'a'.repeat(64), kind: 'html', renderer: 'html', title: '产品页',
      quality: {
        schemaVersion: 1, rulesetVersion: '1', sourceHash: 'c'.repeat(64),
        designSystem: { id: 'builtin:notion', revision: 1, contentHash: 'b'.repeat(64) },
        findings: [
          { ruleId: 'image-alt', severity: 'warning', message: 'internal', suggestion: 'internal', evidence: { file: 'index.html', snippet: '<img src="product.png">' } },
          { ruleId: 'metric-source', severity: 'suggestion', message: 'internal', suggestion: 'internal', evidence: { file: 'index.html', snippet: '3x faster' } },
        ],
      },
    };
    const message: ChatMessageRecord = {
      id: 'assistant-quality', conversationId: 'conversation', role: 'assistant', content: '', runStatus: 'completed',
      events: [{ protocolVersion: 1, eventId: 1, occurredAt, runId: 'run', type: 'agent', payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'workflow-quality', artifact,
        artifactRef: { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash },
        logicalViewport: { width: 390, height: 844 }, status: 'planned',
      } } }],
      position: 1, createdAt: occurredAt, updatedAt: occurredAt,
    };
    const onSendSuggestedAction = vi.fn<(message: string, task?: RunTask) => Promise<void>>(async () => {});

    try {
      act(() => root.render(<PluginBlocks.Provider value={designBlocks({ attachmentVersion: 0 })}>
        <AssistantMessage message={message} onSendSuggestedAction={onSendSuggestedAction} />
      </PluginBlocks.Provider>));
      act(() => host.querySelectorAll<HTMLInputElement>('.ui-quality-finding-checkbox')[1].click());
      await act(async () => host.querySelector<HTMLButtonElement>('.ui-quality-apply')!.click());
      expect(onSendSuggestedAction).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('“产品页”v3'), {
        kind: 'plugin', pluginId: 'ui-design', action: 'create', input: {
          output: 'html', device: 'mobile', viewport: { width: 390, height: 844 },
          targetArtifact: { id: artifact.id, revision: 3 }, sourceWorkflowId: 'workflow-quality', revisionMode: 'replace-selected',
          designSystem: artifact.quality!.designSystem,
          qualityRevision: { sourceHash: artifact.quality!.sourceHash, findingIndexes: [1] },
        },
      });
      const sentMessage = onSendSuggestedAction.mock.calls[0][0];

      expect(sentMessage).toContain('核对指标');
      expect(sentMessage).not.toContain('为信息图片提供替代文本');
      expect(sentMessage).not.toContain('3x faster');
      expect(sentMessage).not.toContain('findingIndex');
    } finally {
      act(() => root.unmount());
    }
  });

  it('retranslates a completed turn with an unmatched tool result', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const occurredAt = '2026-10-27T10:00:00.000Z';
    const message: ChatMessageRecord = {
      id: 'assistant', conversationId: 'conversation', role: 'assistant', content: '', runStatus: 'completed',
      events: [{ protocolVersion: 1, eventId: 1, occurredAt, runId: 'run', type: 'agent', payload: { type: 'tool_result', toolUseId: 'missing', content: '' } }],
      position: 1, createdAt: occurredAt, updatedAt: occurredAt,
    };
    const originalLanguage = i18n.language;

    try {
      act(() => root.render(<AssistantMessage message={message} />));
      const label = host.querySelector('.activity-status-text');

      expect(label?.textContent).toBe(translate('chat:foldAgentEvents.unmatchedToolResultsReceived'));
      await loadLocale('de');
      await act(async () => { await i18n.changeLanguage('de'); });
      expect(label?.textContent).toBe(translate('chat:foldAgentEvents.unmatchedToolResultsReceived'));
    } finally {
      act(() => root.unmount());
      await i18n.changeLanguage(originalLanguage);
    }
  });

  it('shows per-run usage for an empty assistant response and counts each media task once', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const occurredAt = '2026-10-27T10:00:00.000Z';
    const task = {
      id: 'media-1', projectId: 'project-1', clientRequestId: 'request-1', status: 'done' as const, surface: 'image' as const,
      providerId: 'custom-gateway' as const, model: 'image-model', request: { prompt: 'A poster' }, progress: [],
      usage: { unit: 'tokens' as const, inputTokens: 25, outputTokens: 196, totalTokens: 221, source: 'provider-reported' as const },
      startedAt: occurredAt, endedAt: occurredAt, createdAt: occurredAt, updatedAt: occurredAt,
    };
    const message: ChatMessageRecord = {
      id: 'assistant-usage', conversationId: 'conversation-1', role: 'assistant', content: '', runId: 'run-usage', runStatus: 'completed',
      events: [
        { protocolVersion: 1, eventId: 1, occurredAt, runId: 'run-usage', type: 'agent', payload: { type: 'usage', usageId: 'request-1', usage: { unit: 'tokens', inputTokens: 100, outputTokens: 20, totalTokens: 120, source: 'provider-reported' } } },
        { protocolVersion: 1, eventId: 2, occurredAt, runId: 'run-usage', type: 'agent', payload: { type: 'media_task', task: { ...task, status: 'running', usage: undefined } } },
        { protocolVersion: 1, eventId: 3, occurredAt, runId: 'run-usage', type: 'agent', payload: { type: 'media_task', task } },
        { protocolVersion: 1, eventId: 4, occurredAt, runId: 'run-usage', type: 'end', payload: { reason: 'completed' } },
      ],
      endedAt: occurredAt, position: 1, createdAt: occurredAt, updatedAt: occurredAt,
    };

    act(() => root.render(<AssistantMessage message={message} />));
    const footer = host.querySelector('.assistant-footer');

    expect(footer?.textContent).toContain('341 tokens');
    expect(footer?.textContent).not.toContain('media');
    expect(footer?.querySelector('.assistant-footer-usage')?.getAttribute('data-tooltip')).toBe('输入: 100\n输出: 20\n媒体: 221');
    expect(footer?.querySelector('.assistant-footer-usage')?.hasAttribute('title')).toBe(false);
    expect(footer?.textContent).not.toContain('562 tokens');
    expect(footer?.querySelector('time')?.dateTime).toBe(occurredAt);
    act(() => root.unmount());
  });

  it('hides time and usage while a run is active, then shows both when it ends', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const startedAt = '2026-10-27T09:59:00.000Z';
    const endedAt = '2026-10-27T10:00:00.000Z';
    const usageEvent = { protocolVersion: 1 as const, eventId: 2, occurredAt: '2026-10-27T09:59:30.000Z', runId: 'run-active', type: 'agent' as const, payload: { type: 'usage' as const, usageId: 'usage-active', usage: { unit: 'tokens' as const, inputTokens: 10, outputTokens: 5, totalTokens: 15, source: 'provider-reported' as const } } };
    const activeMessage: ChatMessageRecord = {
      id: 'assistant-active-usage', conversationId: 'conversation-1', role: 'assistant', content: 'Partial response', runId: 'run-active', runStatus: 'running',
      events: [
        { protocolVersion: 1, eventId: 1, occurredAt: startedAt, runId: 'run-active', type: 'start', payload: { conversationId: 'conversation-1', runtimeId: 'openai' } },
        usageEvent,
      ],
      position: 1, createdAt: startedAt, updatedAt: usageEvent.occurredAt,
    };

    act(() => root.render(<AssistantMessage message={activeMessage} />));
    expect(host.querySelector('.assistant-footer-usage')).toBeNull();
    expect(host.querySelector('.assistant-footer button[aria-label="复制回复"]')).not.toBeNull();

    const finishedMessage: ChatMessageRecord = {
      ...activeMessage,
      runStatus: 'completed',
      events: [...activeMessage.events, { protocolVersion: 1, eventId: 3, occurredAt: endedAt, runId: 'run-active', type: 'end', payload: { reason: 'completed' } }],
      endedAt,
      updatedAt: endedAt,
    };

    act(() => root.render(<AssistantMessage message={finishedMessage} />));
    expect(host.querySelector('.assistant-footer-usage')?.textContent).toContain('15 tokens');
    expect(host.querySelector<HTMLTimeElement>('.assistant-footer-usage time')?.dateTime).toBe(endedAt);
    act(() => root.unmount());
  });

  it('labels missing media usage as unknown without rendering a false zero', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const occurredAt = '2026-10-27T10:00:00.000Z';
    const message: ChatMessageRecord = {
      id: 'assistant-unknown-usage', conversationId: 'conversation-1', role: 'assistant', content: '', runId: 'run-unknown', runStatus: 'completed',
      events: [{ protocolVersion: 1, eventId: 1, occurredAt, runId: 'run-unknown', type: 'agent', payload: { type: 'media_task', task: {
        id: 'media-unknown', projectId: 'project-1', clientRequestId: 'request-1', status: 'done', surface: 'image', providerId: 'custom-image', model: 'image-model',
        request: { prompt: 'A poster' }, progress: [], startedAt: occurredAt, endedAt: occurredAt, createdAt: occurredAt, updatedAt: occurredAt,
      } } }],
      endedAt: occurredAt, position: 1, createdAt: occurredAt, updatedAt: occurredAt,
    };

    act(() => root.render(<AssistantMessage message={message} />));
    const footer = host.querySelector('.assistant-footer');

    expect(footer?.textContent).not.toContain('0 tokens');
    expect(footer?.querySelector('.assistant-footer-usage')?.getAttribute('data-tooltip')).toBe('媒体: 未知 部分统计');
    expect(footer?.querySelector('.assistant-footer-usage')?.getAttribute('aria-label')).toContain('媒体: 未知 部分统计');
    act(() => root.unmount());
  });

  it('shows the run end time when usage is unavailable without displaying zero tokens', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const endedAt = '2026-10-27T10:00:00.000Z';
    const message: ChatMessageRecord = {
      id: 'assistant-no-usage', conversationId: 'conversation-1', role: 'assistant', content: '', runId: 'run-no-usage', runStatus: 'completed',
      events: [
        { protocolVersion: 1, eventId: 1, occurredAt: '2026-10-27T09:59:00.000Z', runId: 'run-no-usage', type: 'start', payload: { conversationId: 'conversation-1', runtimeId: 'openai' } },
        { protocolVersion: 1, eventId: 2, occurredAt: endedAt, runId: 'run-no-usage', type: 'end', payload: { reason: 'completed' } },
      ],
      endedAt, position: 1, createdAt: endedAt, updatedAt: endedAt,
    };

    act(() => root.render(<AssistantMessage message={message} />));
    expect(host.querySelector('.assistant-footer')).toBeNull();
    act(() => root.unmount());
  });

  it('hides time and usage while a run is queued or suspended', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const occurredAt = '2026-10-27T10:00:00.000Z';
    const usage = { unit: 'tokens' as const, inputTokens: 10, outputTokens: 5, totalTokens: 15, source: 'provider-reported' as const };
    const base: ChatMessageRecord = {
      id: 'assistant-pending-usage', conversationId: 'conversation-1', role: 'assistant', content: 'Working', runId: 'run-pending',
      events: [
        { protocolVersion: 1, eventId: 1, occurredAt, runId: 'run-pending', type: 'start', payload: { conversationId: 'conversation-1', runtimeId: 'openai' } },
        { protocolVersion: 1, eventId: 2, occurredAt, runId: 'run-pending', type: 'agent', payload: { type: 'usage', usageId: 'usage-pending', usage } },
      ],
      position: 1, createdAt: occurredAt, updatedAt: occurredAt,
    };

    for (const runStatus of ['queued', 'suspended'] as const) {
      act(() => root.render(<AssistantMessage message={{ ...base, runStatus }} />));
      expect(host.querySelector('.assistant-footer-usage')).toBeNull();
    }
    act(() => root.unmount());
  });

  it('shows a localized rate-limit message and retries the previous text request', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const message: ChatMessageRecord = {
      id: 'assistant-1', conversationId: 'conversation-1', role: 'assistant', content: '',
      events: [{ protocolVersion: 1, eventId: 1, occurredAt: '2026-10-27T10:00:00.000Z', runId: 'run-1', type: 'error', payload: {
        code: 'OPENAI_RATE_LIMITED', message: 'provider detail', retryable: true,
      } }],
      runStatus: 'failed', position: 1, createdAt: '2026-10-27T10:00:00.000Z', updatedAt: '2026-10-27T10:00:00.000Z',
    };
    const onSendSuggestedAction = vi.fn(async () => {});

    act(() => root.render(<AssistantMessage message={message} retryMessage='继续设计 T 恤图案' onSendSuggestedAction={onSendSuggestedAction} />));

    expect(host.querySelector('.assistant-error')?.textContent).toContain('模型服务当前请求过于频繁，请稍后重试。');
    expect(host.querySelector('.assistant-error')?.textContent).not.toContain('provider detail');
    await act(async () => host.querySelector<HTMLButtonElement>('.assistant-error button')?.click());
    expect(onSendSuggestedAction).toHaveBeenCalledExactlyOnceWith('继续设计 T 恤图案');
    act(() => root.unmount());
  });
});
