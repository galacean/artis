import type { ResourceErrorDetails } from '../types/resource-error';

const RESOURCE_STATUS_PROBE_TIMEOUT = 1500;

/** Read the attached resource error context from any exception. */
export function getResourceErrorDetails (error: unknown): ResourceErrorDetails {
  if (error == null || typeof error !== 'object') {
    return {};
  }

  const source = error as Partial<ResourceErrorDetails>;
  const details: ResourceErrorDetails = {};

  if (typeof source.status === 'number' && Number.isFinite(source.status) && source.status > 0) {
    details.status = source.status;
  }
  if (typeof source.statusText === 'string' && source.statusText.length > 0) {
    details.statusText = source.statusText;
  }
  if (typeof source.resourceUrl === 'string' && source.resourceUrl.length > 0) {
    details.resourceUrl = source.resourceUrl;
  }
  if (typeof source.requestUrl === 'string' && source.requestUrl.length > 0) {
    details.requestUrl = source.requestUrl;
  }

  return details;
}

/** Normalize resource exceptions while preserving Error identity and message/HTTP fields from structured rejection values. @param error Original exception */
export function normalizeResourceError (error: unknown): Error & ResourceErrorDetails {
  if (error instanceof Error) {
    return error;
  }
  try {
    const source = error != null && typeof error === 'object' ? error : undefined;
    const message = source && 'message' in source && typeof source.message === 'string' ? source.message : String(error);
    const normalized = new Error(message);

    if (source && 'name' in source && typeof source.name === 'string') {
      normalized.name = source.name;
    }

    return Object.assign(normalized, getResourceErrorDetails(error));
  } catch {
    // When an error value cannot be read or converted, the diagnostic channel must still return an available Error.
    return new Error('Unknown error');
  }
}

/**
 * Attach structured context to resources and include the HTTP status in the error message when present.
 * When no state is available, preserve the original error identity to avoid affecting existing error handling logic.
 */
export function createResourceError (error: unknown, details: ResourceErrorDetails = {}): Error & ResourceErrorDetails {
  const normalized = normalizeResourceError(error);
  const existing = getResourceErrorDetails(normalized);
  const merged: ResourceErrorDetails = {
    ...existing,
    ...(details.status === undefined ? {} : { status: details.status }),
    ...(details.statusText === undefined ? {} : { statusText: details.statusText }),
    ...(details.resourceUrl === undefined ? {} : { resourceUrl: details.resourceUrl }),
    ...(details.requestUrl === undefined ? {} : { requestUrl: details.requestUrl }),
  };
  // Only wrap on the first HTTP information supplement; URL completion and duplicate supplementing use the original Error.
  const wrap = (merged.status !== undefined || merged.statusText !== undefined)
    && existing.status === undefined && existing.statusText === undefined;
  const message = merged.status === undefined || normalized.message.includes(`[HTTP ${merged.status}`)
    ? normalized.message
    : `${normalized.message} [HTTP ${merged.status}${merged.statusText !== undefined && merged.statusText.length > 0 ? ` ${merged.statusText}` : ''}]`;
  const enriched = wrap
    ? Object.assign(new Error(message, { cause: normalized }), { name: normalized.name })
    : normalized;

  if (enriched.message !== message) {
    enriched.message = message;
  }

  return Object.assign(enriched, merged);
}

/** Only share the in-progress detection; release the request after it ends, so that subsequent retries can read the new status. */
const pendingProbes = new Map<string, Promise<Pick<ResourceErrorDetails, 'status' | 'statusText'>>>();

/** Share probing for concurrent failures of the same URL; remove the task on success or failure. @param requestUrl Actual request URL */
function probeResourceStatus (requestUrl: string): Promise<Pick<ResourceErrorDetails, 'status' | 'statusText'>> {
  if (requestUrl.length === 0 || /^(data|blob|file):/i.test(requestUrl) || typeof globalThis.fetch !== 'function') {
    return Promise.resolve({});
  }
  const existing = pendingProbes.get(requestUrl);

  if (existing) {
    return existing;
  }
  const task = requestResourceStatus(requestUrl).finally(() => {
    pendingProbes.delete(requestUrl);
  });

  pendingProbes.set(requestUrl, task);

  return task;
}

/** Detect HTTP status; return an empty result when network or CORS restrictions prevent reading. @param requestUrl The actual request address. */
async function requestResourceStatus (requestUrl: string): Promise<Pick<ResourceErrorDetails, 'status' | 'statusText'>> {
  const request = async (method: 'HEAD' | 'GET'): Promise<Response> => {
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    const timeout = controller ? setTimeout(() => controller.abort(), RESOURCE_STATUS_PROBE_TIMEOUT) : undefined;

    try {
      const response = await globalThis.fetch(requestUrl, {
        credentials: 'same-origin',
        mode: 'cors',
        method,
        redirect: 'follow',
        signal: controller?.signal,
      });

      // Only read the response headers; GET returns the body immediately upon failure, without covering the HTTP status.
      try {
        void response.body?.cancel().catch(() => undefined);
      } catch {
        // Ignore exceptions related to locked response bodies and resource releases.
      }

      return response;
    } finally {
      if (timeout !== undefined) {
        clearTimeout(timeout);
      }
    }
  };

  try {
    let response = await request('HEAD');

    if (response.status === 405 || response.status === 501) {
      response = await request('GET');
    }
    if (response.ok || response.status <= 0) {
      return {};
    }

    return {
      status: response.status,
      ...(response.statusText ? { statusText: response.statusText } : {}),
    };
  } catch {
    // Do not follow a network-level HEAD failure with GET; preserve the original loading exception if any probe fails.
    return {};
  }
}

/**
 * When the media element fails to load, provide HTTP status information.
 * The `onerror` event on the Image/Video element does not expose 403/404 status codes, so a lightweight HEAD request is performed based on the failed URL.
 * Fall back to GET when HEAD is unsupported; return the original error if probing fails.
 */
export async function enrichResourceError (
  error: unknown,
  requestUrl: string,
  details: ResourceErrorDetails = {},
): Promise<Error & ResourceErrorDetails> {
  const existing = getResourceErrorDetails(error);
  const errorName = error != null && typeof error === 'object' && 'name' in error
    ? (error as { name?: unknown }).name
    : undefined;

  const status = errorName !== 'AbortError' && existing.status === undefined && existing.statusText === undefined
    ? await probeResourceStatus(requestUrl)
    : {};

  return createResourceError(error, {
    ...existing,
    ...status,
    ...details,
    requestUrl,
  });
}
