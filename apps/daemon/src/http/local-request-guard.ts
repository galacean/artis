import { localWebOrigins, MCP_PATH } from '@galacean/artis-app-protocol';
import { isIP } from 'node:net';
import type { IncomingHttpHeaders } from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import { HTTPError } from '@galacean/artis-app-server';
import type { ToolTokenStore } from '@galacean/artis-app-server/tools';
import { LOCAL_HOST_DEFAULTS } from '../defaults.js';

export type LocalRequestGuardOptions = {
  allowedOrigins: readonly string[];
  // Run tokens can admit POST /v1/mcp from sandbox peers. The MCP router checks
  // tool scopes; these tokens cannot authorize project or configuration APIs.
  toolTokenValidator?: (authorization: string | undefined, path: string) => boolean;
}

export type LocalRequest = {
  headers: IncomingHttpHeaders;
  method: string;
  path: string;
  socket: { remoteAddress?: string };
}

const DEFAULT_ALLOWED_ORIGINS = localWebOrigins(LOCAL_HOST_DEFAULTS.webPort);

function bearerToken (authorization: string | undefined): string | undefined {
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) {
    return undefined;
  }

  return authorization.slice('Bearer '.length) || undefined;
}

export function createLocalRequestGuardOptions (
  allowedOrigins = DEFAULT_ALLOWED_ORIGINS,
  toolTokens?: ToolTokenStore,
): LocalRequestGuardOptions {
  return {
    allowedOrigins,
    toolTokenValidator: toolTokens
      ? authorization => {
        const token = bearerToken(authorization);

        return Boolean(toolTokens.validateAny(token));
      }
      : undefined,
  };
}

export function isLoopbackAddress (address: string | undefined): boolean {
  if (!address) {
    return false;
  }
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, '');

  if (normalized.startsWith('::ffff:')) {
    return isLoopbackAddress(normalized.slice('::ffff:'.length));
  }

  return normalized === '::1'
    || normalized === '0:0:0:0:0:0:0:1'
    || (isIP(normalized) === 4 && normalized.startsWith('127.'));
}

function isLoopbackHost (host: string | undefined): boolean {
  if (!host) {
    return false;
  }
  try {
    const parsed = new URL(`http://${host}`);
    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

    return hostname === 'localhost' || isLoopbackAddress(hostname);
  } catch {
    return false;
  }
}

function isAllowedOrigin (origin: string, allowedOrigins: readonly string[]): boolean {
  try {
    const parsed = new URL(origin);

    return (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      && isLoopbackHost(parsed.host)
      && allowedOrigins.includes(parsed.origin);
  } catch {
    return false;
  }
}

export function assertLocalRequest (request: LocalRequest, options: LocalRequestGuardOptions): void {
  // A valid scoped tool token authorizes requests that arrive from a
  // non-loopback peer / with a non-loopback Host header (the codex runtime's
  // sandboxed child targets the daemon on a non-loopback address). Anonymous
  // non-loopback clients are still rejected below.
  const authenticated = request.path === MCP_PATH && request.method === 'POST'
    && options.toolTokenValidator?.(request.headers.authorization, request.path) === true;

  if (!isLoopbackAddress(request.socket.remoteAddress)) {
    if (!authenticated) {
      throw new HTTPError(403, 'NON_LOOPBACK_PEER', 'Only loopback clients may access this daemon.');
    }
  }
  if (!isLoopbackHost(request.headers.host)) {
    if (!authenticated) {
      throw new HTTPError(403, 'INVALID_HOST', 'The Host header must target loopback.');
    }
  }
  const origin = request.headers.origin;

  if (origin && !isAllowedOrigin(origin, options.allowedOrigins)) {
    throw new HTTPError(403, 'INVALID_ORIGIN', 'The Origin header is not allowed to access this daemon.');
  }
}

export function requireLocalRequest (options: LocalRequestGuardOptions) {
  return (request: Request, response: Response, next: NextFunction): void => {
    try {
      assertLocalRequest(request, options);
      const origin = request.headers.origin;

      response.setHeader('Vary', 'Origin');
      response.setHeader('Access-Control-Allow-Credentials', 'true');
      response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, X-Artis-Workspace-Token, Content-Type, Last-Event-ID, X-Artis-Conversation-Id, X-Artis-Project-Id, X-Expected-Hash');
      response.setHeader('Access-Control-Max-Age', '600');
      if (origin) {
        response.setHeader('Access-Control-Allow-Origin', origin);
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
