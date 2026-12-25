import { safeParseRunSSEEvent } from '@galacean/artis-app-protocol';
import type { RunSSEEvent } from '@galacean/artis-app-protocol';

/** Receive callback notifications for both valid task events and flow parsing diagnostics. */
export type SSEStreamHandlers = {
  onDiagnostic(message: string): void;
  onEvent(event: RunSSEEvent): void;
}

/** Extract the `data` content from a single frame of SSE; return `undefined` when no data is available. */
export function parseSSEDataFrame (frame: string): string | undefined {
  const dataLines = frame
    .split('\n')
    .map(line => line.replace(/\r$/, ''))
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).replace(/^ /, ''));

  return dataLines.length > 0 ? dataLines.join('\n') : undefined;
}

function handleFrame (frame: string, handlers: SSEStreamHandlers): void {
  const data = parseSSEDataFrame(frame);

  if (!data) {
    return;
  }
  try {
    const parsed = safeParseRunSSEEvent(JSON.parse(data) as unknown);

    if (!parsed.success) {
      handlers.onDiagnostic('Received an unsupported service event.');

      return;
    }
    handlers.onEvent(parsed.output);
  } catch {
    handlers.onDiagnostic('Received malformed SSE data from the service.');
  }
}

/** Read and validate the task event stream in order, and stop receiving by aborting the AbortSignal. */
export async function consumeRunEventStream (response: Response, handlers: SSEStreamHandlers, signal?: AbortSignal): Promise<void> {
  if (!response.body) {
    throw new Error('Service SSE response has no readable body.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const abort = (): void => { void reader.cancel().catch(() => undefined); };

  signal?.addEventListener('abort', abort, { once: true });
  try {
    while (!signal?.aborted) {
      const chunk = await reader.read();

      if (chunk.done || signal?.aborted) {
        break;
      }
      buffer += decoder.decode(chunk.value, { stream: true }).replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');

      while (boundary >= 0 && !signal?.aborted) {
        handleFrame(buffer.slice(0, boundary), handlers);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');
      }
    }
    const trailing = `${buffer}${decoder.decode()}`.trim();

    if (trailing && !signal?.aborted) {
      handleFrame(trailing, handlers);
    }
  } finally {
    signal?.removeEventListener('abort', abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
