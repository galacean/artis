// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessageRecord, ConversationSummary, ProjectRecord } from '@galacean/artis-app-protocol';
import { AppClient } from '../../shared/api/app-client';
import { useSessionTrace } from './use-session-trace';
import type { SessionTraceState } from './use-session-trace';

const timestamp = '2026-10-20T00:00:00.000Z';
const project: ProjectRecord = { titleSource: 'user' as const, id: 'project-1', title: 'Project', canvasVersion: 0, createdAt: timestamp, updatedAt: timestamp };
const conversations: ConversationSummary[] = ['old', 'new'].map(id => ({ titleSource: 'user' as const, id, projectId: project.id, title: id, messageCount: 1, createdAt: timestamp, updatedAt: timestamp }));
const message = (conversationId: string): ChatMessageRecord => ({ id: `message-${conversationId}`, conversationId, role: 'user', content: conversationId, events: [], position: 0, createdAt: timestamp, updatedAt: timestamp });

describe('session trace request generations', () => {
  let root: Root;
  let container: HTMLDivElement;
  let state: SessionTraceState;

  function Harness () {
    state = useSessionTrace();

    return null;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    localStorage.clear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    vi.spyOn(AppClient.prototype, 'getProjects').mockResolvedValue({ protocolVersion: 1, projects: [project] });
    vi.spyOn(AppClient.prototype, 'getConversations').mockResolvedValue({ protocolVersion: 1, conversations });
    vi.spyOn(AppClient.prototype, 'getMessages').mockImplementation(async (_projectId, conversationId) => ({ protocolVersion: 1, messages: [message(conversationId)] }));
    vi.spyOn(AppClient.prototype, 'streamRunEvents').mockImplementation(async () => new Promise<void>(() => {}));
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const render = async (): Promise<void> => {
    await act(async () => { root.render(<Harness />); });
  };

  it('discards an old historical page after switching conversations', async () => {
    const older = Promise.withResolvers<Awaited<ReturnType<AppClient['getMessages']>>>();

    vi.mocked(AppClient.prototype.getMessages).mockImplementation(async (_projectId, conversationId, before) => {
      if (conversationId === 'old') {
        return before === undefined ? { protocolVersion: 1, messages: [message('old')], nextBeforePosition: 10 } : older.promise;
      }

      return { protocolVersion: 1, messages: [message('new')] };
    });
    await render();
    await act(async () => { state.setSelectedConversationId('new'); });
    await act(async () => { older.resolve({ protocolVersion: 1, messages: [message('old')] }); });
    expect(state.messages[0]?.content).toBe('new');
    expect(state.status).toBe('ready');
    const oldPage = vi.mocked(AppClient.prototype.getMessages).mock.calls.find(call => call[1] === 'old' && call[2] === 10);

    expect(oldPage?.[3]?.aborted).toBe(true);
  });

  it('does not let an old SSE finally stop the new conversation stream', async () => {
    const oldStream = Promise.withResolvers<void>();

    vi.mocked(AppClient.prototype.getMessages).mockImplementation(async (_projectId, conversationId) => ({
      protocolVersion: 1, messages: [{ ...message(conversationId), role: 'assistant', runId: `run-${conversationId}`, runStatus: 'running' }],
    }));
    vi.mocked(AppClient.prototype.streamRunEvents).mockImplementation(async runId => runId === 'run-old' ? oldStream.promise : new Promise<void>(() => {}));
    await render();
    await act(async () => { state.setSelectedConversationId('new'); });
    expect(state.streaming).toBe(true);
    expect(vi.mocked(AppClient.prototype.streamRunEvents).mock.calls.at(-1)?.[5]).toBe(project.id);
    await act(async () => { oldStream.resolve(); });
    expect(state.streaming).toBe(true);
    const oldCallbacks = vi.mocked(AppClient.prototype.streamRunEvents).mock.calls.find(call => call[0] === 'run-old')?.[3];

    await act(async () => { oldCallbacks?.onEvent({ protocolVersion: 1, eventId: 1, occurredAt: timestamp, runId: 'run-old', type: 'agent', payload: { type: 'text_delta', delta: 'Outdated' } }); });
    expect(state.messages[0]?.conversationId).toBe('new');
    expect(state.messages[0]?.content).toBe('new');
  });

  it('ignores an old refresh failure after switching conversations', async () => {
    await render();
    const oldRefresh = Promise.withResolvers<Awaited<ReturnType<AppClient['getMessages']>>>();

    vi.mocked(AppClient.prototype.getMessages).mockReturnValueOnce(oldRefresh.promise);
    let refreshing!: Promise<void>;

    await act(async () => { refreshing = state.refresh(); });
    await act(async () => { state.setSelectedConversationId('new'); });
    await act(async () => {
      oldRefresh.reject(new Error('Old request failed'));
      await refreshing;
    });
    expect(state.error).toBeUndefined();
    expect(state.status).toBe('ready');
    expect(state.messages[0]?.content).toBe('new');
  });

  it('does not reopen an SSE stream after live monitoring is disabled', async () => {
    vi.mocked(AppClient.prototype.getMessages).mockImplementation(async (_projectId, conversationId) => ({
      protocolVersion: 1, messages: [{ ...message(conversationId), role: 'assistant', runId: 'run-live', runStatus: 'running' }],
    }));
    await render();
    vi.mocked(AppClient.prototype.streamRunEvents).mockClear();
    await act(async () => { state.setLive(false); });
    expect(state.streaming).toBe(false);
    expect(AppClient.prototype.streamRunEvents).not.toHaveBeenCalled();
  });

  it('stops live polling when the conversation has no active run', async () => {
    vi.useFakeTimers();
    await render();

    expect(AppClient.prototype.getMessages).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(AppClient.prototype.getMessages).toHaveBeenCalledTimes(1);
  });
});
