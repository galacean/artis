import {
  createOpenAICompatibleTransport,
  parseOpenAICompatibleBaseURL,
} from '../../providers/openai-compatible-client.js';
import type { OpenAICompatibleTransport, ProviderResponse } from '../../providers/openai-compatible-client.js';
import { getRecord, openAIMediaBytes, optionNumber, optionString, parseJSONResponse, responseBytes } from './provider-utils.js';
import { commandTimeoutSignal, resolveBudgetMS } from '../env.js';
import { MediaTimeoutError } from '../errors.js';
import { fetchImageGenerationWithResponseRetry } from '../image-generation-retry.js';
import type { MediaProvider } from './types.js';

const DEFAULT_IMAGE_TIMEOUT_MS = 60_000;
const DEFAULT_AUDIO_TIMEOUT_MS = 60_000;
const DEFAULT_VIDEO_SUBMIT_TIMEOUT_MS = 5 * 60_000;
const DEFAULT_VIDEO_POLL_COMMAND_TIMEOUT_MS = 90_000;
const DEFAULT_VIDEO_TOTAL_TIMEOUT_MS = 15 * 60_000;
const DEFAULT_VIDEO_POLL_INTERVAL_MS = 8_000;

export type VolcengineProviderOptions = {
  transport?: OpenAICompatibleTransport;
  downloadTransport?: OpenAICompatibleTransport;
  pollIntervalMs?: number;
  maxPollMs?: number;
  submitTimeoutMs?: number;
  pollCommandTimeoutMs?: number;
  imageTimeoutMs?: number;
  audioTimeoutMs?: number;
}

function sleep (delayMs: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, delayMs));
}

export function createVolcengineProvider (options: VolcengineProviderOptions = {}): MediaProvider {
  const transport = options.transport ?? createOpenAICompatibleTransport();
  const authenticatedFetch = async (url: URL, apiKey: string, signal: AbortSignal, init: { body?: unknown; method: 'GET' | 'POST'; contentType?: string; timeoutMs?: number; stage?: string }): Promise<ProviderResponse> => {
    const fetchSignal = commandTimeoutSignal(signal, init.timeoutMs);

    try {
      return await transport.fetch(url, {
        method: init.method,
        signal: fetchSignal,
        ...(init.body ? { body: init.body } : {}),
        headers: { authorization: `Bearer ${apiKey}`, ...(init.contentType ? { 'content-type': init.contentType } : {}) },
      });
    } catch (error) {
      if (signal.aborted) {
        throw new DOMException('Media generation cancelled.', 'AbortError');
      }
      if (init.timeoutMs !== undefined && error instanceof Error && (error.name === 'TimeoutError' || /timed?\s*out/i.test(error.message))) {
        throw new MediaTimeoutError(`Volcengine ${init.stage ?? 'request'} timed out after ${init.timeoutMs}ms: ${error.message}`);
      }
      throw error;
    }
  };

  return {
    id: 'volcengine',
    async generate (input, config, signal, onProgress) {
      if (!config.apiKey) {
        throw new Error('Volcengine Ark API key is not configured.');
      }
      const baseURL = parseOpenAICompatibleBaseURL(config.baseUrl);
      const model = input.model;

      if (input.surface === 'image') {
        const body: Record<string, unknown> = {
          model, prompt: input.prompt, response_format: 'b64_json', size: optionString(input.options, 'size', '1024x1024'),
        };

        if (input.inputImages[0]) {
          body.image = `data:${input.inputImages[0].mimeType};base64,${input.inputImages[0].bytes.toString('base64')}`;
        }
        const imageTimeoutMs = resolveBudgetMS('AA_VOLCENGINE_IMAGE_TIMEOUT_MS', options.imageTimeoutMs, DEFAULT_IMAGE_TIMEOUT_MS);
        const upstream = await fetchImageGenerationWithResponseRetry(() => authenticatedFetch(new URL('images/generations', baseURL), config.apiKey!, signal, { method: 'POST', contentType: 'application/json', body: JSON.stringify(body), timeoutMs: imageTimeoutMs, stage: 'image POST' }), undefined, { signal });

        try {
          return { bytes: await openAIMediaBytes(await parseJSONResponse(upstream.response, 'Volcengine image API'), signal, options.downloadTransport) };
        } finally {
          await upstream.close();
        }
      }
      if (input.surface === 'audio') {
        const body = JSON.stringify({ model, input: input.prompt, voice: optionString(input.options, 'voice', 'zh_female_cancan_mars_bigtts'), response_format: optionString(input.options, 'format', 'mp3') });
        const audioTimeoutMs = resolveBudgetMS('AA_VOLCENGINE_AUDIO_TIMEOUT_MS', options.audioTimeoutMs, DEFAULT_AUDIO_TIMEOUT_MS);
        const upstream = await authenticatedFetch(new URL('audio/speech', baseURL), config.apiKey, signal, {
          method: 'POST', contentType: 'application/json', body, timeoutMs: audioTimeoutMs, stage: 'audio POST',
        });

        try {
          return { bytes: await responseBytes(upstream.response, 'Volcengine speech API') };
        } finally {
          await upstream.close();
        }
      }
      const ratio = optionString(input.options, 'aspectRatio', '16:9');
      const duration = optionNumber(input.options, 'duration', 5, 3, 30);
      const suffix = `--resolution 720p --duration ${duration} --ratio ${ratio}`;
      const content: Record<string, unknown>[] = [{ type: 'text', text: `${input.prompt} ${suffix}` }];

      if (input.inputImages[0]) {
        content.push({ type: 'image_url', image_url: { url: `data:${input.inputImages[0].mimeType};base64,${input.inputImages[0].bytes.toString('base64')}` } });
      }
      const submitTimeoutMs = resolveBudgetMS('AA_VOLCENGINE_VIDEO_SUBMIT_TIMEOUT_MS', options.submitTimeoutMs, DEFAULT_VIDEO_SUBMIT_TIMEOUT_MS);
      const pollCommandTimeoutMs = resolveBudgetMS('AA_VOLCENGINE_VIDEO_POLL_COMMAND_TIMEOUT_MS', options.pollCommandTimeoutMs, DEFAULT_VIDEO_POLL_COMMAND_TIMEOUT_MS);
      const totalTimeoutMs = resolveBudgetMS('AA_VOLCENGINE_VIDEO_TIMEOUT_MS', options.maxPollMs, DEFAULT_VIDEO_TOTAL_TIMEOUT_MS);
      const pollIntervalMs = resolveBudgetMS('AA_VOLCENGINE_VIDEO_POLL_INTERVAL_MS', options.pollIntervalMs, DEFAULT_VIDEO_POLL_INTERVAL_MS);
      const submitted = await authenticatedFetch(new URL('contents/generations/tasks', baseURL), config.apiKey, signal, {
        method: 'POST', contentType: 'application/json', body: JSON.stringify({ model, content }), timeoutMs: submitTimeoutMs, stage: 'video submit',
      });
      const submission = await parseJSONResponse(submitted.response, 'Volcengine video API');

      await submitted.close();
      const taskId = typeof submission.id === 'string' ? submission.id : undefined;

      if (!taskId) {
        throw new Error('Volcengine video API did not return a task id.');
      }
      const startedAt = Date.now();
      const elapsedSec = (): string => Math.round((Date.now() - startedAt) / 1000).toString();
      const initialStatus = typeof submission.status === 'string' ? submission.status : 'pending';

      onProgress(`Volcengine ${input.inputImages[0] ? 'i2v' : 't2v'} task ${taskId} accepted; polling status ${initialStatus}.`, 5);
      let lastStatus = initialStatus;

      while (Date.now() - startedAt < totalTimeoutMs) {
        const remaining = totalTimeoutMs - (Date.now() - startedAt);

        await sleep(Math.min(pollIntervalMs, Math.max(1, remaining)));
        if (signal.aborted) {
          throw new DOMException('Media generation cancelled.', 'AbortError');
        }
        if (Date.now() - startedAt >= totalTimeoutMs) {
          break;
        }
        const polled = await authenticatedFetch(new URL(`contents/generations/tasks/${encodeURIComponent(taskId)}`, baseURL), config.apiKey, signal, { method: 'GET', timeoutMs: pollCommandTimeoutMs, stage: 'video poll' });
        const state = await parseJSONResponse(polled.response, 'Volcengine video task');

        await polled.close();
        const status = typeof state.status === 'string' ? state.status : 'pending';

        lastStatus = status;
        onProgress(`Volcengine task ${taskId} status=${status} (elapsed ${elapsedSec()}s)`);
        if (status === 'failed' || status === 'cancelled') {
          throw new Error(`Volcengine video task ${status}.`);
        }
        if (status !== 'succeeded') {
          continue;
        }
        const url = getRecord(state.content)?.video_url;

        if (typeof url !== 'string') {
          throw new Error('Volcengine video task did not return a video URL.');
        }

        return { bytes: await openAIMediaBytes({ data: [{ url }] }, signal, options.downloadTransport) };
      }
      throw new MediaTimeoutError(`Volcengine video task ${taskId} timed out after ${Math.round(totalTimeoutMs / 1000)}s waiting for succeeded (last status ${lastStatus}).`);
    },
  };
}
