import type {
  ProviderConnectionErrorCode,
  ProviderConnectionTestResponse,
  ProviderModelOption,
} from '@galacean/artis-app-protocol';
import type { ProviderProfile, ProviderProfileStore } from './provider-profile-store.js';
import { createOpenAICompatibleTransport, parseOpenAICompatibleBaseURL } from './openai-compatible-client.js';
import type { OpenAICompatibleTransport, ProviderRequest } from './openai-compatible-client.js';

const DEFAULT_CONNECTION_TEST_TIMEOUT_MS = 12_000;

export class ProviderServiceError extends Error {
  constructor (readonly code: 'PROVIDER_PROFILE_NOT_FOUND' | 'PROVIDER_REQUEST_FAILED' | 'PROVIDER_INVALID_RESPONSE', message: string) {
    super(message);
    this.name = 'ProviderServiceError';
  }
}

export type OpenAICompatibleProviderServiceOptions = {
  connectionTestTimeoutMs?: number;
  transport?: OpenAICompatibleTransport;
}

type ProviderConnectionFailure = {
  errorCode: ProviderConnectionErrorCode;
  message: string;
}

function getRecord (value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function getString (value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function toErrorCode (status: number): ProviderConnectionErrorCode {
  if (status === 400) {
    return 'BAD_REQUEST';
  }
  if (status === 401) {
    return 'UNAUTHORIZED';
  }
  if (status === 403) {
    return 'FORBIDDEN';
  }
  if (status === 404) {
    return 'NOT_FOUND';
  }
  if (status === 429) {
    return 'RATE_LIMITED';
  }
  if (status === 408 || status === 504) {
    return 'TIMEOUT';
  }

  return 'UPSTREAM_UNAVAILABLE';
}

function responseFailure (status: number): ProviderConnectionFailure {
  const errorCode = toErrorCode(status);

  switch (errorCode) {
    case 'BAD_REQUEST':
      return { errorCode, message: 'Provider rejected the request. Check the configured model (HTTP 400).' };
    case 'UNAUTHORIZED':
      return { errorCode, message: 'Provider rejected the API key (HTTP 401).' };
    case 'FORBIDDEN':
      return { errorCode, message: 'Provider denied access to this model or account (HTTP 403).' };
    case 'NOT_FOUND':
      return { errorCode, message: 'Provider endpoint or model was not found (HTTP 404).' };
    case 'RATE_LIMITED':
      return { errorCode, message: 'Provider rate-limited the connection test (HTTP 429).' };
    case 'TIMEOUT':
      return { errorCode, message: `Provider gateway timed out (HTTP ${status}).` };
    default:
      return { errorCode, message: `Provider is temporarily unavailable (HTTP ${status}).` };
  }
}

function nestedErrorCode (error: unknown): string | undefined {
  let current = error;

  for (let depth = 0; depth < 4; depth += 1) {
    const record = getRecord(current);
    const code = getString(record?.code);

    if (code && /^[A-Z0-9_]{2,64}$/.test(code)) {
      return code;
    }
    current = record?.cause;
  }

  return undefined;
}

function requestFailure (error: unknown, timedOut: boolean, timeoutMs: number): ProviderConnectionFailure {
  if (timedOut || getString(getRecord(error)?.name) === 'AbortError') {
    return {
      errorCode: 'TIMEOUT',
      message: `Provider connection test timed out after ${timeoutMs} ms.`,
    };
  }

  const message = error instanceof Error ? error.message : '';

  if (message.includes('private or restricted IP address') || message.startsWith('Loopback provider host')) {
    return { errorCode: 'FORBIDDEN', message };
  }
  if (message.startsWith('Provider base URL')) {
    return { errorCode: 'INVALID_BASE_URL', message };
  }
  if (message.startsWith('Provider host DNS resolution')) {
    return { errorCode: 'DNS_ERROR', message };
  }

  const code = nestedErrorCode(error);

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return { errorCode: 'DNS_ERROR', message: `Provider DNS resolution failed (${code}).` };
  }
  if (code === 'ECONNREFUSED') {
    return { errorCode: 'CONNECTION_REFUSED', message: 'Provider refused the network connection (ECONNREFUSED).' };
  }
  if (code === 'ECONNRESET') {
    return { errorCode: 'CONNECTION_RESET', message: 'Provider reset the network connection (ECONNRESET).' };
  }
  if (code === 'ETIMEDOUT') {
    return { errorCode: 'TIMEOUT', message: 'The network connection to the provider timed out (ETIMEDOUT).' };
  }
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') {
    return { errorCode: 'NETWORK_UNREACHABLE', message: `Provider network is unreachable (${code}).` };
  }
  if (code === 'ERR_INVALID_IP_ADDRESS') {
    return { errorCode: 'INVALID_ADDRESS', message: 'Provider DNS returned an invalid IP address (ERR_INVALID_IP_ADDRESS).' };
  }
  if (code === 'CERT_HAS_EXPIRED' || code === 'DEPTH_ZERO_SELF_SIGNED_CERT' || code === 'SELF_SIGNED_CERT_IN_CHAIN' || code === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' || code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' || code === 'ERR_TLS_CERT_ALTNAME_INVALID' || code === 'EPROTO') {
    return { errorCode: 'TLS_ERROR', message: `Provider TLS negotiation or certificate validation failed (${code}).` };
  }

  return {
    errorCode: 'UPSTREAM_UNAVAILABLE',
    message: code
      ? `Provider request failed before receiving a response (${code}).`
      : 'The provider could not be reached with this profile.',
  };
}

function requestFor (profile: ProviderProfile, method: ProviderRequest['method'], body?: string, signal?: AbortSignal): ProviderRequest {
  return {
    method,
    headers: {
      authorization: `Bearer ${profile.apiKey}`,
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body }),
    ...(signal === undefined ? {} : { signal }),
  };
}

export class OpenAICompatibleProviderService {
  private readonly connectionTestTimeoutMs: number;
  private readonly transport: OpenAICompatibleTransport;

  constructor (private readonly profiles: ProviderProfileStore, options: OpenAICompatibleProviderServiceOptions = {}) {
    this.connectionTestTimeoutMs = options.connectionTestTimeoutMs ?? DEFAULT_CONNECTION_TEST_TIMEOUT_MS;
    if (!Number.isSafeInteger(this.connectionTestTimeoutMs) || this.connectionTestTimeoutMs <= 0) {
      throw new RangeError('Provider connection test timeout must be a positive integer.');
    }
    this.transport = options.transport ?? createOpenAICompatibleTransport();
  }

  async listModels (profileId: string): Promise<ProviderModelOption[]> {
    const profile = await this.requireProfile(profileId);
    const upstream = await this.transport.fetch(new URL('models', parseOpenAICompatibleBaseURL(profile.baseUrl)), requestFor(profile, 'GET'));

    try {
      if (!upstream.response.ok) {
        throw new ProviderServiceError('PROVIDER_REQUEST_FAILED', `Provider model discovery failed with HTTP ${upstream.response.status}.`);
      }
      const payload = getRecord(await upstream.response.json());

      if (!payload || !Array.isArray(payload.data)) {
        throw new ProviderServiceError('PROVIDER_INVALID_RESPONSE', 'Provider model discovery returned an invalid response.');
      }
      const models: ProviderModelOption[] = [];

      for (const item of payload.data) {
        const id = getString(getRecord(item)?.id);

        if (id && id.length <= 128 && /^[A-Za-z0-9._:/-]+$/.test(id)) {
          models.push({ id, label: id });
        }
      }

      return models.sort((left, right) => left.label.localeCompare(right.label));
    } finally {
      await upstream.close();
    }
  }

  async testConnection (profileId: string): Promise<Omit<ProviderConnectionTestResponse, 'protocolVersion'>> {
    const startedAt = performance.now();
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.connectionTestTimeoutMs);
    let upstream: Awaited<ReturnType<OpenAICompatibleTransport['fetch']>> | undefined;

    try {
      const profile = await this.requireProfile(profileId);
      const baseURL = parseOpenAICompatibleBaseURL(profile.baseUrl);

      upstream = await this.transport.fetch(new URL('chat/completions', baseURL), requestFor(profile, 'POST', JSON.stringify({
        model: profile.model,
        messages: [{ role: 'user', content: 'Reply with exactly: ok' }],
        ...(baseURL.hostname === 'api.moonshot.cn' ? { max_completion_tokens: 16 } : { max_tokens: 16 }),
        stream: false,
      }), controller.signal));
      if (!upstream.response.ok) {
        const failure = responseFailure(upstream.response.status);

        return {
          profileId,
          ok: false,
          latencyMs: Math.round(performance.now() - startedAt),
          ...failure,
        };
      }
      const payload = getRecord(await upstream.response.json());

      if (!payload || !Array.isArray(payload.choices)) {
        return {
          profileId,
          ok: false,
          latencyMs: Math.round(performance.now() - startedAt),
          errorCode: 'INVALID_RESPONSE',
          message: 'Provider did not return a chat completion response.',
        };
      }
      const firstChoice = getRecord(payload.choices[0]);
      const reply = getString(getRecord(firstChoice?.message)?.content)?.trim();

      return {
        profileId,
        ok: true,
        latencyMs: Math.round(performance.now() - startedAt),
        ...(reply ? { sample: reply.slice(0, 80) } : {}),
      };
    } catch (error) {
      if (error instanceof ProviderServiceError && error.code === 'PROVIDER_PROFILE_NOT_FOUND') {
        throw error;
      }
      const failure = requestFailure(error, timedOut, this.connectionTestTimeoutMs);

      return {
        profileId,
        ok: false,
        latencyMs: Math.round(performance.now() - startedAt),
        ...failure,
      };
    } finally {
      clearTimeout(timeout);
      await upstream?.close();
    }
  }

  private async requireProfile (profileId: string): Promise<ProviderProfile> {
    const profile = await this.profiles.get(profileId);

    if (profile?.protocol !== 'openai-compatible') {
      throw new ProviderServiceError('PROVIDER_PROFILE_NOT_FOUND', 'Provider profile was not found.');
    }
    if (!profile.apiKey) {
      throw new ProviderServiceError('PROVIDER_REQUEST_FAILED', 'Provider profile does not have an API key.');
    }

    return profile;
  }
}
