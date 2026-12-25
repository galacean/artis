/**
 * Paid image-generation HTTP POSTs get bounded exponential-backoff retries on
 * 429 / 503.
 *
 * A fetch rejection is ambiguous (the provider may already have accepted and
 * billed the request), so this helper lets the rejection through rather than
 * issuing a second POST. The retry only covers the proven-unbilled-rejected
 * cases — HTTP 429 (rate-limit) and 503 (service-unavailable) — honouring
 * the `Retry-After` response header when present, with exponential backoff,
 * bounded jitter, cancellation support, and an absolute per-wait delay ceiling
 * of 60 s. The caller is informed of the outcome via an optional
 * `onSettled(summary)` callback — observability must never change whether a
 * paid provider request succeeds.
 */
import type { ProviderResponse } from '../providers/openai-compatible-client.js';

export type ImageGenerationRetryReason = 'rate_limit_429' | 'service_unavailable_503'

export type ImageGenerationRequestSummary = {
  attemptCount: number;
  retryCount: number;
  initialResponseStatus?: number;
  responseStatus?: number;
  retryReason?: ImageGenerationRetryReason;
  retryAfterMs?: number;
  retryDelayMs?: number;
  retryFinalResult: 'not_attempted' | 'success' | 'failed' | 'skipped_retry_after_budget';
}

type RetryDependencies = {
  now?: () => number;
  random?: () => number;
  sleep?: (delayMs: number, signal?: AbortSignal) => Promise<void>;
  signal?: AbortSignal;
  maxRetries?: number;
}

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_RETRY_DELAY_MS = 2_000;
const RETRY_JITTER_MS = 500;
const MAX_RETRY_DELAY_MS = 60_000;

export async function fetchImageGenerationWithResponseRetry (
  issueRequest: () => Promise<ProviderResponse>,
  onSettled?: (summary: ImageGenerationRequestSummary) => void,
  dependencies: RetryDependencies = {},
): Promise<ProviderResponse> {
  const maxRetries = Math.max(0, Math.floor(dependencies.maxRetries ?? DEFAULT_MAX_RETRIES));
  const summary: ImageGenerationRequestSummary = {
    attemptCount: 0,
    retryCount: 0,
    retryFinalResult: 'not_attempted',
  };
  const settle = (): void => {
    try {
      onSettled?.({ ...summary });
    } catch {
      // Observability must never change whether a paid provider request succeeds.
    }
  };

  try {
    summary.attemptCount = 1;
    let currentResponse = await issueRequest();

    summary.initialResponseStatus = currentResponse.response.status;
    summary.responseStatus = currentResponse.response.status;

    for (let retryIndex = 0; retryIndex < maxRetries; retryIndex += 1) {
      const retryReason = retryReasonForStatus(currentResponse.response.status);

      if (!retryReason) {
        if (retryIndex > 0) {
          summary.retryFinalResult = currentResponse.response.ok ? 'success' : 'failed';
        }
        settle();

        return currentResponse;
      }

      summary.retryReason = retryReason;
      const retryAfterMs = parseRetryAfterMs(
        currentResponse.response.headers.get('retry-after'),
        dependencies.now?.() ?? Date.now(),
      );

      if (retryAfterMs !== undefined) {
        summary.retryAfterMs = retryAfterMs;
      }
      if (retryAfterMs !== undefined && retryAfterMs > MAX_RETRY_DELAY_MS) {
        summary.retryFinalResult = 'skipped_retry_after_budget';
        settle();

        return currentResponse;
      }

      const random = clampRandom(dependencies.random?.() ?? Math.random());
      const backoffMs = Math.min(DEFAULT_RETRY_DELAY_MS * (2 ** retryIndex), MAX_RETRY_DELAY_MS);
      const retryDelayMs = retryAfterMs
        ?? Math.min(backoffMs + Math.floor(random * RETRY_JITTER_MS), MAX_RETRY_DELAY_MS);

      summary.retryCount = retryIndex + 1;
      summary.retryDelayMs = retryDelayMs;
      summary.retryFinalResult = 'failed';

      try {
        await currentResponse.close();
      } catch {
        // Best effort: discard the rejected response before reissuing the POST.
      }
      if (retryDelayMs > 0) {
        await (dependencies.sleep ?? abortableSleep)(retryDelayMs, dependencies.signal);
      }

      delete summary.responseStatus;
      summary.attemptCount = retryIndex + 2;
      currentResponse = await issueRequest();
      summary.responseStatus = currentResponse.response.status;
    }

    if (summary.retryCount > 0) {
      summary.retryFinalResult = currentResponse.response.ok ? 'success' : 'failed';
    }
    settle();

    return currentResponse;
  } catch (error) {
    settle();
    throw error;
  }
}

function retryReasonForStatus (status: number): ImageGenerationRetryReason | undefined {
  if (status === 429) {
    return 'rate_limit_429';
  }
  if (status === 503) {
    return 'service_unavailable_503';
  }

  return undefined;
}

function parseRetryAfterMs (value: string | null, nowMs: number): number | undefined {
  const retryAfter = value?.trim();

  if (!retryAfter) {
    return undefined;
  }

  if (/^\d+$/.test(retryAfter)) {
    const seconds = Number(retryAfter);

    return Number.isSafeInteger(seconds) && seconds <= Number.MAX_SAFE_INTEGER / 1_000
      ? seconds * 1_000
      : Number.MAX_SAFE_INTEGER;
  }
  if (/^[+-]?\d+(?:\.\d+)?$/.test(retryAfter)) {
    return undefined;
  }

  const dateMs = Date.parse(retryAfter);

  if (!Number.isFinite(dateMs)) {
    return undefined;
  }

  return Math.max(0, dateMs - nowMs);
}

function clampRandom (value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(Math.max(value, 0), 0.9999999999999999);
}

function abortableSleep (delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Media generation cancelled.', 'AbortError'));
  }

  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new DOMException('Media generation cancelled.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
