import { afterEach, expect, it, vi } from 'vitest';
import { Sandbox } from '@alibaba-group/opensandbox';
import { InMemoryAgentSessionStore } from '@galacean/artis-app-server/storage/agent-session-store';
import { RunService } from '@galacean/artis-app-server/runs/run-service';
import { InMemoryRunStore } from '@galacean/artis-app-server/runs/run-store';
import { RuntimeRegistry } from '@galacean/artis-app-server/runtimes/registry';
import type { WorkspaceProjectHost } from '@galacean/artis-app-server/workspaces/project-host';
import type { AgentRuntimeStartInput } from '@galacean/artis-app-server/runtimes/types';
import { runtimeInput } from './runtime-input.js';
import { OpenSandboxHost } from '../src/index.js';

afterEach(() => vi.restoreAllMocks());

it('rechecks cached sandboxes, recreates a confirmed missing sandbox, and propagates auth failures', async () => {
  const current = { id: 'old', getInfo: vi.fn(async () => ({})) };
  const replacement = { id: 'new', getInfo: vi.fn(async () => ({})) };
  const connect = vi.spyOn(Sandbox, 'connect').mockResolvedValueOnce(current as never).mockRejectedValueOnce({ statusCode: 404 });
  const create = vi.spyOn(Sandbox, 'create').mockResolvedValue(replacement as never);
  let id = 'old';
  const host = new OpenSandboxHost({ connection: { domain: 'platform.test' }, image: 'test', load: () => id, save: (_p, _w, value) => { id = value; } });

  expect(await host.sandbox('project', 'workspace')).toBe(current);
  current.getInfo.mockRejectedValueOnce({ statusCode: 404 });
  expect(await host.sandbox('project', 'workspace')).toBe(replacement);
  expect(connect).toHaveBeenCalledTimes(2);
  expect(create).toHaveBeenCalledOnce();
  expect(id).toBe('new');
  replacement.getInfo.mockRejectedValueOnce({ statusCode: 401 });
  await expect(host.sandbox('project', 'workspace')).rejects.toMatchObject({ statusCode: 401 });
  expect(create).toHaveBeenCalledOnce();
});

it('ends the current start instead of silently executing in a new empty sandbox', async () => {
  const current = { id: 'old', getInfo: vi.fn().mockRejectedValue({ statusCode: 404 }) };

  vi.spyOn(Sandbox, 'connect').mockResolvedValue(current as never);
  const create = vi.spyOn(Sandbox, 'create');
  const host = new OpenSandboxHost({ connection: { domain: 'platform.test' }, image: 'test', load: () => 'old', save: () => {} });

  await host.sandbox('project', 'workspace-1');
  await expect(host.runtime().start({ projectId: 'project', conversationId: 'conversation-1' } as never, {} as never, {} as never)).rejects.toMatchObject({ code: 'SANDBOX_REPLACED' });
  expect(create).not.toHaveBeenCalled();
});

function sessionFixture() {
  const sessionStore = new InMemoryAgentSessionStore();
  const host = new OpenSandboxHost({ connection: { domain: 'platform.test' }, image: 'test', load: () => undefined, save: () => {}, sessionStore });
  const commands: string[] = [];
  const prompts: string[] = [];
  const sandbox = {
    id: 'original',
    files: { writeFiles: async ([file]: { data: string }[]) => { prompts.push(file.data); }, deleteFiles: async () => {} },
    commands: {
      interrupt: vi.fn(async (_id: string) => {}),
      run: vi.fn(async (command: string, _options: unknown, callbacks: { onInit(value: { id: string }): void; onStdout(value: { text: string }): void; onStderr(value: { text: string }): void }) => {
        commands.push(command);
        callbacks.onStdout({ text: JSON.stringify({ type: 'thread.started', thread_id: sandbox.id + '-thread' }) + '\n' });

        return { exitCode: 0 };
      }),
    },
  };

  vi.spyOn(host, 'sandbox').mockResolvedValue(sandbox as never);
  const runtime = host.runtime();
  const turn = async (id: number, options: { recreated?: boolean; hidden?: string; failFinalize?: boolean; restoration?: AgentRuntimeStartInput['projectRestoration'] } = {}) => {
    const done = Promise.withResolvers<string>();

    const input = runtimeInput();

    input.initialCanvasSnapshot.canvas = { readOnly: false, playing: true, currentTime: id };
    await runtime.start({ ...input, runId: 'r' + id, hiddenInstruction: options.hidden, projectRestoration: options.restoration }, {
      emit: async () => {}, end: async reason => done.resolve(reason), fail: async code => done.resolve(code),
    }, {
      projectCwd: '/workspace', workspaceInstruction: 'Workspace rules', builtInSkills: { contentHash: 'skills' } as never,
      previousAssistantMessageId: 'a' + (id - 1), assistantMessageId: 'a' + id, workspaceRecreated: options.recreated,
      finalizeWorkspace: async () => { if (options.failFinalize) { throw new Error('finalize failed'); } },
    });

    return done.promise;
  };

  return { turn, sessionStore, sandbox, commands, prompts, runtime, host };
}

it.each(['exit', 'finalize'])('finishes a remote %s failure through RunService without waiting on its own job', async mode => {
  const { runtime, host, sandbox } = sessionFixture();
  const execution = Promise.withResolvers<{ exitCode: number }>();
  const releaseRun = vi.fn();
  const blockRun = vi.fn();
  const accept = vi.fn(async () => { throw new Error('save failed'); });
  const codeWorkspaces = {
    onRestored: () => () => {}, restoration: () => undefined,
    prepareRun: async () => ({ rootPath: '/workspace' }), accept, releaseRun, blockRun,
    clearTempInputs: async () => {}, finishRunResults: async () => undefined,
  } as unknown as WorkspaceProjectHost;

  vi.spyOn(host, 'available').mockResolvedValue(true);
  sandbox.commands.run.mockImplementationOnce((_command, _options, callbacks) => {
    callbacks.onInit({ id: 'remote-command' });

    return execution.promise;
  });
  const removed = vi.spyOn(sandbox.files, 'deleteFiles');
  const store = new InMemoryRunStore();
  const service = new RunService(store, new RuntimeRegistry([runtime]), { codeWorkspaces, builtInSkills: { contentHash: 'skills' } as never });
  const { projectId, conversationId, initialCanvasSnapshot, canvasVersion, canvasContentHash } = runtimeInput();

  await service.initialize();
  const { run } = await service.createRun({
    projectId, conversationId, canvasVersion, canvasContentHash, canvasSnapshot: initialCanvasSnapshot,
    canvasRevision: initialCanvasSnapshot.canvasRevision, protocolVersion: 1, clientRequestId: 'request',
    agentId: 'agent', runtimeId: runtime.descriptor.id, task: { kind: 'agent' }, message: 'Continue',
  });

  expect(run.status).toBe('running');
  execution.resolve({ exitCode: mode === 'exit' ? 1 : 0 });
  await vi.waitFor(async () => expect((await service.getRun(run.runId, conversationId)).status).toBe('failed'));
  expect(accept).toHaveBeenCalledTimes(mode === 'exit' ? 0 : 1);
  expect(releaseRun).toHaveBeenCalledExactlyOnceWith(projectId, conversationId, run.runId);
  expect(blockRun).not.toHaveBeenCalled();
  expect(sandbox.commands.interrupt).not.toHaveBeenCalled();
  expect(removed).toHaveBeenCalledOnce();
  expect((await store.replayEvents(run.runId)).filter(event => event.type === 'end')).toHaveLength(1);
  await service.close();
});

it('interrupts an active command and waits for cleanup without emitting a second terminal event', async () => {
  const { runtime, sandbox } = sessionFixture();
  const execution = Promise.withResolvers<{ exitCode: number }>();
  const started = Promise.withResolvers<void>();
  const removed = vi.spyOn(sandbox.files, 'deleteFiles');
  const sink = { emit: vi.fn(), end: vi.fn(), fail: vi.fn() };
  const finalizeWorkspace = vi.fn();

  sandbox.commands.run.mockImplementationOnce((_command, _options, callbacks) => {
    callbacks.onInit({ id: 'active-command' });
    started.resolve();

    return execution.promise;
  });
  sandbox.commands.interrupt.mockImplementationOnce(async () => { execution.resolve({ exitCode: 130 }); });
  const handle = await runtime.start(runtimeInput(), sink, {
    projectCwd: '/workspace', builtInSkills: { contentHash: 'skills' } as never, finalizeWorkspace,
  });

  await started.promise;
  await runtime.cancel(handle, 'canceled');
  expect(sandbox.commands.interrupt).toHaveBeenCalledExactlyOnceWith('active-command');
  expect(removed).toHaveBeenCalledOnce();
  expect(finalizeWorkspace).not.toHaveBeenCalled();
  expect(sink.end).not.toHaveBeenCalled();
  expect(sink.fail).not.toHaveBeenCalled();
});

it('omits delivered context only on the same completed thread and keeps one-shot instructions', async () => {
  const { turn, sandbox, commands, prompts } = sessionFixture();

  expect(await turn(1)).toBe('completed');
  expect(prompts[0]).toContain('Workspace rules');
  expect(prompts[0]).toContain('isolated container');
  expect(prompts[0]).not.toContain('currentTime');
  expect(prompts[0]).toContain('Last answer');
  expect(prompts[0].match(/Continue/g)).toHaveLength(1);
  expect(await turn(2, { hidden: 'Once' })).toBe('completed');
  expect(commands[1]).toContain("'resume'");
  expect(commands[1]).toContain("'original-thread'");
  expect(prompts[1]).toBe('Once\n\nUser request:\nContinue');
  sandbox.id = 'replacement';
  expect(await turn(3)).toBe('completed');
  expect(commands[2]).not.toContain('resume');
  expect(prompts[2]).toContain('Last answer');
  expect(await turn(4, { recreated: true })).toBe('completed');
  expect(commands[3]).not.toContain('resume');
  expect(prompts[3]).toContain('Workspace rules');
});

it('keeps a restore pending for the next native turn when it arrived after the prompt was sent', async () => {
  const { runtime, sandbox, prompts, turn, sessionStore } = sessionFixture();
  const execution = Promise.withResolvers<{ exitCode: number }>();
  const done = Promise.withResolvers<string>();
  const started = Promise.withResolvers<void>();
  const input = runtimeInput();
  const restoration = { epoch: 1, checkpointId: 'checkpoint', checkpointName: 'Initial', restoredAt: '2026-12-17T00:00:00Z' };

  input.initialCanvasSnapshot.canvas = { readOnly: false, playing: true, currentTime: 1 };
  sandbox.commands.run.mockImplementationOnce((_command, _options, callbacks) => {
    callbacks.onStdout({ text: '{"type":"thread.started","thread_id":"original-thread"}\n' });
    started.resolve();

    return execution.promise;
  });
  const handle = await runtime.start(input, { emit: async () => {}, end: async reason => done.resolve(reason), fail: async code => done.resolve(code) }, {
    projectCwd: '/workspace', workspaceInstruction: 'Workspace rules', builtInSkills: { contentHash: 'skills' } as never,
    previousAssistantMessageId: 'a0', assistantMessageId: 'a1',
  });

  await started.promise;
  await handle.receiveCanvasContext!({
    protocolVersion: 1, runId: input.runId, conversationId: input.conversationId,
    canvasRevision: input.initialCanvasSnapshot.canvasRevision, kind: 'snapshot', snapshot: input.initialCanvasSnapshot,
    projectRestoration: restoration,
  });
  execution.resolve({ exitCode: 0 });
  expect(await done.promise).toBe('completed');
  expect(prompts[0]).not.toContain('user restored');
  expect(sessionStore.get('conversation-1', 'opensandbox-codex', 'original')).toBeDefined();
  expect(await turn(2, { restoration })).toBe('completed');
  expect(prompts[1]).toContain('user restored');
  expect(await turn(3, { restoration })).toBe('completed');
  expect(prompts[2]).not.toContain('user restored');
});

it('does not advance the saved thread on workspace failure or replay a turn already started', async () => {
  const { turn, sandbox, sessionStore } = sessionFixture();

  expect(await turn(1, { failFinalize: true })).toBe('REMOTE_AGENT_FAILED');
  expect(sessionStore.get('conversation-1', 'opensandbox-codex', 'original')).toBeUndefined();
  expect(await turn(2)).toBe('completed');
  sandbox.commands.run.mockImplementationOnce(async (_cmd, _opts, callbacks) => {
    callbacks.onStdout({ text: '{"type":"turn.started"}\n{"type":"error","message":"thread not found"}\n' });

    return { exitCode: 1 };
  });
  expect(await turn(3)).toBe('REMOTE_AGENT_FAILED');
  expect(sandbox.commands.run).toHaveBeenCalledTimes(3);
  expect(sessionStore.get('conversation-1', 'opensandbox-codex', 'original')).toBeUndefined();
});

it('rebuilds the prompt exactly once when the remote thread no longer exists', async () => {
  const { turn, sandbox, prompts } = sessionFixture();

  expect(await turn(1)).toBe('completed');
  sandbox.commands.run.mockImplementationOnce(async (_cmd, _opts, callbacks) => {
    callbacks.onStderr({ text: 'Error: thread/resume: thread/resume failed: no rollout found for thread id old (code -32600)\n' });

    return { exitCode: 1 };
  });
  expect(await turn(2)).toBe('completed');
  expect(prompts).toHaveLength(3);
  expect(prompts[1]).toBe('User request:\nContinue');
  expect(prompts[2]).toEqual(prompts[0]);
});
