import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveRunToolScopes, ToolTokenStore } from '../src/security/tool-token-store.js';

describe('run tool grants', () => {
  const identity = { runId: 'run', projectId: 'project', conversationId: 'chat' };

  afterEach(() => { vi.useRealTimers(); });

  it('survives long periods without host tools and never slides past two hours', () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const tokens = new ToolTokenStore();
    const { token, grant } = tokens.mint('run', 'project', undefined, 'chat', ['slides:write', 'project:read']);

    expect(grant.expiresAt).toBe(7_200_000);
    for (const time of [969_066, 7_199_999]) {
      vi.setSystemTime(time);
      expect(resolveRunToolScopes(tokens, token, identity)).toContain('slides:write');
      expect(tokens.validate(token, 'project:read')).toBeDefined();
    }
    vi.setSystemTime(7_200_000);
    expect(tokens.validateAny(token)).toBeUndefined();
    expect(() => resolveRunToolScopes(tokens, token, identity)).toThrow(expect.objectContaining({ code: 'TOOL_TOKEN_EXPIRED' }));
  });

  it.each([0, -1, NaN, Infinity, 1.5, 2_147_483_648])('rejects an invalid lifetime of %s ms', ttl => {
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
