import { createHash, randomBytes } from 'node:crypto';
import { HTTPError } from '../http/errors.js';

type RunIdentity = Pick<ToolGrant, 'runId' | 'projectId' | 'conversationId'>;

/** Limit the tools that are allowed to be called by the task token. */
export type ToolScope = 'package:write' | 'project:read' | 'project:fetch' | 'canvas:inspect' | 'canvas:propose' | 'canvas:render' | 'canvas:export' | 'media:generate' | 'media:wait' | 'media:repoll' | `${string}:read` | `${string}:write` | 'creative:read' | 'creative:write' | 'interaction:request'
export type ToolGrant = { runId: string; projectId: string; conversationId?: string; scopes: ToolScope[] }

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

/** RunService revokes grants when a run ends, including cancellation and suspension. */
export class ToolTokenStore {
  constructor(private readonly onRestrict?: (runId: string, scopes: readonly ToolScope[]) => void) {}

  private readonly grants = new Map<string, ToolGrant>();

  mint (runId: string, projectId: string, conversationId?: string, scopes: readonly ToolScope[] = ALL_TOOL_SCOPES): { token: string; grant: ToolGrant } {
    // Reject old positional calls from JavaScript hosts before they can silently lose scope restrictions.
    if (arguments.length > 4 || (conversationId !== undefined && typeof conversationId !== 'string') || !Array.isArray(scopes)) {
      throw new TypeError('Expected mint(runId, projectId, conversationId?, scopes?).');
    }
    const token = `artis_tt_${randomBytes(32).toString('base64url')}`;
    const grant: ToolGrant = {
      runId,
      projectId,
      ...(conversationId !== undefined ? { conversationId } : {}),
      scopes: Array.from<ToolScope>(scopes),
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
    return token === undefined ? undefined : this.grants.get(this.hash(token));
  }

  requireGrant (token: string | undefined, run?: RunIdentity): ToolGrant {
    const grant = this.validateAny(token);

    if (grant === undefined) { throw new HTTPError(401, 'TOOL_TOKEN_INVALID', 'A valid run-scoped tool token is required.'); }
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
