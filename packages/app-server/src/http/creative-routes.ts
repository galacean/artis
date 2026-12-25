import { Router } from 'express';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { parseInteractionResponseSubmission } from '@galacean/artis-app-protocol';
import { classifyCreativeError } from '../creative/creative-session-service.js';
import type { CreativeSessionService } from '../creative/creative-session-service.js';
import type { RunService } from '../runs/run-service.js';
import type { ConversationStore } from '../storage/conversation-store.js';
import type { ProjectStore } from '../storage/project-store.js';
import { HTTPError } from './errors.js';
import { normalizeRouteError, requirePathParameter } from './route-utils.js';

function isRecord (value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mapCreativeError (error: unknown): unknown {
  const classified = classifyCreativeError(error);

  return classified ? new HTTPError(classified.status, classified.code, classified.message) : normalizeRouteError(error);
}

export function createCreativeRouter (
  sessions: CreativeSessionService,
  projects: ProjectStore,
  conversations: ConversationStore,
  runs: RunService,
): Router {
  const router = Router();

  router.get('/v1/projects/:projectId/conversations/:conversationId/creative-sessions', (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');
      const conversationId = requirePathParameter(request.params.conversationId, 'conversationId');

      if (!projects.get(projectId) || !conversations.get(projectId, conversationId)) {
        throw new HTTPError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found in this project.');
      }
      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, sessions: sessions.listSessions(projectId, conversationId) });
    } catch (error) {
      next(mapCreativeError(error));
    }
  });

  router.get('/v1/projects/:projectId/conversations/:conversationId/interactions/:interactionId', (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');
      const conversationId = requirePathParameter(request.params.conversationId, 'conversationId');
      const interactionId = requirePathParameter(request.params.interactionId, 'interactionId');
      const interaction = sessions.getInteraction(projectId, conversationId, interactionId);

      if (!interaction) {
        throw new HTTPError(404, 'INTERACTION_NOT_FOUND', 'Interaction not found in this conversation.');
      }
      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, interaction });
    } catch (error) {
      next(mapCreativeError(error));
    }
  });

  router.post('/v1/projects/:projectId/conversations/:conversationId/interactions/:interactionId/responses', async (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');
      const conversationId = requirePathParameter(request.params.conversationId, 'conversationId');
      const interactionId = requirePathParameter(request.params.interactionId, 'interactionId');
      const submission = parseInteractionResponseSubmission(request.body);
      const parsed = submission.response;

      if (parsed.interactionId !== interactionId) {
        throw new HTTPError(400, 'INTERACTION_INVALID', 'Interaction ID does not match the request path.');
      }
      if (parsed.action !== 'cancel' && !submission.canvasCapture) {
        throw new HTTPError(400, 'CANVAS_CAPTURE_REQUIRED', 'A current saved Canvas capture is required to continue this interaction.');
      }
      const result = sessions.submitResponse(projectId, conversationId, parsed);
      let continuationRun;

      if (!result.replayed && result.state !== 'pending') {
        const interaction = sessions.getInteraction(projectId, conversationId, interactionId);

        if (interaction) {
          await runs.publishInteractionResolution(interaction.request.sourceRunId, conversationId, {
            interactionId,
            interactionVersion: interaction.request.interactionVersion,
            state: result.state,
            responseId: result.responseId,
          });
        }
      }

      if (result.continuationId) {
        const job = sessions.getContinuationJob(result.continuationId);

        if (job) {
          if (!isRecord(job.runtimeContext)) {
            throw new HTTPError(409, 'CONTINUATION_CONTEXT_UNAVAILABLE', 'The creative session has no recoverable runtime context.');
          }
          job.runtimeContext = {
            ...job.runtimeContext,
            ...submission.canvasCapture,
            ...(submission.locale ? { locale: submission.locale } : {}),
          };
          continuationRun = (await runs.createCreativeContinuation(job)).run;
          sessions.markContinuationDelivered(result.continuationId);
        }
      }

      response.status(202).json({ protocolVersion: PROTOCOL_VERSION, ...result, ...(continuationRun ? { continuationRun } : {}) });
    } catch (error) {
      next(mapCreativeError(error));
    }
  });

  return router;
}

