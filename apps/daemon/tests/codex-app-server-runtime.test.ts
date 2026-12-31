import { describe, expect, it, vi } from 'vitest';
import { HTTPError } from '@galacean/artis-app-server';
import { InMemoryAgentSessionStore } from '@galacean/artis-app-server/storage/agent-session-store';
import { HostToolRegistry } from '@galacean/artis-app-server/runtimes/host-tool-registry';
import { ToolTokenStore } from '@galacean/artis-app-server/security/tool-token-store';
import { nativeSession } from '@galacean/artis-app-server/runtimes/native-session';
import { prepareRuntimeTurnContext, PROMPT_FORMAT_VERSION } from '@galacean/artis-app-server/runtimes/agent-prompt';
import { resolveRunToolScopes } from '@galacean/artis-app-server/security/tool-token-store';
import type { AgentRuntimeEventSink, AgentRuntimeStartInput } from '@galacean/artis-app-server/runtimes/types';
import { codexBootstrap } from '../src/runtimes/codex/bootstrap.js';
import { CodexAppServerJsonRpcError, StdioJsonRpcTransport } from '../src/runtimes/codex/probe.js';
import type {
  JsonRpcServerMessage,
  JsonRpcServerMessageHandler,
  JsonRpcTransport,
} from '../src/runtimes/codex/probe.js';
import { createCodexAppServerRuntime } from '../src/runtimes/codex/index.js';
import { resolveCodexProviderIdentity } from '../src/runtimes/codex/session.js';

class FakeAppServerTransport implements JsonRpcTransport {
  readonly requests: { method: string; params?: unknown }[] = [];
  readonly handlers = new Set<JsonRpcServerMessageHandler>();
  readonly exit = Promise.withResolvers<void>();
  readonly exited = this.exit.promise;
  closed = false;

  constructor (private readonly responder: (method: string, params?: unknown) => unknown | Promise<unknown>) {}

  async request (method: string, params?: unknown): Promise<unknown> {
    this.requests.push({ method, params });

    return await this.responder(method, params);
  }

  onServerMessage (handler: JsonRpcServerMessageHandler): () => void {
    this.handlers.add(handler);

    return () => this.handlers.delete(handler);
  }

  async emit (message: JsonRpcServerMessage): Promise<unknown> {
    for (const handler of this.handlers) {
      const result = await handler(message);

      if (result !== undefined) {
        return result;
      }
    }

    return undefined;
  }

  close (): void {
    this.closed = true;
    this.exit.resolve();
  }
}

function input (): AgentRuntimeStartInput {
  return {
    runId: 'run-1',
    projectId: 'project-1',
    conversationId: 'conversation-1',
    agentId: 'agent' as const,
    task: { kind: 'agent' as const },
    message: 'hello',
    initialCanvasSnapshot: {
      protocolVersion: 1,
      canvasRevision: 0,
      snapshotId: 'snapshot-1',
      capturedAt: '2026-12-10T00:00:00.000Z',
      document: { elements: [] },
      selection: { selectedIds: [] },
      viewport: { zoom: 1, x: 0, y: 0 },
      capabilities: { commands: [], readOnly: false, maxCommands: 100, resourceUrlPolicy: { allowedDomains: [] } },
    },
    canvasVersion: 0,
    canvasContentHash: 'hash',
    commandCapabilities: [],
    transcript: [],
  };
}

function sink (): AgentRuntimeEventSink & { emitted: unknown[] } {
  const emitted: unknown[] = [];

  return {
    emitted,
    async emit (payload) {
      emitted.push(payload);
    },
    async fail (code, message, retryable) {
      emitted.push({ type: 'fail', code, message, retryable });
    },
    async end (reason) {
      emitted.push({ type: 'end', reason });
    },
  };
}

function skillsCatalog () {
  return { contentHash: 'skills', commands: [], skills: [], snapshotFiles: new Map() };
}

async function flush (): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
}

describe('Codex app-server runtime', () => {
  it.each([false, true])('finalizes the prepared workspace before completion (failure=%s)', async failure => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') { return {}; }
      if (method === 'thread/start') { return { thread: { id: 'thread-1' } }; }
      if (method === 'turn/start') { return { turn: { id: 'turn-1' } }; }
      throw new Error(`Unexpected method: ${method}`);
    });
    const finalizeWorkspace = vi.fn(async () => { if (failure) { throw new Error('accept failed'); } });
    const detect = vi.fn(async () => ({ runtimeId: 'codex', available: true }));
    const runtime = createCodexAppServerRuntime({ detect, transportFactory: () => transport });
    const output = sink();

    expect(runtime.preparation).toMatchObject({ workspace: { provider: 'local', instructionFormat: 'AGENTS.md' }, builtInSkills: true });
    await runtime.start(input(), output, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project', finalizeWorkspace, availability: await runtime.detect() });
    expect(detect).toHaveBeenCalledOnce();
    await flush();
    expect(transport.requests.find(request => request.method === 'thread/start')?.params).toMatchObject({ sandbox: 'workspace-write', approvalPolicy: 'never' });
    expect(transport.requests.find(request => request.method === 'turn/start')?.params).toMatchObject({
      approvalPolicy: 'never', sandboxPolicy: { type: 'workspaceWrite', writableRoots: ['/tmp/project'], networkAccess: false, excludeTmpdirEnvVar: true, excludeSlashTmp: true },
    });
    await transport.emit({ method: 'turn/completed', params: { turn: { id: 'turn-1', status: 'completed' } } });
    expect(finalizeWorkspace).toHaveBeenCalledOnce();
    expect(transport.closed).toBe(true);
    if (failure) {
      expect(output.emitted).toContainEqual(expect.objectContaining({ type: 'fail', code: 'WORKSPACE_FINALIZE_FAILED' }));
      expect(output.emitted).not.toContainEqual({ type: 'end', reason: 'completed' });
    } else {
      expect(output.emitted).toContainEqual({ type: 'end', reason: 'completed' });
    }
  });

  it('fails the run when the Codex process exits after acknowledging turn/start', async () => {
    const child = String.raw`
      const lines = require('node:readline').createInterface({ input: process.stdin });
      lines.on('line', line => {
        const { id, method } = JSON.parse(line);
        const result = method === 'thread/start' ? { thread: { id: 'thread-1' } }
          : method === 'turn/start' ? { turn: { id: 'turn-1' } } : {};
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n', () => {
          if (method === 'turn/start') process.exit(1);
        });
      });
    `;
    const transport = new StdioJsonRpcTransport(process.execPath, ['-e', child]);
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex', available: true }),
      transportFactory: () => transport,
    });
    const output = sink();
    const finalizeWorkspace = vi.fn(async () => {});

    try {
      await runtime.start(input(), output, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project', finalizeWorkspace });
      await vi.waitFor(() => expect(output.emitted).toEqual([
        expect.objectContaining({ type: 'fail', code: 'CODEX_APP_SERVER_EXITED', retryable: true }),
      ]), { timeout: 3000 });
      expect(finalizeWorkspace).not.toHaveBeenCalled();
      await expect(transport.request('turn/interrupt', {}, 100)).rejects.toMatchObject({ code: 'PROCESS_EXIT' });
    } finally {
      transport.close();
    }
  });

  it('honors turn/completed when Codex exits while the workspace is being saved', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') { return {}; }
      if (method === 'thread/start') { return { thread: { id: 'thread-1' } }; }
      if (method === 'turn/start') { return { turn: { id: 'turn-1' } }; }
      throw new Error(`Unexpected method: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex', available: true }),
      transportFactory: () => transport,
    });
    const output = sink();
    const finalizeWorkspace = vi.fn(async () => {
      transport.exit.resolve();
      await flush();
    });

    await runtime.start(input(), output, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project', finalizeWorkspace });
    await flush();
    await transport.emit({ method: 'turn/completed', params: { turn: { id: 'turn-1', status: 'completed' } } });
    expect(finalizeWorkspace).toHaveBeenCalledOnce();
    expect(output.emitted).toEqual([{ type: 'end', reason: 'completed' }]);
  });

  it('keeps native writes disabled for a read-only Canvas even when a workspace is prepared', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize' || method === 'turn/interrupt') { return {}; }
      if (method === 'thread/start') { return { thread: { id: 'readonly-thread' } }; }
      if (method === 'turn/start') { return { turn: { id: 'readonly-turn' } }; }
      throw new Error(method);
    });
    const runtime = createCodexAppServerRuntime({ detect: async () => ({ runtimeId: 'codex', available: true }), transportFactory: () => transport });
    const request = input();

    request.initialCanvasSnapshot.capabilities.readOnly = true;
    const handle = await runtime.start(request, sink(), { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project', finalizeWorkspace: async () => {} });

    await flush();
    expect(transport.requests.find(request => request.method === 'turn/start')?.params).toMatchObject({ approvalPolicy: 'never', sandboxPolicy: { type: 'readOnly' } });
    await runtime.cancel(handle);
  });

  it.each(['missing thread', 'mismatched prompt format', 'changed workspace instructions'])('rebuilds the full prompt after a %s without exec fallback', async reason => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/resume') {throw new CodexAppServerJsonRpcError(-32000, 'Thread not found');}
      if (method === 'thread/start') {return { thread: { id: 'thread-new' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      throw new Error(`unexpected: ${method}`);
    });
    const sessionStore = new InMemoryAgentSessionStore();
    const runInput = input();
    const launchContext = {
      builtInSkills: skillsCatalog(),
      projectCwd: '/tmp/project',
      assistantMessageId: 'assistant-next',
      previousAssistantMessageId: 'assistant-prev',
    };
    const providerIdentity = await resolveCodexProviderIdentity('codex', process.env);

    runInput.transcript = [{ role: 'assistant', content: 'Earlier answer' }];
    const checkpoint = nativeSession({
      sessionStore, runtimeId: 'codex', providerIdentity, input: runInput,
      scopes: resolveRunToolScopes(undefined, undefined),
      bootstrap: codexBootstrap(launchContext),
      context: { ...launchContext, assistantMessageId: 'assistant-prev', workspaceInstructionsHash: reason === 'changed workspace instructions' ? 'previous' : undefined },
    });

    checkpoint.complete('thread-old', prepareRuntimeTurnContext(runInput).hashes);
    if (reason === 'mismatched prompt format') {
      const saved = sessionStore.get(runInput.conversationId, 'codex', providerIdentity)!;

      sessionStore.set({ ...saved, promptFormatVersion: PROMPT_FORMAT_VERSION + 1 });
    }
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex-app-server', available: true }),
      transportFactory: () => transport,
      idleTimeoutMs: 50,
      sessionStore,
    });
    const runSink = sink();

    await runtime.start(runInput, runSink, launchContext);
    await flush();

    expect(transport.requests.map(request => request.method)).toEqual(reason === 'missing thread'
      ? ['initialize', 'thread/resume', 'thread/start', 'turn/start']
      : ['initialize', 'thread/start', 'turn/start']);
    expect(JSON.stringify(transport.requests.at(-1)?.params)).toContain('Earlier answer');
    expect(JSON.stringify(transport.requests.at(-1)?.params)).toContain('Conversation language');
    expect(JSON.stringify(transport.requests.at(-1)?.params)).toContain('capabilities');
  });

  it('cancels only the active turn and closes the transport', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-1' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      if (method === 'turn/interrupt') {return {};}
      throw new Error(`unexpected: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex-app-server', available: true }),
      transportFactory: () => transport,
    });
    const output = sink();
    const handle = await runtime.start(input(), output, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project' });

    await flush();

    await runtime.cancel(handle, 'canceled');
    expect(output.emitted).toEqual([]);

    expect(transport.requests.find(request => request.method === 'turn/interrupt')?.params).toEqual({ threadId: 'thread-1', turnId: 'turn-1' });
    expect(transport.closed).toBe(true);
  });

  it('does not call sink.end when canceled for suspension', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-1' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      if (method === 'turn/interrupt') {return {};}
      throw new Error(`unexpected: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex-app-server', available: true }),
      transportFactory: () => transport,
    });
    const runSink = sink();
    const handle = await runtime.start(input(), runSink, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project' });

    await flush();
    await runtime.cancel(handle, 'suspended');

    expect(runSink.emitted).toEqual([]);
    expect(transport.closed).toBe(true);
  });

  it('ignores out-of-order completion, maps deltas and usage, and ends once', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-1' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      throw new Error(`unexpected: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex-app-server', available: true }),
      transportFactory: () => transport,
    });
    const runSink = sink();

    await runtime.start(input(), runSink, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project' });
    await flush();

    await transport.emit({ id: undefined, method: 'turn/completed', params: { threadId: 'thread-1', turn: { id: 'turn-old', status: 'completed', items: [] } } });
    await transport.emit({ id: undefined, method: 'item/agentMessage/delta', params: { threadId: 'thread-1', turnId: 'turn-1', itemId: 'item-1', delta: 'Hello' } });
    await transport.emit({ id: undefined, method: 'thread/tokenUsage/updated', params: { threadId: 'thread-1', turnId: 'turn-1', tokenUsage: { last: { inputTokens: 12, outputTokens: 4, totalTokens: 16, cachedInputTokens: 3, reasoningOutputTokens: 1 }, total: { inputTokens: 12, outputTokens: 4, totalTokens: 16, cachedInputTokens: 3, reasoningOutputTokens: 1 } } } });
    await transport.emit({ id: undefined, method: 'turn/completed', params: { threadId: 'thread-1', turn: { id: 'turn-1', status: 'completed', items: [] } } });
    await transport.emit({ id: undefined, method: 'turn/completed', params: { threadId: 'thread-1', turn: { id: 'turn-1', status: 'completed', items: [] } } });

    expect(runSink.emitted).toContainEqual({ type: 'text_delta', delta: 'Hello' });
    expect(runSink.emitted.filter(event => (event as { type?: string }).type === 'usage')).toHaveLength(1);
    expect(runSink.emitted.filter(event => (event as { type?: string }).type === 'end')).toEqual([{ type: 'end', reason: 'completed' }]);
  });

  it('delegates dynamic tool calls through the scoped host registry and returns structured output', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-1' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      throw new Error(`unexpected: ${method}`);
    });
    const registry = new HostToolRegistry();

    registry.register({
      name: 'canvas.read',
      domain: 'canvas',
      requiredScopes: [],
      sideEffectLevel: 'read',
      inputSchema: { type: 'object' },
      description: 'Read canvas',
      isAvailable: () => true,
      execute: vi.fn(async () => ({ ok: true, value: 42 })),
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex-app-server', available: true }),
      transportFactory: () => transport,
      hostTools: () => registry,
    });
    const runSink = sink();

    await runtime.start(input(), runSink, {
      builtInSkills: skillsCatalog(),
      projectCwd: '/tmp/project',
      toolEnvironment: { ARTIS_RUN_ID: 'run-1', ARTIS_TOOL_TOKEN: 'run-token', ARTIS_DAEMON_URL: 'http://127.0.0.1:1234' },
    });
    await flush();

    const result = await transport.emit({
      id: 77,
      method: 'item/tool/call',
      params: { callId: 'call-1', threadId: 'thread-1', turnId: 'turn-1', tool: 'canvas.read', arguments: { x: 1 }, supportedResultFormat: 'structuredContent' },
    });

    expect(result).toEqual({ success: true, structuredContent: { ok: true, value: 42 } });
    expect(runSink.emitted).toContainEqual({ type: 'tool_use', toolUseId: 'codex-app-server-call-1', name: 'canvas.read', input: { x: 1 } });
    expect(runSink.emitted).toContainEqual({ type: 'tool_result', toolUseId: 'codex-app-server-call-1', content: { ok: true, value: 42 }, isError: false });
  });

  it('passes preview pixels to Codex without writing them to the run log', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-1' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      throw new Error(`unexpected: ${method}`);
    });
    const registry = new HostToolRegistry();

    registry.register({
      name: 'canvas_render',
      domain: 'canvas',
      requiredScopes: [],
      sideEffectLevel: 'read',
      inputSchema: { type: 'object' },
      description: 'Read canvas',
      isAvailable: () => true,
      execute: async () => ({ assetPath: 'artis-preview:' + 'a'.repeat(64) }),
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex-app-server', available: true }),
      transportFactory: () => transport,
      hostTools: () => registry,
      mediaService: { readProjectImage: async (projectId, _reference, runId) => {
        expect([projectId, runId]).toEqual(['project-1', 'run-1']);

        return { mimeType: 'image/png', bytes: Buffer.from('png') };
      } },
    });
    const runSink = sink();

    await runtime.start(input(), runSink, {
      builtInSkills: skillsCatalog(),
      projectCwd: '/tmp/project',
      toolEnvironment: { ARTIS_RUN_ID: 'run-1', ARTIS_TOOL_TOKEN: 'run-token', ARTIS_DAEMON_URL: 'http://127.0.0.1:1234' },
    });
    await flush();

    const result = await transport.emit({
      id: 77,
      method: 'item/tool/call',
      params: { callId: 'call-1', threadId: 'thread-1', turnId: 'turn-1', tool: 'canvas_render', arguments: { x: 1 }, supportedResultFormat: 'structuredContent' },
    });

    expect(result).toMatchObject({
      success: true,
      contentItems: [
        { type: 'inputText', text: expect.stringContaining('"visualInputAttached":true') },
        { type: 'inputImage', imageUrl: 'data:image/png;base64,cG5n' },
      ],
    });
    expect(JSON.stringify(runSink.emitted)).not.toContain('base64');
    await transport.emit({ method: 'turn/completed', params: { turn: { id: 'turn-1', status: 'completed', items: [] } } });
  });

  it('declines protocol approval requests and never executes shell', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-1' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      throw new Error(`unexpected: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex-app-server', available: true }),
      transportFactory: () => transport,
    });

    await runtime.start(input(), sink(), { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project' });
    await flush();

    const commandApproval = await transport.emit({ id: 10, method: 'item/commandExecution/requestApproval', params: { command: 'rm -rf /' } });
    const fileApproval = await transport.emit({ id: 11, method: 'item/fileChange/requestApproval', params: {} });

    expect(commandApproval).toEqual({ decision: 'decline' });
    expect(fileApproval).toEqual({ decision: 'decline' });
  });

  it('sends only the current message when the scene clock advances on the same thread', async () => {
    const store = new InMemoryAgentSessionStore();
    const transports: FakeAppServerTransport[] = [];
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex', available: true }),
      sessionStore: store,
      transportFactory: () => {
        const transport = new FakeAppServerTransport(method => {
          if (method === 'initialize') {return {};}
          if (method === 'thread/start') {return { thread: { id: 'thread-fresh' } };}
          if (method === 'thread/resume') {return { thread: { id: 'thread-fresh' } };}
          if (method === 'turn/start') {return { turn: { id: `turn-${transports.length}`, status: 'inProgress', items: [] } };}
          throw new Error(`unexpected: ${method}`);
        });

        transports.push(transport);

        return transport;
      },
    });
    const firstInput: AgentRuntimeStartInput = {
      ...input(),
      task: { kind: 'agent', pluginPreferences: { 'ui-design': { output: 'html', device: 'mobile' } } },
      message: 'New request',
      transcript: [
        { role: 'user', content: 'Earlier user message' },
        { role: 'assistant', content: 'Earlier assistant reply' },
        { role: 'user', content: 'New request' },
      ],
    };

    firstInput.initialCanvasSnapshot.canvas = { readOnly: false, playing: true, currentTime: 0.05 };
    await runtime.start(firstInput, sink(), {
      builtInSkills: skillsCatalog(),
      projectCwd: '/tmp/project',
      assistantMessageId: 'assistant-1',
    });
    await flush();
    await transports[0].emit({
      method: 'turn/completed',
      params: { turn: { id: 'turn-1', status: 'completed', items: [{ type: 'agentMessage', id: 'msg-1', text: 'Done' }] } },
    });

    const threadStart = transports[0].requests.find(request => request.method === 'thread/start')?.params as Record<string, unknown>;
    const firstTurn = transports[0].requests.find(request => request.method === 'turn/start')?.params as { input: { text: string }[] };

    expect(typeof threadStart.developerInstructions).toBe('string');
    expect(String(threadStart.developerInstructions)).toContain('Artis Agent');
    expect(firstTurn.input[0].text).not.toContain('Artis Agent');
    expect(firstTurn.input[0].text).toContain('Conversation language');
    expect(firstTurn.input[0].text).toContain('capabilities');
    expect(firstTurn.input[0].text).toContain('Earlier user message');
    expect(firstTurn.input[0].text.match(/"pluginPreferences":/g)).toHaveLength(1);
    expect(firstTurn.input[0].text).not.toContain('currentTime');

    const followUpCapabilities = { ...firstInput.initialCanvasSnapshot.capabilities, displayLabel: 'editor metadata' };

    await runtime.start({
      ...firstInput,
      runId: 'run-2',
      message: 'Follow up',
      initialCanvasSnapshot: {
        ...firstInput.initialCanvasSnapshot, capabilities: followUpCapabilities,
        canvas: { readOnly: false, playing: true, currentTime: 7.35 },
      },
      transcript: [...firstInput.transcript, { role: 'assistant', content: 'Done' }, { role: 'user', content: 'Follow up' }],
    }, sink(), {
      builtInSkills: skillsCatalog(),
      projectCwd: '/tmp/project',
      previousAssistantMessageId: 'assistant-1',
      assistantMessageId: 'assistant-2',
    });
    await flush();
    const secondTurn = transports[1].requests.find(request => request.method === 'turn/start')?.params as { input: { text: string }[] };

    expect(secondTurn.input[0].text).toBe('User request:\nFollow up');
    expect(transports[1].requests.map(request => request.method)).toEqual(['initialize', 'thread/resume', 'turn/start']);

    await transports[1].emit({ method: 'turn/completed', params: { turn: { id: 'turn-2', status: 'completed', items: [] } } });
    const context = { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project', previousAssistantMessageId: 'assistant-2', assistantMessageId: 'assistant-3' };
    const snapshot = { ...firstInput.initialCanvasSnapshot, selection: { selectedIds: ['title'] } };

    await runtime.start({
      ...firstInput, runId: 'run-3', message: '继续', hiddenInstruction: 'This turn only',
      initialCanvasSnapshot: snapshot,
    }, sink(), context);
    await flush();
    const thirdTurn = transports[2].requests.at(-1)?.params as { input: { text: string }[] };

    expect(thirdTurn.input[0].text).toContain('"selection":{"selectedIds":["title"]}');
    expect(thirdTurn.input[0].text).toContain('This turn only\n\nUser request:\n继续');
    expect(thirdTurn.input[0].text).not.toMatch(/capabilities|Conversation language|Earlier user message|viewport/);
    await transports[2].emit({ method: 'turn/completed', params: { turn: { id: 'turn-3', status: 'completed', items: [] } } });

    await runtime.start({
      ...firstInput, runId: 'run-4', initialCanvasSnapshot: { ...snapshot, capabilities: { ...snapshot.capabilities, readOnly: true } },
    }, sink(), { ...context, previousAssistantMessageId: 'assistant-3', assistantMessageId: 'assistant-4' });
    await flush();
    expect(transports[3].requests.map(request => request.method)).toEqual(['initialize', 'thread/start', 'turn/start']);
    expect(JSON.stringify(transports[3].requests.at(-1)?.params)).toContain('Earlier user message');
  });

  it('streams agentMessage deltas immediately and deduplicates completed items', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-stream' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      throw new Error(`unexpected: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex', available: true }),
      transportFactory: () => transport,
    });
    const runSink = sink();

    await runtime.start(input(), runSink, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project' });
    await flush();

    await transport.emit({ method: 'item/agentMessage/delta', params: { threadId: 'thread-stream', turnId: 'turn-1', itemId: 'msg-1', delta: 'Hel' } });
    expect(runSink.emitted).toContainEqual({ type: 'text_delta', delta: 'Hel' });

    await transport.emit({ method: 'item/agentMessage/delta', params: { threadId: 'thread-stream', turnId: 'turn-1', itemId: 'msg-1', delta: 'lo' } });
    await transport.emit({ method: 'item/completed', params: { item: { type: 'agentMessage', id: 'msg-1', text: 'Hello' } } });
    await transport.emit({ method: 'turn/completed', params: { turn: { id: 'turn-1', status: 'completed', items: [{ type: 'agentMessage', id: 'msg-1', text: 'Hello' }] } } });

    const textDeltas = runSink.emitted.filter(event => (event as { type?: string }).type === 'text_delta');

    expect(textDeltas).toEqual([
      { type: 'text_delta', delta: 'Hel' },
      { type: 'text_delta', delta: 'lo' },
    ]);
    expect(runSink.emitted).toContainEqual({ type: 'end', reason: 'completed' });
  });

  it('registers canvas_command_proposal as a dynamic tool without outputSchema and resolves in-turn receipt', async () => {
    let turnCount = 0;
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-proposal' } };}
      if (method === 'turn/start') {
        turnCount += 1;

        return { turn: { id: `turn-${turnCount}`, status: 'inProgress', items: [] } };
      }
      throw new Error(`unexpected: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex', available: true }),
      transportFactory: () => transport,
    });
    const runSink = sink();
    const startInput: AgentRuntimeStartInput = {
      ...input(),
      message: 'Update title',
      initialCanvasSnapshot: {
        ...input().initialCanvasSnapshot,
        capabilities: { commands: ['item.updateProperty'], readOnly: false, maxCommands: 1 },
      },
      commandCapabilities: ['item.updateProperty'],
    };
    const handle = await runtime.start(startInput, runSink, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project' });

    await flush();
    const threadStartParams = transport.requests.find(request => request.method === 'thread/start')?.params as {
      dynamicTools: { name: string; inputSchema: Record<string, unknown> }[];
    };
    const proposalTool = threadStartParams.dynamicTools.find(tool => tool.name === 'canvas_command_proposal');

    expect(proposalTool).toBeDefined();
    expect(proposalTool?.inputSchema).toMatchObject({ type: 'object', additionalProperties: false });

    const turnStartParams = transport.requests.find(request => request.method === 'turn/start')?.params as {
      input: { text: string }[];
      outputSchema?: unknown;
    };

    expect(turnStartParams.outputSchema).toBeUndefined();
    expect(turnStartParams.input[0].text).not.toContain('Return only a JSON object');

    const proposalPayload = {
      intent: 'Set title color',
      risk: 'low',
      requiresConfirmation: false,
      commands: [{ commandId: 'item.updateProperty', args: { itemId: 'title', property: { color: '#1677ff' } }, targetIds: ['title'] }],
    };

    const toolCallPromise = transport.emit({
      id: 42,
      method: 'item/tool/call',
      params: {
        callId: 'call-proposal-1',
        threadId: 'thread-proposal',
        turnId: 'turn-1',
        tool: 'canvas_command_proposal',
        arguments: proposalPayload,
        supportedResultFormat: 'structuredContent',
      },
    });

    await flush();
    expect(runSink.emitted.filter(event => (event as { type?: string }).type === 'end')).toEqual([]);
    const emittedProposal = runSink.emitted.find(event => (event as { type?: string }).type === 'canvas_command_proposal') as { type: 'canvas_command_proposal'; proposal: { proposalId: string; commands: { commandInstanceId: string }[] } } | undefined;

    expect(emittedProposal).toBeDefined();
    expect(runSink.emitted).toContainEqual({
      type: 'tool_use',
      toolUseId: emittedProposal!.proposal.proposalId,
      name: 'canvas_command_proposal',
      input: proposalPayload,
    });

    await handle.receiveCommandResult?.({
      proposalId: emittedProposal!.proposal.proposalId,
      status: 'applied',
      previousCanvasRevision: 1,
      canvasRevision: 2,
      commands: [{ commandInstanceId: emittedProposal!.proposal.commands[0].commandInstanceId, status: 'applied', affectedElementIds: ['title'] }],
      affectedElementIds: ['title'],
      snapshot: { ...startInput.initialCanvasSnapshot, canvasRevision: 2, snapshotId: 'snap-2' },
    });

    const toolCallResult = await toolCallPromise;

    expect(turnCount).toBe(1);
    expect(JSON.stringify(toolCallResult)).not.toContain('Conversation language');
    expect(toolCallResult).toMatchObject({
      success: true,
      structuredContent: expect.objectContaining({
        proposalId: emittedProposal!.proposal.proposalId,
        status: 'applied',
        canvasRevision: 2,
      }),
    });

    await transport.emit({
      method: 'turn/completed',
      params: {
        turn: {
          id: 'turn-1',
          status: 'completed',
          items: [{ type: 'agentMessage', id: 'msg-final', text: 'Title updated.' }],
        },
      },
    });
    expect(runSink.emitted).toContainEqual({ type: 'text_delta', delta: 'Title updated.' });
    expect(runSink.emitted).toContainEqual({ type: 'end', reason: 'completed' });
  });

  it.each(['TOOL_TOKEN_INVALID', 'TOOL_SCOPE_DENIED', 'RUN_TERMINAL'])('returns %s as a Canvas tool failure before dispatch', async code => {
    const tokens = new ToolTokenStore();
    const request = input();

    request.commandCapabilities = ['item.updateProperty'];
    request.initialCanvasSnapshot.capabilities.commands = request.commandCapabilities;
    const { token } = tokens.mint(request.runId, request.projectId);
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize' || method === 'turn/interrupt') { return {}; }
      if (method === 'thread/start') { return { thread: { id: 'thread-1' } }; }
      if (method === 'turn/start') { return { turn: { id: 'turn-1' } }; }
      throw new Error(`Unexpected method: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex', available: true }),
      transportFactory: () => transport,
      toolTokens: tokens,
    });
    const runSink = sink();
    const handle = await runtime.start(request, runSink, {
      builtInSkills: skillsCatalog(), projectCwd: '/tmp/project',
      toolEnvironment: { ARTIS_TOOL_TOKEN: token },
      assertRunCanPerformSideEffects: async () => {
        if (code === 'RUN_TERMINAL') { throw new HTTPError(409, code, 'Run finished.'); }
      },
    });

    try {
      await flush();
      if (code === 'TOOL_TOKEN_INVALID') { tokens.revokeRun(request.runId); }
      if (code === 'TOOL_SCOPE_DENIED') { tokens.restrictRun(request.runId, ['canvas:inspect']); }
      const result = await transport.emit({
        id: 42, method: 'item/tool/call',
        params: { callId: 'blocked', threadId: 'thread-1', turnId: 'turn-1', tool: 'canvas_command_proposal', arguments: {} },
      });

      expect(result).toMatchObject({ success: false, errorMessage: expect.stringContaining(`[${code}]`) });
      expect(runSink.emitted).not.toContainEqual(expect.objectContaining({ type: 'canvas_command_proposal' }));
    } finally {
      await runtime.cancel(handle);
    }
  });

  it('returns validation error to Codex for malformed canvas_command_proposal arguments so the model can retry in-turn', async () => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-invalid-proposal' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      throw new Error(`unexpected: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex', available: true }),
      transportFactory: () => transport,
    });
    const runSink = sink();
    const startInput: AgentRuntimeStartInput = {
      ...input(),
      initialCanvasSnapshot: {
        ...input().initialCanvasSnapshot,
        capabilities: { commands: ['item.create'], readOnly: false, maxCommands: 1 },
      },
      commandCapabilities: ['item.create'],
    };

    await runtime.start(startInput, runSink, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project' });
    await flush();

    const result = await transport.emit({
      id: 43,
      method: 'item/tool/call',
      params: {
        callId: 'call-invalid-1',
        threadId: 'thread-invalid-proposal',
        turnId: 'turn-1',
        tool: 'canvas_command_proposal',
        arguments: {
          intent: 'Add generated image to canvas',
          risk: 'low',
          requiresConfirmation: false,
          commands: [{ id: 'item.create', args: { schemas: { type: 'sprite', name: 'Cover', property: { image: 'artis-resource:' + 'a'.repeat(64) + '.png', sizeMode: 'auto' } } } }],
        },
      },
    });

    expect(result).toMatchObject({ success: false, errorMessage: expect.any(String) });
    expect(runSink.emitted).not.toContainEqual(expect.objectContaining({ type: 'canvas_command_proposal' }));
    expect(runSink.emitted).toContainEqual(expect.objectContaining({ type: 'tool_result', isError: true }));
    expect(runSink.emitted.filter(event => (event as { type?: string }).type === 'end')).toEqual([]);
  });

  it.each(['cancel', 'process exit'])('unblocks a pending canvas_command_proposal on %s', async reason => {
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-cancel-proposal' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      if (method === 'turn/interrupt') {return {};}
      throw new Error(`unexpected: ${method}`);
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex', available: true }),
      transportFactory: () => transport,
    });
    const runSink = sink();
    const startInput: AgentRuntimeStartInput = {
      ...input(),
      initialCanvasSnapshot: {
        ...input().initialCanvasSnapshot,
        capabilities: { commands: ['item.create'], readOnly: false, maxCommands: 1 },
      },
      commandCapabilities: ['item.create'],
    };
    const handle = await runtime.start(startInput, runSink, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project' });

    await flush();
    const toolCallPromise = transport.emit({
      id: 44,
      method: 'item/tool/call',
      params: {
        callId: 'call-cancel-1',
        threadId: 'thread-cancel-proposal',
        turnId: 'turn-1',
        tool: 'canvas_command_proposal',
        arguments: {
          intent: 'Add generated image to canvas',
          risk: 'low',
          requiresConfirmation: true,
          commands: [{ commandId: 'item.create', args: { schemas: { type: 'sprite', name: 'Cover', property: { image: 'artis-resource:' + 'a'.repeat(64) + '.png', sizeMode: 'auto' } } } }],
        },
      },
    });

    await flush();
    if (reason === 'cancel') {
      await runtime.cancel(handle, 'canceled');
    } else {
      transport.exit.resolve();
    }
    const result = await toolCallPromise;

    expect(result).toMatchObject({ success: false, errorMessage: 'The run is no longer active.' });
    expect(transport.closed).toBe(true);
    if (reason === 'process exit') {
      expect(runSink.emitted).toContainEqual(expect.objectContaining({ type: 'fail', code: 'CODEX_APP_SERVER_EXITED' }));
    }
  });

  it('enforces live ToolTokenStore.restrictRun scope contraction on dynamic tool calls', async () => {
    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run-1', 'project-1', 'conversation-1', ['media:generate']);
    const transport = new FakeAppServerTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-1' } };}
      if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
      throw new Error(`unexpected: ${method}`);
    });
    const registry = new HostToolRegistry();

    registry.register({
      name: 'media_generate',
      domain: 'media',
      requiredScopes: ['media:generate'],
      sideEffectLevel: 'paid_async',
      inputSchema: { type: 'object' },
      description: 'Generate media',
      isAvailable: () => true,
      execute: vi.fn(async () => ({ ok: true })),
    });
    const runtime = createCodexAppServerRuntime({
      detect: async () => ({ runtimeId: 'codex', available: true }),
      transportFactory: () => transport,
      hostTools: () => registry,
      toolTokens: tokens,
    });

    await runtime.start(input(), sink(), {
      builtInSkills: skillsCatalog(),
      projectCwd: '/tmp/project',
      toolEnvironment: { ARTIS_RUN_ID: 'run-1', ARTIS_TOOL_TOKEN: token, ARTIS_DAEMON_URL: 'http://127.0.0.1:1234' },
    });
    await flush();

    tokens.restrictRun('run-1', ['canvas:inspect']);
    const result = await transport.emit({
      id: 99,
      method: 'item/tool/call',
      params: { callId: 'call-restricted', threadId: 'thread-1', turnId: 'turn-1', tool: 'media_generate', arguments: {} },
    });

    expect(result).toMatchObject({ success: false, errorMessage: expect.stringContaining('missing required authorization scopes') });
  });

  it('closes the transport when a turn completes with failed or interrupted status', async () => {
    for (const status of ['failed', 'interrupted'] as const) {
      const transport = new FakeAppServerTransport(method => {
        if (method === 'initialize') {return {};}
        if (method === 'thread/start') {return { thread: { id: 'thread-1' } };}
        if (method === 'turn/start') {return { turn: { id: 'turn-1', status: 'inProgress', items: [] } };}
        throw new Error(`unexpected: ${method}`);
      });
      const runtime = createCodexAppServerRuntime({
        detect: async () => ({ runtimeId: 'codex', available: true }),
        transportFactory: () => transport,
      });
      const runSink = sink();

      await runtime.start(input(), runSink, { builtInSkills: skillsCatalog(), projectCwd: '/tmp/project' });
      await flush();

      await transport.emit({
        method: 'turn/completed',
        params: { turn: { id: 'turn-1', status, error: { message: `turn ${status}` } } },
      });

      expect(transport.closed).toBe(true);
      expect(runSink.emitted).toContainEqual({ type: 'end', reason: 'failed' });
    }
  });
});
