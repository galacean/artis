import { uiDesign } from '@galacean/artis-plugins/ui-design/manifest';
import { designScenario } from '@galacean/artis-plugins/ui-design/server/scenario';
import express from 'express';
import type { ErrorRequestHandler } from 'express';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConversationStore } from '@galacean/artis-app-server/storage/conversation-store';
import { AgentDatabase } from '@galacean/artis-app-server/storage/database';
import { ProjectStore } from '@galacean/artis-app-server/storage/project-store';
import { CreativeSessionService } from '@galacean/artis-app-server/creative/creative-session-service';
import { createCreativeRouter } from '@galacean/artis-app-server/http/creative-routes';
import { HTTPError } from '@galacean/artis-app-server/http/errors';
import { ToolTokenStore } from '@galacean/artis-app-server/security/tool-token-store';
import type { RunService } from '@galacean/artis-app-server/runs/run-service';
import { callMCP, mcpFixture } from './mcp-fixture.js';

describe('creative routes', () => {
  let server: Server | undefined;
  let database: AgentDatabase | undefined;

  afterEach(async () => {
    if (server) {
      await new Promise<void>(resolve => server!.close(() => resolve()));
      server = undefined;
    }
    database?.close();
    database = undefined;
  });

  it('persists run-scoped brief and interaction, suspends the source run, and serves resolved history', async () => {
    database = new AgentDatabase(undefined, ':memory:');
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'user', title: 'Creative route test' });
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const sessions = new CreativeSessionService(database);

    sessions.registerScenario('ui-design', designScenario);
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run-1', project.id, undefined, conversation.id);
    const suspendForInteraction = vi.fn(async (_runId: string, _conversationId: string, interaction: unknown) => ({
      runId: 'run-1', status: 'suspended', interaction,
    }));
    const dispatchedResponses = new Map<string, { runId: string; status: string }>();
    const createCreativeContinuation = vi.fn(async (job: { responseId: string; runtimeContext?: unknown }) => {
      const existing = dispatchedResponses.get(job.responseId);

      if (existing) {
        return { created: false, run: existing };
      }
      const run = { runId: `run-${job.responseId}`, status: 'running' };

      dispatchedResponses.set(job.responseId, run);

      return { created: true, run };
    });
    const publishInteractionResolution = vi.fn(async () => {});
    const runs = {
      creativeScenarios: () => [{ id: uiDesign.id, ...uiDesign.creativeScenario! }],
      getRun: async (runId: string, conversationId: string) => ({ runId, conversationId, projectId: project.id, status: 'running' }),
      assertToolRunActive: async () => {},
      getRunContinuationContext: async () => ({ runtimeId: 'openai', locale: 'zh-CN', canvasRevision: 1, canvasVersion: 0, canvasContentHash: 'a'.repeat(64), canvasSnapshot: { canvasRevision: 1 } }),
      createCreativeContinuation,
      publishInteractionResolution,
      suspendForInteraction,
    } as unknown as RunService;
    const app = express();

    app.use(express.json());
    app.use(createCreativeRouter(sessions, new ProjectStore(database), new ConversationStore(database), runs));
    app.use(await mcpFixture(tokens, { runs, creative: sessions }));
    const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
      if (error instanceof HTTPError) {
        response.status(error.statusCode).json({ code: error.code, message: error.message });
      } else {
        response.status(500).json({ code: 'INTERNAL_ERROR' });
      }
    };

    app.use(errorHandler);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const baseURL = `http://127.0.0.1:${address.port}`;
    const brief = {
      schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1,
      facts: [{ key: 'goal', value: 'Create a coffee poster', source: 'user-explicit', needsConfirmation: false }],
    };
    const created = await callMCP(baseURL, token, 'creative_update_brief', { scenarioId: 'image', scenarioVersion: 1, brief });

    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const createdBody = created.body as { sessionId: string; briefVersion: number };

    expect(createdBody).toMatchObject({ briefVersion: 1 });
    const invalidBrief = await callMCP(baseURL, token, 'creative_update_brief', {
      sessionId: createdBody.sessionId, scenarioId: 'image', scenarioVersion: 1, expectedBriefVersion: 1,
      brief: {
        ...brief,
        facts: [...brief.facts, { key: 'inputAssetIds', value: ['artis-resource:47b93b0c029cce28f90a5bc8ab1d83186e6b0a8c81508841ff793566984ef254.png'], source: 'project-default', needsConfirmation: false }],
      },
    });

    expect(invalidBrief.status).toBe(400);
    const invalidBriefText = JSON.stringify(invalidBrief.body);

    expect(invalidBriefText).toContain('CREATIVE_BRIEF_INVALID');
    expect(invalidBriefText).toContain('facts/1/needsConfirmation');

    database.db.prepare(`UPDATE creative_sessions SET state = 'delivered' WHERE id = ?`).run(createdBody.sessionId);
    const interactionRequest = {
      sessionId: createdBody.sessionId,
      request: {
        kind: 'collect', title: 'Choose an audience',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'audience', factKey: 'audience', label: 'Who is it for?', required: true,
          type: 'single-select', options: [{ id: 'customers', label: 'Cafe customers' }],
        }] }],
      },
    };
    const prematureInteraction = await callMCP(baseURL, token, 'interaction_request', interactionRequest);

    expect(prematureInteraction.status).toBe(409);
    expect(JSON.stringify(prematureInteraction.body)).toContain('update its brief');
    const unsupportedCrossScenarioField = await callMCP(baseURL, token, 'interaction_request', {
      sessionId: createdBody.sessionId,
      request: {
        kind: 'collect', title: 'Update the product price',
        pages: [{ pageId: 'page-price', fields: [{
          fieldId: 'price', factKey: 'price', label: 'New price', required: true, type: 'number', min: 1,
        }] }],
      },
    });
    const unsupportedCrossScenarioBody = JSON.stringify(unsupportedCrossScenarioField.body);

    expect(unsupportedCrossScenarioField.status).toBe(400);
    expect(unsupportedCrossScenarioBody).toContain('INTERACTION_INVALID');
    expect(unsupportedCrossScenarioBody).toContain('use the matching domain workflow');

    const crossScenarioCreate = await callMCP(baseURL, token, 'creative_update_brief', {
      sessionId: createdBody.sessionId, scenarioId: 'ui-design', scenarioVersion: 1, expectedBriefVersion: 1,
      brief: {
        schemaVersion: 1, scenarioId: 'ui-design', scenarioVersion: 1,
        facts: [{ key: 'goal', value: 'Create a product page', source: 'user-explicit', needsConfirmation: false }],
      },
    });
    const crossScenarioBody = crossScenarioCreate.body as { sessionId: string };

    expect(crossScenarioCreate.status).toBe(200);
    expect(crossScenarioBody.sessionId).not.toBe(createdBody.sessionId);
    database.db.prepare(`UPDATE creative_sessions SET state = 'canceled' WHERE id = ?`).run(crossScenarioBody.sessionId);

    const reopen = await callMCP(baseURL, token, 'creative_update_brief', {
      sessionId: createdBody.sessionId, scenarioId: 'image', scenarioVersion: 1, expectedBriefVersion: 1,
      brief: { ...brief, facts: [...brief.facts, { key: 'subject', value: 'Coffee', source: 'user-explicit', needsConfirmation: false }] },
    });

    expect(reopen.status, JSON.stringify(reopen.body)).toBe(200);
    const duplicateFactKey = await callMCP(baseURL, token, 'interaction_request', {
      sessionId: createdBody.sessionId,
      request: {
        kind: 'collect', title: 'Choose a design direction',
        pages: [{ pageId: 'page-1', fields: [
          { fieldId: 'style', factKey: 'visualDirection', label: 'Style', required: true, type: 'text' },
          { fieldId: 'color', factKey: 'visualDirection', label: 'Color', required: true, type: 'text' },
        ] }],
      },
    });

    expect(duplicateFactKey.status).toBe(400);
    expect(JSON.stringify(duplicateFactKey.body)).toContain('INTERACTION_INVALID');

    const duplicateCreate = await callMCP(baseURL, token, 'creative_update_brief', { scenarioId: 'image', scenarioVersion: 1, brief });

    expect(duplicateCreate.status).toBe(409);
    expect(JSON.stringify(duplicateCreate.body)).toContain('Reuse active creative session');
    const missingExpectedVersion = await callMCP(baseURL, token, 'creative_update_brief', { sessionId: createdBody.sessionId, scenarioId: 'image', scenarioVersion: 1, brief });

    expect(missingExpectedVersion.status).toBe(400);
    expect(JSON.stringify(missingExpectedVersion.body)).toContain('requires its current expectedBriefVersion');

    const requested = await callMCP(baseURL, token, 'interaction_request', interactionRequest);

    expect(requested.status).toBe(200);
    const requestedBody = requested.body as { interaction: { interactionId: string; interactionVersion: number; briefVersion: number } };

    expect(suspendForInteraction).toHaveBeenCalledOnce();

    const interactionId = requestedBody.interaction.interactionId;
    const canvasCapture = {
      canvasRevision: 2,
      canvasVersion: 3,
      canvasContentHash: 'b'.repeat(64),
      canvasSnapshot: {
        protocolVersion: 1, canvasRevision: 2, snapshotId: 'snapshot-2', capturedAt: '2026-10-23T00:00:00.000Z',
        document: { elements: [] }, selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
        capabilities: { commands: [], readOnly: false, maxCommands: 0 },
      },
    };
    const submission = (clientRequestId: string): string => JSON.stringify({
      protocolVersion: 1,
      locale: 'ar',
      response: {
        protocol: 'artis-interaction', version: 1, interactionId,
        expectedInteractionVersion: requestedBody.interaction.interactionVersion,
        expectedBriefVersion: requestedBody.interaction.briefVersion, clientRequestId, action: 'submit',
        answers: [{ fieldId: 'audience', value: { kind: 'option', optionId: 'customers' } }],
      },
      canvasCapture,
    });
    const response = await fetch(`${baseURL}/v1/projects/${project.id}/conversations/${conversation.id}/interactions/${interactionId}/responses`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: submission('answer-1'),
    });

    expect(response.status).toBe(202);
    expect(publishInteractionResolution).toHaveBeenCalledOnce();
    expect(publishInteractionResolution).toHaveBeenCalledWith('run-1', conversation.id, {
      interactionId,
      interactionVersion: requestedBody.interaction.interactionVersion,
      state: 'answered',
      responseId: expect.any(String),
    });
    expect(createCreativeContinuation).toHaveBeenCalledOnce();
    expect(createCreativeContinuation).toHaveBeenCalledWith(expect.objectContaining({
      runtimeContext: expect.objectContaining({
        locale: 'ar',
        canvasRevision: 2, canvasVersion: 3, canvasContentHash: 'b'.repeat(64),
        canvasSnapshot: expect.objectContaining({ canvasRevision: 2, snapshotId: 'snapshot-2' }),
      }),
    }));
    const responseBody = await response.json() as { responseId: string; continuationRun: { runId: string } };
    const retry = await fetch(`${baseURL}/v1/projects/${project.id}/conversations/${conversation.id}/interactions/${interactionId}/responses`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: submission('answer-1'),
    });
    const retryBody = await retry.json() as { responseId: string; replayed: boolean; continuationRun: { runId: string } };

    expect(retry.status).toBe(202);
    expect(retryBody).toMatchObject({ responseId: responseBody.responseId, replayed: true, continuationRun: { runId: responseBody.continuationRun.runId } });
    expect(publishInteractionResolution).toHaveBeenCalledOnce();
    const staleTab = await fetch(`${baseURL}/v1/projects/${project.id}/conversations/${conversation.id}/interactions/${interactionId}/responses`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: submission('answer-from-second-tab'),
    });

    expect(staleTab.status).toBe(409);
    expect(createCreativeContinuation).toHaveBeenCalledTimes(2);
    expect(dispatchedResponses.size).toBe(1);

    const unsupportedAssetField = await callMCP(baseURL, token, 'interaction_request', {
      sessionId: createdBody.sessionId,
      request: {
        kind: 'collect', title: 'Choose a reference',
        pages: [{ pageId: 'page-assets', fields: [{
          fieldId: 'reference', factKey: 'referenceAssetIds', label: 'Reference image', required: true, type: 'asset-select',
        }] }],
      },
    });

    expect(unsupportedAssetField.status).toBe(400);
    expect(JSON.stringify(unsupportedAssetField.body)).toContain('InteractionRequestDraft');
    expect(suspendForInteraction).toHaveBeenCalledOnce();
    expect(sessions.listSessions(project.id, conversation.id)[0].interactions).toHaveLength(1);
    const sessionsResponse = await fetch(`${baseURL}/v1/projects/${project.id}/conversations/${conversation.id}/creative-sessions`);
    const sessionsBody = await sessionsResponse.json() as { sessions: Array<{ interactions: Array<{ request: { interactionId: string }; state: string }> }> };

    expect(sessionsBody.sessions[0].interactions).toMatchObject([{ request: { interactionId }, state: 'answered' }]);

    // A canceled interaction has no continuation run to carry its resolution.
    const followup = sessions.requestInteraction({
      projectId: project.id, conversationId: conversation.id, sessionId: createdBody.sessionId,
      sourceRunId: responseBody.continuationRun.runId,
      request: { kind: 'collect', title: 'Next step', pages: [{ pageId: 'next', fields: [{
        fieldId: 'direction', factKey: 'visualDirection', label: 'Style', required: true, type: 'text',
      }] }] },
    });
    const cancel = () => fetch(`${baseURL}/v1/projects/${project.id}/conversations/${conversation.id}/interactions/${followup.interactionId}/responses`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ protocolVersion: 1, response: {
        protocol: 'artis-interaction', version: 1, interactionId: followup.interactionId, action: 'cancel', clientRequestId: 'cancel-1',
        expectedInteractionVersion: followup.interactionVersion, expectedBriefVersion: followup.briefVersion,
      } }),
    });

    expect(await (await cancel()).json()).toMatchObject({ state: 'canceled', replayed: false });
    expect(await (await cancel()).json()).toMatchObject({ state: 'canceled', replayed: true });
    expect(publishInteractionResolution).toHaveBeenCalledTimes(2);
    expect(publishInteractionResolution).toHaveBeenLastCalledWith(responseBody.continuationRun.runId, conversation.id, expect.objectContaining({
      state: 'canceled', interactionId: followup.interactionId,
    }));
    expect(createCreativeContinuation).toHaveBeenCalledTimes(2);
  });
});
