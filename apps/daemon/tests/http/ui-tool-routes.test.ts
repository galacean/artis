import express from 'express';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { safeParseRunSSEEvent } from '@galacean/artis-app-protocol';
import { CreativeSessionConflictError } from '@galacean/artis-app-server/creative/creative-session-service';
import { loadBuiltInDesignSystems } from '@galacean/artis-plugins/ui-design/server/catalog';
import { createUIArtifactRouter } from '@galacean/artis-plugins/ui-design/server/ui-artifact-routes';
import { RuntimeRegistry } from '@galacean/artis-app-server/runtimes/registry';
import type { AgentRuntimeAdapter } from '@galacean/artis-app-server/runtimes/types';
import { InMemoryRunStore } from '@galacean/artis-app-server/runs/run-store';
import { RunService } from '@galacean/artis-app-server/runs/run-service';
import { ToolTokenStore } from '@galacean/artis-app-server/security/tool-token-store';
import { loadBuiltInSkills } from '@galacean/artis-app-server/skills/built-in-skills';
import { UIArtifactFileStore } from '@galacean/artis-plugins/ui-design/server/artifact-file-store';
import { UIDesignSystemFileStore } from '@galacean/artis-plugins/ui-design/server/design-system-file-store';
import { UIProjectFileStore } from '@galacean/artis-plugins/ui-design/server/project-file-store';
import { UIWorkflowService } from '@galacean/artis-plugins/ui-design/server/workflow-service';
import { uiStorage } from '../ui-storage-fixture.js';
import { callMCP, mcpFixture } from './mcp-fixture.js';

describe('UI tool routes', () => {
  let server: Server | undefined;
  let dataDirectory: string | undefined;

  afterEach(async () => {
    if (server) {
      await new Promise<void>(resolve => server!.close(() => resolve()));
      server = undefined;
    }
    if (dataDirectory) {
      await rm(dataDirectory, { recursive: true, force: true });
      dataDirectory = undefined;
    }
  });

  it('serves published PNG bytes only for a valid image artifact reference', async () => {
    const image = Buffer.from('published PNG');
    const app = express();

    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-image-'));
    const storage = await uiStorage(dataDirectory);
    const hash = await storage.objects.put(image);

    storage.views!.publish('project-1', {
      id: 'artifact-1', type: 'ui-design.image', mediaType: 'image/png', entry: 'image.png', formatVersion: 1,
      revision: 1, contentHash: hash, title: 'PNG', files: [{ path: 'image.png', hash, size: image.length }],
    });
    app.use(storage.views!.router);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const url = `http://127.0.0.1:${address.port}/v1/projects/project-1/views/artifact-1/revisions/1?file=image.png`;

    expect((await fetch(`${url}&contentHash=invalid`)).status).toBe(409);
    const response = await fetch(`${url}&contentHash=${hash}`);

    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(image);
    expect((await fetch(url.replace('project-1', 'other-project'))).status).toBe(404);
  });

  it('lists paused workflows by conversation and persists explicit abandonment', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-recovery-route-'));
    const uiService = new UIWorkflowService(
      new UIProjectFileStore(await uiStorage(dataDirectory)),
      new UIArtifactFileStore(await uiStorage(dataDirectory)),
      new UIDesignSystemFileStore(await uiStorage(dataDirectory)),
      { builtInDesignSystems: await loadBuiltInDesignSystems() },
    );
    const paused = await uiService.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a dashboard.',
      activationSource: 'explicit-task',
    });
    const ready = await uiService.submitAction(
      'project-1', paused.workflow.workflowId, 'run-1', paused.action!.actionId, paused.action!.stateVersion,
      { decision: 'ready', summary: 'A dashboard page.' },
    );
    const planned = await uiService.submitAction(
      'project-1', paused.workflow.workflowId, 'run-1', ready.action!.actionId, ready.action!.stateVersion,
      { title: 'Dashboard', summary: 'A dashboard page.', sections: [{ id: 'main', title: 'Main', description: 'Dashboard content.' }], imageNeeds: [] },
    );

    await uiService.submitAction(
      'project-1', paused.workflow.workflowId, 'run-1', planned.action!.actionId, planned.action!.stateVersion,
      { content: '<main><h1>Draft</h1></main>', done: false },
    );

    await uiService.terminateForRun('project-1', 'conversation-1', 'run-1', 'completed');
    const app = express();

    app.use((await uiStorage(dataDirectory)).views!.router);
    app.use(createUIArtifactRouter(uiService));
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const baseURL = `http://127.0.0.1:${address.port}/v1/projects/project-1/conversations`;
    const recoverableURL = `${baseURL}/conversation-1/ui/workflows/recoverable`;
    const recoverable = await fetch(recoverableURL);

    expect(await recoverable.json()).toMatchObject({
      workflows: [{ workflowId: paused.workflow.workflowId, output: 'html', device: 'desktop' }],
      discardedWorkflowIds: [],
    });

    const abandoned = await fetch(`${baseURL}/conversation-1/ui/workflows/${paused.workflow.workflowId}/abandon`, { method: 'POST' });

    expect(abandoned.status).toBe(200);
    expect(await (await fetch(recoverableURL)).json()).toMatchObject({
      workflows: [],
      discardedWorkflowIds: [paused.workflow.workflowId],
    });
  });

  it('requires run-bound scopes and dispatches start, read, and agent responses', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-tool-route-'));
    const workflows = new UIProjectFileStore(await uiStorage(dataDirectory));
    const uiService = new UIWorkflowService(
      workflows,
      new UIArtifactFileStore(await uiStorage(dataDirectory)),
      new UIDesignSystemFileStore(await uiStorage(dataDirectory)),
      { builtInDesignSystems: await loadBuiltInDesignSystems() },
    );
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run-1', 'project-1', undefined, 'conversation-1', ['ui:read', 'ui:write']);
    const publishedWorkflowIds: string[] = [];
    const bindHTMLCreativeExecution = vi.fn()
      .mockRejectedValueOnce(new CreativeSessionConflictError('ACTIVE_SESSION_CONFLICT', 'Another creative session is active.'));
    const runs = {
      getRun: async (runId: string, conversationId: string) => ({
        runId,
        conversationId,
        projectId: 'project-1',
        status: 'running',
      }),
      assertToolRunActive: vi.fn(async () => {}),
      getCreativeExecutionContext: vi.fn(async () => undefined),
      bindHTMLCreativeExecution,
      publishUIWorkflowResult: async (_runId: string, result: { workflow: { workflowId: string } }) => {
        publishedWorkflowIds.push(result.workflow.workflowId);
      },
    } as unknown as RunService;
    const app = express();

    app.use(express.json());
    app.use((await uiStorage(dataDirectory)).views!.router);
    app.use(createUIArtifactRouter(uiService));
    app.use(await mcpFixture(tokens, { runs, ui: uiService }));
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const baseURL = `http://127.0.0.1:${address.port}`;
    const missingArtifact = await fetch(`${baseURL}/v1/projects/project-1/views/missing/revisions/1`);
    const invalidRevision = await fetch(`${baseURL}/v1/projects/project-1/views/missing/revisions/0`);

    expect(missingArtifact.status).toBe(404);
    expect(invalidRevision.status).toBe(400);

    const activeSessionConflict = await callMCP(baseURL, token, 'ui_workflow_start', { request: { output: 'html', device: 'desktop' }, message: 'Create a project overview.' });
    const activeSessionConflictBody = JSON.stringify(activeSessionConflict.body);

    expect(activeSessionConflict.status).toBe(409);
    expect(activeSessionConflictBody).toContain('Another creative session is active.');

    const start = await callMCP(baseURL, token, 'ui_workflow_start', {
      request: { output: 'html', device: 'desktop' },
      message: 'Create a clean project overview.',
    });
    const started = start.body as {
      workflow: { workflowId: string; stateVersion: number };
      action: { actionId: string; type: string; stateVersion: number };
    };

    expect(start.status).toBe(200);
    expect(started.action.type).toBe('resolve_request');

    const read = await callMCP(baseURL, token, 'ui_workflow_read', { workflowId: started.workflow.workflowId });
    const context = read.body as { workflow: { pendingAction: { actionId: string } } };

    expect(read.status).toBe(200);
    expect(context.workflow.pendingAction.actionId).toBe(started.action.actionId);

    const submitted = await callMCP(baseURL, token, 'ui_workflow_agent_response', {
      workflowId: started.workflow.workflowId,
      actionId: started.action.actionId,
      stateVersion: started.action.stateVersion,
      response: { decision: 'ready', summary: 'A clear project overview.' },
    });
    const submittedBody = submitted.body as {
      action: { actionId: string; type: string; stateVersion: number };
    };

    expect(submitted.status).toBe(200);
    expect(submittedBody.action.type).toBe('plan_page');
    expect(publishedWorkflowIds).toHaveLength(2);
    expect(new Set(publishedWorkflowIds).size).toBe(1);

    const submitAction = async (action: { actionId: string; stateVersion: number }, response: unknown) => {
      const result = await callMCP(baseURL, token, 'ui_workflow_agent_response', {
        workflowId: started.workflow.workflowId,
        actionId: action.actionId,
        stateVersion: action.stateVersion,
        response,
      });

      expect(result.status).toBe(200);

      return result.body as {
        action?: { actionId: string; type: string; stateVersion: number };
        artifact?: { id: string; revision: number };
      };
    };
    const planned = await submitAction(submittedBody.action, {
      title: 'Project overview',
      summary: 'A concise overview.',
      sections: [{ id: 'overview', title: 'Overview', description: 'Current status.' }],
      imageNeeds: [],
    });
    const oversizedChunk = await callMCP(baseURL, token, 'ui_workflow_agent_response', {
      workflowId: started.workflow.workflowId,
      actionId: planned.action!.actionId,
      stateVersion: planned.action!.stateVersion,
      response: { content: 'a'.repeat(16_001), done: false },
    });

    expect(oversizedChunk.status).toBe(400);
    expect(JSON.stringify(oversizedChunk.body)).toContain('16000');
    const drafted = await submitAction(planned.action!, { content: '<main><h1>Overview</h1></main>', done: true });
    const draftPreview = await fetch(
      `${baseURL}/v1/projects/project-1/ui/workflows/${started.workflow.workflowId}/draft`,
    );
    const draftBody = await draftPreview.json() as {
      status: string;
      logicalViewport: { width: number; height: number };
      content: string;
    };

    expect(draftPreview.status).toBe(200);
    expect(draftBody).toMatchObject({
      status: 'running',
      logicalViewport: { width: 1440, height: 900 },
    });
    expect(draftBody.content).toContain('<h1>Overview</h1>');
    const published = await submitAction(drafted.action!, {});
    const url = `${baseURL}/v1/projects/project-1/views/${published.artifact!.id}/revisions/${published.artifact!.revision}`;
    const servedArtifact = await fetch(url);

    expect(servedArtifact.status).toBe(200);
    expect(await servedArtifact.json()).toMatchObject({ id: published.artifact!.id, entry: 'index.html' });
    expect(await (await fetch(url + '?file=index.html')).text()).toContain('Overview');
    const revisionsResponse = await fetch(
      `${baseURL}/v1/projects/project-1/ui/artifacts/${published.artifact!.id}/revisions`,
    );

    expect(revisionsResponse.status).toBe(200);
    expect(await revisionsResponse.json()).toMatchObject({
      artifactId: published.artifact!.id,
      revisions: [published.artifact],
    });
    const conversationContextResponse = await callMCP(baseURL, token, 'ui_workflow_read', {});
    const conversationContext = conversationContextResponse.body;

    expect(conversationContextResponse.status).toBe(200);

    expect(conversationContext.recentArtifacts).toContainEqual(expect.objectContaining({
      id: published.artifact!.id,
      revision: published.artifact!.revision,
      workflowId: started.workflow.workflowId,
    }));

    const unauthorized = await callMCP(baseURL, '', 'ui_workflow_read', { workflowId: started.workflow.workflowId });

    expect(unauthorized.status).toBe(401);
  });

  it('starts a UI workflow without a generation authorization record', async () => {
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run-unconfirmed', 'project-1', undefined, 'conversation-1', ['ui:read', 'ui:write']);
    const start = vi.fn(async () => ({ workflow: { workflowId: 'ui-workflow-1' } }));
    const uiService = { start } as unknown as UIWorkflowService;
    const runs = {
      getRun: async (runId: string, conversationId: string) => ({ runId, conversationId, projectId: 'project-1', status: 'running' }),
      assertToolRunActive: async () => {},
      getCreativeExecutionContext: async () => undefined,
      bindHTMLCreativeExecution: async () => undefined,
      publishUIWorkflowResult: async () => {},
    } as unknown as RunService;
    const app = express();

    app.use(express.json());
    app.use(await mcpFixture(tokens, { runs, ui: uiService }));
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const response = await callMCP('http://127.0.0.1:' + address.port, token, 'ui_workflow_start', { request: { output: 'html', device: 'desktop' }, message: 'Build a prototype.' });

    expect(response.status).toBe(200);
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'project-1' }));
  });

  it('streams a scoped UI tool workflow through the run event log to its final artifact', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-tool-run-'));
    const workflows = new UIProjectFileStore(await uiStorage(dataDirectory));
    const uiService = new UIWorkflowService(
      workflows,
      new UIArtifactFileStore(await uiStorage(dataDirectory)),
      new UIDesignSystemFileStore(await uiStorage(dataDirectory)),
      { builtInDesignSystems: await loadBuiltInDesignSystems() },
    );
    const tokens = new ToolTokenStore();
    let runs!: RunService;
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'ui-tool-test', displayName: 'UI tool test runtime', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'ui-tool-test', available: true }),
      start: async (_input, sink, context) => {
        const environment = context.toolEnvironment;
        const baseURL = environment?.ARTIS_DAEMON_URL;
        const token = environment?.ARTIS_TOOL_TOKEN;

        if (!baseURL || !token) {
          throw new Error('The test runtime did not receive run-scoped UI tool credentials.');
        }
        const invoke = async (name: string, body: unknown): Promise<{
          workflow?: { workflowId: string; pendingAction?: { actionId: string } };
          action?: { actionId: string; stateVersion: number };
          artifact?: { id: string; revision: number };
        }> => {
          const response = await callMCP(baseURL, token, 'ui_workflow_' + name, body);
          const result = response.body as {
            workflow?: { workflowId: string; pendingAction?: { actionId: string } };
            action?: { actionId: string; stateVersion: number };
            artifact?: { id: string; revision: number };
          };

          expect(response.status).toBe(200);

          return result;
        };
        const started = await invoke('start', {
          request: { output: 'html', device: 'desktop' },
          message: 'Create a project overview.',
        });
        const workflowId = started.workflow?.workflowId;
        const initialAction = started.action;

        if (!workflowId || !initialAction) {
          throw new Error('The UI workflow start response omitted its workflow or pending action.');
        }
        const contextRead = await invoke('read', { workflowId });

        expect(contextRead.workflow?.pendingAction?.actionId).toBe(initialAction.actionId);
        const submit = async (pendingAction: { actionId: string; stateVersion: number }, response: unknown) => {
          const result = await invoke('agent_response', {
            workflowId,
            actionId: pendingAction.actionId,
            stateVersion: pendingAction.stateVersion,
            response,
          });

          if (!result.action) {
            throw new Error('The UI workflow response omitted its next action.');
          }

          return result.action;
        };
        let action = await submit(initialAction, {
          decision: 'ready',
          summary: 'A project overview.',
        });

        action = await submit(action, {
          title: 'Project overview',
          summary: 'A concise project overview.',
          sections: [{ id: 'overview', title: 'Overview', description: 'Current status.' }],
          imageNeeds: [],
        });
        action = await submit(action, {
          content: '<main><h1>Project overview</h1></main>',
          done: true,
        });
        const published = await invoke('agent_response', {
          workflowId,
          actionId: action.actionId,
          stateVersion: action.stateVersion,
          response: {},
        });

        if (!published.artifact) {
          throw new Error('The final UI workflow response omitted its artifact reference.');
        }
        const artifactResponse = await fetch(
          `${baseURL}/v1/projects/project-1/views/${published.artifact.id}/revisions/${published.artifact.revision}?file=index.html`,
        );

        expect(artifactResponse.status).toBe(200);
        expect(await artifactResponse.text()).toContain('Project overview');
        const invalidResume = await callMCP(baseURL, token, 'ui_workflow_resume', { workflowId, message: 'Change the page.' });

        expect(invalidResume.status).toBe(400);
        const resumed = await invoke('resume', { workflowId });

        expect(resumed.workflow?.workflowId).toBe(workflowId);
        await sink.end('completed');

        return {};
      },
      cancel: async () => {},
    };
    const app = express();
    let uiRoutes: ReturnType<typeof express.Router> | undefined;

    app.use(express.json());
    app.use((request, response, next) => uiRoutes ? uiRoutes(request, response, next) : next());
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server!.once('listening', () => resolve()));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test HTTP server did not bind a TCP port.');
    }
    const baseURL = `http://127.0.0.1:${address.port}`;

    const runStore = new InMemoryRunStore();

    runs = new RunService(runStore, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {},
      resolveProjectDirectory: ({ projectId }) => `/test-projects/${projectId}`,
      stageBuiltInSkills: async () => {},
      createToolEnvironment: (runId, projectId, conversationId) => ({
        ARTIS_DAEMON_URL: baseURL,
        ARTIS_TOOL_TOKEN: tokens.mint(runId, projectId, undefined, conversationId, ['ui:read', 'ui:write']).token,
      }),
    });
    uiRoutes = express.Router();
    uiRoutes.use((await uiStorage(dataDirectory)).views!.router);
    uiRoutes.use(createUIArtifactRouter(uiService));
    uiRoutes.use(await mcpFixture(tokens, { runs, ui: uiService }));
    await runs.initialize();
    const { run } = await runs.createRun({
      protocolVersion: PROTOCOL_VERSION,
      projectId: 'project-1',
      conversationId: 'conversation-1',
      clientRequestId: 'ui-tool-run-1',
      message: 'Create a project overview.',
      runtimeId: 'ui-tool-test',
      agentId: 'agent',
      task: { kind: 'agent' },
      canvasRevision: 1,
      canvasVersion: 0,
      canvasContentHash: 'a'.repeat(64),
      canvasSnapshot: {
        protocolVersion: PROTOCOL_VERSION,
        canvasRevision: 1,
        snapshotId: 'snapshot-1',
        capturedAt: new Date().toISOString(),
        document: { elements: [] },
        selection: { selectedIds: [] },
        viewport: { zoom: 1, x: 0, y: 0 },
        capabilities: { commands: [], readOnly: false, maxCommands: 0 },
      },
    }, { creativeExecution: { sessionId: 'session-confirmed-test', briefVersion: 1 } });
    const events = await runStore.replayEvents(run.runId);
    const uiEvents = events.filter(event => event.type === 'agent' &&
      event.payload.type === 'plugin' && ['ui_workflow', 'ui_draft', 'ui_artifact'].includes(event.payload.name));

    expect(run.status, JSON.stringify(events)).toBe('completed');
    expect(workflows.listWorkflows('project-1')[0]).toMatchObject({
      creativeExecution: { sessionId: 'session-confirmed-test', briefVersion: 1 },
    });
    expect(events.every(event => safeParseRunSSEEvent(event).success)).toBe(true);
    expect(uiEvents.map(event => event.type === 'agent' ? event.payload.type === 'plugin' ? event.payload.name : event.payload.type : event.type)).toEqual(
      expect.arrayContaining(['ui_workflow', 'ui_draft', 'ui_artifact']),
    );
    expect(uiEvents.some(event => event.type === 'agent' && event.payload.type === 'plugin' && event.payload.name === 'ui_artifact' &&
      (event.payload.data.artifact as { title: string }).title === 'Project overview' && event.payload.data.status === 'planned')).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'end', payload: { reason: 'completed' } });
  });
});
