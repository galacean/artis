import { describe, expect, it, vi } from 'vitest';
import { AppTransport, readEventStream } from '../src/transport.js';

describe('service connection', () => {
  it('uses the same rotating credentials for JSON, uploads and event streams', async () => {
    let token = 'first';
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}'));
    const connection = new AppTransport({ baseURL: 'https://example.test/artis', getAccessToken: async () => token, fetch: request });

    await connection.fetch('/v1/projects');
    token = 'second';
    await connection.fetch('/v1/uploads', { method: 'POST', body: new Blob(['asset']) });
    expect(request.mock.calls.map(([url]) => url)).toEqual(['https://example.test/artis/v1/projects', 'https://example.test/artis/v1/uploads']);
    expect(request.mock.calls.map(([, init]) => new Headers(init?.headers).get('Authorization'))).toEqual(['Bearer first', 'Bearer second']);
    expect(request.mock.calls.every(([, init]) => init?.credentials === 'include')).toBe(true);
    await expect(connection.fetch('https://other.test/private')).rejects.toThrow('outside');
    expect(request).toHaveBeenCalledTimes(2);
    expect(() => connection.url('/../private')).toThrow('escapes');
  });

  it('reads SSE delimiters and UTF-8 text split across network chunks', async () => {
    const bytes = new TextEncoder().encode('data: {"text":"你好"}\r\n\r\ndata: next\n\n');
    const messages: string[] = [];
    const body = new ReadableStream<Uint8Array>({ start(controller) { for (const byte of bytes) { controller.enqueue(Uint8Array.of(byte)); } controller.close(); } });

    await readEventStream(new Response(body), data => messages.push(data));
    expect(messages).toEqual(['{"text":"你好"}', 'next']);
  });

  it('authenticates collaboration streams and cancels the reader on close', async () => {
    const request = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => new Response(new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode('data: ready\n\n')); init?.signal?.addEventListener('abort', () => controller.close(), { once: true }); },
    })));
    const connection = new AppTransport({ baseURL: 'https://example.test', getAccessToken: () => 'session', fetch: request });
    const received = Promise.withResolvers<string>();
    const events = connection.events('/v1/collaboration/events', { onMessage: received.resolve, onError: received.reject });

    expect(await received.promise).toBe('ready');
    events.close();
    expect(new Headers(request.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer session');
    expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
