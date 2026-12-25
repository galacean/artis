import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import {
  parseCreateMediaTaskRequest,
  parseUpdateMediaConfigRequest,
  parseUploadProjectAssetRequest,
} from '@galacean/artis-app-protocol';
import type {
  MediaTaskListResponse,
  MediaTaskResponse,
  UploadProjectAssetResponse,
} from '@galacean/artis-app-protocol';
import { HTTPError } from './errors.js';
import { normalizeRouteError, requirePathParameter } from './route-utils.js';
import { MediaRequestConflictError, MediaRepollConflictError } from '../media/media-service.js';
import type { MediaService } from '../media/media-service.js';
import type { ProjectStore } from '../storage/project-store.js';
import type { RunService } from '../runs/run-service.js';
import { assertProjectId } from '../storage/project-directory.js';

export function createMediaRouter (media: MediaService, projects: ProjectStore, runs: RunService): Router {
  const router = Router();

  router.get('/v1/media/models', (_request, response) => response.status(200).json(media.models()));
  router.get('/v1/media/config', (_request, response) => response.status(200).json(media.configuration()));
  router.put('/v1/media/config', async (request: Request, response: Response, next: NextFunction) => {
    try {
      response.status(200).json(await media.updateConfiguration(parseUpdateMediaConfigRequest(request.body)));
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.post('/v1/projects/:projectId/runs/:runId/canvas-renders', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');
      const runId = requirePathParameter(request.params.runId, 'runId');

      if (!projects.get(projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      await runs.assertCanvasRenderUploadAllowed(runId, projectId);
      if (!request.is('application/octet-stream')) {
        throw new HTTPError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Canvas render upload requires application/octet-stream.');
      }
      const asset = await media.uploadCanvasRender(projectId, runId, request);

      response.status(201).json({ protocolVersion: PROTOCOL_VERSION, asset } satisfies UploadProjectAssetResponse);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.post('/v1/projects/:projectId/media/generate', (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');

      assertProjectId(projectId);
      if (!projects.get(projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      const mediaRequest = parseCreateMediaTaskRequest(request.body);
      const result = media.create(projectId, mediaRequest);

      if (!result) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      response.status((result.created === true) ? 202 : 200).json(result);
    } catch (error) {
      next(error instanceof MediaRequestConflictError ? new HTTPError(409, 'MEDIA_REQUEST_CONFLICT', error.message) : normalizeRouteError(error));
    }
  });
  router.post('/v1/projects/:projectId/assets', async (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');

      if (!projects.get(projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      const input = parseUploadProjectAssetRequest(request.body);
      const asset = await media.uploadAsset(projectId, input.fileName, input.dataBase64);

      response.status(201).json({ protocolVersion: PROTOCOL_VERSION, asset } satisfies UploadProjectAssetResponse);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.post('/v1/projects/:projectId/assets/binary', async (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');

      if (!projects.get(projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      if (!request.is('application/octet-stream')) {
        throw new HTTPError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Binary asset upload requires application/octet-stream.');
      }
      const fileName = request.query.name;

      if (typeof fileName !== 'string' || fileName.length > 255 || !fileName.trim()) {
        throw new HTTPError(400, 'INVALID_FILE_NAME', 'A file name is required.');
      }
      const asset = await media.uploadAssetStream(projectId, fileName, request);

      response.status(201).json({ protocolVersion: PROTOCOL_VERSION, asset } satisfies UploadProjectAssetResponse);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.post('/v1/projects/:projectId/exports/binary', async (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');

      if (!projects.get(projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      if (!request.is('application/octet-stream')) {
        throw new HTTPError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Binary export upload requires application/octet-stream.');
      }
      const fileName = request.query.name;

      if (typeof fileName !== 'string' || fileName.length > 255 || !fileName.trim()) {
        throw new HTTPError(400, 'INVALID_FILE_NAME', 'A file name is required.');
      }
      const asset = await media.uploadExportStream(projectId, fileName, request);

      response.status(201).json({ protocolVersion: PROTOCOL_VERSION, asset } satisfies UploadProjectAssetResponse);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.get('/v1/projects/:projectId/media/tasks', (request, response) => response.status(200).json({
    protocolVersion: PROTOCOL_VERSION,
    tasks: media.list(requirePathParameter(request.params.projectId, 'projectId')),
  } satisfies MediaTaskListResponse));
  router.post('/v1/media/tasks/:taskId/wait', async (request, response, next) => {
    try {
      const task = await media.wait(requirePathParameter(request.params.taskId, 'taskId'));

      if (!task) {
        throw new HTTPError(404, 'MEDIA_TASK_NOT_FOUND', 'Media task not found.');
      }
      if (!projects.get(task.projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, task } satisfies MediaTaskResponse);
    } catch (error) {
      next(error);
    }
  });
  router.post('/v1/media/tasks/:taskId/cancel', (request, response, next) => {
    try {
      const task = media.cancel(requirePathParameter(request.params.taskId, 'taskId'));

      if (!task) {
        throw new HTTPError(404, 'MEDIA_TASK_NOT_FOUND', 'Media task not found.');
      }
      if (!projects.get(task.projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, task } satisfies MediaTaskResponse);
    } catch (error) {
      next(error);
    }
  });
  router.post('/v1/media/tasks/:taskId/repoll', async (request, response, next) => {
    try {
      const task = await media.repoll(requirePathParameter(request.params.taskId, 'taskId'));

      if (!task) {
        throw new HTTPError(404, 'MEDIA_TASK_NOT_FOUND', 'Media task not found.');
      }
      if (!projects.get(task.projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      response.status(task.status === 'done' ? 200 : 409).json({ protocolVersion: PROTOCOL_VERSION, task } satisfies MediaTaskResponse);
    } catch (error) {
      next(error instanceof MediaRepollConflictError ? new HTTPError(409, 'MEDIA_REPOLL_CONFLICT', error.message) : normalizeRouteError(error));
    }
  });

  return router;
}
