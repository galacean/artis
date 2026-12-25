import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { safeParseRunSSEEvent } from '@galacean/artis-app-protocol';
import type { CreateRunRequest, MediaTaskRecord } from '@galacean/artis-app-protocol';
import { loadBuiltInSkills } from '@galacean/artis-app-server/skills/built-in-skills';
import { RuntimeRegistry } from '@galacean/artis-app-server/runtimes/registry';
import type { AgentRuntimeAdapter, AgentRuntimeEventSink, AgentRuntimeStartInput } from '@galacean/artis-app-server/runtimes/types';
import { InMemoryRunStore } from '@galacean/artis-app-server/runs/run-store';
import { RunService } from '@galacean/artis-app-server/runs/run-service';
import { UIArtifactFileStore } from '@galacean/artis-plugins/ui-design/server/artifact-file-store';
import { UIDesignSystemFileStore } from '@galacean/artis-plugins/ui-design/server/design-system-file-store';
import { UIProjectFileStore } from '@galacean/artis-plugins/ui-design/server/project-file-store';
import { UIWorkflowService } from '@galacean/artis-plugins/ui-design/server/workflow-service';
import { workflowFixture, adapterFor } from './workflow-fixture';
import { uiStorage } from '../ui-storage-fixture.js';

describe('explicit UI workflow run integration', () => {
  let dataDirectory: string | undefined;

  afterEach(async () => {
    if (dataDirectory) {
      await rm(dataDirectory, { recursive: true, force: true });
      dataDirectory = undefined;
    }
  });

  it('deduplicates explicit UI tasks, cancels canceled workflows, and preserves waiting media after completion', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-workflow-run-'));
    const workflows = new UIProjectFileStore(await uiStorage(dataDirectory));
    const uiWorkflowService = new UIWorkflowService(
      workflows,
      new UIArtifactFileStore(await uiStorage(dataDirectory)),
      new UIDesignSystemFileStore(await uiStorage(dataDirectory)),
    );
    let startInput: AgentRuntimeStartInput | undefined;
    let runtimeSink: AgentRuntimeEventSink | undefined;
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'ui-test', displayName: 'UI test runtime', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'ui-test', available: true }),
      start: async (input, sink) => {
        startInput = input;
        runtimeSink = sink;

        return {};
      },
      cancel: async () => {},
    };
    const prepareProjectDirectory = vi.fn(async () => {});
    const runStore = new InMemoryRunStore();
    const service = new RunService(runStore, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory,
      resolveProjectDirectory: ({ projectId }) => `/test-projects/${projectId}`,
      stageBuiltInSkills: async () => {},
      plugins: workflowFixture((): RunService => service, uiWorkflowService),
    });

    await service.initialize();
    const request: CreateRunRequest = {
      protocolVersion: PROTOCOL_VERSION,
      projectId: 'project-1',
      conversationId: 'conversation-1',
      clientRequestId: 'ui-create-1',
      message: 'Create a project dashboard.',
      runtimeId: 'ui-test',
      agentId: 'plugin',
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { output: 'html', device: 'desktop' } },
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
    };
    const creativeExecution = { sessionId: 'trusted-direct-test', briefVersion: 1 };
    const first = await service.createRun(request, { creativeExecution });
    const duplicate = await service.createRun(request, { creativeExecution });
    const replay = (await service.subscribe(first.run.runId, 'conversation-1', 0, () => {})).events;
    const resumed = (await service.subscribe(first.run.runId, 'conversation-1', 1, () => {})).events;

    expect(first.created).toBe(true);
    expect(duplicate.created).toBe(false);
    expect(first.run.status).toBe('running');
    expect(startInput?.pluginContext).toMatchObject({ stage: 'resolve_request', status: 'running', stateVersion: 0 });
    expect(workflows.listWorkflows('project-1')).toHaveLength(1);
    // UI storage is prepared by its own service; this API executor needs no native cwd/Skills.
    expect(prepareProjectDirectory).not.toHaveBeenCalled();
    const events = replay;

    expect(events.map(event => event.type === 'agent' ? event.payload.type === 'plugin' ? event.payload.name : event.payload.type : event.type)).toContain('ui_workflow');
    expect(events.some(event => event.type === 'agent' && event.payload.type === 'plugin' && event.payload.name === 'ui_draft')).toBe(false);
    expect(events.every(event => safeParseRunSSEEvent(event).success)).toBe(true);
    expect(resumed.map(event => event.eventId)).toEqual(events.filter(event => event.eventId > 1).map(event => event.eventId));
    await service.cancelRun(first.run.runId, 'conversation-1');
    const canceledEvents = await runStore.replayEvents(first.run.runId);

    expect(canceledEvents.at(-2)).toMatchObject({
      type: 'agent',
      payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: expect.any(String), data: {
        workflowId: (startInput?.pluginContext as { workflowId: string }).workflowId,
        status: 'canceled',
        stage: 'canceled',
      } },
    });
    expect(canceledEvents.at(-1)).toMatchObject({
      type: 'end',
      payload: { reason: 'canceled' },
    });
    expect(canceledEvents.some(event => event.type === 'agent' && event.payload.type === 'plugin' && event.payload.name === 'ui_draft')).toBe(false);
    expect(workflows.listWorkflows('project-1')).toEqual([
      expect.objectContaining({ status: 'canceled', stage: 'canceled', pendingAction: null }),
    ]);

    const interactionRun = await service.createRun({ ...request, clientRequestId: 'ui-create-interaction' }, { creativeExecution });
    const interactionWorkflow = workflows.listWorkflows('project-1').find(workflow => workflow.activeRunId === interactionRun.run.runId)!;

    await service.suspendForInteraction(interactionRun.run.runId, 'conversation-1', {
      protocol: 'artis-interaction', version: 1, interactionId: 'interaction-1', interactionVersion: 1,
      sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: interactionRun.run.runId,
      briefVersion: 1, title: 'Choose a direction', kind: 'collect',
      pages: [{ pageId: 'page-1', fields: [{ fieldId: 'direction', factKey: 'direction', label: 'Direction', required: false, type: 'text' }] }],
    });
    const interactionEvents = await runStore.replayEvents(interactionRun.run.runId);

    expect(interactionEvents.at(-2)).toMatchObject({
      type: 'agent',
      payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: expect.any(String), data: { workflowId: interactionWorkflow.workflowId, status: 'paused', stage: 'resolve_request', progress: 0.05 } },
    });
    expect(interactionEvents.at(-1)).toMatchObject({ type: 'end', payload: { reason: 'suspended' } });
    expect(await workflows.getWorkflow('project-1', interactionWorkflow.workflowId)).toMatchObject({ status: 'paused', stage: 'resolve_request' });
    expect(interactionEvents.every(event => safeParseRunSSEEvent(event).success)).toBe(true);

    const continued = await service.createRun({
      ...request,
      clientRequestId: 'ui-resume-interaction',
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'resume', input: { workflowId: interactionWorkflow.workflowId } },
    }, { creativeExecution });

    expect(startInput?.pluginContext).toMatchObject({ workflowId: interactionWorkflow.workflowId, status: 'running' });
    await service.cancelRun(continued.run.runId, 'conversation-1');

    const mediaRun = await service.createRun({
      ...request,
      clientRequestId: 'ui-create-media',
      message: 'Create a dashboard hero image.',
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { output: 'image', device: 'desktop' } },
    }, { creativeExecution: { sessionId: 'trusted-direct-test', briefVersion: 1 } });
    const mediaWorkflow = workflows.listWorkflows('project-1').find(workflow => workflow.activeRunId === mediaRun.run.runId)!;

    await workflows.updateWorkflow('project-1', mediaWorkflow.workflowId, mediaWorkflow.stateVersion, {
      status: 'running',
      stage: 'waiting_media',
      mediaTaskId: 'media-task-1',
      pendingAction: null,
    });
    await runtimeSink!.end('completed');
    const completedEvents = await runStore.replayEvents(mediaRun.run.runId);

    expect(completedEvents.at(-1)).toMatchObject({ type: 'end', payload: { reason: 'completed' } });
    expect(completedEvents).not.toContainEqual(expect.objectContaining({
      type: 'agent',
      payload: expect.objectContaining({ type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: expect.any(String) }),
    }));
    expect(completedEvents).not.toContainEqual(expect.objectContaining({
      type: 'agent',
      payload: expect.objectContaining({ type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_workflow', summary: expect.any(String), data: { status: 'failed' } }),
    }));
    expect(await workflows.getWorkflow('project-1', mediaWorkflow.workflowId)).toMatchObject({
      status: 'running',
      stage: 'waiting_media',
      mediaTaskId: 'media-task-1',
    });
  });

  it('keeps runtime preflight failures independent from creative execution records', async () => {
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {},
      resolveProjectDirectory: () => '/test-projects/project-1',
      stageBuiltInSkills: async () => {},
    });

    await service.initialize();

    await expect(service.createRun({
      protocolVersion: PROTOCOL_VERSION,
      projectId: 'project-1',
      conversationId: 'conversation-1',
      clientRequestId: 'ui-preflight-failure',
      message: 'Create a project dashboard.',
      runtimeId: 'missing-runtime',
      agentId: 'plugin',
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { output: 'html', device: 'desktop' } },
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
    }, { creativeExecution: { sessionId: 'trusted-direct-test', briefVersion: 1 } })).rejects.toMatchObject({ code: 'RUNTIME_NOT_FOUND' });
  });

  it('publishes deduplicated media_task trace events with workflowId for UI workflow media tasks', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-workflow-media-trace-'));
    const workflows = new UIProjectFileStore(await uiStorage(dataDirectory));
    const uiWorkflowService = new UIWorkflowService(
      workflows,
      new UIArtifactFileStore(await uiStorage(dataDirectory)),
      new UIDesignSystemFileStore(await uiStorage(dataDirectory)),
    );
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'ui-test', displayName: 'UI test runtime', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'ui-test', available: true }),
      start: async () => ({}),
      cancel: async () => {},
    };
    const mediaTasks = new Map<string, MediaTaskRecord>();
    const taskId = 'ui-media-task-1';
    const baseTask: MediaTaskRecord = {
      id: taskId,
      projectId: 'project-1',
      clientRequestId: 'ui-html-hero',
      status: 'running',
      surface: 'image',
      providerId: 'custom-image',
      model: 'configured-image',
      request: { prompt: 'A minimal editorial hero photograph' },
      progress: [{ occurredAt: '2026-12-09T11:39:00.000Z', message: 'Generation started.', stage: 'running', percent: 0 }],
      startedAt: '2026-12-09T11:39:00.000Z',
      createdAt: '2026-12-09T11:39:00.000Z',
      updatedAt: '2026-12-09T11:39:00.000Z',
    };

    mediaTasks.set(taskId, baseTask);
    const runStore = new InMemoryRunStore();
    const service = new RunService(runStore, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {},
      resolveProjectDirectory: ({ projectId }) => `/test-projects/${projectId}`,
      stageBuiltInSkills: async () => {},
      mediaService: {
        openResource: async () => undefined,
        get: id => mediaTasks.get(id),
      },
      plugins: workflowFixture((): RunService => service, uiWorkflowService, { get: (id: string) => mediaTasks.get(id) }),
    });

    await service.initialize();
    const created = await service.createRun({
      protocolVersion: PROTOCOL_VERSION,
      projectId: 'project-1',
      conversationId: 'conversation-1',
      clientRequestId: 'ui-media-trace-run',
      message: 'Create a landing page with generated photography.',
      runtimeId: 'ui-test',
      agentId: 'plugin',
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { output: 'html', device: 'desktop' } },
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
    }, { creativeExecution: { sessionId: 'trusted-direct-test', briefVersion: 1 } });
    const workflow = workflows.listWorkflows('project-1')[0];
    const withMedia = {
      ...workflow,
      status: 'running' as const,
      stage: 'waiting_media' as const,
      pendingAction: null,
      mediaTaskId: taskId,
      htmlMediaTasks: [{ slotId: 'hero', alt: 'Hero photo', taskId }],
    };

    await adapterFor(service).publishUIWorkflowResult(created.run.runId, { workflow: withMedia });
    // Repeated snapshot with unchanged state should be deduplicated.
    await adapterFor(service).publishUIWorkflowResult(created.run.runId, { workflow: withMedia });

    mediaTasks.set(taskId, {
      ...baseTask,
      status: 'failed',
      error: { code: 'MEDIA_GENERATION_FAILED', message: 'Upstream image gateway returned 500.' },
      endedAt: '2026-12-09T11:39:10.000Z',
      updatedAt: '2026-12-09T11:39:10.000Z',
    });
    await adapterFor(service).publishUIWorkflowResult(created.run.runId, {
      workflow: { ...withMedia, status: 'failed' as const, stage: 'failed' as const, pendingAction: null },
    });

    const events = await runStore.replayEvents(created.run.runId);
    const mediaEvents = events.filter(event => event.type === 'agent' && event.payload.type === 'media_task');

    expect(events.every(event => safeParseRunSSEEvent(event).success)).toBe(true);
    expect(mediaEvents).toHaveLength(2);
    expect(mediaEvents[0]).toMatchObject({
      type: 'agent',
      payload: {
        type: 'media_task',
        workflowId: workflow.workflowId,
        task: { id: taskId, status: 'running' },
      },
    });
    expect(mediaEvents[1]).toMatchObject({
      type: 'agent',
      payload: {
        type: 'media_task',
        workflowId: workflow.workflowId,
        task: {
          id: taskId,
          status: 'failed',
          error: { code: 'MEDIA_GENERATION_FAILED', message: 'Upstream image gateway returned 500.' },
        },
      },
    });
  });

  it('publishes a diagnostic and marks the creative session failed when a UI workflow fails during run completion', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-workflow-fail-'));
    const workflows = new UIProjectFileStore(await uiStorage(dataDirectory));
    const uiWorkflowService = new UIWorkflowService(
      workflows,
      new UIArtifactFileStore(await uiStorage(dataDirectory)),
      new UIDesignSystemFileStore(await uiStorage(dataDirectory)),
    );
    let runtimeSink: AgentRuntimeEventSink | undefined;
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'ui-test', displayName: 'UI test runtime', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'ui-test', available: true }),
      start: async (_input, sink) => {
        runtimeSink = sink;

        return {};
      },
      cancel: async () => {},
    };
    const completedStates: ('delivered' | 'failed' | 'canceled')[] = [];
    const runStore = new InMemoryRunStore();
    const service = new RunService(runStore, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {},
      resolveProjectDirectory: ({ projectId }) => `/test-projects/${projectId}`,
      stageBuiltInSkills: async () => {},
      completeCreativeExecution: (_context, state) => {
        completedStates.push(state);

        return state;
      },
      plugins: workflowFixture((): RunService => service, {
        start: (...args) => uiWorkflowService.start(...args),
        resume: (...args) => uiWorkflowService.resume(...args),
        findWorkflowIdForRun: (...args) => uiWorkflowService.findWorkflowIdForRun(...args),
        readProjectContext: (...args) => uiWorkflowService.readProjectContext(...args),
        getHTMLCreativeSessionId: (...args) => uiWorkflowService.getHTMLCreativeSessionId(...args),
        cancelConversation: (...args) => uiWorkflowService.cancelConversation(...args),
        terminateForRun: async (projectId, _conversationId, _runId, _reason) => {
          const workflow = workflows.listWorkflows(projectId)[0];

          return {
            workflow: {
              ...workflow,
              status: 'failed',
              stage: 'failed',
              pendingAction: null,
              mediaTaskId: 'media-429',
            },
            error: {
              code: 'MEDIA_GENERATION_FAILED',
              message: 'Custom Image API returned HTTP 429: rate limit exceeded.',
            },
          };
        },
      }),
    });

    await service.initialize();
    const created = await service.createRun({
      protocolVersion: PROTOCOL_VERSION,
      projectId: 'project-1',
      conversationId: 'conversation-1',
      clientRequestId: 'ui-fail-creative-run',
      message: 'Create a luxury product page.',
      runtimeId: 'ui-test',
      agentId: 'plugin',
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: { output: 'html', device: 'desktop' } },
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
    }, { creativeExecution: { sessionId: 'creative-fail-session', briefVersion: 2 } });

    await runtimeSink!.end('completed');
    const events = await runStore.replayEvents(created.run.runId);

    expect(events.every(event => safeParseRunSSEEvent(event).success)).toBe(true);
    expect(completedStates).toEqual(['failed']);
    expect(events).toContainEqual(expect.objectContaining({
      type: 'diagnostic',
      payload: {
        code: 'MEDIA_GENERATION_FAILED',
        message: 'Custom Image API returned HTTP 429: rate limit exceeded.',
      },
    }));
    expect(events).toContainEqual(expect.objectContaining({
      type: 'agent',
      payload: expect.objectContaining({
        type: 'creative_session_updated',
        sessionId: 'creative-fail-session',
        state: 'failed',
      }),
    }));
  });
});
