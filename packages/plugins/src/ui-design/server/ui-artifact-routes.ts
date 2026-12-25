import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { HTTPError } from '@galacean/artis-app-server/plugin';
import { requirePathParameter } from '@galacean/artis-app-server/plugin';
import { UIFileConflictError, UIFileFormatError } from './file-system.js';
import type { UIWorkflowService } from './workflow-service.js';

export function createDraftRouter(service: UIWorkflowService, runningOnly = false): Router {
  const router = Router();

  router.get(
    '/v1/projects/:projectId/ui/workflows/:workflowId/draft',
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        const draft = await service.readDraftPreview(
          requirePathParameter(request.params.projectId, 'projectId'),
          requirePathParameter(request.params.workflowId, 'workflowId'),
          typeof request.query.after === 'string' ? Number(request.query.after) : -1,
        );

        if (runningOnly && draft.status !== 'running') {
          next();

          return;
        }
        response.status(200).json({ protocolVersion: PROTOCOL_VERSION, ...draft });
      } catch (error) {
        next(error instanceof UIFileFormatError
          ? new HTTPError(422, 'INVALID_UI_DRAFT', error.message)
          : error);
      }
    },
  );

  return router;
}

export function createUIArtifactRouter (service: UIWorkflowService): Router {
  const router = Router();

  router.use(createDraftRouter(service));

  router.get(
    '/v1/projects/:projectId/conversations/:conversationId/ui/workflows/recoverable',
    (request: Request, response: Response, next: NextFunction) => {
      try {
        const projectId = requirePathParameter(request.params.projectId, 'projectId');
        const conversationId = requirePathParameter(request.params.conversationId, 'conversationId');
        const workflows = service.listRecoverableWorkflows(projectId, conversationId);
        const discardedWorkflowIds = service.listDiscardedWorkflowIds(projectId, conversationId);

        response.status(200).json({ protocolVersion: PROTOCOL_VERSION, workflows, discardedWorkflowIds });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/v1/projects/:projectId/conversations/:conversationId/ui/workflows/:workflowId/abandon',
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        const result = await service.abandon(
          requirePathParameter(request.params.projectId, 'projectId'),
          requirePathParameter(request.params.workflowId, 'workflowId'),
          requirePathParameter(request.params.conversationId, 'conversationId'),
        );

        response.status(200).json({ protocolVersion: PROTOCOL_VERSION, ...result });
      } catch (error) {
        next(error instanceof UIFileConflictError
          ? new HTTPError(409, 'UI_WORKFLOW_CONFLICT', error.message)
          : error instanceof UIFileFormatError
            ? new HTTPError(400, 'INVALID_UI_WORKFLOW', error.message)
            : error);
      }
    },
  );

  router.get('/v1/ui/design-systems', async (_request: Request, response: Response, next: NextFunction) => {
    try {
      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, ...await service.readBuiltInDesignSystems() });
    } catch (error) {
      next(error);
    }
  });

  router.get('/v1/projects/:projectId/ui/context', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const context = await service.readProjectContext(requirePathParameter(request.params.projectId, 'projectId'));

      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, ...context });
    } catch (error) {
      next(error);
    }
  });

  router.put('/v1/projects/:projectId/ui/design-systems', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const body = request.body as Record<string, unknown>;

      if (!isRecord(body) || !onlyKeys(body, ['protocolVersion', 'designSystemId', 'expectedRevision', 'markdown']) ||
        body.protocolVersion !== PROTOCOL_VERSION ||
        (body.designSystemId !== undefined && (typeof body.designSystemId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(body.designSystemId))) ||
        !Number.isInteger(body.expectedRevision) || Number(body.expectedRevision) < 0 ||
        typeof body.markdown !== 'string') {
        throw new HTTPError(400, 'INVALID_UI_DESIGN_SYSTEM', 'UI design-system input has an unsupported shape.');
      }
      const designSystem = await service.saveProjectDesignSystem(
        requirePathParameter(request.params.projectId, 'projectId'),
        {
          ...(typeof body.designSystemId === 'string' ? { designSystemId: body.designSystemId } : {}),
          expectedRevision: Number(body.expectedRevision),
          markdown: body.markdown,
        },
      );

      response.status(201).json({ protocolVersion: PROTOCOL_VERSION, designSystem });
    } catch (error) {
      next(error instanceof UIFileFormatError
        ? new HTTPError(400, 'INVALID_UI_DESIGN_SYSTEM', error.message)
        : error instanceof UIFileConflictError
          ? new HTTPError(409, 'UI_DESIGN_SYSTEM_CONFLICT', error.message)
          : error);
    }
  });

  router.get(
    '/v1/projects/:projectId/ui/artifacts/:artifactId/revisions',
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        const artifactId = requirePathParameter(request.params.artifactId, 'artifactId');
        const revisions = await service.listProjectArtifactRevisions(
          requirePathParameter(request.params.projectId, 'projectId'),
          artifactId,
        );

        if (revisions.length === 0) {
          throw new HTTPError(404, 'UI_ARTIFACT_NOT_FOUND', 'UI artifact was not found.');
        }
        response.status(200).json({ protocolVersion: PROTOCOL_VERSION, artifactId, revisions });
      } catch (error) {
        next(error instanceof UIFileFormatError
          ? new HTTPError(422, 'INVALID_UI_ARTIFACT', error.message)
          : error);
      }
    },
  );

  return router;
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function onlyKeys (value: Record<string, unknown>, allowed: string[]): boolean {
  return Object.keys(value).every(key => allowed.includes(key));
}
