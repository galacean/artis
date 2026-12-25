import { Router } from 'express';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import {
  parseCreateProjectRequest,
  parsePutCanvasRequest,
  parseUpdateProjectRequest,
} from '@galacean/artis-app-protocol';
import type { ProjectListResponse, ProjectResponse } from '@galacean/artis-app-protocol';
import { rm } from 'node:fs/promises';
import type { ExampleLibrary } from '../examples/library.js';
import { HTTPError } from './errors.js';
import { normalizeRouteError, requirePathParameter } from './route-utils.js';
import type { ProjectStore } from '../storage/project-store.js';
import { CanvasVersionConflictError } from '../storage/canvas-repository.js';
import type { CanvasRepository } from '../storage/canvas-repository.js';
import { assertProjectId, resolveProjectDirectory } from '../storage/project-directory.js';
import type { ConversationStore } from '../storage/conversation-store.js';
import type { MessageStore } from '../storage/message-store.js';
import type { RunService } from '../runs/run-service.js';
import type { MediaService } from '../media/media-service.js';
import type { WorkspaceProjectHost } from '../workspaces/project-host.js';

export function createProjectRouter (projects: ProjectStore, canvases: CanvasRepository, dataDirectory: string | undefined, conversations: ConversationStore, messages: MessageStore, runs: RunService, media: MediaService, codeWorkspaces: WorkspaceProjectHost, examples?: ExampleLibrary): Router {
  const router = Router();

  if (examples) {
    router.get('/v1/examples', async (request, response) => {
      const entries = await examples.list(request.get('accept-language')?.split(',')[0]);

      response.json({ protocolVersion: PROTOCOL_VERSION, examples: entries });
    });
    router.post('/v1/examples/:id/import', async (request, response) => {
      const project = await examples.import(request.params.id, request.get('accept-language')?.split(',')[0]);

      response.status(201).json({ protocolVersion: PROTOCOL_VERSION, project } satisfies ProjectResponse);
    });
  }
  router.get('/v1/projects', (request, response) => {
    const pending = examples?.start(request.get('accept-language')?.split(',')[0]);
    const body: ProjectListResponse = {
      protocolVersion: PROTOCOL_VERSION, projects: projects.list(), ...(pending ? { examplesPending: true } : {}),
    };

    response.status(200).json(body);
  });
  router.post('/v1/projects', (request, response, next) => {
    try {
      const project = projects.create(parseCreateProjectRequest(request.body));

      response.status(201).json({ protocolVersion: PROTOCOL_VERSION, project } satisfies ProjectResponse);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.patch('/v1/projects/:projectId', (request, response, next) => {
    try {
      const input = parseUpdateProjectRequest(request.body);
      const project = projects.update(requirePathParameter(request.params.projectId, 'projectId'), input.title);

      if (!project) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, project } satisfies ProjectResponse);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.delete('/v1/projects/:projectId', async (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');

      assertProjectId(projectId);
      if (!projects.get(projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      for (const conversation of conversations.list(projectId)) {
        const currentMessages = messages.listMessages(projectId, conversation.id);

        if (currentMessages) {
          for (const message of currentMessages) {
            if (message.runId && message.runStatus && !['suspended', 'completed', 'failed', 'canceled'].includes(message.runStatus)) {
              await runs.cancelRun(message.runId, conversation.id);
            }
          }
        }
      }
      await runs.deleteByProject(projectId);
      await codeWorkspaces.closeWorkspaces(projectId);
      media.deleteProjectProgress(projectId);
      projects.delete(projectId);
      await rm(resolveProjectDirectory({ projectId }, dataDirectory), { recursive: true, force: true });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });
  router.get('/v1/projects/:projectId/canvas', async (request, response, next) => {
    try {
      const canvas = await canvases.get(requirePathParameter(request.params.projectId, 'projectId'));

      if (!canvas) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      response.status(200).json(canvas);
    } catch (error) {
      next(error);
    }
  });
  router.put('/v1/projects/:projectId/canvas', async (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');

      assertProjectId(projectId);
      if (!projects.get(projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      const input = parsePutCanvasRequest(request.body);
      const result = await canvases.commit(projectId, input);

      response.status(200).json(result);
    } catch (error) {
      next(error instanceof CanvasVersionConflictError
        ? new HTTPError(409, error.code, `${error.message} Current version: ${error.version}; hash: ${error.contentHash ?? 'none'}.`)
        : normalizeRouteError(error));
    }
  });

  return router;
}
