import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { arch, platform } from 'node:os';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { WORKSPACE_PROTOCOL_VERSION } from '@galacean/artis-workspace';
import { HEALTH_PATH } from '@galacean/artis-app-protocol';
import type { HealthResponse } from '@galacean/artis-app-protocol';
import type { RuntimeRegistry } from '../runtimes/registry.js';
import type { AgentDatabase } from '../storage/database.js';
import { resolveAgentDataDirectory } from '../storage/data-directory.js';

export function createHealthRouter (runtimeRegistry: RuntimeRegistry, database?: AgentDatabase, dataDirectory = resolveAgentDataDirectory(), diagnostics = false): Router {
  const router = Router();

  router.get(HEALTH_PATH, async (_request: Request, response: Response, next: NextFunction) => {
    try {
      const runtimes = runtimeRegistry.snapshot();
      const body: HealthResponse = {
        protocolVersion: PROTOCOL_VERSION,
        workspaceProtocolVersion: WORKSPACE_PROTOCOL_VERSION,
        serviceVersion: '0.0.1-alpha.0',
        runtimes: runtimes.map(({ runtimeId, available, reason, version, detecting }) => ({ runtimeId, available, reason, version, ...(detecting ? { detecting } : {}) })),
        ...(diagnostics && database ? { storage: database.health() } : {}),
        ...(diagnostics ? { environment: { dataDirectory, platform: platform(), arch: arch(), nodeVersion: process.version } } : {}),
      };

      response.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
