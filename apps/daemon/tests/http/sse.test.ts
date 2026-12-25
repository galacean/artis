import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { formatSSEEvent, SSEWriter } from '@galacean/artis-app-server/http/sse';

function createResponse () {
  const response = Object.assign(new EventEmitter(), {
    destroyed: false,
    writableEnded: false,
    write: vi.fn((_frame: string) => true),
    end: vi.fn(() => { response.writableEnded = true; }),
    destroy: vi.fn(() => { response.destroyed = true; response.emit('close'); }),
  });

  return response;
}

const event = {
  protocolVersion: PROTOCOL_VERSION, eventId: 1, occurredAt: '2026-10-20T00:00:00.000Z',
  runId: 'run-1', type: 'end' as const, payload: { reason: 'completed' as const },
};

describe('SSE backpressure', () => {
  afterEach(() => vi.useRealTimers());

  it('waits for drain without duplicating the accepted frame and preserves event order', async () => {
    const response = createResponse();

    response.write.mockReturnValueOnce(false);
    const writer = new SSEWriter(response as unknown as Response);
    const first = writer.send(event);
    const second = writer.send({ ...event, eventId: 2 });

    expect(response.write).toHaveBeenCalledTimes(1);
    writer.keepAlive();
    expect(response.write).toHaveBeenCalledTimes(1);
    response.emit('drain');
    await Promise.all([first, second]);
    expect(response.write.mock.calls.map(call => call[0])).toEqual([formatSSEEvent(event), formatSSEEvent({ ...event, eventId: 2 })]);
    writer.end();
    expect(response.end).toHaveBeenCalledOnce();
    expect(response.listenerCount('drain')).toBe(0);
  });

  it('flushes a blocked terminal frame before ending and disposes listeners once', async () => {
    const response = createResponse();
    const onClose = vi.fn();

    response.write.mockReturnValueOnce(false);
    const writer = new SSEWriter(response as unknown as Response, { onClose });
    const sending = writer.send(event);

    writer.end();
    expect(response.end).not.toHaveBeenCalled();
    response.emit('drain');
    await sending;
    expect(response.end).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    writer.abort();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([{ maxQueuedEvents: 1 }, { maxQueuedBytes: Buffer.byteLength(formatSSEEvent(event)) }])('disconnects only this writer when its queue exceeds %j', async limits => {
    const response = createResponse();

    response.write.mockReturnValue(false);
    const writer = new SSEWriter(response as unknown as Response, limits);
    const settled = await Promise.allSettled([writer.send(event), writer.send({ ...event, eventId: 2 })]);

    expect(settled.map(result => result.status)).toEqual(['rejected', 'rejected']);
    expect(response.destroy).toHaveBeenCalledOnce();
    expect(response.listenerCount('drain')).toBe(0);
  });

  it('rejects pending writes when a client disconnects', async () => {
    const response = createResponse();

    response.write.mockReturnValue(false);
    const writer = new SSEWriter(response as unknown as Response);
    const sending = writer.send(event);
    const rejected = expect(sending).rejects.toThrow('closed');

    response.emit('close');
    await rejected;
    expect(response.listenerCount('close')).toBe(0);
  });

  it('disconnects a stalled client after the drain timeout', async () => {
    vi.useFakeTimers();
    const response = createResponse();

    response.write.mockReturnValue(false);
    const writer = new SSEWriter(response as unknown as Response, { stallTimeoutMs: 100 });
    const rejected = expect(writer.send(event)).rejects.toThrow('stalled');

    await vi.advanceTimersByTimeAsync(100);
    await rejected;
    expect(response.destroy).toHaveBeenCalledOnce();
  });
});

describe('SSE formatting', () => {
  it('writes the event ID, type, and JSON payload in SSE format', () => {
    const event = {
      protocolVersion: PROTOCOL_VERSION,
      eventId: 3,
      occurredAt: '2026-08-27T00:00:00.000Z',
      runId: 'run-1',
      type: 'end' as const,
      payload: { reason: 'completed' as const },
    };

    expect(formatSSEEvent(event)).toBe(`id: 3\nevent: end\ndata: ${JSON.stringify(event)}\n\n`);
  });
});
