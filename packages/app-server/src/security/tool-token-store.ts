import { createHash, randomBytes } from 'node:crypto';

/** Limit the tools that are allowed to be called by the task token. */
export type ToolScope = 'package:write' | 'project:read' | 'project:fetch' | 'canvas:inspect' | 'canvas:propose' | 'canvas:render' | 'canvas:export' | 'media:generate' | 'media:wait' | 'media:repoll' | `${string}:read` | `${string}:write` | 'creative:read' | 'creative:write' | 'interaction:request'
export type ToolGrant = { runId: string; projectId: string; conversationId?: string; scopes: ToolScope[]; expiresAt: number }

export const ALL_TOOL_SCOPES: readonly ToolScope[] = [
  'package:write', 'project:read', 'project:fetch', 'canvas:inspect', 'canvas:propose', 'canvas:render', 'canvas:export', 'media:wait',
  'creative:read', 'creative:write', 'interaction:request',
];

export function extractBearerToken (authorization: string | undefined): string | undefined {
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) {
    return undefined;
  }

  return authorization.slice('Bearer '.length) || undefined;
}

/** Determine the scope of the available tools based on task information. */
export function resolveRunToolScopes (toolTokens: ToolTokenStore | undefined, token: string | undefined): readonly ToolScope[] {
  if (!toolTokens) {
    return ALL_TOOL_SCOPES;
  }
  const grant = toolTokens.validateAny(token);

  return grant ? grant.scopes : [];
}

/** Invoke credentials and scope for task management tools. */
export class ToolTokenStore {
  constructor(private readonly onRestrict?: (runId: string, scopes: readonly ToolScope[]) => void) {}

  private readonly grants = new Map<string, { grant: ToolGrant; ttlMs: number }>();

  mint (runId: string, projectId: string, ttlMs = 15 * 60_000, conversationId?: string, scopes?: readonly ToolScope[]): { token: string; grant: ToolGrant } {
    const token = `artis_tt_${randomBytes(32).toString('base64url')}`;
    const grant: ToolGrant = {
      runId,
      projectId,
      ...(conversationId ? { conversationId } : {}),
      scopes: [...(scopes ?? ALL_TOOL_SCOPES)],
      expiresAt: Date.now() + ttlMs,
    };

    this.grants.set(this.hash(token), { grant, ttlMs });

    return { token, grant };
  }

  validate (token: string | undefined, scope: ToolScope): ToolGrant | undefined {
    const grant = this.validateAny(token);

    if (!grant || !grant.scopes.includes(scope)) {
      return undefined;
    }

    return grant;
  }

  validateAny (token: string | undefined): ToolGrant | undefined {
    if (!token) {
      return undefined;
    }
    const key = this.hash(token);
    const entry = this.grants.get(key);
    const grant = entry?.grant;

    if (!grant || grant.expiresAt <= Date.now()) {
      if (grant?.expiresAt && grant.expiresAt <= Date.now()) {
        this.grants.delete(key);
      }

      return undefined;
    }

    grant.expiresAt = Date.now() + entry.ttlMs;

    return grant;
  }

  restrictRun (runId: string, scopes: readonly ToolScope[]): void {
    for (const { grant } of this.grants.values()) {
      if (grant.runId === runId) {
        grant.scopes = grant.scopes.filter(scope => scopes.includes(scope));
        this.onRestrict?.(runId, grant.scopes);
      }
    }
  }

  revokeRun (runId: string): void {
    for (const [key, { grant }] of this.grants) {
      if (grant.runId === runId) {
        this.grants.delete(key);
      }
    }
  }

  private hash (token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
