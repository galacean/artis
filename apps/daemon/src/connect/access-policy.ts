import { json } from 'express';
import type { Request, RequestHandler } from 'express';
import { MCP_PATH, CONNECT_PROTOCOL_VERSION, isLoopbackHostname } from '@galacean/artis-app-protocol';
import { HTTPError } from '@galacean/artis-app-server';
import type { ToolTokenStore } from '@galacean/artis-app-server/tools';
import { isLoopbackAddress } from '../http/local-request-guard.js';
import type { ConnectSessions } from './sessions.js';

function token(request: Request): string {
  const value = request.header('authorization');

  return value?.startsWith('Bearer ') === true ? value.slice(7) : '';
}

/** URLs without a bearer are useful to img/video/iframe, never to project APIs. */
export function isConnectResourcePath(path: string): boolean {
  return /^\/v1\/document-previews\/[A-Za-z0-9_-]{43}\/[a-f0-9]{64}\/files\//.test(path)
    || /^\/v1\/projects\/[A-Za-z0-9_-]+\/resources\/[a-f0-9]{64}$/.test(path)
    || /^\/v1\/projects\/[A-Za-z0-9_-]+\/code-workspaces\/[A-Za-z0-9_-]+\/runtime\/__artis\/(?:g\/g-[a-f0-9]{32}\/files\/(?:output|references)\/|files\/(?:output|references)\/)/.test(path);
}

export function createConnectAccessPolicy(options: {
  sessions: ConnectSessions;
  toolTokens: ToolTokenStore;
  serviceURL(): string;
  version: string;
}): RequestHandler {
  const { sessions, toolTokens } = options;
  const parse = json({ limit: '4kb' });

  return (request, response, next): void => {
    try {
      const host = new URL(`http://${request.headers.host ?? ''}`);

      if (!isLoopbackAddress(request.socket.remoteAddress) || !isLoopbackHostname(host.hostname)) {
        throw new HTTPError(403, 'CONNECT_LOOPBACK_ONLY', 'The connector only accepts loopback connections.');
      }
      const origin = request.header('origin');
      const credential = token(request);
      const read = /^\/_artis\/connect\/([A-Za-z0-9_-]{43})(\/.*)$/.exec(request.path);

      if (read) {
        if (!sessions.canRead(read[1])) { throw new HTTPError(401, 'CONNECT_SESSION_EXPIRED', 'The local connection expired. Run artis-connect again.'); }
        const search = request.url.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';

        request.url = read[2] + search;
        request.originalUrl = request.url;
      }
      const nativeResource = read !== null && credential === '' && (['GET', 'HEAD'].includes(request.method) || request.method === 'OPTIONS' && request.path.startsWith('/v1/document-previews/')) && isConnectResourcePath(request.path);

      if (origin !== undefined && origin !== sessions.appOrigin && !(origin === 'null' && nativeResource)) {
        throw new HTTPError(403, 'CONNECT_ORIGIN_DENIED', 'This App origin is not paired with the connector.');
      }
      response.setHeader('Vary', 'Origin');
      response.setHeader('Referrer-Policy', 'no-referrer');
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Last-Event-ID, Range, If-None-Match, X-Artis-Workspace-Token, X-Artis-Conversation-Id, X-Artis-Project-Id, X-Expected-Hash');
      if (origin !== undefined) { response.setHeader('Access-Control-Allow-Origin', origin); }
      if (request.method === 'OPTIONS') {
        response.status(204).end();

        return;
      }
      if (request.path === '/v1/connect/info' && request.method === 'GET') {
        response.json({ protocolVersion: CONNECT_PROTOCOL_VERSION, instanceId: sessions.instanceId, namespace: sessions.namespace, appOrigin: sessions.appOrigin, version: options.version });

        return;
      }
      if (request.path === '/v1/connect/tickets' && request.method === 'POST') {
        if (origin !== undefined || !sessions.controls(credential)) { throw new HTTPError(401, 'CONNECT_CONTROL_REQUIRED', 'Only the local launcher can issue invitations.'); }
        response.json({ ticket: sessions.issue(), protocolVersion: CONNECT_PROTOCOL_VERSION });

        return;
      }
      if (request.path === '/v1/connect/runtimes' && request.method === 'GET' && origin === undefined && sessions.controls(credential)) {
        request.url = '/v1/runtimes';
        request.originalUrl = request.url;
        next();

        return;
      }
      if (request.path === '/v1/connect/pair' && request.method === 'POST') {
        if (origin !== sessions.appOrigin) { throw new HTTPError(403, 'CONNECT_ORIGIN_DENIED', 'Pairing must be initiated by the configured App.'); }
        parse(request, response, error => {
          if (error !== undefined && error !== null) {
            next(error);

            return;
          }
          try {
            const body = request.body as { ticket?: unknown; protocolVersion?: unknown } | undefined;

            if (typeof body?.ticket !== 'string') { throw new HTTPError(400, 'CONNECT_INVITATION_INVALID', 'A pairing invitation is required.'); }
            response.json(sessions.pair(body.ticket, origin, body.protocolVersion, options.serviceURL()));
          } catch (failure) { next(failure); }
        });

        return;
      }
      if (sessions.authenticate(credential, origin)) {
        if (request.path === '/v1/connect/session' && request.method === 'GET') {
          response.json({ protocolVersion: CONNECT_PROTOCOL_VERSION, instanceId: sessions.instanceId, namespace: sessions.namespace });
        } else if (request.path === '/v1/connect/disconnect' && request.method === 'POST') {
          sessions.revoke(credential);
          response.status(204).end();
        } else { next(); }

        return;
      }
      if (credential !== '') {
        if (request.path === MCP_PATH && request.method === 'POST') {
          toolTokens.requireGrant(credential);
          next();

          return;
        }
        throw new HTTPError(401, 'CONNECT_SESSION_EXPIRED', 'The local connection expired. Run artis-connect again.');
      }
      if (nativeResource) {
        response.locals.artisResourceOnly = true;
        next();

        return;
      }
      throw new HTTPError(401, 'CONNECT_PAIRING_REQUIRED', 'Pair this App with artis-connect before accessing local projects.');
    } catch (error) { next(error); }
  };
}
