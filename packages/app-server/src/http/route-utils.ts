import type { NextFunction, Request } from 'express';
import { ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import { HTTPError } from './errors.js';
import { InvalidProjectIdError } from '../storage/project-directory.js';

export const CONVERSATION_HEADER = 'x-artis-conversation-id';

export function parsePageInteger (value: unknown, name: string, maximum = Number.MAX_SAFE_INTEGER): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > maximum) {
    throw new HTTPError(400, 'INVALID_PAGE_PARAMETER', `${name} must be a bounded non-negative integer.`);
  }

  return Number(value);
}

export function requireConversationId (request: Request): string {
  const value = request.header(CONVERSATION_HEADER);

  if (!value || value.length > 256) {
    throw new HTTPError(400, 'CONVERSATION_ID_REQUIRED', `Request header ${CONVERSATION_HEADER} is required.`);
  }

  return value;
}

/** @hidden */
export function requirePathParameter (value: string | string[], name: string): string {
  const normalized = Array.isArray(value) ? value[0] : value;

  if (!normalized) {
    throw new HTTPError(400, 'INVALID_ROUTE_PARAMETER', `Route parameter ${name} is required.`);
  }

  return normalized;
}

export function normalizeRouteError (error: unknown): unknown {
  if (error instanceof ProtocolValidationError) {
    return new HTTPError(400, 'INVALID_PROTOCOL_PAYLOAD', error.message);
  }
  if (error instanceof InvalidProjectIdError) {
    return new HTTPError(400, 'INVALID_PROJECT_ID', error.message);
  }

  return error;
}

export function asyncRoute (handler: (request: Request) => Promise<void>): (request: Request, _response: unknown, next: NextFunction) => void {
  return (request, _response, next) => {
    void handler(request).catch(next);
  };
}
