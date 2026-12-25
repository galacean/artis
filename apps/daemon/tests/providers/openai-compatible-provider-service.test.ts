import { describe, expect, it, vi } from 'vitest';
import { OpenAICompatibleProviderService } from '@galacean/artis-app-server/providers/openai-compatible-provider-service';
import type { OpenAICompatibleTransport, ProviderRequest } from '@galacean/artis-app-server/providers/openai-compatible-client';
import { InMemoryProviderProfileStore } from '@galacean/artis-app-server/providers/provider-profile-store';

async function createProfileStore (baseURL = 'https://provider.example/v1'): Promise<InMemoryProviderProfileStore> {
  const store = new InMemoryProviderProfileStore();

  await store.upsert({
    id: 'profile-1',
    displayName: 'Profile',
    protocol: 'openai-compatible',
    baseUrl: baseURL,
    model: 'gpt-4.1-mini',
    apiKey: 'sk-test-key',
  });

  return store;
}

function createTransport (handler: (url: URL, request: ProviderRequest) => Response): OpenAICompatibleTransport {
  return {
    async fetch (url, request) {
      return { response: handler(url, request), close: async () => {} };
    },
  };
}

describe('OpenAI-compatible provider service', () => {
  it('discovers models through a profile without exposing the profile key', async () => {
    const requests: ProviderRequest[] = [];
    const service = new OpenAICompatibleProviderService(await createProfileStore(), {
      transport: createTransport((url, request) => {
        requests.push(request);
        expect(url.pathname).toBe('/v1/models');

        return Response.json({ data: [{ id: 'gpt-4.1-mini' }, { id: 'gpt-4.1' }, { id: 'not allowed value' }] });
      }),
    });

    await expect(service.listModels('profile-1')).resolves.toEqual([
      { id: 'gpt-4.1', label: 'gpt-4.1' },
      { id: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
    ]);
    expect(requests).toEqual([expect.objectContaining({
      method: 'GET',
      headers: expect.objectContaining({ authorization: 'Bearer sk-test-key' }),
    })]);
  });

  it('reports categorized connection failures without propagating upstream details', async () => {
    const service = new OpenAICompatibleProviderService(await createProfileStore(), {
      transport: createTransport((url, request) => {
        expect(url.pathname).toBe('/v1/chat/completions');
        expect(request).toMatchObject({ method: 'POST' });

        return new Response('secret upstream detail', { status: 401 });
      }),
    });

    await expect(service.testConnection('profile-1')).resolves.toMatchObject({
      profileId: 'profile-1',
      ok: false,
      errorCode: 'UNAUTHORIZED',
      message: 'Provider rejected the API key (HTTP 401).',
    });
  });

  it('returns the provider reply sample with a successful connection test', async () => {
    const service = new OpenAICompatibleProviderService(await createProfileStore(), {
      transport: createTransport(() => Response.json({
        choices: [{ message: { role: 'assistant', content: '  ok  ' } }],
      })),
    });

    await expect(service.testConnection('profile-1')).resolves.toMatchObject({
      profileId: 'profile-1',
      ok: true,
      sample: 'ok',
    });
  });

  it('uses Kimi current max completion parameter for connection tests', async () => {
    let requestBody: Record<string, unknown> | undefined;
    const service = new OpenAICompatibleProviderService(await createProfileStore('https://api.moonshot.cn/v1'), {
      transport: createTransport((_url, request) => {
        requestBody = JSON.parse((request.body as string | undefined) ?? '{}') as Record<string, unknown>;

        return Response.json({ choices: [{ message: { content: 'ok' } }] });
      }),
    });

    await expect(service.testConnection('profile-1')).resolves.toMatchObject({ ok: true });
    expect(requestBody).toMatchObject({ max_completion_tokens: 16 });
    expect(requestBody).not.toHaveProperty('max_tokens');
  });

  it('aborts a connection test after the configured timeout', async () => {
    vi.useFakeTimers();
    try {
      const service = new OpenAICompatibleProviderService(await createProfileStore(), {
        connectionTestTimeoutMs: 12_000,
        transport: {
          async fetch (_url, request) {
            return new Promise((_resolve, reject) => {
              request.signal?.addEventListener('abort', () => {
                const reason = request.signal?.reason;

                reject(reason instanceof Error ? reason : new Error(String(reason)));
              }, { once: true });
            });
          },
        },
      });

      const resultPromise = service.testConnection('profile-1');

      await vi.advanceTimersByTimeAsync(12_000);
      await expect(resultPromise).resolves.toMatchObject({
        ok: false,
        errorCode: 'TIMEOUT',
        message: 'Provider connection test timed out after 12000 ms.',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['ENOTFOUND', 'DNS_ERROR', 'Provider DNS resolution failed (ENOTFOUND).'],
    ['ECONNREFUSED', 'CONNECTION_REFUSED', 'Provider refused the network connection (ECONNREFUSED).'],
    ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'TLS_ERROR', 'Provider TLS negotiation or certificate validation failed (UNABLE_TO_VERIFY_LEAF_SIGNATURE).'],
  ])('reports the underlying %s transport failure without leaking its raw message', async (causeCode, errorCode, message) => {
    const upstreamError = new TypeError('fetch failed with sk-test-key') as TypeError & { cause?: { code: string } };

    upstreamError.cause = { code: causeCode };
    const service = new OpenAICompatibleProviderService(await createProfileStore(), {
      transport: {
        async fetch () {
          throw upstreamError;
        },
      },
    });

    const result = await service.testConnection('profile-1');

    expect(result).toMatchObject({ ok: false, errorCode, message });
    expect(JSON.stringify(result)).not.toContain('sk-test-key');
  });
});
