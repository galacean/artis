import { describe, expect, it, vi } from 'vitest';
import { consumeRunEventStream, parseSSEDataFrame } from './sse-client';

describe('SSE client', () => {
  it('cancels a pending reader and releases its lock when its generation is aborted', async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    const controller = new AbortController();
    const onEvent = vi.fn();
    const reading = consumeRunEventStream(new Response(body), { onEvent, onDiagnostic: vi.fn() }, controller.signal);

    controller.abort();
    await reading;
    expect(cancel).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
    expect(onEvent).not.toHaveBeenCalled();
  });

  it('does not deliver further queued frames after cancellation inside an event handler', async () => {
    const controller = new AbortController();
    const event = { protocolVersion: 1, eventId: 1, occurredAt: '2026-10-20T00:00:00.000Z', runId: 'run-1', type: 'end', payload: { reason: 'completed' } };
    const body = new ReadableStream<Uint8Array>({
      start (stream) {
        stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\ndata: ${JSON.stringify({ ...event, eventId: 2 })}\n\n`));
        stream.close();
      },
    });
    const onEvent = vi.fn(() => controller.abort());

    await consumeRunEventStream(new Response(body), { onEvent, onDiagnostic: vi.fn() }, controller.signal);
    expect(onEvent).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
  });

  it('parses data frames and ignores comments', () => {
    expect(parseSSEDataFrame(': keepalive\n\ndata: {"eventId":1}')).toBe('{"eventId":1}');
  });

  it('delivers valid protocol events and reports malformed frames', async () => {
    const body = new ReadableStream<Uint8Array>({
      start (controller) {
        controller.enqueue(new TextEncoder().encode('id: 1\nevent: end\ndata: {"protocolVersion":1,"eventId":1,"occurredAt":"2026-08-27T00:00:00.000Z","runId":"run-1","type":"end","payload":{"reason":"completed"}}\n\ndata: not-json\n\n'));
        controller.close();
      },
    });
    const onEvent = vi.fn();
    const onDiagnostic = vi.fn();

    await consumeRunEventStream(new Response(body), { onEvent, onDiagnostic });

    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ eventId: 1, type: 'end' }));
    expect(onDiagnostic).toHaveBeenCalledTimes(1);
  });
});
