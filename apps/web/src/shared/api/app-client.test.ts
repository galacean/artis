import { UIDesignClient } from '@galacean/artis-plugins/web';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessageRecord, RunSSEEvent } from '@galacean/artis-app-protocol';
import { AppClient, clientOptions } from './app-client';
import { ProjectGoneError, subscribeProjectGone } from '../project-gone';
import { i18n } from '../i18n';

const message: ChatMessageRecord = {
  id: 'assistant-1', conversationId: 'conversation-1', role: 'assistant', content: 'Saved answer', events: [],
  runId: 'run-1', runStatus: 'completed', position: 9, createdAt: '2026-10-20T00:00:00.000Z', updatedAt: '2026-10-20T00:00:00.000Z',
};

function textEvent (eventId: number, delta: string): RunSSEEvent {
  return { protocolVersion: 1, eventId, occurredAt: message.createdAt, runId: 'run-1', type: 'agent', payload: { type: 'text_delta', delta } };
}

describe('AppClient message pages', () => {
  afterEach(async () => { vi.unstubAllGlobals(); await i18n.changeLanguage('zh-CN'); });

  it('sends the current locale when a structured interaction resumes a run', async () => {
    const fetchImplementation = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ protocolVersion: 1 }));

    vi.stubGlobal('fetch', fetchImplementation);
    const client = new AppClient('http://localhost:4000');
    const response = {
      protocol: 'artis-interaction' as const, version: 1 as const, interactionId: 'interaction-1',
      expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'answer-1', action: 'submit' as const, answers: [],
    };

    for (const locale of ['en', 'ar']) {
      await i18n.changeLanguage(locale);
      await client.submitInteractionResponse('project-1', 'conversation-1', 'interaction-1', response);
      const body = JSON.parse(fetchImplementation.mock.calls.at(-1)![1]!.body as string) as unknown;

      expect(body).toMatchObject({ locale, response });
    }
  });

  it('reads a published PNG using its exact revision and content hash', async () => {
    const controller = new AbortController();
    const reference = { id: 'artifact-1', revision: 2, contentHash: 'a'.repeat(64) };
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ...reference, mediaType: 'image/png', entry: 'cover.png' }))
      .mockResolvedValueOnce(new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])));

    vi.stubGlobal('fetch', fetchImplementation);
    const image = await new UIDesignClient('http://localhost:4000', undefined, clientOptions).getUIArtifactImage('project-1', reference, controller.signal);

    expect(image.type).toBe('image/png');
    expect(fetchImplementation).toHaveBeenNthCalledWith(2,
      `http://localhost:4000/v1/projects/project-1/views/artifact-1/revisions/2?contentHash=${reference.contentHash}&file=cover.png`,
      { signal: controller.signal, credentials: 'include', headers: new Headers() },
    );
  });

  it('maps PROJECT_NOT_FOUND to ProjectGoneError and reports the scoped project', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: 'PROJECT_NOT_FOUND', message: 'Project not found.' }, { status: 404 })));
    const listener = vi.fn();
    const unsubscribe = subscribeProjectGone(listener);

    await expect(new AppClient('http://localhost:4000').getCanvas('project-1')).rejects.toBeInstanceOf(ProjectGoneError);
    expect(listener).toHaveBeenCalledWith('project-1');
    unsubscribe();
  });

  it('uses the client project context for run endpoints without project ids in their path', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: 'PROJECT_NOT_FOUND', message: 'Project not found.' }, { status: 404 })));
    const listener = vi.fn();
    const unsubscribe = subscribeProjectGone(listener);

    await expect(new AppClient('http://localhost:4000', 'project-2').getRun('run-1', 'conversation-1')).rejects.toBeInstanceOf(ProjectGoneError);
    expect(listener).toHaveBeenCalledWith('project-2');
    unsubscribe();
  });

  it('sends project context on run SSE requests', async () => {
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: 'PROJECT_NOT_FOUND', message: 'Project not found.' }, { status: 404 }));

    vi.stubGlobal('fetch', fetchImplementation);
    const controller = new AbortController();
    const client = new AppClient('http://localhost:4000', 'project-3');

    await expect(client.streamRunEvents('run-1', 'conversation-1', 0, { onDiagnostic: () => undefined, onEvent: () => undefined }, controller.signal, 'project-3'))
      .rejects.toBeInstanceOf(ProjectGoneError);
    expect({ ...fetchImplementation.mock.calls[0]?.[1], headers: Object.fromEntries(new Headers(fetchImplementation.mock.calls[0]?.[1]?.headers)) }).toMatchObject({ headers: { 'x-artis-project-id': 'project-3', 'x-artis-conversation-id': 'conversation-1' } });
  });

  it('rejects non-image content and reports failed image reads', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64), mediaType: 'image/png', entry: 'cover.png' }))
      .mockResolvedValueOnce(new Response('<html>Error</html>', { headers: { 'content-type': 'text/html' } }))
      .mockResolvedValueOnce(Response.json({ code: 'INVALID_UI_ARTIFACT', message: 'Hash mismatch' }, { status: 422 })));
    const client = new UIDesignClient('http://localhost:4000', undefined, clientOptions);
    const reference = { id: 'artifact-1', revision: 1, contentHash: 'a'.repeat(64) };

    await expect(client.getUIArtifactImage('project-1', reference)).rejects.toThrow('not a PNG');
    await expect(client.getUIArtifactImage('project-1', reference)).rejects.toMatchObject({ code: 'INVALID_UI_ARTIFACT', originalMessage: 'Hash mismatch' });
  });

  it('hydrates only the requested message page and fetches run history in one request', async () => {
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, messages: [message], nextBeforePosition: 9 }))
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, events: [textEvent(1, 'Part '), textEvent(2, 'answer')] }));

    vi.stubGlobal('fetch', fetchImplementation);
    const controller = new AbortController();
    const result = await new AppClient('http://localhost:4000').getMessages('project-1', 'conversation-1', 20, controller.signal);

    expect(result).toMatchObject({ nextBeforePosition: 9, messages: [{ content: 'Part answer', lastRunEventId: 2, events: [{ eventId: 1 }, { eventId: 2 }] }] });
    expect(fetchImplementation).toHaveBeenCalledTimes(2);
    expect(fetchImplementation.mock.calls[0][0]).toContain('/messages?before=20');
    expect(fetchImplementation.mock.calls[1][0]).toContain('/history?after=0&all=true');
    expect({ ...fetchImplementation.mock.calls[1][1], headers: Object.fromEntries(new Headers(fetchImplementation.mock.calls[1][1]?.headers)) }).toMatchObject({ headers: { 'x-artis-conversation-id': 'conversation-1' }, signal: controller.signal });
  });

  it('fetches only new events on refresh and reuses a completed run history', async () => {
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, messages: [{ ...message, runStatus: 'running' }] }))
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, events: [textEvent(1, 'Part ')] }))
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, messages: [message] }))
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, events: [textEvent(2, 'answer')] }))
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, messages: [message] }));

    vi.stubGlobal('fetch', fetchImplementation);
    const client = new AppClient('http://localhost:4000');

    await client.getMessages('project-1', 'conversation-1');
    const completed = await client.getMessages('project-1', 'conversation-1');
    const refreshed = await client.getMessages('project-1', 'conversation-1');

    expect(completed.messages[0]).toMatchObject({ content: 'Part answer', lastRunEventId: 2, events: [{ eventId: 1 }, { eventId: 2 }] });
    expect(refreshed.messages[0]?.events).toEqual(completed.messages[0]?.events);
    expect(fetchImplementation).toHaveBeenCalledTimes(5);
    expect(fetchImplementation.mock.calls[1][0]).toContain('/history?after=0&all=true');
    expect(fetchImplementation.mock.calls[3][0]).toContain('/history?after=1&all=true');
  });

  it('fetches the answer appended after suspension, then reuses the resolved history', async () => {
    const page = (lastRunEventId: number) => ({ protocolVersion: 1, messages: [{ ...message, runStatus: 'suspended', lastRunEventId }] });
    const end = { ...textEvent(1, ''), type: 'end', payload: { reason: 'suspended' } };
    const answer = { ...textEvent(2, ''), payload: { type: 'interaction_resolved', interactionId: 'i', interactionVersion: 1, state: 'answered' } };
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(page(1)))
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, events: [end] }))
      .mockResolvedValueOnce(Response.json(page(2)))
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, events: [answer] }))
      .mockResolvedValueOnce(Response.json(page(2)));

    vi.stubGlobal('fetch', fetchImplementation);
    const client = new AppClient('http://localhost:4000');

    await client.getMessages('project-1', 'conversation-1');
    const resolved = await client.getMessages('project-1', 'conversation-1');
    const cached = await client.getMessages('project-1', 'conversation-1');

    expect(fetchImplementation.mock.calls[3][0]).toContain('/history?after=1&all=true');
    expect(resolved.messages[0].events).toEqual([end, answer]);
    expect(cached.messages[0].events).toEqual([end, answer]);
    expect(fetchImplementation).toHaveBeenCalledTimes(5);
  });

  it('can refresh message metadata without requesting run history', async () => {
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ protocolVersion: 1, messages: [message] }));

    vi.stubGlobal('fetch', fetchImplementation);
    const result = await new AppClient('http://localhost:4000').getMessages('project-1', 'conversation-1', undefined, undefined, { includeRunHistory: false });

    expect(result.messages).toEqual([message]);
    expect(fetchImplementation).toHaveBeenCalledTimes(1);
    expect(fetchImplementation.mock.calls[0][0]).toBe('http://localhost:4000/v1/projects/project-1/conversations/conversation-1/messages');
    expect({ ...fetchImplementation.mock.calls[0][1], headers: Object.fromEntries(new Headers(fetchImplementation.mock.calls[0][1]?.headers)) }).toMatchObject({ method: 'GET', headers: { accept: 'application/json' }, signal: undefined });
  });

  it('stops before reading another event page when the conversation request is aborted', async () => {
    const controller = new AbortController();
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, messages: [message] }))
      .mockImplementationOnce(async () => {
        controller.abort();

        return Response.json({ protocolVersion: 1, events: [textEvent(1, 'Partial')], nextAfterEventId: 1 });
      });

    vi.stubGlobal('fetch', fetchImplementation);
    await expect(new AppClient('http://localhost:4000').getMessages('project-1', 'conversation-1', undefined, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImplementation).toHaveBeenCalledTimes(2);
  });

  it('rejects a stalled history cursor instead of looping forever', async () => {
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, messages: [message] }))
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, events: [], nextAfterEventId: 0 }));

    vi.stubGlobal('fetch', fetchImplementation);
    await expect(new AppClient('http://localhost:4000').getMessages('project-1', 'conversation-1')).rejects.toThrow('cursor did not advance');
  });

  it('retains the persisted summary when its run log has been cleared', async () => {
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ protocolVersion: 1, messages: [message] }))
      .mockResolvedValueOnce(Response.json({ code: 'RUN_NOT_FOUND', message: 'Run not found.' }, { status: 404 }));

    vi.stubGlobal('fetch', fetchImplementation);
    await expect(new AppClient('http://localhost:4000').getMessages('project-1', 'conversation-1')).resolves.toMatchObject({ messages: [message] });
  });
});
