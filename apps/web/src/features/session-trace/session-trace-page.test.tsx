// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { ChatMessageRecord, ConversationSummary, ProjectRecord } from '@galacean/artis-app-protocol';
import { AppClient } from '../../shared/api/app-client';
import { SessionTracePage } from './session-trace-page';

const timestamp = '2026-10-20T00:00:00.000Z';
const project: ProjectRecord = { titleSource: 'user' as const, id: 'project-1', title: 'Project', canvasVersion: 0, createdAt: timestamp, updatedAt: timestamp };
const conversation: ConversationSummary = { titleSource: 'user' as const, id: 'conv-1', projectId: project.id, title: 'Conv', messageCount: 2, createdAt: timestamp, updatedAt: timestamp };

describe('SessionTracePage error runId quick copy', () => {
  let root: Root;
  let container: HTMLDivElement;
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    localStorage.clear();
    Element.prototype.scrollTo = vi.fn();
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    vi.spyOn(AppClient.prototype, 'getProjects').mockResolvedValue({ protocolVersion: 1, projects: [project] });
    vi.spyOn(AppClient.prototype, 'getConversations').mockResolvedValue({ protocolVersion: 1, conversations: [conversation] });
    vi.spyOn(AppClient.prototype, 'streamRunEvents').mockImplementation(async () => new Promise<void>(() => {}));
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const renderWithMessages = async (messages: ChatMessageRecord[]): Promise<void> => {
    vi.spyOn(AppClient.prototype, 'getMessages').mockResolvedValue({ protocolVersion: 1, messages });
    await act(async () => { root.render(<SessionTracePage />); });
  };

  it('hides the error runId copy controls when no run has errors', async () => {
    await renderWithMessages([
      {
        id: 'm1', conversationId: conversation.id, role: 'assistant', content: 'ok',
        runId: 'run-ok-1', runStatus: 'completed', events: [], position: 0, createdAt: timestamp, updatedAt: timestamp,
      },
    ]);

    expect(container.querySelector('.st-stat-action')).toBeNull();
    expect(container.querySelector('.st-copy-runid')).toBeNull();
  });

  it('copies a single failed runId from the stats strip and from error cards without toggling card details', async () => {
    await renderWithMessages([
      {
        id: 'm-failed', conversationId: conversation.id, role: 'assistant', content: '',
        runId: 'run-err-42', runStatus: 'failed',
        events: [
          {
            protocolVersion: PROTOCOL_VERSION, runId: 'run-err-42', eventId: 1, occurredAt: timestamp,
            type: 'error', payload: { code: 'PROVIDER_ERROR', message: 'timeout', retryable: false },
          },
        ],
        lastRunEventId: 1, position: 0, createdAt: timestamp, updatedAt: timestamp,
      },
    ]);

    const stripBtn = container.querySelector<HTMLButtonElement>('.st-stat-action');

    expect(stripBtn).not.toBeNull();
    await act(async () => { stripBtn?.click(); });
    expect(writeText).toHaveBeenCalledWith('run-err-42');
    expect(stripBtn?.classList.contains('is-success')).toBe(true);

    const errorCard = container.querySelector<HTMLElement>('.st-node.is-kind-error');
    const cardHead = errorCard?.querySelector<HTMLElement>('.st-card-head');
    const cardCopyBtn = errorCard?.querySelector<HTMLButtonElement>('.st-copy-runid');

    expect(cardHead?.getAttribute('aria-expanded')).toBe('false');
    expect(cardCopyBtn).not.toBeNull();
    await act(async () => { cardCopyBtn?.click(); });
    expect(writeText).toHaveBeenLastCalledWith('run-err-42');
    expect(cardCopyBtn?.classList.contains('is-copied')).toBe(true);
    expect(cardHead?.getAttribute('aria-expanded')).toBe('false');
  });

  it('copies all error runIds newline-separated from the stats strip when multiple runs have errors', async () => {
    await renderWithMessages([
      {
        id: 'm-1', conversationId: conversation.id, role: 'assistant', content: '',
        runId: 'run-err-1', runStatus: 'completed',
        events: [
          {
            protocolVersion: PROTOCOL_VERSION, runId: 'run-err-1', eventId: 1, occurredAt: timestamp,
            type: 'agent', payload: { type: 'tool_result', toolUseId: 't1', isError: true, content: 'tool failed' },
          },
        ],
        lastRunEventId: 1, position: 0, createdAt: timestamp, updatedAt: timestamp,
      },
      {
        id: 'm-2', conversationId: conversation.id, role: 'assistant', content: '',
        runId: 'run-err-2', runStatus: 'failed',
        events: [],
        position: 1, createdAt: timestamp, updatedAt: timestamp,
      },
    ]);

    const stripBtn = container.querySelector<HTMLButtonElement>('.st-stat-action');

    expect(stripBtn?.textContent).toContain('2');
    await act(async () => { stripBtn?.click(); });
    expect(writeText).toHaveBeenCalledWith('run-err-1\nrun-err-2');

    // run-meta for run-err-1 (completed status but has tool error) should also expose a copy runId button
    const runMetaCopyButtons = container.querySelectorAll<HTMLButtonElement>('.st-node.is-kind-run-meta .st-copy-runid');

    expect(runMetaCopyButtons).toHaveLength(2);
    await act(async () => { runMetaCopyButtons[0].click(); });
    expect(writeText).toHaveBeenLastCalledWith('run-err-1');
    await act(async () => { runMetaCopyButtons[1].click(); });
    expect(writeText).toHaveBeenLastCalledWith('run-err-2');
  });
});
