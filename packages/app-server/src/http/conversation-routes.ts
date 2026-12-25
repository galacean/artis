import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { parseCreateConversationRequest, parseUpdateConversationRequest } from '@galacean/artis-app-protocol';
import type { RunReceiptResponse, ConversationListResponse, ConversationResponse, MessageListResponse } from '@galacean/artis-app-protocol';
import { HTTPError } from './errors.js';
import { normalizeRouteError, parsePageInteger, requirePathParameter } from './route-utils.js';
import type { ConversationStore } from '../storage/conversation-store.js';
import type { MessageStore } from '../storage/message-store.js';
import type { RunService } from '../runs/run-service.js';
import type { WorkspaceProjectHost } from '../workspaces/project-host.js';

export function createConversationRouter (conversations: ConversationStore, messages: MessageStore, runs: RunService, codeWorkspaces: WorkspaceProjectHost): Router {
  const router = Router();

  router.get('/v1/projects/:projectId/conversations', (request, response) => {
    const body: ConversationListResponse = {
      protocolVersion: PROTOCOL_VERSION,
      conversations: conversations.list(requirePathParameter(request.params.projectId, 'projectId')),
    };

    response.status(200).json(body);
  });
  router.post('/v1/projects/:projectId/conversations', (request: Request, response: Response, next: NextFunction) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');
      const input = parseCreateConversationRequest(request.body);
      const conversation = conversations.create(projectId, input);

      if (!conversation) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
      }
      response.status(201).json({ protocolVersion: PROTOCOL_VERSION, conversation } satisfies ConversationResponse);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.patch('/v1/projects/:projectId/conversations/:conversationId', (request, response, next) => {
    try {
      const input = parseUpdateConversationRequest(request.body);
      const conversation = conversations.update(
        requirePathParameter(request.params.projectId, 'projectId'),
        requirePathParameter(request.params.conversationId, 'conversationId'),
        input.title,
      );

      if (!conversation) {
        throw new HTTPError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }
      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, conversation } satisfies ConversationResponse);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.delete('/v1/projects/:projectId/conversations/:conversationId', async (request, response, next) => {
    try {
      const projectId = requirePathParameter(request.params.projectId, 'projectId');
      const conversationId = requirePathParameter(request.params.conversationId, 'conversationId');
      const currentMessages = messages.listMessages(projectId, conversationId);

      if (!currentMessages) {
        throw new HTTPError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }
      await runs.deleteByConversation(projectId, conversationId);
      await codeWorkspaces.closeWorkspaces(projectId, conversationId);
      conversations.delete(projectId, conversationId);
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });
  router.get('/v1/projects/:projectId/conversations/:conversationId/run-requests/:requestId', async (request, response, next) => {
    try {
      const { projectId, conversationId, requestId } = request.params;

      if (!messages.conversationExists(projectId, conversationId)) {
        throw new HTTPError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }
      const run = await runs.findRunByRequest(projectId, conversationId, requestId);

      response.set('Cache-Control', 'no-store').json({ protocolVersion: PROTOCOL_VERSION, run } satisfies RunReceiptResponse);
    } catch (error) {
      next(normalizeRouteError(error));
    }
  });
  router.get('/v1/projects/:projectId/conversations/:conversationId/annotation-previews/:requestId', (request, response) => {
    const { projectId, conversationId, requestId } = request.params;
    const image = messages.annotationPreview(projectId, conversationId, requestId);

    if (!image) { throw new HTTPError(404, 'PREVIEW_MISSING', 'Annotation preview unavailable.'); }
    response.set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').type('image/png').send(image);
  });
  router.get('/v1/projects/:projectId/conversations/:conversationId/messages', async (request, response, next) => {
    try {
      const limit = parsePageInteger(request.query.limit, 'limit', 100) ?? 50;

      if (limit === 0) {
        throw new HTTPError(400, 'INVALID_PAGE_PARAMETER', 'limit must be positive.');
      }
      const result = messages.listPage(
        requirePathParameter(request.params.projectId, 'projectId'),
        requirePathParameter(request.params.conversationId, 'conversationId'),
        { limit, before: parsePageInteger(request.query.before, 'before') },
      );

      if (!result) {
        throw new HTTPError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }
      response.status(200).json({ protocolVersion: PROTOCOL_VERSION, ...result } satisfies MessageListResponse);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
