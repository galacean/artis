import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { PROTOCOL_VERSION, parseCanvasContextUpdate } from '@galacean/artis-agent-sdk/protocol';
import {
  parseCreateRunRequest,
  parseSubmitCanvasExportResultRequest,
  parseSubmitCanvasRenderResultRequest,
  parseSubmitProposalResultRequest,
} from '@galacean/artis-app-protocol';
import type {
  CancelRunResponse,
  CreateRunResponse,
  GetRunResponse,
  SubmitProposalResultRequest,
} from '@galacean/artis-app-protocol';
import { HTTPError } from '../http/errors.js';
import { prepareSSEResponse, SSEWriter } from '../http/sse.js';
import { normalizeRouteError, parsePageInteger, requireConversationId, requirePathParameter } from '../http/route-utils.js';
import type { RunService, RunSubscription } from '../runs/run-service.js';
import type { ProjectStore } from '../storage/project-store.js';
import { assertProjectId } from '../storage/project-directory.js';
import { RunRequestConflictError } from '../runs/run-store.js';
import { CreativeSessionConflictError } from '../creative/creative-session-service.js';

const SSE_KEEPALIVE_MS = 15_000;

function parseAfterEventId (request: Request): number {
  const queryValue = request.query.after;
  const raw = queryValue === undefined ? request.header('last-event-id') : Array.isArray(queryValue) ? queryValue[0] : queryValue;

  if (raw === undefined) {
    return 0;
  }
  if (typeof raw !== 'string') {
    throw new HTTPError(400, 'INVALID_EVENT_CURSOR', 'Event cursor must be a non-negative integer.');
  }
  const value = Number(raw);

  if (!Number.isInteger(value) || value < 0) {
    throw new HTTPError(400, 'INVALID_EVENT_CURSOR', 'Event cursor must be a non-negative integer.');
  }

  return value;
}

export function createRunsRouter (runService: RunService, projects: Pick<ProjectStore, 'get'>): Router {
  const router = Router();

  router.use((request, _response, next) => {
    const projectId = request.header('x-artis-project-id');

    if (projectId !== undefined && !projects.get(projectId)) {
      next(new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.'));

      return;
    }
    next();
  });

  router.post('/v1/runs', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const input = parseCreateRunRequest(request.body);

      assertProjectId(input.projectId);
      if (!projects.get(input.projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      const prepared = input.task.kind === 'plugin' ? runService.preparePluginTask(input) : undefined;
      const exportRequest = input.task.kind === 'agent' ? input.task.regenerateExport : undefined;
      const hiddenInstruction = exportRequest
        ? `The user clicked re-export on an existing Canvas export. Export the current canvas scope using canvas_export with the same format and item IDs, and keep the original file. Do not call media generation.\n${JSON.stringify(exportRequest)}`
        : undefined;
      const result = await runService.createRun(input, hiddenInstruction ? { hiddenInstruction } : prepared);
      const body: CreateRunResponse = { protocolVersion: PROTOCOL_VERSION, ...result };

      response.status(result.created ? 201 : 200).json(body);
    } catch (error) {
      next(error instanceof RunRequestConflictError
        ? new HTTPError(409, error.code, error.message)
        : error instanceof CreativeSessionConflictError
          ? new HTTPError(409, error.code, error.message)
        : normalizeRouteError(error));
    }
  });

  router.get('/v1/runs/:runId', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const run = await runService.getRun(requirePathParameter(request.params.runId, 'runId'), requireConversationId(request));
      const body: GetRunResponse = { protocolVersion: PROTOCOL_VERSION, run };

      response.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  router.get('/v1/runs/:runId/history', async (request, response, next) => {
    try {
      const runId = requirePathParameter(request.params.runId, 'runId');
      const conversationId = requireConversationId(request);
      const after = parsePageInteger(request.query.after, 'after') ?? 0;
      const run = request.query.all === 'true' ? await runService.getRun(runId, conversationId) : undefined;
      const limit = run
        ? Math.max(1, run.latestEventId - after)
        : parsePageInteger(request.query.limit, 'limit', 500) ?? 200;

      if (limit === 0) {
        throw new HTTPError(400, 'INVALID_PAGE_PARAMETER', 'limit must be positive.');
      }
      const page = await runService.readEventPage(
        runId,
        conversationId,
        after,
        limit,
      );

      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, ...page });
    } catch (error) {
      next(error);
    }
  });

  router.get('/v1/runs/:runId/events', async (request: Request, response: Response, next: NextFunction) => {
    let subscription: RunSubscription | undefined;
    let keepAlive: ReturnType<typeof setInterval> | undefined;
    let writer: SSEWriter | undefined;
    let disconnected = false;
    const close = (): void => {
      disconnected = true;
      if (keepAlive) {
        clearInterval(keepAlive);
        keepAlive = undefined;
      }
      subscription?.unsubscribe();
      subscription = undefined;
      response.off('close', close);
    };

    response.once('close', close);
    try {
      const runId = requirePathParameter(request.params.runId, 'runId');
      const conversationId = requireConversationId(request);
      let after = parseAfterEventId(request);
      const send = async (event: Parameters<SSEWriter['send']>[0]): Promise<void> => {
        if (event.eventId <= after || disconnected || !writer) {
          return;
        }
        after = event.eventId;
        await writer.send(event);
        if (event.type === 'end') {
          subscription?.unsubscribe();
          writer.end();
        }
      };
      const activeSubscription = await runService.subscribe(
        runId,
        conversationId,
        after,
        event => { void send(event).catch(() => writer?.abort()); },
        { replay: false, onError: error => {
          if (writer) {
            writer.abort(error);
          } else {
            response.destroy();
          }
          close();
        } },
      );

      subscription = activeSubscription;
      if (disconnected) {
        close();

        return;
      }
      prepareSSEResponse(response);
      writer = new SSEWriter(response, { onClose: close });
      while (!disconnected && !response.writableEnded) {
        const page = await runService.readEventPage(runId, conversationId, after, 200);

        for (const event of page.events) {
          await send(event);
          if (disconnected || response.writableEnded) {
            return;
          }
        }
        if (page.nextAfterEventId === undefined) {
          break;
        }
      }
      if (disconnected || response.writableEnded) {
        return;
      }
      if (activeSubscription.terminal) {
        writer.end();

        return;
      }
      activeSubscription.activate();
      if (!disconnected) {
        keepAlive = setInterval(() => writer?.keepAlive(), SSE_KEEPALIVE_MS);
        keepAlive.unref?.();
      }
    } catch (error) {
      close();
      if (response.headersSent) {
        writer?.abort(error instanceof Error ? error : new Error('SSE stream failed.'));
      } else {
        next(error);
      }
    }
  });

  router.post('/v1/runs/:runId/cancel', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const run = await runService.cancelRun(requirePathParameter(request.params.runId, 'runId'), requireConversationId(request));
      const body: CancelRunResponse = { protocolVersion: PROTOCOL_VERSION, run };

      response.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  router.post('/v1/runs/:runId/canvas-context', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const update = parseCanvasContextUpdate(request.body);
      const run = await runService.submitCanvasContext(requirePathParameter(request.params.runId, 'runId'), update);

      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, run });
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });

  router.post('/v1/runs/:runId/command-proposals/:proposalId/result', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const body: SubmitProposalResultRequest = parseSubmitProposalResultRequest(request.body);
      const result = body.result;

      if (result.proposalId !== requirePathParameter(request.params.proposalId, 'proposalId')) {
        throw new HTTPError(400, 'PROPOSAL_ID_MISMATCH', 'Proposal result ID must match the request path.');
      }
      const run = await runService.submitProposalResult(requirePathParameter(request.params.runId, 'runId'), body.conversationId, result, body.canvasCommit);

      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, run });
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });

  router.post('/v1/runs/:runId/canvas-render/:requestId/result', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const body = parseSubmitCanvasRenderResultRequest(request.body);

      if (body.result.requestId !== requirePathParameter(request.params.requestId, 'requestId')) {
        throw new HTTPError(400, 'RENDER_REQUEST_ID_MISMATCH', 'Canvas render result ID must match the request path.');
      }
      const run = await runService.submitCanvasRenderResult(requirePathParameter(request.params.runId, 'runId'), body.conversationId, body.result);

      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, run });
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });

  router.post('/v1/runs/:runId/canvas-export/:requestId/result', async (request: Request, response: Response, next: NextFunction) => {
    try {
      const body = parseSubmitCanvasExportResultRequest(request.body);

      if (body.result.requestId !== requirePathParameter(request.params.requestId, 'requestId')) {
        throw new HTTPError(400, 'EXPORT_REQUEST_ID_MISMATCH', 'Canvas export result ID must match the request path.');
      }
      const run = await runService.submitCanvasExportResult(requirePathParameter(request.params.runId, 'runId'), body.conversationId, body.result);

      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, run });
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });

  return router;
}
