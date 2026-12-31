import { createHash, randomBytes } from 'node:crypto';
import { HTTPError } from '../http/errors.js';

const DEFAULT_TOOL_TOKEN_TTL_MS = 2 * 60 * 60_000;

type RunIdentity = Pick<ToolGrant, 'runId' | 'projectId' | 'conversationId'>;

export function toolTokenLifetime (ms: number = DEFAULT_TOOL_TOKEN_TTL_MS): number {
  if (!Number.isSafeInteger(ms) || ms <= 0 || ms > 2_147_483_647) {
    throw new RangeError('Tool token lifetime must be a positive integer in milliseconds up to 2147483647.');
  }

  return ms;
}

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
export function resolveRunToolScopes (toolTokens: ToolTokenStore | undefined, token: string | undefined, run?: RunIdentity): readonly ToolScope[] {
  if (!toolTokens) {
    return ALL_TOOL_SCOPES;
  }

  return toolTokens.requireGrant(token, run).scopes;
}

/** Run credentials have an absolute deadline. Neither discovery nor tool calls extend it. */
export class ToolTokenStore {
  constructor(private readonly onRestrict?: (runId: string, scopes: readonly ToolScope[]) => void) {}

  private readonly grants = new Map<string, ToolGrant>();

  mint (runId: string, projectId: string, ttlMs = DEFAULT_TOOL_TOKEN_TTL_MS, conversationId?: string, scopes?: readonly ToolScope[]): { token: string; grant: ToolGrant } {
    const token = `artis_tt_${randomBytes(32).toString('base64url')}`;
    const grant: ToolGrant = {
      runId,
      projectId,
      ...(conversationId ? { conversationId } : {}),
      scopes: [...(scopes ?? ALL_TOOL_SCOPES)],
      expiresAt: Date.now() + toolTokenLifetime(ttlMs),
    };

    this.grants.set(this.hash(token), grant);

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
    const grant = token === undefined ? undefined : this.grants.get(this.hash(token));

    return grant !== undefined && Date.now() < grant.expiresAt ? grant : undefined;
  }

  requireGrant (token: string | undefined, run?: RunIdentity): ToolGrant {
    const grant = token === undefined ? undefined : this.grants.get(this.hash(token));

    if (!grant) { throw new HTTPError(401, 'TOOL_TOKEN_INVALID', 'A valid run-scoped tool token is required.'); }
    if (Date.now() >= grant.expiresAt) {
      throw new HTTPError(401, 'TOOL_TOKEN_EXPIRED', 'The run tool token has expired.');
    }
    if (run && grant.projectId !== run.projectId) {
      throw new HTTPError(403, 'PROJECT_MISMATCH', 'The tool grant belongs to another project.');
    }
    if (run && (grant.runId !== run.runId || (grant.conversationId !== undefined && grant.conversationId !== run.conversationId))) {
      throw new HTTPError(403, 'TOOL_TOKEN_INVALID', 'The tool grant belongs to another run or conversation.');
    }

    return grant;
  }

  restrictRun (runId: string, scopes: readonly ToolScope[]): void {
    for (const grant of this.grants.values()) {
      if (grant.runId === runId) {
        grant.scopes = grant.scopes.filter(scope => scopes.includes(scope));
        this.onRestrict?.(runId, grant.scopes);
      }
    }
  }

  revokeRun (runId: string): void {
    for (const [key, grant] of this.grants) {
      if (grant.runId === runId) {
        this.grants.delete(key);
      }
    }
  }

  private hash (token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
