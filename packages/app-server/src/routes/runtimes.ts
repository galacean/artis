import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { RuntimeListResponse } from '@galacean/artis-app-protocol';
import { HTTPError } from '../http/errors.js';
import type { RuntimeRegistry } from '../runtimes/registry.js';

export function createRuntimesRouter (runtimeRegistry: RuntimeRegistry): Router {
  const router = Router();

  router.get('/v1/runtimes', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const body: RuntimeListResponse = {
        protocolVersion: PROTOCOL_VERSION,
        runtimes: await runtimeRegistry.list({ background: request.query.background === '1', refresh: request.query.refresh === '1' }),
      };

      response.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  router.get('/v1/runtimes/:runtimeId/models', async (request, response, next) => {
    try {
      const catalog = await runtimeRegistry.models(request.params.runtimeId);

      if (!catalog) { throw new HTTPError(409, 'RUNTIME_UNAVAILABLE', 'Runtime is not available.'); }
      response.json({ protocolVersion: PROTOCOL_VERSION, ...catalog });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
