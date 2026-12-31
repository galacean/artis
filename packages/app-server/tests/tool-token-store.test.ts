import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveRunToolScopes, ToolTokenStore } from '../src/security/tool-token-store.js';

describe('run tool grants', () => {
  const identity = { runId: 'run', projectId: 'project', conversationId: 'chat' };

  afterEach(() => { vi.useRealTimers(); });

  it('keeps a run grant usable without idle renewal until revoked', () => {
    vi.useFakeTimers();
    const tokens = new ToolTokenStore();
    const { token, grant } = tokens.mint('run', 'project', undefined, 'chat', ['slides:write', 'project:read']);

    expect(grant.expiresAt).toBeUndefined();
    vi.advanceTimersByTime(3 * 60 * 60_000);
    expect(resolveRunToolScopes(tokens, token, identity)).toContain('slides:write');
    expect(tokens.validate(token, 'project:read')).toBeDefined();
    tokens.revokeRun('run');
    expect(tokens.validateAny(token)).toBeUndefined();
  });

  it('distinguishes an explicitly timed-out token from a missing tool scope', () => {
    vi.useFakeTimers();
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run', 'project', 1_000, 'chat', ['project:read']);

    vi.advanceTimersByTime(1_000);
    expect(() => resolveRunToolScopes(tokens, token, identity)).toThrow(expect.objectContaining({ code: 'TOOL_TOKEN_EXPIRED' }));
    expect(tokens.validateAny(token)).toBeUndefined();
  });

  it.each([0, -1, NaN, Infinity, 1.5])('rejects an invalid lifetime of %s ms', ttl => {
    expect(() => new ToolTokenStore().mint('run', 'project', ttl)).toThrow(RangeError);
  });

  it('binds runtime calls to the grant and honors scope reduction and revocation', () => {
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run', 'project', undefined, 'chat', ['project:read', 'slides:write']);

    for (const key of ['projectId', 'runId', 'conversationId']) {
      expect(() => resolveRunToolScopes(tokens, token, { ...identity, [key]: 'other' })).toThrow(expect.objectContaining({
        code: key === 'projectId' ? 'PROJECT_MISMATCH' : 'TOOL_TOKEN_INVALID',
      }));
    }
    tokens.restrictRun('run', ['project:read']);
    expect(resolveRunToolScopes(tokens, token, identity)).toEqual(['project:read']);
    tokens.revokeRun('run');
    expect(() => resolveRunToolScopes(tokens, token, identity)).toThrow(expect.objectContaining({ code: 'TOOL_TOKEN_INVALID' }));
  });
});
