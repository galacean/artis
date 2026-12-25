import { getRecord, getString } from '../shared/values.js';

export type AgyExecutionError = Error & {
  code: string;
  retryable: boolean;
  upstreamCode?: unknown;
  details?: unknown;
}

const RETRYABLE_CODES = new Set(['AGY_TIMEOUT', 'AGY_RATE_LIMITED', 'AGY_UPSTREAM_UNAVAILABLE']);

export function agyError (code: string, message: string, options: { retryable?: boolean; cause?: unknown } = {}): AgyExecutionError {
  return Object.assign(new Error(message, { cause: options.cause }), { code, retryable: options.retryable ?? RETRYABLE_CODES.has(code) });
}

// Reference: OpenDesign b40f25a1c8, runtimes/auth.ts, run-failure-classification.ts,
// and runtimes/acp-service-failure.ts. A process exit number is not an HTTP status.
const HTTP_STATUS_CONTEXT = '(?:\\bhttp(?:[ /]?\\d(?:\\.\\d)?)?\\b|\\b(?:status|error|response)(?:[ _-]?code)?\\b|\\bcode(?=\\s*[:=#])|\\b(?:server|http)[ _-]?error\\b)[\\s:=#-]*';
const AUTH_FAILURE = new RegExp(`\\b(?:unauthori[sz]ed|unauthenticated|auth[ _-]?required|authentication (?:required|timed out)|not logged into antigravity|not (?:authenticated|logged[ _-]?in)|invalid[ _-]?(?:api[ _-]?)?key|missing[ _-]?credentials?|oauth token (?:has )?expired)\\b|${HTTP_STATUS_CONTEXT}401\\b`, 'i');
const HARD_QUOTA = /\b(?:quota (?:exceeded|reached|exhausted)|insufficient[ _-]?(?:quota|credits?|funds)|out of credits|usage limit|billing (?:hard )?limit)\b|RESOURCE_EXHAUSTED|DAILY_LIMIT_EXCEEDED/i;
const RATE_LIMIT = new RegExp(`\\b(?:rate[ _-]?limit(?:ed)?|too many requests)\\b|${HTTP_STATUS_CONTEXT}429\\b`, 'i');
const UPSTREAM_FAILURE = new RegExp(`\\b(?:overloaded(?:_error)?|service (?:is )?(?:temporarily )?unavailable|bad gateway|gateway timeout|internal server error|upstream (?:error|unavailable))\\b|${HTTP_STATUS_CONTEXT}5\\d\\d\\b`, 'i');

/** Classify deliberate failure evidence, not arbitrary agent/tool output. */
export function classifyAgyFailure (message: string): AgyExecutionError {
  const cause = message;

  if (/eligibility check failed|not eligible|not currently available in your location|you do not have a valid license|#3501/i.test(message)) {
    return agyError('AGY_ACCOUNT_UNAVAILABLE', `agy account cannot run this request: ${message.slice(0, 2_000)}`, { cause });
  }
  if (/\bupstream_provider_(?:unauthenticated|forbidden)\b/i.test(message)) {
    return agyError('AGY_UPSTREAM_UNAVAILABLE', 'The agy provider has a credential configuration error.', { retryable: false, cause });
  }
  if (AUTH_FAILURE.test(message) || /accounts\.google\.com\/o\/oauth2\/auth.*antigravity/i.test(message)) {
    return agyError('AGY_AUTH_REQUIRED', 'agy CLI requires authentication. Sign in with agy in a terminal and retry.', { cause });
  }
  // OpenDesign's run-failure-classification.ts distinguishes exhaustion from temporary throttling.
  if (HARD_QUOTA.test(message)) {
    return agyError('AGY_QUOTA_EXHAUSTED', 'The current agy model quota is exhausted. Wait for quota renewal or select another model.', { cause });
  }
  if (RATE_LIMIT.test(message)) {
    return agyError('AGY_RATE_LIMITED', 'The agy provider is temporarily rate limited. Retry later.', { cause });
  }
  if (UPSTREAM_FAILURE.test(message)) {
    return agyError('AGY_UPSTREAM_UNAVAILABLE', 'The agy provider is temporarily unavailable. Retry later.', { cause });
  }

  return agyError('AGY_EXECUTION_FAILED', `agy CLI could not complete the request: ${message.slice(0, 2_000)}`, { cause });
}

/** Read only diagnostic fields from this RPC frame; do not classify unrelated stderr or arbitrary data. */
function detailEvidence (value: unknown, seen = new Set<unknown>(), depth = 0): string[] {
  if (depth > 3 || seen.has(value)) { return []; }
  if (typeof value === 'string') { return [value.slice(0, 8_192)]; }
  if (Array.isArray(value)) {
    seen.add(value);

    return value.slice(0, 8).flatMap(item => detailEvidence(item, seen, depth + 1));
  }
  const record = getRecord(value);

  if (!record) { return []; }
  seen.add(record);
  const status = record.status ?? record.statusCode ?? record.status_code;
  const evidence = typeof status === 'number' && Number.isInteger(status) && status >= 100 && status < 600 ? [`HTTP ${status}`] : [];
  const code = getString(record.code);

  if (code !== undefined) { evidence.push(code.slice(0, 256)); }
  for (const key of ['message', 'error', 'errors', 'details', 'cause']) {
    evidence.push(...detailEvidence(record[key], seen, depth + 1));
  }

  return evidence;
}

/** Preserve upstream evidence and any specific AGY code before applying text fallbacks. */
export function classifyAgyRpcFailure (value: unknown): AgyExecutionError {
  const frame = getRecord(value);
  const data = getRecord(frame?.data);
  const nested = getRecord(data?.error);
  const message = getString(frame?.message) ?? 'ACP request failed.';
  const specificCode = [frame?.code, data?.code, nested?.code]
    .find((code): code is string => typeof code === 'string' && /^AGY_[A-Z_]+$/.test(code) && code !== 'AGY_EXECUTION_FAILED');
  const error = specificCode !== undefined
    ? agyError(specificCode, message)
    : classifyAgyFailure([message, ...detailEvidence(frame?.data)].join('\n').slice(0, 16_384));
  const retryable = nested?.retryable ?? data?.retryable ?? frame?.retryable;

  if (typeof retryable === 'boolean' && !['AGY_ACCOUNT_UNAVAILABLE', 'AGY_AUTH_REQUIRED', 'AGY_QUOTA_EXHAUSTED'].includes(error.code)) {
    error.retryable = retryable;
  }

  // Raw evidence stays on the error; it does not become a dump of provider data in user-facing text.
  if (error.code === 'AGY_EXECUTION_FAILED') { error.message = `agy CLI could not complete the request: ${message.slice(0, 2_000)}`; }
  error.cause = value;
  error.upstreamCode = frame?.code;
  error.details = frame?.data;

  return error;
}

/** Some agy builds send a service refusal banner as a successful ACP end_turn. */
export function classifyAgyRefusal (text: string): AgyExecutionError | undefined {
  const banner = text.trimStart().replace(/^⚠\uFE0F?\s*/, '').replace(/^error:\s*/i, '');

  if (/^(?:you do not have a valid license\b|eligibility check failed\b|authentication (?:required|timed out)\b|you are not logged into antigravity\b)/i.test(banner)) {
    const error = classifyAgyFailure(banner);

    error.cause = text;

    return error;
  }

  return undefined;
}
