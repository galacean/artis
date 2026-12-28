// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessageRecord, CreativeSessionSnapshot, InteractionResponse, RunRecord } from '@galacean/artis-app-protocol';
import type { CanvasRunCapture } from '../canvas/canvas-session';
import { AppClient, AppRequestError } from '../../shared/api/app-client';
import { ProjectGoneError } from '../../shared/project-gone';
import { useAgentRun } from './use-agent-run';
import type { AgentRunState } from './use-agent-run';
import { i18n } from '../../shared/i18n';

function message (conversationId: string): ChatMessageRecord {
  return {
    id: `message-${conversationId}`, conversationId, role: 'user', content: conversationId, events: [], position: 0,
    createdAt: '2026-10-20T00:00:00.000Z', updatedAt: '2026-10-20T00:00:00.000Z',
  };
}

function run (conversationId: string): RunRecord {
  return {
    runId: `run-${conversationId}`, projectId: 'project-1', conversationId, runtimeId: 'test',
    agentId: 'agent', task: { kind: 'agent' }, status: 'running', latestEventId: 0,
  };
}

const capture: CanvasRunCapture = {
  canvasRevision: 0, canvasVersion: 0, contentHash: 'a'.repeat(64),
  snapshot: {
    protocolVersion: 1, canvasRevision: 0, snapshotId: 'snapshot-1', capturedAt: '2026-10-20T00:00:00.000Z',
    document: { elements: [] }, selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
    capabilities: { commands: [], readOnly: false, maxCommands: 0 },
  },
};

describe('useAgentRun request generations', () => {
  it('refreshes authoritative workflow events after stopping the stream', async () => {
    const activeMessage: ChatMessageRecord = {
      ...message('current'), role: 'assistant', runId: 'run-current', runStatus: 'running', lastRunEventId: 1,
      events: [{ protocolVersion: 1, eventId: 1, runId: 'run-current', occurredAt: message('current').createdAt,
        type: 'agent', payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'ui-current', status: 'running', stage: 'write_html_chunk', progress: .4 } } }],
    };

    vi.mocked(AppClient.prototype.getMessages).mockResolvedValue({ protocolVersion: 1, messages: [activeMessage] });
    vi.spyOn(AppClient.prototype, 'cancelRun').mockResolvedValue({ protocolVersion: 1, run: { ...run('current'), status: 'canceled' } });
    await render('current');
    const canceledMessage = { ...activeMessage, runStatus: 'canceled' as const, lastRunEventId: 2, events: [
      ...activeMessage.events,
      { ...activeMessage.events[0], eventId: 2, type: 'agent' as const,
        payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: 'Design', data: { workflowId: 'ui-current', status: 'canceled' as const, stage: 'canceled', progress: 0 } } },
    ] };

    vi.mocked(AppClient.prototype.getMessages).mockResolvedValue({ protocolVersion: 1, messages: [canceledMessage] });
    await act(async () => { await state.cancel(); });
    expect(vi.mocked(AppClient.prototype.getMessages).mock.calls.at(-1)?.[4]).toEqual({ includeRunHistory: true });
    expect(state.messages[0].events.at(-1)).toMatchObject({ payload: { data: { status: 'canceled' } } });
  });
  it('stops during startup and cancels the Run when its delayed ID arrives', async () => {
    const creating = Promise.withResolvers<Awaited<ReturnType<AppClient['createRun']>>>();

    vi.spyOn(AppClient.prototype, 'createRun').mockReturnValue(creating.promise);
    vi.spyOn(AppClient.prototype, 'cancelRun').mockResolvedValue({ protocolVersion: 1, run: { ...run('current'), status: 'canceled' } });
    await render('current');
    let pending!: Promise<boolean>;

    await act(async () => { pending = state.send('你好', 'test', capture); });
    await act(async () => { await state.cancel(); });
    expect(state.connectionState).toBe('canceled');
    await act(async () => { creating.resolve({ protocolVersion: 1, created: true, run: run('current') }); await pending; });
    expect(AppClient.prototype.cancelRun).toHaveBeenCalledWith('run-current', 'current', 'project-1');
    expect(AppClient.prototype.streamRunEvents).not.toHaveBeenCalled();
    expect(state.connectionState).toBe('canceled');
  });
  let root: Root;
  let container: HTMLDivElement;
  let state: AgentRunState;

  function Harness ({ conversationId, enabled = true }: { conversationId: string; enabled?: boolean }) {
    state = useAgentRun('project-1', conversationId, enabled);

    return null;
  }

  const render = async (conversationId: string): Promise<void> => {
    await act(async () => { root.render(<Harness conversationId={conversationId} />); });
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    vi.spyOn(AppClient.prototype, 'getCreativeSessions').mockResolvedValue({ protocolVersion: 1, sessions: [] });
    vi.spyOn(AppClient.prototype, 'getMessages').mockImplementation(async (_projectId, conversationId) => ({ protocolVersion: 1, messages: [message(conversationId)] }));
    vi.spyOn(AppClient.prototype, 'getRun').mockImplementation(async (_runId, conversationId) => ({ protocolVersion: 1, run: run(conversationId) }));
    vi.spyOn(AppClient.prototype, 'streamRunEvents').mockImplementation(async () => new Promise<void>(() => {}));
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    await i18n.changeLanguage('zh-CN');
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('resumes an accepted annotation request without creating or restarting it', async () => {
    const create = vi.spyOn(AppClient.prototype, 'createRun');
    const receipt = vi.spyOn(AppClient.prototype, 'getRunReceipt')
      .mockResolvedValueOnce({ protocolVersion: 1, run: null })
      .mockResolvedValueOnce({ protocolVersion: 1, run: run('current') });

    await render('current');
    await act(async () => { expect(await state.recoverRequest('pending')).toBe(false); });
    await act(async () => { expect(await state.recoverRequest('accepted')).toBe(true); });
    expect(receipt).toHaveBeenLastCalledWith('project-1', 'current', 'accepted', expect.any(AbortSignal));
    expect(state.activeRun?.runId).toBe('run-current');
    expect(create).not.toHaveBeenCalled();
  });

  it('uses the current resolved locale for each send without resetting the conversation', async () => {
    vi.spyOn(AppClient.prototype, 'createRun').mockResolvedValue({ protocolVersion: 1, created: true, run: run('current') });
    vi.mocked(AppClient.prototype.streamRunEvents).mockResolvedValue();
    await render('current');

    for (const locale of ['en', 'zh-TW', 'ja']) {
      await act(async () => { await i18n.changeLanguage(locale); });
      await act(async () => { await state.send('你好', 'test', capture); });
      expect(AppClient.prototype.createRun).toHaveBeenLastCalledWith(expect.objectContaining({ locale, message: '你好' }));
    }
  });

  it.each(['success', 'failure'] as const)('ignores a stale send %s after switching conversations', async outcome => {
    const creation = Promise.withResolvers<Awaited<ReturnType<AppClient['createRun']>>>();

    vi.spyOn(AppClient.prototype, 'createRun').mockReturnValue(creation.promise);
    await render('old');
    let sending!: Promise<boolean>;

    await act(async () => { sending = state.send('Hello', 'test', capture); });
    await render('new');
    await act(async () => {
      if (outcome === 'success') {
        creation.resolve({ protocolVersion: 1, created: true, run: run('old') });
      } else {
        creation.reject(new Error('Old send failed'));
      }
    });
    await expect(sending).resolves.toBe(false);
    expect(state.messages[0]?.content).toBe('new');
    expect(state.activeRun).toBeUndefined();
    expect(state.daemonError).toBeUndefined();
    expect(AppClient.prototype.streamRunEvents).not.toHaveBeenCalled();
  });

  it('does not present a missing project as a conversation recovery failure', async () => {
    vi.mocked(AppClient.prototype.getMessages).mockRejectedValueOnce(new ProjectGoneError('project-1'));

    await render('gone');

    expect(state.daemonError).toBeUndefined();
    expect(state.connectionState).toBe('idle');
  });

  it('aborts the run session when project presence becomes gone', async () => {
    await render('current');
    const historySignal = vi.mocked(AppClient.prototype.getMessages).mock.calls[0]?.[3];

    await act(async () => { root.render(<Harness conversationId='current' enabled={false} />); });

    expect(historySignal?.aborted).toBe(true);
    expect(state.connectionState).toBe('idle');
    expect(state.messagesLoading).toBe(false);
  });

  it('does not report an accepted generation as a startup failure when its later work is canceled', async () => {
    const streaming = Promise.withResolvers<void>();

    vi.spyOn(AppClient.prototype, 'createRun').mockResolvedValue({ protocolVersion: 1, created: true, run: run('current') });
    vi.spyOn(AppClient.prototype, 'cancelRun').mockResolvedValue({ protocolVersion: 1, run: { ...run('current'), status: 'canceled' } });
    vi.mocked(AppClient.prototype.streamRunEvents).mockReturnValue(streaming.promise);
    await render('current');
    let sending!: Promise<boolean>;

    await act(async () => { sending = state.send('Regenerate', 'test', capture); });
    await act(async () => { await state.cancel(); });
    await act(async () => { streaming.resolve(); });
    await expect(sending).resolves.toBe(true);
    expect(state.daemonError).toBeUndefined();
  });

  it('ignores a previous cancellation response after switching conversations', async () => {
    const cancellation = Promise.withResolvers<Awaited<ReturnType<AppClient['cancelRun']>>>();

    vi.mocked(AppClient.prototype.getMessages).mockImplementation(async (_projectId, conversationId) => ({
      protocolVersion: 1, messages: [conversationId === 'old'
        ? { ...message(conversationId), role: 'assistant', runId: 'run-old', runStatus: 'running' }
        : message(conversationId)],
    }));
    vi.spyOn(AppClient.prototype, 'cancelRun').mockReturnValue(cancellation.promise);
    await render('old');
    let canceling!: Promise<void>;

    await act(async () => { canceling = state.cancel(); });
    await render('new');
    await act(async () => {
      cancellation.resolve({ protocolVersion: 1, run: { ...run('old'), status: 'canceled' } });
      await canceling;
    });
    expect(state.activeRun).toBeUndefined();
    expect(state.connectionState).toBe('idle');
    expect(state.messages[0]?.content).toBe('new');
  });

  it('keeps the latest message refresh when older requests complete out of order', async () => {
    await render('current');
    const older = Promise.withResolvers<Awaited<ReturnType<AppClient['getMessages']>>>();

    vi.mocked(AppClient.prototype.getMessages)
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce({ protocolVersion: 1, messages: [{ ...message('current'), content: 'Latest' }] });
    let refreshing!: Promise<void>;

    await act(async () => { refreshing = state.refreshMessages(); });
    await act(async () => { await state.refreshMessages(); });
    await act(async () => {
      older.resolve({ protocolVersion: 1, messages: [{ ...message('current'), content: 'Outdated' }] });
      await refreshing;
    });
    expect(state.messages[0]?.content).toBe('Latest');
  });

  it('refreshes the current interaction after a stale-card conflict', async () => {
    const resolvedSession = { sessionId: 'creative-1', interactions: [{ request: { interactionId: 'interaction-1' }, state: 'answered' }] } as unknown as CreativeSessionSnapshot;

    vi.spyOn(AppClient.prototype, 'submitInteractionResponse').mockRejectedValue(new AppRequestError('INTERACTION_STATE_CONFLICT', 'Already answered.', 409));
    vi.mocked(AppClient.prototype.getCreativeSessions).mockResolvedValue({ protocolVersion: 1, sessions: [resolvedSession] });
    await render('current');
    const callsBeforeSubmit = vi.mocked(AppClient.prototype.getCreativeSessions).mock.calls.length;
    const response = {
      protocol: 'artis-interaction', version: 1, interactionId: 'interaction-1', expectedInteractionVersion: 1,
      expectedBriefVersion: 1, clientRequestId: 'response-1', action: 'cancel',
    } satisfies InteractionResponse;

    await act(async () => {
      await expect(state.submitInteractionResponse('interaction-1', response, capture)).rejects.toMatchObject({ status: 409 });
    });

    expect(AppClient.prototype.submitInteractionResponse).toHaveBeenCalledWith('project-1', 'current', 'interaction-1', response, expect.objectContaining({
      canvasRevision: capture.canvasRevision, canvasVersion: capture.canvasVersion, canvasContentHash: capture.contentHash,
    }));
    expect(AppClient.prototype.getCreativeSessions).toHaveBeenCalledTimes(callsBeforeSubmit + 1);
    expect(state.creativeSessions).toEqual([resolvedSession]);
  });

  it('preserves newer SSE events when an older history snapshot returns later', async () => {
    const activeMessage: ChatMessageRecord = { ...message('current'), role: 'assistant', runId: 'run-current', runStatus: 'running', lastRunEventId: 0 };

    vi.mocked(AppClient.prototype.getMessages).mockResolvedValue({ protocolVersion: 1, messages: [activeMessage] });
    await render('current');
    const history = Promise.withResolvers<Awaited<ReturnType<AppClient['getMessages']>>>();

    vi.mocked(AppClient.prototype.getMessages).mockReturnValueOnce(history.promise);
    let refreshing!: Promise<void>;

    await act(async () => { refreshing = state.refreshMessages(); });
    const handlers = vi.mocked(AppClient.prototype.streamRunEvents).mock.calls[0][3];

    await act(async () => {
      handlers.onEvent({ protocolVersion: 1, eventId: 1, occurredAt: activeMessage.createdAt, runId: 'run-current', type: 'agent', payload: { type: 'text_delta', delta: 'New live text' } });
      await new Promise(resolve => setTimeout(resolve, 60));
    });
    await act(async () => {
      history.resolve({ protocolVersion: 1, messages: [activeMessage] });
      await refreshing;
    });
    expect(vi.mocked(AppClient.prototype.getMessages).mock.calls.at(-1)?.[4]).toEqual({ includeRunHistory: false });
    expect(state.messages[0]?.content).toBe('New live text');
    expect(state.messages[0]?.lastRunEventId).toBe(1);
  });

  it('batches rapid text deltas while preserving their event order and content', async () => {
    const activeMessage: ChatMessageRecord = { ...message('current'), role: 'assistant', runId: 'run-current', runStatus: 'running', lastRunEventId: 0 };

    vi.mocked(AppClient.prototype.getMessages).mockResolvedValue({ protocolVersion: 1, messages: [activeMessage] });
    await render('current');
    const handlers = vi.mocked(AppClient.prototype.streamRunEvents).mock.calls[0][3];

    await act(async () => {
      for (const [eventId, delta] of [[1, 'Hello'], [2, ', '], [3, 'world']] as const) {
        handlers.onEvent({
          protocolVersion: 1, eventId, occurredAt: activeMessage.createdAt, runId: 'run-current', type: 'agent',
          payload: { type: 'text_delta', delta },
        });
      }
      expect(state.messages[0]?.events).toHaveLength(0);
      await new Promise(resolve => setTimeout(resolve, 60));
    });

    expect(state.messages[0]?.content).toBe('Hello, world');
    expect(state.messages[0]?.events.map(event => event.eventId)).toEqual([1, 2, 3]);
    expect(state.messages[0]?.lastRunEventId).toBe(3);
  });

  it('rejects an earlier generation even after switching back to the same conversation ID', async () => {
    await render('same');
    const oldGeneration = Promise.withResolvers<Awaited<ReturnType<AppClient['getMessages']>>>();

    vi.mocked(AppClient.prototype.getMessages).mockReturnValueOnce(oldGeneration.promise);
    let refreshing!: Promise<void>;

    await act(async () => { refreshing = state.refreshMessages(); });
    await render('other');
    await render('same');
    await act(async () => {
      oldGeneration.resolve({ protocolVersion: 1, messages: [{ ...message('same'), content: 'Obsolete generation' }] });
      await refreshing;
    });
    expect(state.messages[0]?.content).toBe('same');
  });

  it('resolves send once the run is created without waiting for the event stream to finish', async () => {
    const streaming = Promise.withResolvers<void>();

    vi.spyOn(AppClient.prototype, 'createRun').mockResolvedValue({ protocolVersion: 1, created: true, run: run('current') });
    vi.mocked(AppClient.prototype.streamRunEvents).mockReturnValue(streaming.promise);
    await render('current');

    let result = false;

    await act(async () => {
      result = await state.send('Apply quality fixes', 'test', capture);
    });

    expect(result).toBe(true);
    expect(state.activeRun?.runId).toBe('run-current');
    expect(AppClient.prototype.streamRunEvents).toHaveBeenCalledOnce();
    await act(async () => { streaming.resolve(); });
  });
});
