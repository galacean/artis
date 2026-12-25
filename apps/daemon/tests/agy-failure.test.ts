import { describe, expect, it } from 'vitest';
import { classifyAgyFailure, classifyAgyRefusal, classifyAgyRpcFailure } from '../src/runtimes/agy/failure.js';

describe('agy failure evidence', () => {
  it.each([
    'process exited with code 401', 'process exited with code 429', 'read 502 bytes', 'request took 503ms',
    'checking quota', 'quota check passed',
  ])('does not infer a provider failure from incidental text: %s', text => {
    expect(classifyAgyFailure(text)).toMatchObject({ code: 'AGY_EXECUTION_FAILED', retryable: false });
  });

  it.each([
    'HTTP 401 Unauthorized', 'Authentication required. Please visit the URL to log in.',
    'Error: authentication timed out.', 'You are not logged into Antigravity.',
  ])('recognizes agy authentication failures: %s', text => {
    expect(classifyAgyFailure(text)).toMatchObject({ code: 'AGY_AUTH_REQUIRED', retryable: false });
  });

  it.each(['RESOURCE_EXHAUSTED: Individual quota reached.', 'quota exceeded', 'insufficient_quota'])('requires a quota remedy instead of immediate retry: %s', text => {
    expect(classifyAgyFailure(text)).toMatchObject({ code: 'AGY_QUOTA_EXHAUSTED', retryable: false });
  });

  it.each(['HTTP 429', 'status code 429', 'Too many requests', 'rate limit exceeded'])('permits retry for temporary throttling: %s', text => {
    expect(classifyAgyFailure(text)).toMatchObject({ code: 'AGY_RATE_LIMITED', retryable: true });
  });

  it.each(['HTTP 503', 'status: 502', 'Service temporarily unavailable'])('permits retry for upstream availability failures: %s', text => {
    expect(classifyAgyFailure(text)).toMatchObject({ code: 'AGY_UPSTREAM_UNAVAILABLE', retryable: true });
  });

  it('preserves an explicitly classified RPC failure and its original evidence', () => {
    const frame = { code: -32000, message: 'Do not infer auth from this quoted example: HTTP 401.', data: { code: 'AGY_MODEL_UNAVAILABLE', retryable: false } };
    const error = classifyAgyRpcFailure(frame);

    expect(error).toMatchObject({ code: 'AGY_MODEL_UNAVAILABLE', retryable: false, upstreamCode: -32000 });
    expect(error.message).toBe(frame.message);
    expect(error.cause).toBe(frame);
    expect(error.details).toBe(frame.data);
  });

  it('uses nested provider evidence without dumping unrelated data into the message', () => {
    const frame = { code: -32000, message: 'Internal error', data: { error: { status: 503, message: 'Service unavailable' }, unrelated: 'not user-facing' } };

    expect(classifyAgyRpcFailure(frame)).toMatchObject({ code: 'AGY_UPSTREAM_UNAVAILABLE', retryable: true });
    expect(classifyAgyRpcFailure(frame).message).not.toContain('not user-facing');
    expect(classifyAgyRpcFailure({ message: 'Internal error', data: { unrelated: 'HTTP 401' } }).code).toBe('AGY_EXECUTION_FAILED');
  });

  it('distinguishes provider credential configuration faults from a missing CLI login', () => {
    expect(classifyAgyRpcFailure({ message: 'Upstream credentials are invalid', data: { code: 'upstream_provider_unauthenticated' } })).toMatchObject({ code: 'AGY_UPSTREAM_UNAVAILABLE', retryable: false });
  });

  it('honors upstream retry hints while keeping quota exhaustion non-retryable', () => {
    expect(classifyAgyRpcFailure({ message: 'HTTP 429', data: { retryable: false } })).toMatchObject({ code: 'AGY_RATE_LIMITED', retryable: false });
    expect(classifyAgyRpcFailure({ message: 'Individual quota reached', data: { retryable: true } })).toMatchObject({ code: 'AGY_QUOTA_EXHAUSTED', retryable: false });
  });

  it('tolerates cyclic or non-JSON diagnostic data', () => {
    const data: Record<string, unknown> = { status: 429, value: 1n };

    data.details = data;
    expect(classifyAgyRpcFailure({ message: 'Internal error', data })).toMatchObject({ code: 'AGY_RATE_LIMITED', retryable: true });
  });

  it('recognizes a service refusal banner while leaving ordinary replies alone', () => {
    expect(classifyAgyRefusal('\n⚠ You do not have a valid license of this product. (#3501)')).toMatchObject({ code: 'AGY_ACCOUNT_UNAVAILABLE', retryable: false });
    expect(classifyAgyRefusal('Error: authentication timed out.')).toMatchObject({ code: 'AGY_AUTH_REQUIRED', retryable: false });
    expect(classifyAgyRefusal('The documentation explains authentication and quota.')).toBeUndefined();
    expect(classifyAgyRefusal('{"response":"Error #3501 means no valid license","proposal":null}')).toBeUndefined();
  });
});
