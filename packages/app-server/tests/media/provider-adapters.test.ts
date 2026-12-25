import { describe, expect, it } from 'vitest';
import { FormData } from 'undici';
import type { OpenAICompatibleTransport, ProviderRequest } from '../../src/providers/openai-compatible-client.js';
import { createCustomImageProvider } from '../../src/media/providers/custom-image-provider.js';
import { createCustomGatewayProvider } from '../../src/media/providers/custom-gateway-provider.js';
import { createVolcengineProvider } from '../../src/media/providers/volcengine-provider.js';
import { MediaTimeoutError } from '../../src/media/errors.js';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const mp4 = Buffer.from([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0, 0, 0, 0]);
const emptyModels = {} as Record<string, string>;
const imageConfig = { providerId: 'custom-image' as const, apiKeyConfigured: true, apiKey: 'secret', credentialSource: 'file' as const, baseUrl: 'https://provider.example/v1', models: emptyModels };
const result = (response: Response) => Promise.resolve({ response, close: async () => { } });

describe('media provider adapters', () => {
  it('maps Custom Image request timeouts to MediaTimeoutError', async () => {
    const provider = createCustomImageProvider({
      imageTimeoutMs: 1,
      transport: {
        fetch: async (_url, request) => new Promise((_resolve, reject) => {
          const signal = request.signal;

          if (signal?.aborted) {
            reject(new Error(String(signal.reason)));
          } else {
            signal?.addEventListener('abort', () => reject(new Error(String(signal.reason))), { once: true });
          }
        }),
      },
    });
    const base = { projectId: 'project-1', surface: 'image' as const, model: 'image-model', prompt: 'Poster', inputImages: [] };

    await expect(provider.generate(base, imageConfig, new AbortController().signal, () => { })).rejects.toBeInstanceOf(MediaTimeoutError);
  });

  it('keeps Custom Image caller cancellation distinct from a timeout', async () => {
    const controller = new AbortController();
    const provider = createCustomImageProvider({
      transport: {
        fetch: async (_url, request) => new Promise((_resolve, reject) => {
          const signal = request.signal;

          if (signal?.aborted) {
            reject(new Error(String(signal.reason)));
          } else {
            signal?.addEventListener('abort', () => reject(new Error(String(signal.reason))), { once: true });
          }
        }),
      },
    });
    const base = { projectId: 'project-1', surface: 'image' as const, model: 'image-model', prompt: 'Poster', inputImages: [] };

    controller.abort();
    await expect(provider.generate(base, imageConfig, controller.signal, () => { })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('maps Custom Image text and edit requests to OpenAI-compatible endpoints', async () => {
    const requests: { url: string; request: ProviderRequest }[] = [];
    const transport: OpenAICompatibleTransport = {
      fetch: async (url, request) => {
        requests.push({ url: url.pathname, request });

 return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }), { headers: { 'content-type': 'application/json' } }));
      },
    };
    const provider = createCustomImageProvider({ transport });
    const base = { projectId: 'project-1', surface: 'image' as const, model: 'image-model', prompt: 'Poster', options: { size: '1024x1024' } };

    await expect(provider.generate({ ...base, inputImages: [] }, imageConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: png });
    await expect(provider.generate({ ...base, inputImages: [{ bytes: png, mimeType: 'image/png' }] }, imageConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: png });
    await expect(provider.generate({ ...base, inputImages: [{ bytes: png, mimeType: 'image/png' }], maskImage: { bytes: png, mimeType: 'image/png' } }, imageConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: png });
    expect(requests.map(request => request.url)).toEqual(['/v1/images/generations', '/v1/images/edits', '/v1/images/edits']);
    expect(JSON.parse(String(requests[0].request.body))).toMatchObject({ model: 'image-model', prompt: 'Poster', response_format: 'b64_json' });
    expect(requests[1].request.body).toBeInstanceOf(FormData);
    const maskedForm = requests[2].request.body as FormData;

    expect(maskedForm.getAll('image')).toHaveLength(1);
    expect(maskedForm.get('mask')).toBeInstanceOf(File);
    expect((maskedForm.get('mask') as File).type).toBe('image/png');
    expect(requests[0].request.headers?.authorization).toBe('Bearer secret');
  });

  it('routes Custom Gateway image requests to a single endpoint with method routing', async () => {
    const requests: { url: string; body: unknown }[] = [];
    const transport: OpenAICompatibleTransport = {
      fetch: async (url, request) => {
        requests.push({ url: url.href, body: request.body });

 return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }], usage: {
   prompt_tokens: 25, completion_tokens: 196, total_tokens: 221,
   prompt_tokens_details: { text_tokens: 10, image_tokens: 15 }, completion_tokens_details: { text_tokens: 196 },
 } }), { headers: { 'content-type': 'application/json' } }));
      },
    };
    const provider = createCustomGatewayProvider({ transport });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'image', model: 'seedream', prompt: 'Poster', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { })).resolves.toMatchObject({
      bytes: png,
      usage: { unit: 'tokens', inputTokens: 25, outputTokens: 196, totalTokens: 221, source: 'provider-reported', inputDetails: { textTokens: 10, imageTokens: 15 } },
    });
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('https://gateway.example/v1/genericCall');
    const body = JSON.parse(String(requests[0].body));

    expect(body).toMatchObject({ model: 'seedream', prompt: 'Poster', method: '/images/generations' });
  });

  it('routes Custom Gateway image edits through the images array contract', async () => {
    const requests: { url: string; body: unknown }[] = [];
    const transport: OpenAICompatibleTransport = {
      fetch: async (url, request) => {
        requests.push({ url: url.href, body: request.body });

 return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }), { headers: { 'content-type': 'application/json' } }));
      },
    };
    const provider = createCustomGatewayProvider({ transport });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'image', model: 'gpt-image-2', prompt: 'Rewrite the text', inputImages: [{ bytes: png, mimeType: 'image/png' }], maskImage: { bytes: png, mimeType: 'image/png' } }, gatewayConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: png });
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('https://gateway.example/v1/genericCall');
    const body = JSON.parse(String(requests[0].body));

    expect(body).toMatchObject({ model: 'gpt-image-2', method: '/images/edits', prompt: 'Rewrite the text', size: '1024x1024' });
    expect(body).not.toHaveProperty('image');
    expect(Array.isArray(body.images)).toBe(true);
    expect(typeof body.images[0]?.image_url).toBe('string');
    expect(body.images[0].image_url).toMatch(/^data:image\/png;base64,/);
    expect(body.mask?.image_url).toMatch(/^data:image\/png;base64,/);
  });

  it('surfaces an upstream OpenAI-style error returned at HTTP 200', async () => {
    const transport: OpenAICompatibleTransport = { fetch: async () => result(new Response(JSON.stringify({ error: { message: 'Unknown parameter: \'image\'. For application/json on /v1/images/edits, use \'images\' (array).' } }), { status: 200, headers: { 'content-type': 'application/json' } })) };
    const provider = createCustomGatewayProvider({ transport });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'image', model: 'gpt-image-2', prompt: 'Rewrite the text', inputImages: [{ bytes: png, mimeType: 'image/png' }] }, gatewayConfig, new AbortController().signal, () => { })).rejects.toThrow('Unknown parameter');
  });

  it('routes Custom Gateway video through submit, poll, and direct download', async () => {
    const calls: string[] = [];
    let pollCount = 0;
    const transport: OpenAICompatibleTransport = {
      fetch: async (url, request) => {
        const body = JSON.parse(String(request.body)) as Record<string, unknown>;

        calls.push(`POST ${url.pathname} method=${typeof body.method === 'string' ? body.method : ''}`);
        if (body.method === '/aigc/video-generation/video-synthesis') {
          return result(new Response(JSON.stringify({ output: { task_id: 'gw-video-1', task_status: 'PENDING' } })));
        }
        if (body.method === '/tasks') {
          pollCount += 1;

 return result(new Response(JSON.stringify(pollCount < 2 ? { output: { task_id: 'gw-video-1', task_status: 'RUNNING' } } : { output: {
   task_id: 'gw-video-1', task_status: 'SUCCEEDED', video_url: 'https://cdn.example/video.mp4?Expires=123&Signature=abc',
   usage: { input_tokens: 25, output_tokens: 196, total_tokens: 221 },
 } })));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })));
      },
    };
    const downloadTransport: OpenAICompatibleTransport = {
      fetch: async (url, request) => {
        calls.push(`GET ${url.pathname}${url.search} auth=${request.headers?.authorization ?? 'none'}`);

 return result(new Response(mp4));
      },
    };
    const provider = createCustomGatewayProvider({ transport, downloadTransport, pollIntervalMs: 0, maxPollMs: 1_000 });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { })).resolves.toMatchObject({
      bytes: mp4, usage: { unit: 'tokens', inputTokens: 25, outputTokens: 196, totalTokens: 221, source: 'provider-reported' },
    });
    expect(calls).toEqual(expect.arrayContaining([
      'POST /v1/genericCall method=/aigc/video-generation/video-synthesis',
      'POST /v1/genericCall method=/tasks',
      'GET /video.mp4?Expires=123&Signature=abc auth=none',
    ]));
  });

  it('Custom Gateway video poll loop self-times out and surfaces MediaTimeoutError', async () => {
    let pollCount = 0;
    const transport: OpenAICompatibleTransport = {
      fetch: async (_url, request) => {
        const body = JSON.parse(String(request.body)) as Record<string, unknown>;

        if (body.method === '/aigc/video-generation/video-synthesis') {
          return result(new Response(JSON.stringify({ output: { task_id: 'gw-no-finish', task_status: 'PENDING' } })));
        }
        if (body.method === '/tasks') {
          pollCount += 1;

 return result(new Response(JSON.stringify({ output: { task_id: 'gw-no-finish', task_status: 'RUNNING' } })));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })));
      },
    };
    const provider = createCustomGatewayProvider({
      transport, downloadTransport: {
        fetch: async () => {
          throw new Error('download should not happen');
        },
      }, pollIntervalMs: 5, maxPollMs: 200,
    });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { })).rejects.toBeInstanceOf(MediaTimeoutError);
    expect(pollCount).toBeGreaterThan(1); // actually polled a few times before timing out
  });

  it('Custom Gateway video poll loop backs off adaptively and stops re-polling at the same constant cadence', async () => {
    let pollCount = 0;
    const transport: OpenAICompatibleTransport = {
      fetch: async (_url, request) => {
        const body = JSON.parse(String(request.body)) as Record<string, unknown>;

        if (body.method === '/aigc/video-generation/video-synthesis') {
          return result(new Response(JSON.stringify({ output: { task_id: 'gw-backoff', task_status: 'PENDING' } })));
        }
        if (body.method === '/tasks') {
          pollCount += 1;

 return result(new Response(JSON.stringify({ output: { task_id: 'gw-backoff', task_status: 'RUNNING' } })));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })));
      },
    };
    // Without an explicit pollIntervalMs, the loop runs the adaptive schedule
    // (10 → 20 → 40 → 80 → 160 → 200 capped). Inside a 1000ms window that yields
    // just a handful of polls — instead of the ~100 a fixed 10ms cadence would
    // bring — demonstrating the backoff that keeps long video jobs cheap.
    const provider = createCustomGatewayProvider({
      transport, downloadTransport: {
        fetch: async () => {
          throw new Error('download should not happen');
        },
      }, maxPollMs: 1_000, pollIntervalInitialMs: 10, pollIntervalMaxMs: 200, pollIntervalBackoff: 2,
    });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { })).rejects.toBeInstanceOf(MediaTimeoutError);
    expect(pollCount).toBeGreaterThanOrEqual(4);
    expect(pollCount).toBeLessThanOrEqual(12);
  });

  it('Custom Gateway rejects polls whose returned task_id does not match', async () => {
    const transport: OpenAICompatibleTransport = {
      fetch: async (_url, request) => {
        const body = JSON.parse(String(request.body)) as Record<string, unknown>;

        if (body.method === '/aigc/video-generation/video-synthesis') {
          return result(new Response(JSON.stringify({ output: { task_id: 'gw-submit', task_status: 'PENDING' } })));
        }
        if (body.method === '/tasks') {
          return result(new Response(JSON.stringify({ output: { task_id: 'gw-other', task_status: 'RUNNING' } })));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })));
      },
    };
    const provider = createCustomGatewayProvider({ transport, pollIntervalMs: 0, maxPollMs: 5_000 });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { })).rejects.toThrow('unexpected task_id');
  });

  it('Custom Gateway tolerates transient polls that come back without a task_id, then recovers on SUCCEEDED', async () => {
    let pollCount = 0;
    const transport: OpenAICompatibleTransport = {
      fetch: async (_url, request) => {
        const body = JSON.parse(String(request.body)) as Record<string, unknown>;

        if (body.method === '/aigc/video-generation/video-synthesis') {
          return result(new Response(JSON.stringify({ output: { task_id: 'gw-flaky', task_status: 'PENDING' } })));
        }
        if (body.method === '/tasks') {
          pollCount += 1;

          // First two polls reproduce the gateway regression captured in late Sep 2026: a poll
          // response that is momentarily empty mid-RUNNING, with no `output.task_id` at all.
          return result(new Response(JSON.stringify(pollCount < 3 ? { output: { task_status: 'RUNNING' } } : { output: { task_id: 'gw-flaky', task_status: 'SUCCEEDED', video_url: 'https://cdn.example/video.mp4?Expires=123&Signature=abc' } })));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })));
      },
    };
    const downloadTransport: OpenAICompatibleTransport = { fetch: async () => result(new Response(mp4)) };
    const provider = createCustomGatewayProvider({ transport, downloadTransport, pollIntervalMs: 0, maxPollMs: 5_000 });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: mp4 });
    expect(pollCount).toBe(3);
  });

  it('Custom Gateway fails after the transient miss tolerance when every poll comes back without a task_id', async () => {
    let pollCount = 0;
    const transport: OpenAICompatibleTransport = {
      fetch: async (_url, request) => {
        const body = JSON.parse(String(request.body)) as Record<string, unknown>;

        if (body.method === '/aigc/video-generation/video-synthesis') {
          return result(new Response(JSON.stringify({ output: { task_id: 'gw-blank', task_status: 'PENDING' } })));
        }
        if (body.method === '/tasks') {
          pollCount += 1;

 return result(new Response(JSON.stringify({ output: { task_status: 'RUNNING' } })));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })));
      },
    };
    const provider = createCustomGatewayProvider({
      transport, downloadTransport: {
        fetch: async () => {
          throw new Error('download should not happen');
        },
      }, pollIntervalMs: 0, maxPollMs: 60_000, transientMissTolerance: 2,
    });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { })).rejects.toThrow(/no task_id/);
    expect(pollCount).toBe(2);
  });

  it('Custom Gateway rejects an unknown video status', async () => {
    const transport: OpenAICompatibleTransport = {
      fetch: async (_url, request) => {
        const body = JSON.parse(String(request.body)) as Record<string, unknown>;

        if (body.method === '/aigc/video-generation/video-synthesis') {
          return result(new Response(JSON.stringify({ output: { task_id: 'gw-weird', task_status: 'PENDING' } })));
        }
        if (body.method === '/tasks') {
          return result(new Response(JSON.stringify({ output: { task_id: 'gw-weird', task_status: 'UNOBTAINIUM' } })));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })));
      },
    };
    const provider = createCustomGatewayProvider({ transport, pollIntervalMs: 0, maxPollMs: 5_000 });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { })).rejects.toThrow('unsupported status');
  });

  it('Custom Gateway repoll returns downloaded bytes when the upstream task reports SUCCEEDED', async () => {
    const transport: OpenAICompatibleTransport = {
      fetch: async (_url, request) => {
        const body = JSON.parse(String(request.body)) as Record<string, unknown>;

        expect(body.method).toBe('/tasks');
        expect((body.pathParam as Record<string, unknown>).task_id).toBe('gw-resumed');

        return result(new Response(JSON.stringify({ output: { task_id: 'gw-resumed', task_status: 'SUCCEEDED', video_url: 'https://cdn.example/video.mp4?Expires=123&Signature=abc' } })));
      },
    };
    const downloadTransport: OpenAICompatibleTransport = { fetch: async () => result(new Response(mp4)) };
    const provider = createCustomGatewayProvider({ transport, downloadTransport });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.repoll!({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { }, 'gw-resumed')).resolves.toMatchObject({ bytes: mp4 });
  });

  it('Custom Gateway repoll surfaces an upstream FAILED task as a thrown error', async () => {
    const transport: OpenAICompatibleTransport = { fetch: async () => result(new Response(JSON.stringify({ output: { task_id: 'gw-failed', task_status: 'FAILED', message: 'upstream rejected' } }))) };
    const provider = createCustomGatewayProvider({ transport });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.repoll!({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { }, 'gw-failed')).rejects.toThrow('Custom Gateway video task failed: upstream rejected');
  });

  it('Custom Gateway repoll rejects when the upstream task is still running', async () => {
    const transport: OpenAICompatibleTransport = { fetch: async () => result(new Response(JSON.stringify({ output: { task_id: 'gw-running', task_status: 'RUNNING' } }))) };
    const provider = createCustomGatewayProvider({ transport });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.repoll!({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { }, 'gw-running')).rejects.toThrow(/still RUNNING; retry repoll later/);
  });

  it('Custom Gateway repoll rejects when the upstream forgets the task_id', async () => {
    const transport: OpenAICompatibleTransport = { fetch: async () => result(new Response(JSON.stringify({ output: { task_status: 'RUNNING' } }))) };
    const provider = createCustomGatewayProvider({ transport });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.repoll!({ projectId: 'project-1', surface: 'video', model: 'sora-2', prompt: 'A dog running', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { }, 'gw-miss')).rejects.toThrow(/no task_id/);
  });

  it('Custom Gateway image POST retries once on 429 with Retry-After then succeeds', async () => {
    let requestCount = 0;
    const transport: OpenAICompatibleTransport = {
      fetch: async (_url, _request) => {
        requestCount += 1;
        if (requestCount === 1) {
          return result(new Response('busy', { status: 429, headers: { 'retry-after': '0' } }));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }), { headers: { 'content-type': 'application/json' } }));
      },
    };
    const provider = createCustomGatewayProvider({ transport });
    const gatewayConfig = { ...imageConfig, providerId: 'custom-gateway' as const, baseUrl: 'https://gateway.example/v1/genericCall' };

    await expect(provider.generate({ projectId: 'project-1', surface: 'image', model: 'sora-2', prompt: 'A poster', inputImages: [] }, gatewayConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: png });
    expect(requestCount).toBe(2);
  });

  it('Custom Image POST retries multiple 429s with Retry-After and stops immediately when aborted during backoff', async () => {
    let requestCount = 0;
    const transport: OpenAICompatibleTransport = {
      fetch: async () => {
        requestCount += 1;
        if (requestCount <= 2) {
          return result(new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } }));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }), { headers: { 'content-type': 'application/json' } }));
      },
    };
    const provider = createCustomImageProvider({ transport });

    await expect(provider.generate({
      projectId: 'project-1', surface: 'image', model: 'image-model', prompt: 'A poster', inputImages: [],
    }, imageConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: png });
    expect(requestCount).toBe(3);

    const controller = new AbortController();
    let abortedAttempts = 0;
    const abortTransport: OpenAICompatibleTransport = {
      fetch: async () => {
        abortedAttempts += 1;
        setTimeout(() => controller.abort(), 10);

        return result(new Response('rate limited', { status: 429, headers: { 'retry-after': '30' } }));
      },
    };
    const abortProvider = createCustomImageProvider({ transport: abortTransport });

    await expect(abortProvider.generate({
      projectId: 'project-1', surface: 'image', model: 'image-model', prompt: 'A poster', inputImages: [],
    }, imageConfig, controller.signal, () => { })).rejects.toThrow(/cancelled/i);
    expect(abortedAttempts).toBe(1);
  });

  it('does not retry a paid image POST after an ambiguous transport failure', async () => {
    let requestCount = 0;
    const transport: OpenAICompatibleTransport = {
      fetch: async () => {
        requestCount += 1;
        throw new Error('connection reset');
      },
    };
    const provider = createCustomImageProvider({ transport });

    await expect(provider.generate({
      projectId: 'project-1', surface: 'image', model: 'image-model', prompt: 'A poster', inputImages: [],
    }, imageConfig, new AbortController().signal, () => { })).rejects.toThrow();
    expect(requestCount).toBe(1);
  });

  it('maps Volcengine image, video polling, download, and speech contracts', async () => {
    const calls: string[] = [];
    const transport: OpenAICompatibleTransport = {
      fetch: async (url, request) => {
        calls.push(`${request.method} ${url.pathname}`);
        if (url.pathname.endsWith('/contents/generations/tasks')) {
          return result(new Response(JSON.stringify({ id: 'video-task-1' })));
        }
        if (url.pathname.endsWith('/contents/generations/tasks/video-task-1')) {
          return result(new Response(JSON.stringify({ status: 'succeeded', content: { video_url: 'https://cdn.example/video.mp4' } })));
        }
        if (url.pathname.endsWith('/audio/speech')) {
          return result(new Response(Buffer.from('ID3audio')));
        }

        return result(new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] })));
      },
    };
    const downloadTransport: OpenAICompatibleTransport = {
      fetch: async url => {
        calls.push(`GET ${url.pathname}`);

 return result(new Response(mp4));
      },
    };
    const provider = createVolcengineProvider({ transport, downloadTransport, pollIntervalMs: 0, maxPollMs: 1_000 });
    const volcConfig = { ...imageConfig, providerId: 'volcengine' as const };

    await expect(provider.generate({ projectId: 'project-1', surface: 'image', model: 'volcengine-model', prompt: 'Image', inputImages: [] }, volcConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: png });
    await expect(provider.generate({ projectId: 'project-1', surface: 'video', model: 'volcengine-model', prompt: 'Video', inputImages: [] }, volcConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: mp4 });
    await expect(provider.generate({ projectId: 'project-1', surface: 'audio', model: 'volcengine-model', prompt: 'Speech', inputImages: [] }, volcConfig, new AbortController().signal, () => { })).resolves.toMatchObject({ bytes: Buffer.from('ID3audio') });
    expect(calls).toEqual(expect.arrayContaining([
      'POST /v1/images/generations',
      'POST /v1/contents/generations/tasks',
      'GET /v1/contents/generations/tasks/video-task-1',
      'GET /video.mp4',
      'POST /v1/audio/speech',
    ]));
  });
});
