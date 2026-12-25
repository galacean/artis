import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { PROTOCOL_VERSION, ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import { parseUpsertProviderProfileRequest } from '@galacean/artis-app-protocol';
import type {
  ProviderConnectionTestResponse,
  ProviderModelListResponse,
  ProviderProfileListResponse,
  UpsertProviderProfileResponse,
} from '@galacean/artis-app-protocol';
import { HTTPError } from '../http/errors.js';
import { ProviderServiceError } from '../providers/openai-compatible-provider-service.js';
import type { OpenAICompatibleProviderService } from '../providers/openai-compatible-provider-service.js';
import type { ProviderProfileStore } from '../providers/provider-profile-store.js';

function requirePathParameter (value: string | string[], name: string): string {
  const normalized = Array.isArray(value) ? value[0] : value;

  if (!normalized) {
    throw new HTTPError(400, 'INVALID_ROUTE_PARAMETER', `Route parameter ${name} is required.`);
  }

  return normalized;
}

function normalizeRouteError (error: unknown): unknown {
  if (error instanceof ProtocolValidationError) {
    return new HTTPError(400, 'INVALID_PROTOCOL_PAYLOAD', error.message);
  }
  if (error instanceof Error) {
    return new HTTPError(400, 'INVALID_PROVIDER_PROFILE', error.message);
  }

  return error;
}

function normalizeProviderServiceError (error: unknown): unknown {
  if (error instanceof ProviderServiceError) {
    const statusCode = error.code === 'PROVIDER_PROFILE_NOT_FOUND' ? 404 : 502;

    return new HTTPError(statusCode, error.code, error.message);
  }

  return error;
}

export function createProviderProfilesRouter (store: ProviderProfileStore, providerService: OpenAICompatibleProviderService): Router {
  const router = Router();

  router.get('/v1/provider-profiles', async (_request: Request, response: Response, next: NextFunction) => {
    try {
      const body: ProviderProfileListResponse = {
        protocolVersion: PROTOCOL_VERSION,
        profiles: await store.list(),
      };

      response.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  router.put('/v1/provider-profiles/:profileId', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const input = parseUpsertProviderProfileRequest(request.body);
      const profileId = requirePathParameter(request.params.profileId, 'profileId');

      if (input.profile.id !== profileId) {
        throw new HTTPError(400, 'PROFILE_ID_MISMATCH', 'Provider profile ID must match the request path.');
      }
      const body: UpsertProviderProfileResponse = {
        protocolVersion: PROTOCOL_VERSION,
        profile: await store.upsert(input.profile),
      };

      response.status(200).json(body);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });

  router.get('/v1/provider-profiles/:profileId/models', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const profileId = requirePathParameter(request.params.profileId, 'profileId');
      const body: ProviderModelListResponse = {
        protocolVersion: PROTOCOL_VERSION,
        profileId,
        models: await providerService.listModels(profileId),
      };

      response.status(200).json(body);
    } catch (error) {
      next(normalizeProviderServiceError(error));
    }
  });

  router.post('/v1/provider-profiles/:profileId/connection-test', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const profileId = requirePathParameter(request.params.profileId, 'profileId');
      const result = await providerService.testConnection(profileId);
      const body: ProviderConnectionTestResponse = { protocolVersion: PROTOCOL_VERSION, ...result };

      response.status(200).json(body);
    } catch (error) {
      next(normalizeProviderServiceError(error));
    }
  });

  router.delete('/v1/provider-profiles/:profileId', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const deleted = await store.delete(requirePathParameter(request.params.profileId, 'profileId'));

      if (!deleted) {
        throw new HTTPError(404, 'PROVIDER_PROFILE_NOT_FOUND', 'Provider profile was not found.');
      }
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
