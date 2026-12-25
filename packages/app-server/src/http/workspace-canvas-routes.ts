import { Router } from 'express';
import type { ProjectStore } from '../storage/project-store.js';
import type { WorkspaceCanvasStore } from '../storage/workspace-canvas-store.js';
import { HTTPError } from './errors.js';
import { requirePathParameter } from './route-utils.js';

export function createWorkspaceCanvasRouter (projects: ProjectStore, store: WorkspaceCanvasStore): Router {
  const router = Router();
  const prefix = '/v1/projects/:projectId/workspace-sync';

  router.use(prefix, (request, _response, next) => {
    try {
      if (!projects.get(requirePathParameter(request.params.projectId, 'projectId'))) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      next();
    } catch (error) {
      next(error);
    }
  });

  router.get(prefix + '/receipts/:mutationId', (request, response, next) => {
    try {
      const receipt = store.receipt(requirePathParameter(request.params.projectId, 'projectId'), requirePathParameter(request.params.mutationId, 'mutationId'));

      if (!receipt) {
        throw new HTTPError(404, 'RECEIPT_NOT_FOUND', 'Canvas receipt not found.');
      }
      response.json(receipt);
    } catch (error) {
      next(error);
    }
  });

  router.get(prefix + '/state', async (request, response, next) => {
    try {
      response.json(await store.state(requirePathParameter(request.params.projectId, 'projectId')));
    } catch (error) {
      next(error);
    }
  });

  router.get(prefix + '/events', async (request, response, next) => {
    let unsubscribe: (() => void) | undefined;
    let closed = false;
    const heartbeat = setInterval(() => response.write(': heartbeat\n\n'), 15000);

    response.on('close', () => {
      closed = true; clearInterval(heartbeat); unsubscribe?.();
    });
    try {
      response.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      response.flushHeaders();
      unsubscribe = await store.subscribe(requirePathParameter(request.params.projectId, 'projectId'), event => {
        if (!closed) {
          response.write(`data: ${JSON.stringify(event)}\n\n`);
        }
      });
      if (closed) {
        unsubscribe();
      }
    } catch (error) {
      clearInterval(heartbeat);
      if (response.headersSent) {
        response.end();
      } else {
        next(error);
      }
    }
  });

  router.post(prefix + '/updates', async (request, response, next) => {
    try {
      const body: unknown = request.body;
      const update = body !== null && typeof body === 'object' && 'update' in body ? body.update : undefined;

      if (typeof update !== 'string' || update.length > 48 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(update)) {
        throw new HTTPError(400, 'INVALID_COLLABORATION_UPDATE', 'Expected a base64 Yjs update.');
      }
      try {
        await store.apply(requirePathParameter(request.params.projectId, 'projectId'), Buffer.from(update, 'base64'));
      } catch (error) {
        if (error instanceof Error && (error.message.startsWith('Invalid shared canvas') || error.message.includes('too large') || error.message.includes('Unexpected end'))) {
          throw new HTTPError(400, 'INVALID_COLLABORATION_UPDATE', error.message);
        }
        throw error;
      }
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  return router;
}
