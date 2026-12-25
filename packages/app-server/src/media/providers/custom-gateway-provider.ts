import type { TokenUsage } from '@galacean/artis-app-protocol';
import {
  createOpenAICompatibleTransport,
  createPublicMediaTransport,
  validateProviderURL,
} from '../../providers/openai-compatible-client.js';
import type { OpenAICompatibleTransport, ProviderResponse } from '../../providers/openai-compatible-client.js';
import { getRecord, openAIMediaBytes, optionNumber, optionString, parseJSONResponse, responseBytes } from './provider-utils.js';
import {
  commandTimeoutSignal,
  resolveBudgetMS,
  resolvePollSchedule,
  DEFAULT_VIDEO_POLL_INTERVAL_INITIAL_MS,
  DEFAULT_VIDEO_POLL_INTERVAL_MAX_MS,
  DEFAULT_VIDEO_POLL_INTERVAL_BACKOFF,
} from '../env.js';
import type { VideoPollSchedule } from '../env.js';
import { MediaTimeoutError, MediaRepollPendingError } from '../errors.js';
import { fetchImageGenerationWithResponseRetry } from '../image-generation-retry.js';
import type { MediaProvider } from './types.js';
import { normalizeOpenAITokenUsage } from '../../usage/openai-token-usage.js';

/** Time budget for the initial POST submitting an async video job. */
const DEFAULT_VIDEO_SUBMIT_TIMEOUT_MS = 5 * 60_000;
/** Per-poll HTTP budget — a single stuck upstream poll never eats the whole task. */
const DEFAULT_VIDEO_POLL_COMMAND_TIMEOUT_MS = 90_000;
/** Whole-task ceiling; the provider loop self-terminates at this point. */
const DEFAULT_VIDEO_TOTAL_TIMEOUT_MS = 15 * 60_000;
/** Consecutive `/tasks` polls that may come back without a matching `output.task_id` (a transient gateway regression where a poll response is momentarily empty mid-RUNNING) before the provider gives up. Operators can tune with `AA_CUSTOM_GATEWAY_VIDEO_TRANSIENT_MISS_TOLERANCE`; a clear unexpected task_id value still fails immediately. */
const DEFAULT_VIDEO_TRANSIENT_MISS_TOLERANCE = 3;
/** Total budget for an image-generation POST (retried for 429/503 separately). */
const DEFAULT_IMAGE_TIMEOUT_MS = 5 * 60_000;

export type CustomGatewayProviderOptions = {
  transport?: OpenAICompatibleTransport;
  downloadTransport?: OpenAICompatibleTransport;
  /** Test-only override: take precedence over the env-driven defaults. */
  pollIntervalMs?: number;
  maxPollMs?: number;
  submitTimeoutMs?: number;
  pollCommandTimeoutMs?: number;
  imageTimeoutMs?: number;
  /** Test-only override for the number of consecutive task_id-less polls the video poll loop tolerates before failing. */
  transientMissTolerance?: number;
  /** Override the adaptive schedule's first-poll interval (ms). */
  pollIntervalInitialMs?: number;
  /** Override the adaptive schedule's capped wait between polls (ms). */
  pollIntervalMaxMs?: number;
  /** Override the adaptive schedule's growth factor (>1). */
  pollIntervalBackoff?: number;
}

/** Build the per-task poll schedule from the configured option overrides. Tests
 * pin `pollIntervalMs` (incl. 0) for a fixed cadence; production defaults run the
 * shared adaptive schedule unless an operator pins `AA_CUSTOM_GATEWAY_VIDEO_POLL_INTERVAL_MS`. */
function resolveVideoPollSchedule (options: CustomGatewayProviderOptions): VideoPollSchedule {
  return resolvePollSchedule(
    { fixedMs: options.pollIntervalMs, initialMs: options.pollIntervalInitialMs, maxMs: options.pollIntervalMaxMs, factor: options.pollIntervalBackoff },
    'AA_CUSTOM_GATEWAY_VIDEO_POLL_INTERVAL',
    { initialMs: DEFAULT_VIDEO_POLL_INTERVAL_INITIAL_MS, maxMs: DEFAULT_VIDEO_POLL_INTERVAL_MAX_MS, factor: DEFAULT_VIDEO_POLL_INTERVAL_BACKOFF },
  );
}

export function createCustomGatewayProvider (options: CustomGatewayProviderOptions = {}): MediaProvider {
  const transport = options.transport ?? createOpenAICompatibleTransport();
  const downloadTransport = options.downloadTransport ?? createPublicMediaTransport();

  return {
    id: 'custom-gateway',
    async generate (input, config, signal, onProgress) {
      const baseURL = validateProviderURL(config.baseUrl);
      const model = input.model;

      if (input.surface === 'image') {
        return generateImage(input, config, baseURL, model, signal);
      }
      if (input.surface === 'video') {
        return generateVideo(input, config, baseURL, model, signal, onProgress);
      }
      throw new Error('Custom Gateway only supports image and video generation.');
    },
    async repoll (input, config, signal, onProgress, externalTaskId) {
      const baseURL = validateProviderURL(config.baseUrl);
      const model = input.model;

      if (input.surface === 'video') {
        return repollVideo(input, config, baseURL, model, signal, onProgress, externalTaskId);
      }
      if (input.surface === 'image') {
        throw new Error('Custom Gateway does not repoll image tasks — the upstream image POST already returns synchronously.');
      }
      throw new Error(`Custom Gateway does not support repoll of ${input.surface} tasks.`);
    },
  };

  async function timedFetch (url: URL, init: { method: 'POST' | 'GET'; headers?: Record<string, string>; body?: string; timeoutMs: number | undefined; signal: AbortSignal; stage: string }): Promise<ProviderResponse> {
    const fetchSignal = commandTimeoutSignal(init.signal, init.timeoutMs);

    try {
      return await transport.fetch(url, { method: init.method, headers: init.headers, body: init.body, signal: fetchSignal });
    } catch (error) {
      if (init.signal.aborted) {
        throw new DOMException('Media generation cancelled.', 'AbortError');
      }
      if (init.timeoutMs !== undefined && error instanceof Error && (error.name === 'TimeoutError' || /timed?\s*out/i.test(error.message))) {
        throw new MediaTimeoutError(`Custom Gateway ${init.stage} timed out after ${init.timeoutMs}ms: ${error.message}`);
      }
      throw error;
    }
  }

  async function generateImage (input: import('./types.js').MediaProviderInput, config: import('../media-config-store.js').ResolvedMediaProviderConfig, baseURL: URL, model: string, signal: AbortSignal): Promise<{ bytes: Buffer; usage?: TokenUsage }> {
    const imageTimeoutMs = resolveBudgetMS('AA_CUSTOM_GATEWAY_IMAGE_TIMEOUT_MS', options.imageTimeoutMs, DEFAULT_IMAGE_TIMEOUT_MS);
    const hasInput = input.inputImages.length > 0;
    const payload: Record<string, unknown> = {
      model,
      method: hasInput ? '/images/edits' : '/images/generations',
      prompt: input.prompt,
      size: optionString(input.options, 'size', '1024x1024'),
    };

    if (hasInput) {
      const image = input.inputImages[0];

      payload.images = [{ image_url: `data:${image.mimeType};base64,${image.bytes.toString('base64')}` }];
    }
    if (input.maskImage) {
      // The gateway's JSON image-edit contract mirrors the `images` array:
      // masks are carried as a data URL object because the generic endpoint
      // does not accept multipart form data.
      payload.mask = { image_url: `data:${input.maskImage.mimeType};base64,${input.maskImage.bytes.toString('base64')}` };
    }
    const headers: Record<string, string> = { 'content-type': 'application/json' };

    if (config.apiKey) {
      headers.authorization = `Bearer ${config.apiKey}`;
    }
    const upstream = await fetchImageGenerationWithResponseRetry(() => timedFetch(baseURL, {
      method: 'POST', headers, body: JSON.stringify(payload), timeoutMs: imageTimeoutMs, signal, stage: 'image POST',
    }), undefined, { signal });

    try {
      const data = await parseJSONResponse(upstream.response, 'Custom Gateway API');

      const usage = customGatewayUsage(data.usage);

      return { bytes: await openAIMediaBytes(data, signal, options.downloadTransport), ...(usage ? { usage } : {}) };
    } finally {
      await upstream.close();
    }
  }

  async function generateVideo (input: import('./types.js').MediaProviderInput, config: import('../media-config-store.js').ResolvedMediaProviderConfig, baseURL: URL, model: string, signal: AbortSignal, onProgress: import('./types.js').MediaProgressCallback): Promise<{ bytes: Buffer; usage?: TokenUsage }> {
    const ratio = optionString(input.options, 'aspectRatio', '16:9');
    const duration = optionNumber(input.options, 'duration', 5, 3, 30);
    const size = ratio === '9:16' ? '720*1280' : '1280*720';
    const submitTimeoutMs = resolveBudgetMS('AA_CUSTOM_GATEWAY_VIDEO_SUBMIT_TIMEOUT_MS', options.submitTimeoutMs, DEFAULT_VIDEO_SUBMIT_TIMEOUT_MS);
    const pollCommandTimeoutMs = resolveBudgetMS('AA_CUSTOM_GATEWAY_VIDEO_POLL_COMMAND_TIMEOUT_MS', options.pollCommandTimeoutMs, DEFAULT_VIDEO_POLL_COMMAND_TIMEOUT_MS);
    const totalTimeoutMs = resolveBudgetMS('AA_CUSTOM_GATEWAY_VIDEO_TIMEOUT_MS', options.maxPollMs, DEFAULT_VIDEO_TOTAL_TIMEOUT_MS);
    const pollSchedule = resolveVideoPollSchedule(options);
    let pollIntervalMs = pollSchedule.mode === 'fixed' ? pollSchedule.intervalMs : pollSchedule.initialMs;
    let lastStatus = '';
    const transientMissTolerance = resolveBudgetMS('AA_CUSTOM_GATEWAY_VIDEO_TRANSIENT_MISS_TOLERANCE', options.transientMissTolerance, DEFAULT_VIDEO_TRANSIENT_MISS_TOLERANCE);
    const headers: Record<string, string> = { 'content-type': 'application/json' };

    if (config.apiKey) {
      headers.authorization = `Bearer ${config.apiKey}`;
    }
    const submitPayload: Record<string, unknown> = {
      model,
      method: '/aigc/video-generation/video-synthesis',
      input: { prompt: input.prompt },
      parameters: { size, duration },
    };

    if (input.inputImages[0]) {
      const image = input.inputImages[0]

        ; (submitPayload.input as Record<string, unknown>).img_url = `data:${image.mimeType};base64,${image.bytes.toString('base64')}`;
    }
    const submitted = await timedFetch(baseURL, {
      method: 'POST', headers, body: JSON.stringify(submitPayload), timeoutMs: submitTimeoutMs, signal, stage: 'video submit',
    });
    let submission: Record<string, unknown>;

    try {
      submission = await parseJSONResponse(submitted.response, 'Custom Gateway video API');
    } finally {
      await submitted.close();
    }
    const output = getRecord(submission.output);
    const taskId = typeof output?.task_id === 'string' ? output.task_id : undefined;

    if (!taskId) {
      throw new Error('Custom Gateway video API did not return a task id.');
    }
    const startedAt = Date.now();
    const elapsedSec = (): string => Math.round((Date.now() - startedAt) / 1000).toString();
    const initialStatus = typeof output?.task_status === 'string' ? output.task_status : 'PENDING';

    onProgress(`Custom Gateway task ${taskId} accepted; polling status ${initialStatus}.`, 5, taskId);

    const pollPayload = { model, method: '/tasks', pathParam: { task_id: taskId } };
    let consecutiveMisses = 0;

    while (Date.now() - startedAt < totalTimeoutMs) {
      const remaining = totalTimeoutMs - (Date.now() - startedAt);

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, Math.min(pollIntervalMs, Math.max(1, remaining)));

        signal.addEventListener('abort', () => {
          clearTimeout(timer); reject(new DOMException('Media generation cancelled.', 'AbortError'));
        }, { once: true });
      });
      if (Date.now() - startedAt >= totalTimeoutMs) {
        break;
      }

      const polled = await timedFetch(baseURL, {
        method: 'POST', headers, body: JSON.stringify(pollPayload), timeoutMs: pollCommandTimeoutMs, signal, stage: 'video poll',
      });
      let state: Record<string, unknown>;

      try {
        state = await parseJSONResponse(polled.response, 'Custom Gateway video task');
      } finally {
        await polled.close();
      }
      const pollOutput = getRecord(state.output);
      const returnedTaskId = typeof pollOutput?.task_id === 'string' ? pollOutput.task_id : undefined;

      if (returnedTaskId !== taskId) {
        if (returnedTaskId !== undefined) {
          throw new Error(`Custom Gateway poll returned unexpected task_id ${returnedTaskId} (expected ${taskId}).`);
        }
        consecutiveMisses += 1;
        const exhausted = consecutiveMisses >= transientMissTolerance;

        onProgress(`Custom Gateway task ${taskId} poll returned no task_id; transient miss ${consecutiveMisses}/${transientMissTolerance}${exhausted ? ' — giving up' : ''} (elapsed ${elapsedSec()}s)`);
        if (exhausted) {
          throw new Error(`Custom Gateway poll returned no task_id (expected ${taskId}) after ${consecutiveMisses} consecutive polls.`);
        }
        continue;
      }
      consecutiveMisses = 0;
      const status = typeof pollOutput?.task_status === 'string' ? pollOutput.task_status : 'PENDING';

      onProgress(`Custom Gateway task ${taskId} status=${status} (elapsed ${elapsedSec()}s)`);
      if (status === 'FAILED') {
        const detail = typeof pollOutput?.message === 'string' ? pollOutput.message : undefined;

        throw new Error(`Custom Gateway video task failed${detail ? `: ${detail}` : '.'}`);
      }
      if (status !== 'SUCCEEDED') {
        if (status !== 'PENDING' && status !== 'RUNNING' && status !== 'PROCESSING' && status !== 'QUEUED') {
          throw new Error(`Custom Gateway video task returned unsupported status ${status}.`);
        }
        if (pollSchedule.mode === 'adaptive') {
          pollIntervalMs = status !== lastStatus
            ? pollSchedule.initialMs
            : Math.min(Math.round(pollIntervalMs * pollSchedule.factor), pollSchedule.maxMs);
          lastStatus = status;
        }
        continue;
      }
      const videoURL = typeof pollOutput?.video_url === 'string' ? pollOutput.video_url : undefined;

      if (!videoURL) {
        throw new Error('Custom Gateway video task completed but no video URL was returned.');
      }
      const downloadResponse = await downloadTransport.fetch(new URL(videoURL), { method: 'GET', signal });

      try {
        if (!downloadResponse.response.ok) {
          throw new Error(`Custom Gateway video download returned HTTP ${downloadResponse.response.status}.`);
        }

        const usage = customGatewayUsage(pollOutput?.usage);

        return { bytes: await responseBytes(downloadResponse.response, 'Custom Gateway video download'), ...(usage ? { usage } : {}) };
      } finally {
        await downloadResponse.close();
      }
    }

    throw new MediaTimeoutError(`Custom Gateway video task ${taskId} timed out after ${Math.round(totalTimeoutMs / 1000)}s waiting for SUCCEEDED.`);
  }

  /** Replays a single `/tasks` poll using `externalTaskId` and returns the
   * downloaded video bytes when the upstream job already reported SUCCEEDED.
   * Throws when the upstream job is still running (other adjacent tasks below)
   * or has actually failed, so the caller knows whether to retry later. */
  async function repollVideo (input: import('./types.js').MediaProviderInput, config: import('../media-config-store.js').ResolvedMediaProviderConfig, baseURL: URL, model: string, signal: AbortSignal, onProgress: import('./types.js').MediaProgressCallback, externalTaskId: string): Promise<{ bytes: Buffer; usage?: TokenUsage }> {
    const pollCommandTimeoutMs = resolveBudgetMS('AA_CUSTOM_GATEWAY_VIDEO_POLL_COMMAND_TIMEOUT_MS', options.pollCommandTimeoutMs, DEFAULT_VIDEO_POLL_COMMAND_TIMEOUT_MS);
    const headers: Record<string, string> = { 'content-type': 'application/json' };

    if (config.apiKey) {
      headers.authorization = `Bearer ${config.apiKey}`;
    }
    onProgress(`Custom Gateway repoll ${externalTaskId} begun.`, undefined, externalTaskId);
    const pollPayload = { model, method: '/tasks', pathParam: { task_id: externalTaskId } };
    const polled = await timedFetch(baseURL, {
      method: 'POST', headers, body: JSON.stringify(pollPayload), timeoutMs: pollCommandTimeoutMs, signal, stage: 'video repoll',
    });
    let state: Record<string, unknown>;

    try {
      state = await parseJSONResponse(polled.response, 'Custom Gateway video task');
    } finally {
      await polled.close();
    }
    const pollOutput = getRecord(state.output);
    const returnedTaskId = typeof pollOutput?.task_id === 'string' ? pollOutput.task_id : undefined;

    if (returnedTaskId !== externalTaskId) {
      throw new Error(`Custom Gateway repoll returned no task_id (expected ${externalTaskId}).`);
    }
    const status = typeof pollOutput?.task_status === 'string' ? pollOutput.task_status : 'PENDING';

    onProgress(`Custom Gateway task ${externalTaskId} status=${status} (repoll)`, undefined, externalTaskId);
    if (status === 'FAILED') {
      const detail = typeof pollOutput?.message === 'string' ? pollOutput.message : undefined;

      throw new Error(`Custom Gateway video task failed${detail ? `: ${detail}` : '.'}`);
    }
    if (status === 'PENDING' || status === 'RUNNING' || status === 'PROCESSING' || status === 'QUEUED') {
      throw new MediaRepollPendingError(`Custom Gateway video task is still ${status}; retry repoll later.`);
    }
    if (status !== 'SUCCEEDED') {
      throw new Error(`Custom Gateway video task returned unsupported status ${status}.`);
    }
    const videoURL = typeof pollOutput?.video_url === 'string' ? pollOutput.video_url : undefined;

    if (!videoURL) {
      throw new Error('Custom Gateway video task completed but no video URL was returned.');
    }
    const downloadResponse = await downloadTransport.fetch(new URL(videoURL), { method: 'GET', signal });

    try {
      if (!downloadResponse.response.ok) {
        throw new Error(`Custom Gateway video download returned HTTP ${downloadResponse.response.status}.`);
      }

      const usage = customGatewayUsage(pollOutput?.usage);

      return { bytes: await responseBytes(downloadResponse.response, 'Custom Gateway video download'), ...(usage ? { usage } : {}) };
    } finally {
      await downloadResponse.close();
    }
  }
}

function customGatewayUsage (value: unknown): TokenUsage | undefined {
  return normalizeOpenAITokenUsage(value, 'provider-reported');
}
