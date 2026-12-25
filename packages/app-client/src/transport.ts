import { serviceBaseURL, serviceURL } from '@galacean/artis-app-protocol';

/** Specify the service address, the credentials used for each request, the access token, and the network implementation. */
export type AppConnection = {
  /** Service root address, including the path prefix used for deployment. */
  baseURL: string;
  /** A stable identifier to distinguish services, defaulting to `baseURL`. Specify the paired address to avoid changes. */
  namespace?: string;
  /** Request policy by default is include. */
  credentials?: RequestCredentials;
  /** When making each request, the access token is read from the cache, and the returned value is sent as a Bearer credential. */
  getAccessToken?(): string | undefined | Promise<string | undefined>;
  fetch?: typeof globalThis.fetch;
};

/** Use the same connection for JSON requests, file uploads, event subscriptions, and resource access. */
export class AppTransport {
  readonly baseURL: string;
  readonly namespace: string;
  constructor(private readonly connection: AppConnection) {
    this.baseURL = serviceBaseURL(connection.baseURL, globalThis.location?.href);
    this.namespace = connection.namespace ?? this.baseURL;
  }
  /** In the current service root path, resolve addresses that exceed the path range, and reject requests that do not. */
  url(path: string): string {
    return serviceURL(this.baseURL, path);
  }
  /** Use the connected credentials to initiate the request, returning the original response. The caller is responsible for checking the HTTP status. */
  async fetch(path: string, init: RequestInit = {}): Promise<Response> {
    const url = this.url(path);
    const headers = new Headers(init.headers);
    const token = await this.connection.getAccessToken?.();

    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    return (this.connection.fetch ?? globalThis.fetch)(url, {
      ...init,
      credentials: this.connection.credentials ?? 'include',
      headers,
    });
  }
  /** Open the event stream for automatic reconnection. Calling the `close()` method on the returned object will stop receiving and reconnecting. */
  events(path: string, handlers: { onMessage(data: string): void; onError(error: unknown): void }): { close(): void } {
    const controller = new AbortController();
    const run = async (): Promise<void> => {
      while (!controller.signal.aborted) {
        try {
          const response = await this.fetch(path, { headers: { Accept: 'text/event-stream' }, signal: controller.signal });

          if (!response.ok) {
            throw new Error(`Event stream failed: ${response.status}`);
          }
          await readEventStream(response, handlers.onMessage, controller.signal);
          if (!controller.signal.aborted) {
            throw new Error('Event stream disconnected.');
          }
        } catch (error) {
          if (!controller.signal.aborted) {
            handlers.onError(error);
          }
        }
        if (!controller.signal.aborted) {
          await new Promise<void>(resolve => {
            const done = (): void => {
              clearTimeout(timer);
              controller.signal.removeEventListener('abort', done);
              resolve();
            };
            const timer = setTimeout(done, 1500);

            controller.signal.addEventListener('abort', done, { once: true });
          });
        }
      }
    };

    void run();

    return { close: () => controller.abort() };
  }
}

/** Read frames from the SSE response stream and pass them to the callback one by one. */
export async function readEventStream(
  response: Response,
  onMessage: (data: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (!response.body) {
    throw new Error('Event stream has no readable body.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const abort = (): void => {
    void reader.cancel().catch(() => undefined);
  };

  signal?.addEventListener('abort', abort, { once: true });
  try {
    while (!signal?.aborted) {
      const chunk = await reader.read();

      if (chunk.done || signal?.aborted) {
        break;
      }
      buffer += decoder.decode(chunk.value, { stream: true });
      let separator: RegExpExecArray | null;

      while ((separator = /\r?\n\r?\n/.exec(buffer)) && !signal?.aborted) {
        const frame = buffer.slice(0, separator.index);

        buffer = buffer.slice(separator.index + separator[0].length);
        const data = frame
          .split(/\r?\n/)
          .filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).replace(/^ /, ''))
          .join('\n');

        if (data) {
          onMessage(data);
        }
      }
    }
  } finally {
    signal?.removeEventListener('abort', abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
