import { MCP_PATH } from '@galacean/artis-app-protocol';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { urlencoded } from 'express';
import { HTTPError } from './errors.js';
import type { AppServerOptions } from '../server.js';

/** Create an access policy for an independent development environment based on tokens and source lists. The key must be at least 32 characters long. Multi-user services should provide their own identity and project authorization policies. */
export function createTokenAccessPolicy(secret: string, origins: string[]): AppServerOptions['accessPolicy'] {
  if (secret.length < 32) {
    throw new Error('ARTIS_BACKEND_ACCESS_TOKEN must contain at least 32 characters.');
  }
  const digest = (text: string): Buffer => createHash('sha256').update(text).digest();
  const expected = digest(secret);
  const session = createHmac('sha256', secret).update('artis-browser-session').digest('hex');
  const expectedSession = digest(session);

  return ({ toolTokens }) =>
    (request, response, next) => {
      const origin = request.headers.origin;

      if (origin && !origins.includes(origin)) {
        next(new HTTPError(403, 'INVALID_ORIGIN', 'Origin is not allowed.'));

        return;
      }
      if (origin) {
        response.setHeader('Access-Control-Allow-Origin', origin);
        response.setHeader('Access-Control-Allow-Credentials', 'true');
        response.setHeader('Vary', 'Origin');
      }
      response.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization, X-Artis-Workspace-Token, Content-Type, Last-Event-ID, X-Artis-Project-Id, X-Artis-Conversation-Id, X-Expected-Hash',
      );
      response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
      if (request.method === 'OPTIONS') {
        response.status(204).end();

        return;
      }
      const setSession = (): void => {
        response.cookie('artis_session', session, {
          httpOnly: true,
          sameSite: 'lax',
          secure: request.secure,
          path: '/',
          maxAge: 8 * 60 * 60 * 1000,
        });
      };

      if (request.path === '/login' && request.method === 'GET') {
        response
          .type('html')
          .send(
            '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>连接 Artis 服务</title><form method="post"><label>服务访问凭据 <input name="accessToken" type="password" required autocomplete="current-password"></label><button>连接</button></form></html>',
          );

        return;
      }
      if (request.path === '/login' && request.method === 'POST') {
        urlencoded({ extended: false, limit: '2kb' })(request, response, error => {
          if (error) {
            next(error);

            return;
          }
          const form: unknown = request.body;
          const submitted = form !== null && typeof form === 'object' ? (form as Record<string, unknown>).accessToken : undefined;
          const token = typeof submitted === 'string' ? submitted : '';

          if (!timingSafeEqual(digest(token), expected)) {
            response.status(401).send('访问凭据不正确。');

            return;
          }
          setSession();
          response
            .type('html')
            .send(
              '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>已连接</title><p>已连接，可以返回画布。</p></html>',
            );
        });

        return;
      }
      const bearer = request.headers.authorization?.replace(/^Bearer /, '');
      const cookie = request.headers.cookie
        ?.split(';')
        .map(value => value.trim())
        .find(value => value.startsWith('artis_session='))
        ?.slice('artis_session='.length);
      const authorized =
        (bearer && timingSafeEqual(digest(bearer), expected)) || (cookie && timingSafeEqual(digest(cookie), expectedSession));

      if (authorized) {
        // Same-origin media elements and document frames use the host session cookie.
        if (bearer === secret) {
          setSession();
        }
        next();

        return;
      }
      if (request.path === MCP_PATH && request.method === 'POST' && bearer !== undefined) {
        toolTokens.requireGrant(bearer);
        next();

        return;
      }

      next(new HTTPError(401, 'AUTHENTICATION_REQUIRED', 'A valid service session is required.'));
    };
}
