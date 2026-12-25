import { createPublicMediaTransport } from '../../providers/openai-compatible-client.js';
import type { OpenAICompatibleTransport } from '../../providers/openai-compatible-client.js';

const MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024;

export function getRecord (value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export async function parseJSONResponse (response: Response, name: string): Promise<Record<string, unknown>> {
  const text = await response.text();

  if (!response.ok) {
    let detail = text;

    try {
      const parsed = getRecord(JSON.parse(text));
      const errorRecord = parsed ? getRecord(parsed.error) : undefined;

      detail = typeof errorRecord?.message === 'string' ? errorRecord.message : text;
    } catch { /* keep raw text */ }
    throw new Error(`${name} returned HTTP ${response.status}: ${detail}`);
  }
  try {
    const value: unknown = JSON.parse(text);
    const record = getRecord(value);

    if (!record) {
      throw new Error();
    }

    return record;
  } catch {
    throw new Error(`${name} returned an invalid JSON response.`);
  }
}

export async function responseBytes (response: Response, name: string): Promise<Buffer> {
  if (!response.ok) {
    throw new Error(`${name} returned HTTP ${response.status}.`);
  }
  const declared = Number(response.headers.get('content-length'));

  if (Number.isFinite(declared) && declared > MAX_DOWNLOAD_BYTES) {
    throw new Error(`${name} response is too large.`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());

  if (bytes.length === 0 || bytes.length > MAX_DOWNLOAD_BYTES) {
    throw new Error(`${name} response has an invalid size.`);
  }

  return bytes;
}

export async function openAIMediaBytes (data: Record<string, unknown>, signal: AbortSignal, downloader: OpenAICompatibleTransport = createPublicMediaTransport()): Promise<Buffer> {
  const upstreamError = getRecord(data.error);

  if (upstreamError && typeof upstreamError.message === 'string' && upstreamError.message) {
    throw new Error(`Media API error: ${upstreamError.message}`);
  }
  const first = Array.isArray(data.data) ? getRecord(data.data[0]) : undefined;
  const encoded = typeof first?.b64_json === 'string' ? first.b64_json : undefined;

  if (encoded) {
    return Buffer.from(encoded.includes(',') ? encoded.slice(encoded.indexOf(',') + 1) : encoded, 'base64');
  }
  const remoteURL = typeof first?.url === 'string' ? first.url : undefined;

  if (!remoteURL) {
    throw new Error('Media response contains neither b64_json nor a URL.');
  }
  const upstream = await downloader.fetch(new URL(remoteURL), { method: 'GET', signal });

  try {
    return await responseBytes(upstream.response, 'Media download');
  } finally {
    await upstream.close();
  }
}

export function optionString (options: Record<string, unknown> | undefined, key: string, fallback: string): string {
  return typeof options?.[key] === 'string' && options[key] ? options[key] : fallback;
}

export function optionNumber (options: Record<string, unknown> | undefined, key: string, fallback: number, min: number, max: number): number {
  const value = options?.[key];

  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}
