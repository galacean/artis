import { describe, expect, it } from 'vitest';
import type { HTTPError } from '@galacean/artis-app-server/http/errors';
import { ToolTokenStore } from '@galacean/artis-app-server/security/tool-token-store';
import {
  assertLocalRequest,
  createLocalRequestGuardOptions,
  isLoopbackAddress,
} from '../../src/http/local-request-guard.js';
import type { LocalRequest } from '../../src/http/local-request-guard.js';

function request (overrides: Partial<LocalRequest> = {}): LocalRequest {
  return {
    headers: { host: '127.0.0.1:4000', origin: 'http://localhost:3001' },
    method: 'GET',
    path: '/v1/projects',
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  };
}

function errorCode (fn: () => void): string | undefined {
  try {
    fn();

    return undefined;
  } catch (error) {
    return (error as HTTPError).code;
  }
}

describe('local daemon request guard', () => {
  it('accepts loopback peers and an explicitly allowed origin', () => {
    expect(() => assertLocalRequest(request(), createLocalRequestGuardOptions())).not.toThrow();
  });

  it('rejects non-loopback hosts and disallowed browser origins', () => {
    expect(() => assertLocalRequest(request({ headers: { host: 'example.com', origin: 'http://localhost:3001' } }), createLocalRequestGuardOptions())).toThrow('Host header');
    expect(() => assertLocalRequest(request({ headers: { host: '127.0.0.1', origin: 'https://example.com' } }), createLocalRequestGuardOptions())).toThrow('Origin header');
  });

  it('accepts a restricted single-scope run token for non-loopback MCP requests', () => {
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run-1', 'project-1');

    tokens.restrictRun('run-1', ['ui:write']);
    const guarded = createLocalRequestGuardOptions(undefined, tokens);

    expect(() => assertLocalRequest(request({
      headers: { host: '192.168.1.5:4000', authorization: `Bearer ${token}` },
      method: 'POST', path: '/v1/mcp',
      socket: { remoteAddress: '192.168.1.5' },
    }), guarded)).not.toThrow();
  });

  it.each([
    { method: 'GET', path: '/v1/projects' },
    { method: 'POST', path: '/v1/projects' },
    { method: 'GET', path: '/v1/media/models' },
    { method: 'GET', path: '/v1/media/config' },
    { method: 'GET', path: '/v1/mcp' },
  ])('rejects run-token access to $method $path from a remote peer', ({ method, path }) => {
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run-1', 'project-1');
    const guarded = createLocalRequestGuardOptions(undefined, tokens);

    expect(errorCode(() => assertLocalRequest(request({
      headers: { host: '192.168.1.5:4000', authorization: `Bearer ${token}` },
      method, path, socket: { remoteAddress: '192.168.1.5' },
    }), guarded))).toBe('NON_LOOPBACK_PEER');
  });

  it.each([undefined, 'Bearer artis_tt_deadbeef'])('rejects a remote MCP request without valid authorization (%s)', authorization => {
    expect(errorCode(() => assertLocalRequest(request({
      headers: { host: '192.168.1.5:4000', authorization },
      method: 'POST', path: '/v1/mcp', socket: { remoteAddress: '192.168.1.5' },
    }), createLocalRequestGuardOptions(undefined, new ToolTokenStore())))).toBe('NON_LOOPBACK_PEER');
  });

  it('rejects a disallowed browser origin even with a valid MCP token', () => {
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run-1', 'project-1');

    expect(errorCode(() => assertLocalRequest(request({
      headers: { host: '127.0.0.1:4000', origin: 'http://evil.example:4000', authorization: `Bearer ${token}` },
      method: 'POST', path: '/v1/mcp',
    }), createLocalRequestGuardOptions(undefined, tokens)))).toBe('INVALID_ORIGIN');
  });

  it('recognizes IPv4 and IPv6 loopback addresses only', () => {
    expect(isLoopbackAddress('127.0.0.2')).toBe(true);
    expect(isLoopbackAddress('::1')).toBe(true);
    expect(isLoopbackAddress('10.0.0.1')).toBe(false);
  });
});
