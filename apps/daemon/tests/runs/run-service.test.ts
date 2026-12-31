import { UIContributions } from '@galacean/artis-plugins/ui-design/server/contributions';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasCommandResult, CanvasContextUpdate } from '@galacean/artis-agent-sdk/protocol';
import type { CreateRunRequest, MediaTaskRecord } from '@galacean/artis-app-protocol';
import type { ItemSchema } from '@galacean/artis';
import { RuntimeRegistry } from '@galacean/artis-app-server/runtimes/registry';
import { RunService } from '@galacean/artis-app-server/runs/run-service';
import { InMemoryRunStore, RunDirectoryStore } from '@galacean/artis-app-server/runs/run-store';
import { loadBuiltInSkills } from '@galacean/artis-app-server/skills/built-in-skills';
import type { CanvasRepository } from '@galacean/artis-app-server/storage/canvas-repository';
import type { AgentRuntimeAdapter, AgentRuntimeEventSink, AgentRuntimeHandle, AgentRuntimeLaunchContext, AgentRuntimeStartInput } from '@galacean/artis-app-server/runtimes/types';
import type { CreativeContinuationJob } from '@galacean/artis-app-server/creative/creative-session-service';
import { createUIAgentAction } from '@galacean/artis-plugins/ui-design/server/action-registry';
import type { UIWorkflowState } from '@galacean/artis-plugins/ui-design/server/project-file-store';
import { workflowFixture } from './workflow-fixture';
import { scriptedRuntime } from '../scripted-runtime.js';

function createRequest (overrides: Partial<CreateRunRequest> = {}): CreateRunRequest {
  const canvasRevision = overrides.canvasRevision ?? 2;

  return {
    protocolVersion: PROTOCOL_VERSION,
    projectId: 'project-1',
    conversationId: 'session-1',
    clientRequestId: 'request-1',
    message: 'Make the title blue.',
    runtimeId: 'test',
    agentId: 'agent',
    task: { kind: 'agent' },
    canvasRevision,
    canvasVersion: 1,
    canvasContentHash: 'a'.repeat(64),
    canvasSnapshot: {
      protocolVersion: PROTOCOL_VERSION, canvasRevision, snapshotId: `snapshot-${canvasRevision}`,
      capturedAt: '2026-08-27T00:00:00.000Z',
      document: { elements: [{ id: 'title', type: 'text', visible: true, locked: false, properties: { text: 'Hello' } }] },
      selection: { selectedIds: ['title'] }, viewport: { zoom: 1.5, x: 12, y: 24 },
      capabilities: { commands: ['item.updateProperty'], readOnly: false, maxCommands: 1 },
    },
    ...overrides,
  };
}

async function waitFor (predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  throw new Error('Timed out waiting for scripted runtime event.');
}

async function waitForLong (predicate: () => boolean | Promise<boolean>, attempts = 200, intervalMs = 5): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (await predicate()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  throw new Error('Timed out waiting for the awaiting-command-result watchdog.');
}

async function waitForAsync (predicate: () => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (await predicate()) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  throw new Error('Timed out waiting for scripted runtime event.');
}

async function createService (
  store = new InMemoryRunStore(),
  awaitingCommandResultTimeoutMs?: number,
  mediaService?: { openResource: () => Promise<undefined>; releasePreviews?: (projectId: string, runId: string) => Promise<void> },
  additionalOptions: ConstructorParameters<typeof RunService>[2] = {},
): Promise<RunService> {
  const canvasStore = {
    get: async () => ({
      protocolVersion: PROTOCOL_VERSION, projectId: 'project-1', exists: true,
      items: [{ id: 'title', type: 'text', name: 'Title', property: { text: 'Hello' } }],
      version: 1, contentHash: 'a'.repeat(64),
    }),
    commit: async (_projectId: string, input: { mutationId: string }) => ({
      protocolVersion: PROTOCOL_VERSION, status: 'saved' as const, version: 2,
      contentHash: 'b'.repeat(64), mutationId: input.mutationId, savedAt: new Date().toISOString(),
    }),
  };
  const service = new RunService(store, new RuntimeRegistry([scriptedRuntime]), {
    ...additionalOptions,
    builtInSkills: await loadBuiltInSkills(),
    prepareProjectDirectory: async () => { },
    resolveProjectDirectory: ({ projectId }) => `/test-projects/${projectId}`,
    stageBuiltInSkills: async () => { },
    canvasStore: canvasStore as unknown as CanvasRepository,
    awaitingCommandResultTimeoutMs,
    ...(mediaService ? { mediaService } : {}),
  });

  await service.initialize();

  return service;
}

describe('RunService', () => {
  it('cancels associated creative, UI workflow, and media state when deleting a conversation', async () => {
    const cancelCreativeConversation = vi.fn();
    const cancelUIConversation = vi.fn(async () => {});
    const cancelConversationTasksAndWait = vi.fn(async () => []);
    const service = await createService(new InMemoryRunStore(), undefined, undefined, {
      cancelCreativeConversation,
      mediaService: { openResource: async () => undefined, cancelConversationTasksAndWait },
      plugins: workflowFixture((): RunService => service, {
        start: vi.fn(), resume: vi.fn(), terminateForRun: vi.fn(), findWorkflowIdForRun: vi.fn(),
        readProjectContext: vi.fn(), getHTMLCreativeSessionId: vi.fn(), cancelConversation: cancelUIConversation,
      }),
    });

    await service.deleteByConversation('project-1', 'session-1');

    expect(cancelCreativeConversation).toHaveBeenCalledExactlyOnceWith('project-1', 'session-1');
    expect(cancelUIConversation).toHaveBeenCalledExactlyOnceWith('project-1', 'session-1');
    expect(cancelConversationTasksAndWait).toHaveBeenCalledExactlyOnceWith('project-1', 'session-1');
  });

  it('publishes the persisted creative state when a run fails after delivery', async () => {
    const store = new InMemoryRunStore();
    const creativeExecution = { sessionId: 'creative-1', briefVersion: 2, scenarioId: 'image' as const };
    const service = await createService(store, undefined, undefined, {
      findCreativeExecutionContext: () => creativeExecution,
      completeCreativeExecution: async () => 'delivered' as const,
    });
    const { run } = await service.createRun(createRequest({ message: 'fail' }));

    await waitForAsync(async () => (await store.replayEvents(run.runId)).some(event => event.type === 'end'));

    const events = await store.replayEvents(run.runId);
    const creativeUpdate = events.find(event => event.type === 'agent' && event.payload.type === 'creative_session_updated');

    expect((await store.get(run.runId))?.status).toBe('failed');
    expect(creativeUpdate).toMatchObject({ type: 'agent', payload: { type: 'creative_session_updated', state: 'delivered' } });
  });

  it('cleans run-scoped Canvas renders when deleting a conversation', async () => {
    const releasePreviews = vi.fn(async () => {});
    const store = new InMemoryRunStore();
    const service = await createService(store, undefined, {
      openResource: async () => undefined,
      releasePreviews,
    });
    const created = await service.createRun(createRequest());
    const second = await service.createRun(createRequest({ conversationId: 'session-2', clientRequestId: 'request-2' }));

    await service.deleteByConversation('project-1', 'session-1');

    expect(releasePreviews).toHaveBeenCalledWith('project-1', created.run.runId);
    expect(releasePreviews).not.toHaveBeenCalledWith('project-1', second.run.runId);
    await expect(service.getRun(created.run.runId, 'session-1')).rejects.toMatchObject({ statusCode: 404 });

    await service.deleteByConversation('project-1', 'session-2');

    expect(releasePreviews).toHaveBeenCalledWith('project-1', second.run.runId);
  });

  it('does not grant another lifetime to an expired run on restart', async () => {
    const store = new InMemoryRunStore();
    const issue = vi.fn(() => ({}));
    const { run } = await store.create({
      runId: 'run-expired', projectId: 'project-1', conversationId: 'session-1', runtimeId: 'test', agentId: 'agent',
      task: { kind: 'agent' }, clientRequestId: 'expired', requestMessage: 'Hello', requestHash: 'hash', snapshotId: 'snapshot-1',
    });
    const now = vi.spyOn(Date, 'now').mockReturnValue(run.createdAt + 7_200_001);

    try {
      const service = await createService(store, undefined, undefined, { createToolEnvironment: issue });

      expect(issue).not.toHaveBeenCalled();
      await expect(service.getRun(run.runId, run.conversationId)).resolves.toMatchObject({
        status: 'failed', terminalReason: 'TOOL_TOKEN_EXPIRED',
      });
    } finally {
      now.mockRestore();
    }
  });

  it('revokes tool access before cancellation finishes', async () => {
    const revoke = vi.fn();
    const cancel = vi.fn(async () => {});
    const runtime: AgentRuntimeAdapter = { ...scriptedRuntime, start: async () => ({}), cancel };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {},
      resolveProjectDirectory: () => '/test-projects/project-1',
      stageBuiltInSkills: async () => {},
      createToolEnvironment: () => ({}),
      revokeToolAccess: revoke,
    });
    const { run } = await service.createRun(createRequest());

    await service.cancelRun(run.runId, run.conversationId);
    expect(revoke).toHaveBeenCalledExactlyOnceWith(run.runId);
    expect(revoke).toHaveBeenCalledBefore(cancel);
    await expect(service.assertToolRunActive(run.runId, run.projectId)).rejects.toMatchObject({ code: 'RUN_TERMINAL' });
  });

  it('persists suspended as a terminal run status across daemon initialization', async () => {
    const revoke = vi.fn();
    const store = new InMemoryRunStore();
    const handle: AgentRuntimeHandle = {};
    const cancel = vi.fn(async () => {});
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'test', displayName: 'Test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      preparation: { builtInSkills: true },
      detect: async () => ({ runtimeId: 'test', available: true }),
      start: async () => handle,
      cancel,
    };
    const service = new RunService(store, new RuntimeRegistry([runtime]), {
      createToolEnvironment: () => ({}),
      revokeToolAccess: revoke,
      builtInSkills: await loadBuiltInSkills(),
      resolveProjectDirectory: () => '/test-projects/project-1',
      prepareProjectDirectory: async () => {},
      stageBuiltInSkills: async () => {},
    });
    const { run } = await service.createRun(createRequest());

    await expect(service.suspendRun(run.runId, run.conversationId)).resolves.toMatchObject({ status: 'suspended' });
    expect(revoke).toHaveBeenCalledBefore(cancel);
    expect(cancel).toHaveBeenCalledWith(handle, 'suspended');
    expect((await store.replayEvents(run.runId)).filter(event => event.type === 'end')).toMatchObject([{ payload: { reason: 'suspended' } }]);
    await service.initialize();
    await expect(service.getRun(run.runId, run.conversationId)).resolves.toMatchObject({ status: 'suspended' });
    expect((await store.replayEvents(run.runId)).filter(event => event.type === 'end')).toHaveLength(1);
  });

  it('blocks further run-scoped side effects after an interaction request is committed', async () => {
    const service = await createService();
    const { run } = await service.createRun(createRequest());
    const interaction = {
      protocol: 'artis-interaction' as const, version: 1 as const, interactionId: 'interaction-1', interactionVersion: 1,
      sessionId: 'creative-1', projectId: run.projectId, conversationId: run.conversationId, sourceRunId: run.runId,
      briefVersion: 1, title: 'Choose', kind: 'collect' as const,
      pages: [{ pageId: 'page-1', fields: [{ fieldId: 'direction', factKey: 'direction', label: 'Direction', required: false, type: 'text' as const }] }],
    };

    await service.suspendForInteraction(run.runId, run.conversationId, interaction);
    await expect(service.assertToolRunActive(run.runId, run.projectId)).rejects.toMatchObject({ code: 'RUN_SUSPENDED' });
    const events = await service.readEventPage(run.runId, run.conversationId, 0, 20);

    expect(events.events.map(event => event.type)).toContain('end');
    expect(events.events.find(event => event.type === 'agent' && event.payload.type === 'interaction_requested')).toBeDefined();
    expect(events.events.at(-1)).toMatchObject({ type: 'end', payload: { reason: 'suspended' } });

    const resolution = { interactionId: interaction.interactionId, interactionVersion: 1, state: 'answered' as const, responseId: 'answer-1' };
    const after = events.events.at(-1)!.eventId;

    await service.publishInteractionResolution(run.runId, 'other-conversation', resolution);
    await service.publishInteractionResolution(run.runId, run.conversationId, resolution);
    const history = await service.readEventPage(run.runId, run.conversationId, after, 20);

    expect(history.events).toMatchObject([{ type: 'agent', payload: { type: 'interaction_resolved', ...resolution } }]);
    await expect(service.getRun(run.runId, run.conversationId)).resolves.toMatchObject({ status: 'suspended' });
  });

  it('keeps a live subscription open when terminal state was saved before the end event', async () => {
    const store = new InMemoryRunStore();
    const service = new RunService(store, new RuntimeRegistry([]));

    await store.create({
      runId: 'run-ending', projectId: 'project-1', conversationId: 'session-1', runtimeId: 'test', agentId: 'agent',
      task: { kind: 'agent' }, clientRequestId: 'ending', requestMessage: 'Hello', requestHash: 'hash', snapshotId: 'snapshot-1',
    });
    await store.setStatus('run-ending', 'completed');
    const pending = await service.subscribe('run-ending', 'session-1', 0, vi.fn(), { replay: false });

    expect(pending.terminal).toBe(false);
    await store.appendEvent('run-ending', { type: 'end', payload: { reason: 'completed' } });
    const persisted = await service.subscribe('run-ending', 'session-1', 1, vi.fn(), { replay: false });

    expect(persisted.terminal).toBe(true);
    pending.unsubscribe();
    persisted.unsubscribe();
  });

  it.each([{ maxBufferedEvents: 1 }, { maxBufferedBytes: 1 }])('bounds inactive subscriptions with %j without failing the Run or another listener', async limits => {
    let sink!: AgentRuntimeEventSink;
    const store = new InMemoryRunStore();
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'test', displayName: 'Test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      preparation: { builtInSkills: true },
      detect: async () => ({ runtimeId: 'test', available: true }),
      start: async (_input, output) => {
        sink = output;

        return {};
      },
      cancel: async () => {},
    };
    const service = new RunService(store, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      resolveProjectDirectory: () => '/test-projects/project-1',
      prepareProjectDirectory: async () => {},
      stageBuiltInSkills: async () => {},
    });
    const { run } = await service.createRun(createRequest());
    const overflow = vi.fn();
    const inactiveListener = vi.fn();
    const inactive = await service.subscribe(run.runId, run.conversationId, 0, inactiveListener, { replay: false, ...limits, onError: overflow });
    const healthyListener = vi.fn();
    const healthy = await service.subscribe(run.runId, run.conversationId, 0, healthyListener, { replay: false });

    healthy.activate();
    await sink.emit({ type: 'text_delta', delta: 'First' });
    await sink.emit({ type: 'text_delta', delta: 'Second' });
    inactive.activate();
    expect(overflow).toHaveBeenCalledOnce();
    expect(inactiveListener).not.toHaveBeenCalled();
    expect(healthyListener).toHaveBeenCalledTimes(2);
    const failedListener = await service.subscribe(run.runId, run.conversationId, 0, () => { throw new Error('Disconnected listener'); }, { replay: false });

    failedListener.activate();
    await sink.end('completed');
    expect(healthyListener).toHaveBeenCalledTimes(3);
    await expect(service.getRun(run.runId, run.conversationId)).resolves.toMatchObject({ status: 'completed' });
    expect((await store.replayEvents(run.runId)).filter(event => event.type === 'end')).toHaveLength(1);
    healthy.unsubscribe();
  });

  it('isolates different Run event queues while preserving order within one Run', async () => {
    const store = new InMemoryRunStore();
    const service = new RunService(store, new RuntimeRegistry([]));

    for (const runId of ['run-slow', 'run-fast']) {
      await store.create({
        runId, projectId: 'project-1', conversationId: 'session-1', runtimeId: 'test', agentId: 'agent',
        task: { kind: 'agent' }, clientRequestId: runId, requestMessage: 'Hello', requestHash: 'hash', snapshotId: 'snapshot-1',
      });
    }
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const replay = store.replayEvents.bind(store);

    vi.spyOn(store, 'replayEvents').mockImplementation(async (runId, after) => {
      if (runId === 'run-slow') {
        entered.resolve();
        await release.promise;
      }

      return replay(runId, after);
    });
    const slow = service.subscribe('run-slow', 'session-1', 0, vi.fn());

    await entered.promise;
    let sameRunFinished = false;
    let otherRunFinished = false;
    const sameRun = service.subscribe('run-slow', 'session-1', 0, vi.fn()).then(subscription => {
      sameRunFinished = true;

      return subscription;
    });
    const otherRun = service.subscribe('run-fast', 'session-1', 0, vi.fn()).then(subscription => {
      otherRunFinished = true;

      return subscription;
    });

    try {
      await waitFor(() => otherRunFinished);
      expect(sameRunFinished).toBe(false);
    } finally {
      release.resolve();
      const subscriptions = await Promise.all([slow, sameRun, otherRun]);

      subscriptions.forEach(subscription => subscription.unsubscribe());
    }
  });

  it.each(['skills', 'runtime'] as const)('cancels while %s startup is pending without leaving a runtime handle', async phase => {
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const store = new InMemoryRunStore();
    const handle: AgentRuntimeHandle = {};
    const start = vi.fn(async () => {
      if (phase === 'runtime') {
        entered.resolve();
        await release.promise;
      }

      return handle;
    });
    const cancel = vi.fn(async () => {});
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'test', displayName: 'Test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      preparation: { builtInSkills: true },
      detect: async () => ({ runtimeId: 'test', available: true }),
      start,
      cancel,
    };
    const service = new RunService(store, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      resolveProjectDirectory: () => '/test-projects/project-1',
      prepareProjectDirectory: async () => {},
      stageBuiltInSkills: async () => {
        if (phase === 'skills') {
          entered.resolve();
          await release.promise;
        }
      },
    });
    const creating = service.createRun(createRequest());

    await entered.promise;
    const [run] = await store.list();

    await service.cancelRun(run.runId, run.conversationId);
    release.resolve();
    await expect(creating).resolves.toMatchObject({ run: { status: 'canceled' } });
    expect(start).toHaveBeenCalledTimes(phase === 'runtime' ? 1 : 0);
    expect(cancel).toHaveBeenCalledTimes(phase === 'runtime' ? 1 : 0);
    if (phase === 'runtime') {
      expect(cancel).toHaveBeenCalledWith(handle, 'canceled');
    }
  });

  it('shares concurrent terminal cleanup across asynchronous workflow termination', async () => {
    const store = new InMemoryRunStore();
    const terminateForRun = vi.fn(async () => undefined);
    const service = new RunService(store, new RuntimeRegistry([]), {
      plugins: workflowFixture((): RunService => service, { start: vi.fn(), resume: vi.fn(), terminateForRun, findWorkflowIdForRun: vi.fn(), readProjectContext: vi.fn(), getHTMLCreativeSessionId: vi.fn(), cancelConversation: vi.fn(async () => {}) }),
    });

    await store.create({
      runId: 'run-terminal', projectId: 'project-1', conversationId: 'session-1', runtimeId: 'test',
      agentId: 'agent', task: { kind: 'agent' }, clientRequestId: 'request-terminal', requestMessage: 'Hello',
      requestHash: 'hash', snapshotId: 'snapshot-2',
    });
    await store.setStatus('run-terminal', 'running');
    await Promise.all([service.cancelRun('run-terminal', 'session-1'), service.cancelRun('run-terminal', 'session-1')]);
    expect(terminateForRun).toHaveBeenCalledTimes(1);
    expect((await store.replayEvents('run-terminal')).filter(event => event.type === 'end')).toHaveLength(1);
  });

  it('cancels an active runtime only once for concurrent cancel requests', async () => {
    const cancel = vi.fn(async () => {});
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'test', displayName: 'Test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      preparation: { builtInSkills: true },
      detect: async () => ({ runtimeId: 'test', available: true }),
      start: async () => ({}),
      cancel,
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      resolveProjectDirectory: () => '/test-projects/project-1',
      prepareProjectDirectory: async () => {},
      stageBuiltInSkills: async () => {},
    });
    const { run } = await service.createRun(createRequest());

    await Promise.all([service.cancelRun(run.runId, run.conversationId), service.cancelRun(run.runId, run.conversationId)]);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('lets a scoped CLI wait for browser render/export results and releases waits on cancellation', async () => {
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'idle-test', displayName: 'Idle test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'idle-test', available: true }),
      start: async () => ({}), cancel: async () => {},
    };
    const store = new InMemoryRunStore();
    const service = new RunService(store, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {}, resolveProjectDirectory: () => '/test-projects/project-1', stageBuiltInSkills: async () => {},
    });

    await service.initialize();
    const runId = (await service.createRun(createRequest({ runtimeId: 'idle-test' }))).run.runId;
    const renderWait = service.requestCanvasRender(runId, 'project-1', { protocolVersion: PROTOCOL_VERSION, itemIds: ['title'], time: 2 });

    await expect(service.requestCanvasExport(runId, 'project-1', { protocolVersion: PROTOCOL_VERSION, format: 'png', itemIds: ['title'] })).rejects.toMatchObject({ code: 'RUN_BUSY' });
    await waitForAsync(async () => (await store.replayEvents(runId)).some(event => event.type === 'agent' && event.payload.type === 'canvas_render_request'));
    const renderEvent = (await store.replayEvents(runId)).find(event => event.type === 'agent' && event.payload.type === 'canvas_render_request');

    if (renderEvent?.type !== 'agent' || renderEvent.payload.type !== 'canvas_render_request') {
      throw new Error('Expected a render request.');
    }
    const renderResult = { requestId: renderEvent.payload.request.requestId, canvasRevision: 2, snapshotId: renderEvent.payload.request.snapshotId, assetPath: 'artis-resource:ed030a8b618da6bc92d2fc3a2d61747e2813e882bc241197b91f276634d5ee58.png' };

    expect(renderEvent.payload.request).toMatchObject({ itemIds: ['title'], time: 2 });
    await service.submitCanvasRenderResult(runId, 'session-1', renderResult);
    await expect(renderWait).resolves.toEqual(renderResult);

    const exportWait = service.requestCanvasExport(runId, 'project-1', { protocolVersion: PROTOCOL_VERSION, format: 'png', itemIds: ['title'] });

    await waitForAsync(async () => (await store.replayEvents(runId)).some(event => event.type === 'agent' && event.payload.type === 'canvas_export_request'));
    const exportEvent = (await store.replayEvents(runId)).find(event => event.type === 'agent' && event.payload.type === 'canvas_export_request');

    if (exportEvent?.type !== 'agent' || exportEvent.payload.type !== 'canvas_export_request') {
      throw new Error('Expected an export request.');
    }
    const exportResult = { requestId: exportEvent.payload.request.requestId, canvasRevision: 2, snapshotId: exportEvent.payload.request.snapshotId,
      asset: { path: 'artis-resource:dcca98e97f42d395abf1534109ab2e5eb5bedfc0b26a3e14332c4b165ec194e5.png', fileName: 'Title.png', mimeType: 'image/png', size: 42 } };

    await service.submitCanvasExportResult(runId, 'session-1', exportResult);
    await expect(exportWait).resolves.toEqual(exportResult);

    const pending = service.requestCanvasRender(runId, 'project-1', { protocolVersion: PROTOCOL_VERSION });
    const rejected = expect(pending).rejects.toMatchObject({ code: 'RUN_TERMINAL' });

    await waitForAsync(async () => (await store.replayEvents(runId)).filter(event => event.type === 'agent' && event.payload.type === 'canvas_render_request').length === 2);
    await service.cancelRun(runId, 'session-1');
    await rejected;
  });

  it('accepts only the matching Canvas render result and replays it once', async () => {
    const receiveCanvasRenderResult = vi.fn(async () => {});
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'render-test', displayName: 'Render test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'render-test', available: true }),
      start: async (input, sink) => {
        await sink.emit({ type: 'canvas_render_request', request: {
          requestId: `render-${input.runId}`, canvasRevision: 2, snapshotId: 'snapshot-2', itemIds: ['title'],
        } });

        return { receiveCanvasRenderResult };
      },
      cancel: async () => {},
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {}, resolveProjectDirectory: () => '/test-projects/project-1', stageBuiltInSkills: async () => {},
    });

    await service.initialize();
    const created = await service.createRun(createRequest({ runtimeId: 'render-test' }));
    const runId = created.run.runId;
    const result = { requestId: `render-${runId}`, canvasRevision: 2, snapshotId: 'snapshot-2', assetPath: 'artis-resource:ed030a8b618da6bc92d2fc3a2d61747e2813e882bc241197b91f276634d5ee58.png' };

    expect(created.run.status).toBe('awaiting_command_result');
    await expect(service.submitCanvasRenderResult(runId, 'session-1', { ...result, snapshotId: 'old-snapshot' })).rejects.toMatchObject({ code: 'RENDER_REQUEST_MISMATCH' });
    await expect(service.submitCanvasRenderResult(runId, 'session-1', { ...result, requestId: 'unknown' })).rejects.toMatchObject({ code: 'RENDER_REQUEST_NOT_FOUND' });
    await service.submitCanvasRenderResult(runId, 'session-1', result);
    await service.submitCanvasRenderResult(runId, 'session-1', result);
    expect(receiveCanvasRenderResult).toHaveBeenCalledTimes(1);
    const events = (await service.subscribe(runId, 'session-1', 0, () => {})).events;

    expect(events.filter(event => event.type === 'agent' && event.payload.type === 'tool_result' && event.payload.toolUseId === result.requestId)).toHaveLength(1);
    expect((await service.getRun(runId, 'session-1')).status).toBe('running');
    await service.cancelRun(runId, 'session-1');
    await expect(service.submitCanvasRenderResult(runId, 'session-1', { ...result, requestId: 'another' })).rejects.toMatchObject({ code: 'RUN_TERMINAL' });
  });

  it('keeps background Canvas previews non-blocking and reports late failures as warnings', async () => {
    const receiveCanvasRenderResult = vi.fn(async () => {});
    let completeRun: (() => Promise<void>) | undefined;
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'background-render-test', displayName: 'Background render test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'background-render-test', available: true }),
      start: async (input, sink) => {
        await sink.emit({ type: 'canvas_render_request', request: {
          requestId: `render-${input.runId}`, canvasRevision: 2, snapshotId: 'snapshot-2', background: true, itemIds: ['title'],
        } });
        completeRun = () => sink.end('completed');

        return { receiveCanvasRenderResult };
      },
      cancel: async () => {},
    };
    const store = new InMemoryRunStore();
    const service = new RunService(store, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {}, resolveProjectDirectory: () => '/test-projects/project-1', stageBuiltInSkills: async () => {},
    });

    await service.initialize();
    const created = await service.createRun(createRequest({ runtimeId: 'background-render-test' }));
    const runId = created.run.runId;
    const result = { requestId: `render-${runId}`, canvasRevision: 2, snapshotId: 'snapshot-2', errorCode: 'CAPTURE_TIMEOUT' };

    expect((await service.getRun(runId, 'session-1')).status).toBe('running');
    await completeRun?.();
    expect((await service.getRun(runId, 'session-1')).status).toBe('completed');
    await service.assertCanvasRenderUploadAllowed(runId, 'project-1');
    await service.submitCanvasRenderResult(runId, 'session-1', result);

    const events = (await store.replayEvents(runId)).filter(event => event.type === 'agent' && event.payload.type === 'tool_result');
    const resultEvent = events.find(event => event.type === 'agent' && event.payload.type === 'tool_result' && event.payload.toolUseId === result.requestId);
    const warnings = (await store.replayEvents(runId)).filter(event => event.type === 'diagnostic');

    expect(resultEvent).toMatchObject({ type: 'agent', payload: { isError: false, content: result } });
    expect(warnings).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'diagnostic', payload: { code: 'CANVAS_RENDER_WARNING', message: '画布预览暂不可用。' } })]));
    expect(receiveCanvasRenderResult).not.toHaveBeenCalled();
    expect((await service.getRun(runId, 'session-1')).status).toBe('completed');
  });

  it('accepts only a format-matched Canvas export and resumes the Run once', async () => {
    const receiveCanvasExportResult = vi.fn(async () => {});
    const openResource = vi.fn(async (): Promise<{ path: string; mimeType: string; size: number } | undefined> => ({ path: '/test-data/objects/aa/example', mimeType: 'application/vnd.adobe.photoshop', size: 32 }));
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'export-test', displayName: 'Export test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'export-test', available: true }),
      start: async (input, sink) => {
        await sink.emit({ type: 'canvas_export_request', request: {
          requestId: `export-${input.runId}`, canvasRevision: 2, snapshotId: 'snapshot-2', format: 'psd', itemIds: ['title'],
        } });

        return { receiveCanvasExportResult };
      },
      cancel: async () => {},
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {}, resolveProjectDirectory: () => '/test-projects/project-1', stageBuiltInSkills: async () => {},
      mediaService: { openResource },
    });

    await service.initialize();
    const created = await service.createRun(createRequest({ runtimeId: 'export-test' }));
    const runId = created.run.runId;
    const asset = { path: 'artis-resource:743b84c904c7468aa05f77becb92bc107879f7907356a9e8947fce928bd0d5d3.psd', fileName: 'Layers.psd', mimeType: 'application/vnd.adobe.photoshop', size: 32 };
    const result = { requestId: `export-${runId}`, canvasRevision: 2, snapshotId: 'snapshot-2', asset };

    expect(created.run.status).toBe('awaiting_command_result');
    await expect(service.submitCanvasExportResult(runId, 'session-1', { ...result, snapshotId: 'old' })).rejects.toMatchObject({ code: 'EXPORT_REQUEST_MISMATCH' });
    await expect(service.submitCanvasExportResult(runId, 'session-1', { ...result, asset: { ...asset, path: 'artis-resource:dcca98e97f42d395abf1534109ab2e5eb5bedfc0b26a3e14332c4b165ec194e5.png' } })).rejects.toMatchObject({ code: 'EXPORT_FORMAT_MISMATCH' });
    openResource.mockResolvedValueOnce(undefined);
    await expect(service.submitCanvasExportResult(runId, 'session-1', result)).rejects.toMatchObject({ code: 'EXPORT_ASSET_NOT_FOUND' });
    await service.submitCanvasExportResult(runId, 'session-1', result);
    await service.submitCanvasExportResult(runId, 'session-1', result);
    expect(receiveCanvasExportResult).toHaveBeenCalledTimes(1);
    expect(openResource).toHaveBeenCalledWith('project-1', asset.path);
    expect((await service.getRun(runId, 'session-1')).status).toBe('running');
    await service.cancelRun(runId, 'session-1');
  });

  it('includes the same explicit Canvas reference in each request even when selection is unchanged', async () => {
    const service = await createService();
    const start = vi.spyOn(scriptedRuntime, 'start');

    try {
      for (const clientRequestId of ['first', 'second']) {
        const { run } = await service.createRun(createRequest({ clientRequestId, canvasElementIds: ['title'] }));

        await waitForAsync(async () => (await service.getRun(run.runId, 'session-1')).status === 'awaiting_command_result');
        await service.cancelRun(run.runId, 'session-1');
      }
      expect(start).toHaveBeenCalledTimes(2);
      for (const [request] of start.mock.calls) {
        expect(request.message).toContain('<canvas-references>');
        expect(request.message).toContain('id: title');
        expect(request.initialCanvasSnapshot.selection.referencedIds).toEqual(['title']);
      }
    } finally { start.mockRestore(); }
  });

  it('serves current Run-bound Canvas reads and rejects another project or a finished Run', async () => {
    const service = await createService();
    const created = await service.createRun(createRequest({ message: 'delay', canvasElementIds: ['title'] }));
    const runId = created.run.runId;
    const read = (name: 'canvas_snapshot' | 'canvas_layer_tree') => service.readCanvas(runId, 'project-1', { protocolVersion: PROTOCOL_VERSION, name });

    expect(await read('canvas_snapshot')).toMatchObject({ selection: { selectedIds: ['title'], referencedIds: ['title'] } });
    expect(await read('canvas_layer_tree')).toMatchObject({ canvasRevision: 2, store: [{ id: 'title' }] });
    await service.submitCanvasContext(runId, {
      protocolVersion: PROTOCOL_VERSION, runId, conversationId: 'session-1', canvasRevision: 3, sequence: 1, kind: 'snapshot',
      snapshot: { ...createRequest().canvasSnapshot, canvasRevision: 3, snapshotId: 'snapshot-updated',
        selection: { selectedIds: [] }, document: { elements: [{ id: 'title', type: 'text', visible: true, locked: false, properties: { text: 'Updated in browser' } }] } },
    });
    expect(await read('canvas_snapshot')).toMatchObject({
      canvasRevision: 3, snapshotId: 'snapshot-updated',
      selection: { selectedIds: [], referencedIds: ['title'] },
      document: { elements: [{ properties: { text: 'Updated in browser' } }] },
    });
    await expect(service.readCanvas(runId, 'another-project', { protocolVersion: PROTOCOL_VERSION, name: 'canvas_snapshot' })).rejects.toMatchObject({ code: 'RUN_NOT_FOUND' });
    await service.cancelRun(runId, 'session-1');
    await expect(read('canvas_snapshot')).rejects.toMatchObject({ code: 'RUN_NOT_FOUND' });
  });

  it('accepts explicit references that exist in the live snapshot before persistence catches up', async () => {
    const service = await createService();
    const request = createRequest({
      message: 'Use the new element.',
      canvasElementIds: ['new-title'],
      canvasSnapshot: {
        ...createRequest().canvasSnapshot,
        document: {
          elements: [
            ...createRequest().canvasSnapshot.document.elements,
            { id: 'new-title', type: 'text', visible: true, locked: false, properties: { text: 'Unsaved title' } },
          ],
        },
      },
    });
    const created = await service.createRun(request);

    expect(created.created).toBe(true);
    await expect(service.readCanvas(created.run.runId, 'project-1', { protocolVersion: PROTOCOL_VERSION, name: 'canvas_snapshot' })).resolves.toMatchObject({
      selection: { referencedIds: ['new-title'] },
      document: { elements: expect.arrayContaining([expect.objectContaining({ id: 'new-title' })]) },
    });
    await service.cancelRun(created.run.runId, 'session-1');
  });

  it('uses the committed Canvas version and snapshot for an interaction continuation', async () => {
    const originalHash = 'a'.repeat(64);
    const committedHash = 'b'.repeat(64);
    let canvasVersion = 1;
    let canvasContentHash = originalHash;
    let emittedProposalId: string | undefined;
    let runtimeStarts = 0;
    const runtimeLocales: AgentRuntimeStartInput['locale'][] = [];
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'continuation-test', displayName: 'Continuation test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'continuation-test', available: true }),
      start: async (input, sink) => {
        runtimeStarts += 1;
        runtimeLocales.push(input.locale);
        if (runtimeStarts === 1) {
          emittedProposalId = 'proposal-1';
          const proposal = {
            proposalId: emittedProposalId, runId: input.runId, baseCanvasRevision: input.initialCanvasSnapshot.canvasRevision,
            intent: 'Update the poster.', risk: 'low' as const, requiresConfirmation: false,
            commands: [{ commandId: 'item.updateProperty', commandInstanceId: 'update-title', args: { itemId: 'title', property: { color: '#1677ff' } }, targetIds: ['title'] }],
          };

          await sink.emit({ type: 'tool_use', toolUseId: emittedProposalId, name: 'canvas_command_proposal', input: { intent: proposal.intent } });
          await sink.emit({ type: 'canvas_command_proposal', proposal });
        }

        return { receiveCommandResult: async () => {} };
      },
      cancel: async () => {},
    };
    const canvasStore = {
      get: async () => ({ exists: true, version: canvasVersion, contentHash: canvasContentHash, items: [{ id: 'title', type: 'text', name: 'Title', property: { text: 'Hello' } }] }),
      commit: async () => {
        canvasVersion = 2;
        canvasContentHash = committedHash;

        return { protocolVersion: PROTOCOL_VERSION, status: 'saved' as const, version: canvasVersion, contentHash: canvasContentHash };
      },
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(), canvasStore: canvasStore as unknown as CanvasRepository,
      prepareProjectDirectory: async () => {}, resolveProjectDirectory: () => '/test-projects/project-1', stageBuiltInSkills: async () => {},
    });

    await service.initialize();
    const created = await service.createRun(createRequest({ runtimeId: 'continuation-test', locale: 'ja' }));

    await waitFor(() => emittedProposalId !== undefined);
    const updatedSnapshot = { ...createRequest().canvasSnapshot, canvasRevision: 3, snapshotId: 'snapshot-3' };

    await service.submitProposalResult(created.run.runId, 'session-1', {
      proposalId: emittedProposalId!, status: 'applied', previousCanvasRevision: 2, canvasRevision: 3, persistent: true,
      commands: [], affectedElementIds: ['title'], snapshot: updatedSnapshot,
    }, {
      protocolVersion: PROTOCOL_VERSION, mutationId: 'mutation-1', expectedVersion: 1, expectedHash: originalHash,
      items: [{ id: 'title', type: 'text', name: 'Title', property: { text: 'Hello', color: '#1677ff' } }] as unknown as ItemSchema[],
    });

    const runtimeContext = await service.getRunContinuationContext(created.run.runId, 'session-1');

    expect(runtimeContext).toMatchObject({
      locale: 'ja',
      canvasVersion: 2, canvasContentHash: committedHash, canvasRevision: 3,
      canvasSnapshot: { canvasRevision: 3, snapshotId: 'snapshot-3' },
    });

    const response = {
      protocol: 'artis-interaction' as const, version: 1 as const, interactionId: 'interaction-1',
      expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'response-1', action: 'submit' as const, answers: [],
    };
    const job: CreativeContinuationJob = {
      continuationId: 'continuation-1', responseId: 'response-1', sessionId: 'creative-1', projectId: 'project-1',
      conversationId: 'session-1', scenarioId: 'image', interactionId: 'interaction-1', interactionVersion: 1, briefVersion: 1,
      interaction: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-1', interactionVersion: 1,
        sessionId: 'creative-1', projectId: 'project-1', conversationId: 'session-1', sourceRunId: 'run-1',
        briefVersion: 1, kind: 'collect', title: 'Image details',
        pages: [{ pageId: 'details', fields: [{ fieldId: 'goal', factKey: 'goal', label: 'Goal', required: true, type: 'text' }] }],
      },
      sessionState: 'awaiting_input', response, runtimeContext,
    };
    const continuation = await service.createCreativeContinuation(job);

    expect(continuation.created).toBe(true);
    expect(canvasVersion).toBe(2);
    expect(canvasContentHash).toBe(committedHash);
    expect(runtimeStarts).toBe(2);
    expect(runtimeLocales).toEqual(['ja', 'ja']);
    await service.cancelRun(created.run.runId, 'session-1');
    await service.cancelRun(continuation.run.runId, 'session-1');
  });

  it('resumes a pending HTML UI workflow after Creative Consultant answers multiple UI choices', async () => {
    let runtimeInput: AgentRuntimeStartInput | undefined;
    let resumeArguments: unknown[] = [];
    const action = createUIAgentAction('action-image-choice', 'write_html_chunk', 3, {
      imageChoiceRequired: true,
      pagePlan: { title: 'Product page', imageNeeds: [{ id: 'hero', alt: 'Product', description: 'Hero image.' }] },
    });
    const workflow = {
      schemaVersion: 1,
      workflowId: 'ui-pending-image-choice',
      projectId: 'project-1',
      originConversationId: 'session-1',
      activationRequestHash: 'a'.repeat(64),
      activationSource: 'explicit-task',
      request: { output: 'html', device: 'desktop' },
      skillVersion: '1.0.0',
      actionReceipts: {},
      draftCursor: -1,
      stateVersion: 3,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'running',
      stage: 'write_html_chunk',
      pendingAction: action,
    } as unknown as UIWorkflowState;
    const uiWorkflowService = {
      findWorkflowIdForRun: () => workflow.workflowId,
      getHTMLCreativeSessionId: async () => 'creative-ui',
      resume: async (...args: unknown[]) => {
        resumeArguments = args;

        return { workflow, action };
      },
      readProjectContext: async () => ({ config: { schemaVersion: 1 as const, configVersion: 1, defaults: { output: 'html' as const, device: 'desktop' as const } }, designSystems: [] }),
      start: vi.fn(),
      terminateForRun: vi.fn(),
      cancelConversation: async () => {},
    };
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'ui-policy-continuation', displayName: 'UI policy continuation', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'ui-policy-continuation', available: true }),
      start: async input => {
        runtimeInput = input;

        return {};
      },
      cancel: async () => {},
    };
    const designSystem = { id: 'builtin:linear', revision: 1, contentHash: 'b'.repeat(64) };
    const creativeExecution = {
      sessionId: 'creative-ui',
      briefVersion: 2,
      uiImagePolicy: 'generate' as const,
      uiDesignSystem: designSystem,
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {},
      resolveProjectDirectory: () => '/test-projects/project-1',
      stageBuiltInSkills: async () => {},
      findCreativeExecutionContext: async () => creativeExecution,
      plugins: workflowFixture((): RunService => service, uiWorkflowService),
    });

    await service.initialize();
    const job: CreativeContinuationJob = {
      continuationId: 'continuation-image-policy',
      responseId: 'response-image-policy',
      sessionId: 'creative-ui',
      projectId: 'project-1',
      conversationId: 'session-1',
      scenarioId: 'ui-design',
      interactionId: 'interaction-image-policy',
      interactionVersion: 1,
      interaction: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-image-policy', interactionVersion: 1,
        sessionId: 'creative-ui', projectId: 'project-1', conversationId: 'session-1', sourceRunId: 'run-plan',
        briefVersion: 1, kind: 'collect', title: 'Image policy',
        pages: [{ pageId: 'choices', fields: [
          { fieldId: 'policy', factKey: 'ui.imagePolicy', label: 'Image policy', required: true,
            type: 'single-select', options: [{ id: 'generate', label: 'Generate' }, { id: 'placeholder', label: 'Placeholder' }] },
          { fieldId: 'system', factKey: 'ui.designSystem', label: 'Design system', required: true,
            type: 'single-select', options: [{ id: 'linear', label: 'Linear', value: designSystem }] },
        ] }],
      },
      briefVersion: 2,
      sessionState: 'executing',
      response: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-image-policy',
        expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'answer-image-policy',
        action: 'submit', answers: [
          { fieldId: 'policy', value: { kind: 'option', optionId: 'generate' } },
          { fieldId: 'system', value: { kind: 'option', optionId: 'linear' } },
        ],
      },
      runtimeContext: {
        runtimeId: 'ui-policy-continuation', canvasRevision: 2, canvasVersion: 1,
        canvasContentHash: 'a'.repeat(64), canvasSnapshot: createRequest().canvasSnapshot,
      },
    };
    const result = await service.createCreativeContinuation(job);

    expect(result.created).toBe(true);
    expect(result.run).toMatchObject({ agentId: 'plugin', task: { kind: 'plugin', pluginId: 'ui-design', action: 'resume', input: { workflowId: workflow.workflowId } } });
    expect(resumeArguments).toEqual(['project-1', workflow.workflowId, result.run.runId, 'session-1', creativeExecution]);
    expect(runtimeInput?.pluginContext).toMatchObject({ workflowId: workflow.workflowId, stage: 'write_html_chunk' });
    await service.cancelRun(result.run.runId, 'session-1');
  });

  it('includes project uiDesignSystems in continuation context before a UI workflow has started', async () => {
    const notionRef = { id: 'builtin:notion', revision: 1, contentHash: 'd'.repeat(64) };
    const uiWorkflowService = {
      findWorkflowIdForRun: () => undefined,
      getHTMLCreativeSessionId: async () => undefined,
      resume: vi.fn(),
      readProjectContext: async () => ({
        config: { schemaVersion: 1 as const, configVersion: 1, defaults: { output: 'html' as const, device: 'desktop' as const } },
        designSystems: [{ reference: notionRef, name: 'Notion', description: 'Warm paper system', markdown: '', source: 'builtin' as const, readOnly: true }],
      }),
      start: vi.fn(),
      terminateForRun: vi.fn(),
      cancelConversation: async () => {},
    };
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'initial-ds-context', displayName: 'Initial DS context', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'initial-ds-context', available: true }),
      start: async () => ({}),
      cancel: async () => {},
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {},
      resolveProjectDirectory: () => '/test-projects/project-1',
      stageBuiltInSkills: async () => {},
      plugins: workflowFixture((): RunService => service, uiWorkflowService),
    });

    await service.initialize();
    const { run } = await service.createRun(createRequest({ runtimeId: 'initial-ds-context' }));
    const continuationContext = await service.getRunContinuationContext(run.runId, run.conversationId);

    expect((continuationContext.pluginData?.['ui-design'] as { designSystems: unknown[] }).designSystems).toEqual([
      { reference: notionRef, name: 'Notion', description: 'Warm paper system' },
    ]);
    await service.cancelRun(run.runId, run.conversationId);
  });

  it('resumes a run after an applied proposal so it can request a Canvas render', async () => {
    const proposalId = 'proposal-before-render';
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'proposal-render-test', displayName: 'Proposal render test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'proposal-render-test', available: true }),
      start: async (input, sink) => {
        await sink.emit({ type: 'canvas_command_proposal', proposal: {
          proposalId, runId: input.runId, baseCanvasRevision: input.initialCanvasSnapshot.canvasRevision,
          intent: 'Update the title.', risk: 'low', requiresConfirmation: false,
          commands: [{ commandId: 'item.updateProperty', commandInstanceId: 'update-title', args: { itemId: 'title', property: { color: '#1677ff' } } }],
        } });

        return { receiveCommandResult: async () => {} };
      },
      cancel: async () => {},
    };
    const store = new InMemoryRunStore();
    const service = new RunService(store, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => {}, resolveProjectDirectory: () => '/test-projects/project-1', stageBuiltInSkills: async () => {},
    });

    await service.initialize();
    const created = await service.createRun(createRequest({ runtimeId: 'proposal-render-test' }));

    expect(created.run.status).toBe('awaiting_command_result');
    await service.submitProposalResult(created.run.runId, 'session-1', {
      proposalId, status: 'applied', previousCanvasRevision: 2, canvasRevision: 3, persistent: false,
      commands: [], affectedElementIds: ['image'], snapshot: { ...createRequest().canvasSnapshot, canvasRevision: 3, snapshotId: 'snapshot-3' },
    });
    await expect(service.getRun(created.run.runId, 'session-1')).resolves.toMatchObject({ status: 'running' });

    const renderWait = service.requestCanvasRender(created.run.runId, 'project-1', { protocolVersion: PROTOCOL_VERSION, itemIds: ['image'] });

    await waitForAsync(async () => (await store.replayEvents(created.run.runId)).some(event => event.type === 'agent' && event.payload.type === 'canvas_render_request'));
    const renderEvent = (await store.replayEvents(created.run.runId)).find(event => event.type === 'agent' && event.payload.type === 'canvas_render_request');

    if (renderEvent?.type !== 'agent' || renderEvent.payload.type !== 'canvas_render_request') {
      throw new Error('Expected a render request after the proposal was applied.');
    }
    const renderResult = {
      requestId: renderEvent.payload.request.requestId, canvasRevision: renderEvent.payload.request.canvasRevision,
      snapshotId: renderEvent.payload.request.snapshotId, assetPath: 'artis-resource:6d93fae89b42bd640f886fa35599c7ecce202790af9eff1e4a467c067e785777.png',
    };

    await service.submitCanvasRenderResult(created.run.runId, 'session-1', renderResult);
    await expect(renderWait).resolves.toEqual(renderResult);
    await service.cancelRun(created.run.runId, 'session-1');
  });

  it('uses persisted inspection only while the initial truncated document still matches', async () => {
    const inspect = vi.fn(async () => ({ canvasContentHash: 'a'.repeat(64), document: { elements: [{ id: 'disk-only' }] } }));
    const canvasStore = {
      get: async () => ({ exists: true, version: 1, contentHash: 'a'.repeat(64), items: [{ id: 'title', type: 'text', property: { text: 'From disk' } }] }),
      inspect,
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([scriptedRuntime]), {
      builtInSkills: await loadBuiltInSkills(), canvasStore: canvasStore as unknown as CanvasRepository,
      prepareProjectDirectory: async () => {}, resolveProjectDirectory: () => '/data/projects/project-1', stageBuiltInSkills: async () => {},
    });

    await service.initialize();
    const initial = createRequest().canvasSnapshot;
    const created = await service.createRun(createRequest({ message: 'delay', canvasSnapshot: { ...initial, document: { ...initial.document, truncated: true, totalElementCount: 2 } } }));
    const runId = created.run.runId;
    const request = { protocolVersion: PROTOCOL_VERSION, name: 'canvas_inspect' as const, elementIds: ['disk-only'] };

    expect(await service.readCanvas(runId, 'project-1', request)).toMatchObject({ document: { elements: [{ id: 'disk-only' }] } });
    expect(inspect).toHaveBeenCalledTimes(1);
    await service.submitCanvasContext(runId, {
      protocolVersion: PROTOCOL_VERSION, runId, conversationId: 'session-1', canvasRevision: initial.canvasRevision, sequence: 1, kind: 'snapshot',
      snapshot: { ...initial, snapshotId: 'session-layer-hidden', document: { ...initial.document, truncated: true, totalElementCount: 2 } },
    });
    expect(await service.readCanvas(runId, 'project-1', request)).toMatchObject({ document: { elements: [{ id: 'disk-only' }] } });
    expect(inspect).toHaveBeenCalledTimes(2);
    await service.submitCanvasContext(runId, {
      protocolVersion: PROTOCOL_VERSION, runId, conversationId: 'session-1', canvasRevision: 3, sequence: 2, kind: 'snapshot',
      snapshot: { ...initial, canvasRevision: 3, snapshotId: 'snapshot-edited', document: { ...initial.document, truncated: true, totalElementCount: 2 } },
    });
    expect(await service.readCanvas(runId, 'project-1', request)).toMatchObject({ canvasRevision: 3, document: { elements: [], truncated: true } });
    expect(inspect).toHaveBeenCalledTimes(2);
    await service.cancelRun(runId, 'session-1');
  });

  it('uses the browser snapshot and ignores older context updates while accepting session receipts without a canvas commit', async () => {
    const updates: CanvasContextUpdate[] = [];
    let launched: AgentRuntimeStartInput | undefined;
    const commit = vi.fn();
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'capture', displayName: 'Capture', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'capture', available: true }),
      start: async (input, sink) => {
        launched = input;
        await sink.emit({ type: 'canvas_command_proposal', proposal: {
          proposalId: 'session-proposal', runId: input.runId, baseCanvasRevision: input.initialCanvasSnapshot.canvasRevision,
          intent: 'Select title.', risk: 'low', requiresConfirmation: false,
          commands: [{ commandId: 'selection.set', commandInstanceId: 'selection-command', args: { newSelectedIds: ['title'] } }],
        } });

        return { receiveCanvasContext: async update => {
          updates.push(update);
        }, receiveCommandResult: async () => {
          await sink.end('completed');
        } };
      },
      cancel: async () => {},
    };
    const canvasStore = {
      get: async () => ({ exists: true, version: 1, contentHash: 'a'.repeat(64), items: [{ id: 'title', type: 'text', property: { text: 'From disk' } }] }),
      commit,
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(), canvasStore: canvasStore as unknown as CanvasRepository,
      prepareProjectDirectory: async () => {}, resolveProjectDirectory: () => '/data/projects/project-1', stageBuiltInSkills: async () => {},
    });

    await service.initialize();
    const created = await service.createRun(createRequest({ runtimeId: 'capture', canvasElementIds: ['title'] }));

    expect(launched?.initialCanvasSnapshot).toMatchObject({
      selection: { selectedIds: ['title'], referencedIds: ['title'] }, viewport: { zoom: 1.5, x: 12, y: 24 },
      document: { elements: [{ properties: { text: 'Hello' } }] },
    });
    const makeUpdate = (sequence: number, canvasRevision = 2): CanvasContextUpdate => ({
      protocolVersion: PROTOCOL_VERSION, runId: created.run.runId, conversationId: 'session-1', canvasRevision, sequence, kind: 'snapshot',
      snapshot: { ...launched!.initialCanvasSnapshot, canvasRevision, selection: { selectedIds: sequence === 3 ? [] : ['title'] } },
    });

    await service.submitCanvasContext(created.run.runId, makeUpdate(1));
    await service.submitCanvasContext(created.run.runId, makeUpdate(3));
    await service.submitCanvasContext(created.run.runId, makeUpdate(2));
    await service.submitCanvasContext(created.run.runId, makeUpdate(4, 1));
    expect(updates.map(update => update.sequence)).toEqual([1, 3]);
    await service.submitProposalResult(created.run.runId, 'session-1', {
      proposalId: 'session-proposal', status: 'applied', previousCanvasRevision: 2, canvasRevision: 2, persistent: false,
      commands: [{ commandInstanceId: 'selection-command', status: 'applied', affectedElementIds: ['title'] }],
      affectedElementIds: ['title'], snapshot: launched!.initialCanvasSnapshot,
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it('commits a failed plan when rollback left a persistent canvas change', async () => {
    const commit = vi.fn(async () => ({ protocolVersion: PROTOCOL_VERSION, status: 'saved', version: 2, contentHash: 'b'.repeat(64) }));
    const receiveCommandResult = vi.fn(async (_result: CanvasCommandResult) => {});
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'plan-test', displayName: 'Plan test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'plan-test', available: true }),
      start: async (input, sink) => {
        await sink.emit({ type: 'canvas_command_proposal', proposal: {
          proposalId: 'plan-proposal', runId: input.runId, baseCanvasRevision: input.initialCanvasSnapshot.canvasRevision,
          intent: 'Move items.', risk: 'low', requiresConfirmation: false,
          commands: [{ commandId: 'transform.move', commandInstanceId: 'move-1', args: { itemIds: ['title'], deltaPosition: [10, 0] } }],
        } });

        return { receiveCommandResult: async result => {
          await receiveCommandResult(result);
          await sink.end('completed');
        } };
      },
      cancel: async () => {},
    };
    const canvasStore = {
      get: async () => ({ exists: true, version: 1, contentHash: 'a'.repeat(64), items: [] }),
      commit,
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(), canvasStore: canvasStore as unknown as CanvasRepository,
      prepareProjectDirectory: async () => {}, resolveProjectDirectory: () => '/data/projects/project-1', stageBuiltInSkills: async () => {},
    });

    await service.initialize();
    const created = await service.createRun(createRequest({ runtimeId: 'plan-test' }));
    const snapshot = { ...createRequest().canvasSnapshot, canvasRevision: 3, snapshotId: 'rollback-partial' };
    const beforeSnapshot = { ...createRequest().canvasSnapshot, canvasRevision: 2, snapshotId: 'before-rollback' };
    const receipt: CanvasCommandResult = {
      proposalId: 'plan-proposal', status: 'failed', errorCode: 'COMMAND_ROLLBACK_FAILED', persistent: true,
      previousCanvasRevision: 2, canvasRevision: 3,
      commands: [{ commandInstanceId: 'move-1', status: 'failed', errorCode: 'COMMAND_ROLLBACK_FAILED' }],
      affectedElementIds: ['title'], beforeSnapshot, snapshot,
      documentDiff: { createdIds: [], deletedIds: [], changedIds: ['title'], incomplete: false },
      recovery: { status: 'incomplete' },
    };
    const canvasCommit = {
      protocolVersion: PROTOCOL_VERSION, mutationId: 'rollback-partial', expectedVersion: 1, expectedHash: 'a'.repeat(64), items: [],
    };

    await expect(service.submitProposalResult(created.run.runId, 'session-1', receipt)).rejects.toMatchObject({ code: 'CANVAS_COMMIT_REQUIRED' });
    expect(receiveCommandResult).not.toHaveBeenCalled();
    await service.submitProposalResult(created.run.runId, 'session-1', receipt, canvasCommit);
    expect(commit).toHaveBeenCalledWith('project-1', canvasCommit, { runId: created.run.runId, proposalId: 'plan-proposal' });
    expect(receiveCommandResult).toHaveBeenCalledWith(receipt);
  });

  it('accepts a canvas reference without text or file attachments', async () => {
    const service = await createService();

    await expect(service.createRun(createRequest({ message: '', canvasElementIds: ['title'] }))).resolves.toMatchObject({ created: true });
  });

  it('persists start before runtime output, replays events, then finishes after a command receipt', async () => {
    const service = await createService();
    const created = await service.createRun(createRequest());
    const events: { eventId: number; type: string; payload: unknown }[] = [];
    const subscription = await service.subscribe(created.run.runId, 'session-1', 0, event => events.push(event));

    events.push(...subscription.events);
    subscription.activate();
    await waitFor(() => events.some(event => event.type === 'agent' && (event.payload as { type?: string }).type === 'canvas_command_proposal'));
    const proposal = (events.find(event => event.type === 'agent' && (event.payload as { type?: string }).type === 'canvas_command_proposal')?.payload as { proposal: { proposalId: string } }).proposal;
    const receipt: CanvasCommandResult = {
      proposalId: proposal.proposalId,
      status: 'applied',
      previousCanvasRevision: 2,
      canvasRevision: 3,
      commands: [],
      affectedElementIds: ['title'],
      snapshot: {
        protocolVersion: PROTOCOL_VERSION, canvasRevision: 3, snapshotId: 'snapshot-3',
        capturedAt: '2026-08-27T00:00:00.000Z',
        document: { elements: [{ id: 'title', type: 'text', visible: true, locked: false, properties: {} }] },
        selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
        capabilities: { commands: ['item.updateProperty', 'item.delete'], readOnly: false, maxCommands: 1 },
      },
    };

    await service.submitProposalResult(created.run.runId, 'session-1', receipt, {
      protocolVersion: PROTOCOL_VERSION,
      mutationId: 'mutation-1',
      expectedVersion: 1,
      expectedHash: 'a'.repeat(64),
      items: [{ id: 'title', type: 'text', name: 'Title', property: { text: 'Hello', color: '#1677ff' } }] as unknown as ItemSchema[],
    });
    await waitFor(() => events.some(event => event.type === 'end'));
    const duplicateResult = await service.submitProposalResult(created.run.runId, 'session-1', receipt);

    expect(events.map(event => event.eventId)).toEqual([...events.map(event => event.eventId)].sort((a, b) => a - b));
    expect(events[0]).toMatchObject({ type: 'start' });
    expect(await service.getRun(created.run.runId, 'session-1')).toMatchObject({ status: 'completed' });
    expect(duplicateResult).toMatchObject({ status: 'completed' });
    expect((await service.subscribe(created.run.runId, 'session-1', 1, vi.fn())).events.every(event => event.eventId > 1)).toBe(true);
  });

  it('reuses client request IDs and cancels delayed runtimes exactly once', async () => {
    const service = await createService();
    const created = await service.createRun(createRequest({ message: 'delay' }));
    const duplicate = await service.createRun(createRequest({ message: 'delay' }));
    const canceled = await service.cancelRun(created.run.runId, 'session-1');

    expect(duplicate).toMatchObject({ created: false, run: { runId: created.run.runId } });
    expect(canceled).toMatchObject({ status: 'canceled' });
    await expect(service.cancelRun(created.run.runId, 'session-1')).resolves.toMatchObject({ status: 'canceled' });
  });

  it('records Media activity only for the Run-owned project', async () => {
    const store = new InMemoryRunStore();
    const service = await createService(store);
    const created = await service.createRun(createRequest({ message: 'delay' }));
    const task: MediaTaskRecord = {
      id: 'media-1', projectId: 'project-1', clientRequestId: 'media-request-1', status: 'running', surface: 'image', providerId: 'custom-image', model: 'configured-image-model',
      request: { prompt: 'Create a poster' }, progress: [], startedAt: '2026-09-10T00:00:00.000Z', createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:00.000Z',
    };

    await service.recordMediaTask(created.run.runId, 'project-1', task);
    await expect(service.recordMediaTask(created.run.runId, 'project-2', { ...task, projectId: 'project-2' })).rejects.toMatchObject({ code: 'RUN_NOT_FOUND' });
    expect(await store.replayEvents(created.run.runId)).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'agent', payload: expect.objectContaining({ type: 'media_task', task: expect.objectContaining({ id: 'media-1' }) }) }),
    ]));
    await service.cancelRun(created.run.runId, 'session-1');
  });

  it('cancels run-owned active media tasks when the run is canceled', async () => {
    const task: MediaTaskRecord = {
      id: 'media-run-owned', projectId: 'project-1', clientRequestId: 'media-request-run-owned', status: 'running',
      surface: 'image', providerId: 'custom-image', model: 'configured-image-model', request: { prompt: 'Create a product image' }, progress: [],
      startedAt: '2026-09-10T00:00:00.000Z', createdAt: '2026-09-10T00:00:00.000Z', updatedAt: '2026-09-10T00:00:00.000Z',
    };
    const cancel = vi.fn(() => ({ ...task, status: 'cancelled' as const }));
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'media-test', displayName: 'Media test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'media-test', available: true }),
      start: async (_input, sink) => {
        await sink.emit({ type: 'media_task', task });

        return {};
      },
      cancel: async () => {},
    };
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      resolveProjectDirectory: () => '/test-projects/project-1',
      prepareProjectDirectory: async () => {},
      stageBuiltInSkills: async () => {},
      mediaService: { openResource: async () => undefined, cancel },
    });
    const { run } = await service.createRun(createRequest({ runtimeId: 'media-test' }));

    await service.cancelRun(run.runId, run.conversationId);

    expect(cancel).toHaveBeenCalledExactlyOnceWith(task.id);
  });

  it('persists one error and one failed end event when the runtime fails', async () => {
    const service = await createService();
    const created = await service.createRun(createRequest({ message: 'fail' }));

    await waitForAsync(async () => (await service.getRun(created.run.runId, 'session-1')).status === 'failed');
    const replay = (await service.subscribe(created.run.runId, 'session-1', 0, vi.fn())).events;

    expect(replay).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'error', payload: expect.objectContaining({ code: 'TEST_RUNTIME_ERROR' }) }),
      expect.objectContaining({ type: 'end', payload: { reason: 'failed' } }),
    ]));
  });

  it('marks interrupted nonterminal runs as failed when a daemon restarts', async () => {
    const store = new InMemoryRunStore();
    const firstService = await createService(store);
    const created = await firstService.createRun(createRequest({ message: 'delay' }));
    const restartedService = await createService(store);

    await expect(restartedService.getRun(created.run.runId, 'session-1')).resolves.toMatchObject({
      status: 'failed',
      terminalReason: 'DAEMON_RESTARTED',
    });
    expect((await restartedService.subscribe(created.run.runId, 'session-1', 0, vi.fn())).events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'error', payload: expect.objectContaining({ code: 'DAEMON_RESTARTED' }) }),
      expect.objectContaining({ type: 'end', payload: { reason: 'failed' } }),
    ]));
  });

  it('terminalizes disk-persisted runs interrupted before the first event or while running', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-run-restart-'));

    try {
      const store = new RunDirectoryStore(directory);

      await store.initialize();
      await store.create({
        runId: 'run-before-first-event', projectId: 'project-1', conversationId: 'session-1', runtimeId: 'test', agentId: 'agent',
        task: { kind: 'agent' }, clientRequestId: 'before-first-event', requestMessage: 'Persist before the first event.',
        requestHash: 'a'.repeat(64), snapshotId: 'snapshot-1',
      });
      await store.create({
        runId: 'run-interrupted', projectId: 'project-1', conversationId: 'session-1', runtimeId: 'test', agentId: 'agent',
        task: { kind: 'agent' }, clientRequestId: 'interrupted', requestMessage: 'Interrupt a running task.',
        requestHash: 'b'.repeat(64), snapshotId: 'snapshot-1',
      });
      await store.setStatus('run-interrupted', 'running');
      await store.appendEvent('run-interrupted', { type: 'start', payload: { conversationId: 'session-1', runtimeId: 'test' } });

      const restartedStore = new RunDirectoryStore(directory);
      const restartedService = await createService(restartedStore);

      await expect(restartedService.getRun('run-before-first-event', 'session-1')).resolves.toMatchObject({
        status: 'failed', terminalReason: 'DAEMON_RESTARTED',
      });
      await expect(restartedService.getRun('run-interrupted', 'session-1')).resolves.toMatchObject({
        status: 'failed', terminalReason: 'DAEMON_RESTARTED',
      });
      await expect(restartedStore.replayEvents('run-before-first-event')).resolves.toEqual(expect.arrayContaining([
        expect.objectContaining({ type: 'error', payload: expect.objectContaining({ code: 'DAEMON_RESTARTED' }) }),
        expect.objectContaining({ type: 'end', payload: { reason: 'failed' } }),
      ]));
      await expect(restartedStore.replayEvents('run-interrupted')).resolves.toEqual(expect.arrayContaining([
        expect.objectContaining({ type: 'start' }),
        expect.objectContaining({ type: 'error', payload: expect.objectContaining({ code: 'DAEMON_RESTARTED' }) }),
        expect.objectContaining({ type: 'end', payload: { reason: 'failed' } }),
      ]));
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('uses one project cwd across sessions and runtimes while isolating another project', async () => {
    const launches: { input: AgentRuntimeStartInput; context: AgentRuntimeLaunchContext }[] = [];
    const runtime = (id: string): AgentRuntimeAdapter => ({
      descriptor: { id, displayName: id, protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: id, available: true }),
      start: async (input: AgentRuntimeStartInput, sink: AgentRuntimeEventSink, context: AgentRuntimeLaunchContext): Promise<AgentRuntimeHandle> => {
        launches.push({ input, context });
        await sink.end('completed');

        return {};
      },
      cancel: async () => { },
    });
    const catalog = await loadBuiltInSkills();
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime('runtime-a'), runtime('runtime-b')]), {
      builtInSkills: catalog,
      prepareProjectDirectory: async () => { },
      resolveProjectDirectory: ({ projectId }) => `/data/projects/${projectId}`,
      stageBuiltInSkills: async () => { },
    });

    await service.initialize();

    await service.createRun(createRequest({ clientRequestId: 'request-a', runtimeId: 'runtime-a', conversationId: 'session-a', runtimeModel: { model: 'model-a', reasoning: 'high' } }));
    await service.createRun(createRequest({ clientRequestId: 'request-b', runtimeId: 'runtime-b', conversationId: 'session-b' }));
    await service.createRun(createRequest({ clientRequestId: 'request-c', projectId: 'project-2', runtimeId: 'runtime-a', conversationId: 'session-c' }));

    expect(launches.map(launch => launch.context.projectCwd)).toEqual([
      '/data/projects/project-1',
      '/data/projects/project-1',
      '/data/projects/project-2',
    ]);
    expect(launches[0].context.builtInSkills).toBe(launches[1].context.builtInSkills);
    expect(launches[0].input.projectId).toBe('project-1');
    expect(launches[0].input.runtimeModel).toEqual({ model: 'model-a', reasoning: 'high' });
  });

  it('rejects a reused client request id when any request field changes', async () => {
    const service = await createService(new InMemoryRunStore());

    await service.createRun(createRequest());

    await expect(service.createRun(createRequest({ attachments: [{ path: 'artis-resource:7fe8a18692f331e6a9756b2a4ea5c18aa3f9d5688c3218e530054c705e9ea023.png', fileName: 'reference.png', mimeType: 'image/png', size: 1 }] })))
      .rejects.toMatchObject({ code: 'RUN_REQUEST_CONFLICT' });
  });

  it('cancels active runs before shutdown', async () => {
    const store = new InMemoryRunStore();
    const service = await createService(store, 5_000);
    const created = await service.createRun(createRequest());

    await waitForLong(async () => (await store.get(created.run.runId))?.status === 'awaiting_command_result');
    await service.close();

    await expect(store.get(created.run.runId)).resolves.toMatchObject({ status: 'canceled' });
  });

  it('fails a created run with SKILL_STAGE_FAILED instead of starting with stale Skills', async () => {
    const store = new InMemoryRunStore();
    const service = new RunService(store, new RuntimeRegistry([scriptedRuntime]), {
      builtInSkills: await loadBuiltInSkills(),
      prepareProjectDirectory: async () => { },
      resolveProjectDirectory: () => '/data/projects/project-1',
      stageBuiltInSkills: async () => {
        throw new Error('copy failed');
      },
    });

    await service.initialize();

    const created = await service.createRun(createRequest());
    const events = await store.replayEvents(created.run.runId);

    expect(created.run).toMatchObject({ projectId: 'project-1', status: 'failed', terminalReason: 'SKILL_STAGE_FAILED' });
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'error', payload: expect.objectContaining({ code: 'SKILL_STAGE_FAILED' }) }),
      expect.objectContaining({ type: 'end', payload: { reason: 'failed' } }),
    ]));
  });

  it('does not create filesystem or native skill directories for an API executor', async () => {
    const prepareProjectDirectory = vi.fn(async () => {});
    const stageBuiltInSkills = vi.fn(async () => {});
    const start = vi.fn(async (_input, sink: AgentRuntimeEventSink) => {
      await sink.end('completed');

      return {};
    });
    const service = new RunService(new InMemoryRunStore(), new RuntimeRegistry([{
      descriptor: { id: 'test', displayName: 'API fixture', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'test', available: true }), start, cancel: async () => {},
    }]), { builtInSkills: await loadBuiltInSkills(), prepareProjectDirectory, stageBuiltInSkills });

    try {
      await service.initialize();
      const created = await service.createRun(createRequest());

      expect(created.run.status).toBe('completed');
      expect(start).toHaveBeenCalledOnce();
      expect(prepareProjectDirectory).not.toHaveBeenCalled();
      expect(stageBuiltInSkills).not.toHaveBeenCalled();
    } finally { await service.close(); }
  });

  it('fails a run parked awaiting a command receipt when none arrives before the watchdog elapses', async () => {
    const store = new InMemoryRunStore();
    const service = await createService(store, 50);
    const created = await service.createRun(createRequest());

    // The scripted runtime emits a canvas_command_proposal, leaving the run
    // parked in awaiting_command_result. Deliberately never submit a receipt.
    await waitForLong(async () => (await store.get(created.run.runId))?.status === 'failed');

    const events = await store.replayEvents(created.run.runId);

    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'error', payload: expect.objectContaining({ code: 'AWAITING_COMMAND_RESULT_TIMEOUT', retryable: true }) }),
      expect.objectContaining({ type: 'end', payload: { reason: 'failed' } }),
    ]));
    expect((await store.get(created.run.runId))?.status).toBe('failed');
  });

  it('clears the watchdog when a command receipt arrives in time so the run completes normally', async () => {
    const store = new InMemoryRunStore();
    const service = await createService(store, 5_000);
    const created = await service.createRun(createRequest());
    const events: { eventId: number; type: string; payload: unknown }[] = [];
    const subscription = await service.subscribe(created.run.runId, 'session-1', 0, event => events.push(event));

    events.push(...subscription.events);
    subscription.activate();
    await waitFor(() => events.some(event => event.type === 'agent' && (event.payload as { type?: string }).type === 'canvas_command_proposal'));
    const proposal = (events.find(event => event.type === 'agent' && (event.payload as { type?: string }).type === 'canvas_command_proposal')?.payload as { proposal: { proposalId: string } }).proposal;
    const receipt: CanvasCommandResult = {
      proposalId: proposal.proposalId,
      status: 'stale',
      previousCanvasRevision: 2,
      canvasRevision: 2,
      commands: [{ commandInstanceId: 'test-update-title', status: 'stale', errorCode: 'STALE_CANVAS_REVISION' }],
      affectedElementIds: [],
      snapshot: {
        protocolVersion: PROTOCOL_VERSION, canvasRevision: 2, snapshotId: 'snapshot-2',
        capturedAt: '2026-08-27T00:00:00.000Z',
        document: { elements: [{ id: 'title', type: 'text', visible: true, locked: false, properties: {} }] },
        selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
        capabilities: { commands: ['item.updateProperty', 'item.delete'], readOnly: false, maxCommands: 1 },
      },
      errorCode: 'STALE_CANVAS_REVISION',
    };

    await service.submitProposalResult(created.run.runId, 'session-1', receipt);
    await waitForLong(async () => (await store.get(created.run.runId))?.status === 'completed');
    expect((await store.get(created.run.runId))?.status).toBe('completed');
  });

  it('rejects an unsafe projectId before creating a run', async () => {
    const store = new InMemoryRunStore();
    const service = new RunService(store, new RuntimeRegistry([scriptedRuntime]), {
      builtInSkills: await loadBuiltInSkills(),
    });

    await service.initialize();

    await expect(service.createRun(createRequest({ projectId: '../escape' }))).rejects.toMatchObject({ code: 'INVALID_PROJECT_ID' });
    await expect(store.list()).resolves.toHaveLength(0);
  });

  it('marks runtimes unavailable when built-in Skill startup validation fails', async () => {
    const registry = new RuntimeRegistry([scriptedRuntime]);
    const service = new RunService(new InMemoryRunStore(), registry, {
      loadBuiltInSkills: async () => {
        throw new Error('invalid Skill');
      },
      resolveProjectDirectory: () => '/data/projects/project-1',
    });

    await service.initialize();

    await expect(registry.list()).resolves.toMatchObject([{
      runtimeId: 'test',
      available: false,
      reason: expect.stringContaining('Built-in Skills'),
    }]);
    await expect(service.createRun(createRequest())).rejects.toMatchObject({ code: 'RUNTIME_UNAVAILABLE' });
  });
});

describe('RunService HTML creative binding', () => {
  it('keeps image creative context for image output and replaces it for HTML workflows', async () => {
    const imageContext = { sessionId: 'session-image', briefVersion: 1, scenarioId: 'image' as const };
    const context = { sessionId: 'session-ui', briefVersion: 1, scenarioId: 'ui-design' as const };
    const ensure = vi.fn(async () => context);
    const service = await createService(new InMemoryRunStore());
    const adapter = new UIContributions({ runs: service, consultation: { ensureUIExecutionContext: ensure } } as never);
    const { run } = await service.createRun(createRequest({ message: 'delay' }), { creativeExecution: imageContext });

    await expect(adapter.bindHTMLCreativeExecution(run.runId, 'project-1', 'session-1', {
      start: { message: 'Create a visual.', request: { output: 'image', device: 'desktop' } },
    })).resolves.toEqual(imageContext);
    expect(ensure).not.toHaveBeenCalled();
    await expect(adapter.bindHTMLCreativeExecution(run.runId, 'project-1', 'session-1', {
      start: { message: 'Create a page.', request: { output: 'html', device: 'mobile' } },
    })).resolves.toEqual(context);
    expect(ensure).toHaveBeenCalledOnce();
    await expect(adapter.bindHTMLCreativeExecution(run.runId, 'project-1', 'session-1', {
      start: { message: 'Create a page.', request: { output: 'html', device: 'mobile' } },
    })).resolves.toEqual(context);
    expect(ensure).toHaveBeenCalledOnce();
    await service.cancelRun(run.runId, run.conversationId);
  });
});
