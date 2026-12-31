import { randomUUID } from 'node:crypto';
import { HTTPError } from '@galacean/artis-app-server';
import { ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import {
  ResourceDelivery,
  resolveRunToolScopes,
  CANVAS_PROPOSAL_TOOL_NAME,
  createCanvasProposalSchema,
  normalizeCanvasProposal,
} from '@galacean/artis-app-server/tools';
import type {
  MediaService,
  ToolScope,
  ToolTokenStore,
  HostToolRegistry,
} from '@galacean/artis-app-server/tools';
import { PREVIEW_REFERENCE_PATTERN } from '@galacean/artis-app-protocol';
import type { AgentRuntimeAvailability, TokenUsage } from '@galacean/artis-app-protocol';
import {
  normalizeOpenAITokenUsage,
  prepareRuntimeTurnContext,
  applyRuntimeCanvasContext,
  nativeSession,
} from '@galacean/artis-app-server/runtime';
import type {
  AgentSessionPersistence,
  DeliveredContext,
  AgentRuntimeAdapter,
  AgentRuntimeEventSink,
  AgentRuntimeHandle,
  AgentRuntimeLaunchContext,
  AgentRuntimeStartInput,
} from '@galacean/artis-app-server/runtime';
import { codexBootstrap } from './bootstrap.js';
import { manifest } from './manifest.js';
import {
  CodexAppServerJsonRpcError,
  CodexAppServerProtocolError,
  StdioJsonRpcTransport,
  probeCodexAppServer,
} from './probe.js';
import type { JsonRpcServerMessage, JsonRpcTransport } from './probe.js';
import { createCodexAppServerPrompt } from './prompts.js';
import { resolveCodexProviderIdentity } from './session.js';
import { getNonEmptyString as getString, getNumber, getRecord } from '../shared/values.js';

const DEFAULT_IDLE_TIMEOUT_MS = 120_000;

export type CodexAppServerRuntimeOptions = {
  environment?: NodeJS.ProcessEnv;
  executablePath?: string;
  sessionStore?: AgentSessionPersistence;
  hostTools?: () => HostToolRegistry | undefined;
  toolTokens?: ToolTokenStore;
  mediaService?: Pick<MediaService, 'readProjectImage'>;
  transportFactory?: (cwd: string, environment: NodeJS.ProcessEnv) => JsonRpcTransport;
  detect?: () => Promise<AgentRuntimeAvailability>;
  idleTimeoutMs?: number;
};

function normalizeThreadUsage (value: unknown): TokenUsage | undefined {
  const usage = getRecord(value);

  if (!usage) {
    return undefined;
  }

  return normalizeOpenAITokenUsage({
    input_tokens: getNumber(usage.inputTokens),
    output_tokens: getNumber(usage.outputTokens),
    total_tokens: getNumber(usage.totalTokens),
    input_tokens_details: { cached_tokens: getNumber(usage.cachedInputTokens) },
    output_tokens_details: { reasoning_tokens: getNumber(usage.reasoningOutputTokens) },
  }, 'runtime-reported');
}

function structuredDynamicToolOutput (value: unknown, supportedStructured: boolean): unknown {
  if (supportedStructured) {
    return { success: true, structuredContent: value };
  }

  return {
    success: true,
    contentItems: [{ type: 'inputText', text: typeof value === 'string' ? value : JSON.stringify(value) }],
  };
}

function dynamicToolErrorOutput (error: unknown) {
  const detail = error instanceof Error ? error.message : String(error);
  const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined;

  return { success: false, errorMessage: code !== undefined ? '[' + code + '] ' + detail : detail };
}

function resolveActiveToolScopes (state: CodexAppServerState): readonly ToolScope[] {
  return resolveRunToolScopes(state.toolTokens, state.context.toolEnvironment?.ARTIS_TOOL_TOKEN, state.input);
}

export function createCodexAppServerRuntime (options: CodexAppServerRuntimeOptions = {}): AgentRuntimeAdapter {
  const { descriptor } = manifest;
  const environment = options.environment ?? process.env;
  const executablePath = options.executablePath ?? environment.ARTIS_AGENT_CODEX_PATH ?? descriptor.command;
  const idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  const states = new WeakMap<AgentRuntimeHandle, CodexAppServerState>();

  const detect = options.detect ?? (async () => {
    const result = await probeCodexAppServer({ mode: 'readiness', executablePath, args: ['app-server'], cwd: process.cwd(), environment, timeoutMs: 5_000 });

    return {
      runtimeId: descriptor.id,
      available: result.ok,
      ...(result.ok ? {} : { reason: 'Codex app-server protocol probe is unavailable.' }),
    };
  });

  return {
    ...manifest,
    detect,
    async start (input: AgentRuntimeStartInput, sink: AgentRuntimeEventSink, context: AgentRuntimeLaunchContext): Promise<AgentRuntimeHandle> {
      const availability = context.availability?.runtimeId === manifest.descriptor.id ? context.availability : await detect();

      if (!availability.available) {
        await sink.fail('CODEX_APP_SERVER_UNAVAILABLE', availability.reason ?? 'Codex app-server protocol is unavailable.');

        return {};
      }

      const providerIdentity = await resolveCodexProviderIdentity(executablePath, environment);
      const bootstrap = codexBootstrap(context);
      const session = nativeSession({
        sessionStore: options.sessionStore,
        runtimeId: descriptor.id,
        providerIdentity,
        bootstrap,
        scopes: resolveRunToolScopes(options.toolTokens, context.toolEnvironment?.ARTIS_TOOL_TOKEN, input),
        input,
        context,
      });
      const transport = options.transportFactory
        ? options.transportFactory(context.projectCwd, environment)
        : new StdioJsonRpcTransport(executablePath, ['app-server'], { cwd: context.projectCwd, environment });

      session.begin();
      const state: CodexAppServerState = {
        transport,
        input,
        context,
        sink,
        session, bootstrap,
        cancelled: false,
        terminal: false,
        activeTurnId: undefined,
        pendingProposal: undefined,
        threadId: session.previous?.nativeSessionId,
        lastNativeUsage: session.previous?.nativeUsage,
        currentRevision: input.initialCanvasSnapshot.canvasRevision,
        currentSnapshot: input.initialCanvasSnapshot,
        deliveredContext: {},
        emittedAgentMessageIds: new Set<string>(),
        emittedUnidentifiedDelta: false,
        idleTimer: undefined,
        idleTimeoutMs,
        abortController: new AbortController(),
        hostTools: options.hostTools,
        toolTokens: options.toolTokens,
        mediaService: options.mediaService,
        removeServerHandler: undefined,
      };
      const handle: AgentRuntimeHandle = {
        receiveCanvasContext: async (update): Promise<void> => {
          if (state.cancelled || state.terminal) {
            return;
          }
          state.currentRevision = update.canvasRevision;
          state.currentSnapshot = applyRuntimeCanvasContext(input, state.currentSnapshot, update);
        },
        receiveCommandResult: async (result: CanvasCommandResult): Promise<void> => {
          const pending = state.pendingProposal;

          if (state.cancelled || state.terminal || !pending || result.proposalId !== pending.proposalId) {
            return;
          }
          state.pendingProposal = undefined;
          state.currentRevision = result.canvasRevision;
          state.currentSnapshot = {
            ...result.snapshot,
            selection: { ...result.snapshot.selection, referencedIds: state.currentSnapshot.selection.referencedIds },
          };
          pending.resolve(result);
        },
      };

      states.set(handle, state);

      state.removeServerHandler = transport.onServerMessage?.(async message => routeServerMessage(state, message));

      void startCodexAppServerTurn(state).catch(async error => {
        if (!state.cancelled && !state.terminal) {
          state.terminal = true;
          context.invalidateAvailability?.();
          await sink.fail('CODEX_APP_SERVER_PROTOCOL_ERROR', error instanceof Error ? error.message : String(error), true);
          await sink.end('failed');
        }
        await closeCodexAppServerState(state);
      });

      return handle;
    },
    async cancel (handle: AgentRuntimeHandle, _reason: 'suspended' | 'failed' | 'canceled' = 'canceled'): Promise<void> {
      const state = states.get(handle);

      if (!state) {
        return;
      }
      state.cancelled = true;
      state.terminal = true;
      if (state.threadId && state.activeTurnId) {
        try {
          await state.transport.request('turn/interrupt', { threadId: state.threadId, turnId: state.activeTurnId }, 5_000);
        } catch {
          // Cancellation remains authoritative even if interrupt races completion or process exit.
        }
      }
      await closeCodexAppServerState(state);
    },
  };
}

type PendingCanvasProposal = {
  proposalId: string;
  resolve: (result: CanvasCommandResult) => void;
  reject: (error: Error) => void;
};

type CodexAppServerState = {
  transport: JsonRpcTransport;
  input: AgentRuntimeStartInput;
  context: AgentRuntimeLaunchContext;
  sink: AgentRuntimeEventSink;
  session: ReturnType<typeof nativeSession>;
  bootstrap: string;
  cancelled: boolean;
  terminal: boolean;
  activeTurnId?: string;
  pendingProposal?: PendingCanvasProposal;
  threadId?: string;
  lastNativeUsage?: TokenUsage;
  currentRevision: number;
  currentSnapshot: CanvasSnapshot;
  deliveredContext: DeliveredContext;
  emittedAgentMessageIds: Set<string>;
  emittedUnidentifiedDelta: boolean;
  idleTimer?: NodeJS.Timeout;
  idleTimeoutMs: number;
  abortController: AbortController;
  hostTools?: () => HostToolRegistry | undefined;
  toolTokens?: ToolTokenStore;
  mediaService?: Pick<MediaService, 'readProjectImage'>;
  removeServerHandler?: () => void;
};

function clearIdleTimer (state: CodexAppServerState): void {
  if (state.idleTimer) {
    clearTimeout(state.idleTimer);
    state.idleTimer = undefined;
  }
}

function armIdleTimer (state: CodexAppServerState): void {
  clearIdleTimer(state);
  if (state.pendingProposal) {
    return;
  }
  state.idleTimer = setTimeout(() => {
    if (!state.cancelled && state.activeTurnId === undefined && !state.pendingProposal) {
      void closeCodexAppServerState(state);
    }
  }, state.idleTimeoutMs);
  state.idleTimer.unref?.();
}

function rejectPendingProposal (state: CodexAppServerState, error: Error): void {
  const pending = state.pendingProposal;

  if (!pending) {
    return;
  }
  state.pendingProposal = undefined;
  pending.reject(error);
}

async function closeCodexAppServerState (state: CodexAppServerState): Promise<void> {
  if (state.abortController.signal.aborted) { return; }
  clearIdleTimer(state);
  rejectPendingProposal(state, new Error('The run is no longer active.'));
  state.removeServerHandler?.();
  state.removeServerHandler = undefined;
  state.abortController.abort();
  await state.transport.close();
}

function createDynamicTools (state: CodexAppServerState): Record<string, unknown>[] {
  const registry = state.hostTools?.();
  const activeScopes = resolveActiveToolScopes(state);
  const dynamicTools: Record<string, unknown>[] = registry
    ? registry.list({
      runId: state.input.runId,
      projectId: state.input.projectId,
      conversationId: state.input.conversationId,
      scopes: activeScopes,
    }).filter(tool => tool.name !== CANVAS_PROPOSAL_TOOL_NAME).map(tool => ({
      type: 'function' as const,
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      ...(tool.sideEffectLevel === 'paid_async' ? { deferLoading: false } : {}),
    }))
    : [];
  const canvasProposalSchema = createCanvasProposalSchema(state.input, state.context.builtInSkills);

  if (canvasProposalSchema && activeScopes.includes('canvas:propose') && !state.currentSnapshot.capabilities.readOnly) {
    dynamicTools.push({
      type: 'function' as const,
      name: CANVAS_PROPOSAL_TOOL_NAME,
      description: [
        'Propose commands with commandId and args. Wait for the host receipt and updated canvas snapshot.',
        'Edit existing layers in place. Preserve IDs and never hide or duplicate a layer to simulate a transform.',
        'Use item.transform with {"itemId":"photo","newTransform":{"position":[120,80],"rotation":30}}. Rotation is one Z angle in degrees, even when snapshots show XYZ.',
        'Use item.updateProperty with {itemId,property} for text styling. textAlign is 0 left, 1 center, 2 right.',
        'For sprite.setSource use {itemId,newImageUrl}. Set newImageUrl to the exact project resource reference and request confirmation.',
      ].join(' '),
      inputSchema: canvasProposalSchema,
      deferLoading: false,
    });
  }

  return dynamicTools;
}

async function startCodexAppServerTurn (state: CodexAppServerState): Promise<void> {
  await state.transport.request('initialize', {
    clientInfo: { name: 'artis-daemon', title: 'Artis Daemon', version: '0.0.0' },
    capabilities: { experimentalApi: true },
  }, 10_000);

  let resumedExistingThread = false;
  const writable = state.context.finalizeWorkspace !== undefined && !state.currentSnapshot.capabilities.readOnly;

  if (state.threadId) {
    try {
      const resumed = await state.transport.request('thread/resume', {
        threadId: state.threadId,
        cwd: state.context.projectCwd,
        sandbox: writable ? 'workspace-write' : 'read-only',
        approvalPolicy: 'never',
      }, 10_000);
      const resumedThread = getRecord(getRecord(resumed)?.thread);
      const resumedThreadId = getString(resumedThread?.id);

      if (!resumedThreadId || resumedThreadId !== state.threadId) {
        throw new CodexAppServerProtocolError('INVALID_FRAME', 'Codex app-server returned a different thread for resume.');
      }
      resumedExistingThread = true;
    } catch (error) {
      if (error instanceof CodexAppServerJsonRpcError) {
        state.threadId = undefined;
        state.lastNativeUsage = undefined;
      } else {
        throw error;
      }
    }
  }

  if (!state.threadId) {
    const model = state.input.runtimeModel?.model;
    const started = await state.transport.request('thread/start', {
      cwd: state.context.projectCwd,
      sandbox: writable ? 'workspace-write' : 'read-only',
      approvalPolicy: 'never',
      ephemeral: false,
      developerInstructions: state.bootstrap,
      dynamicTools: createDynamicTools(state),
      ...(model && model !== 'default' ? { model } : {}),
    }, 10_000);
    const thread = getRecord(getRecord(started)?.thread);

    state.threadId = getString(thread?.id);
    if (!state.threadId) {
      throw new CodexAppServerProtocolError('INVALID_FRAME', 'thread/start did not return a thread id.');
    }
  }

  const turn = prepareRuntimeTurnContext(state.input, state.currentSnapshot,
    resumedExistingThread ? state.session.previous?.deliveredContext : undefined);
  const prompt = createCodexAppServerPrompt(state.input, turn.text, resumedExistingThread);

  state.deliveredContext = turn.hashes;
  await startTurn(state, prompt);

  // turn/start only acknowledges the request. A process can exit with no RPC pending.
  if (!state.transport.exited) { return; }
  await state.transport.exited;
  if (state.terminal) { return; }

  state.terminal = true;
  state.activeTurnId = undefined;
  state.context.invalidateAvailability?.();
  await state.sink.fail('CODEX_APP_SERVER_EXITED', 'Codex app-server exited before the turn completed.', true);
  await closeCodexAppServerState(state);
}

async function startTurn (state: CodexAppServerState, prompt: string): Promise<void> {
  if (!state.threadId) {
    throw new CodexAppServerProtocolError('INVALID_FRAME', 'Cannot start a turn without an active thread id.');
  }
  state.emittedAgentMessageIds.clear();
  state.emittedUnidentifiedDelta = false;
  const model = state.input.runtimeModel?.model;
  const effort = state.input.runtimeModel?.reasoning;
  const response = await state.transport.request('turn/start', {
    threadId: state.threadId,
    cwd: state.context.projectCwd,
    input: [{ type: 'text', text: prompt }],
    approvalPolicy: 'never',
    sandboxPolicy: state.context.finalizeWorkspace !== undefined && !state.currentSnapshot.capabilities.readOnly
      ? { type: 'workspaceWrite', writableRoots: [state.context.projectCwd], networkAccess: false, excludeTmpdirEnvVar: true, excludeSlashTmp: true }
      : { type: 'readOnly' },
    ...(model && model !== 'default' ? { model } : {}),
    ...(effort && effort !== 'default' ? { effort } : {}),
  }, 30_000);

  if (state.terminal) { return; }
  const turn = getRecord(getRecord(response)?.turn);

  state.activeTurnId = getString(turn?.id);
  if (!state.activeTurnId) {
    throw new CodexAppServerProtocolError('INVALID_FRAME', 'turn/start did not return a turn id.');
  }
  armIdleTimer(state);
}

async function emitCompletedAgentMessage (state: CodexAppServerState, item: Record<string, unknown> | undefined): Promise<void> {
  if (item?.type !== 'agentMessage') {
    return;
  }
  const text = getString(item.text);

  if (!text) {
    return;
  }
  const itemId = getString(item.id);

  if (itemId) {
    if (state.emittedAgentMessageIds.has(itemId)) {
      return;
    }
    state.emittedAgentMessageIds.add(itemId);
  } else if (state.emittedUnidentifiedDelta) {
    return;
  } else {
    state.emittedUnidentifiedDelta = true;
  }
  await state.sink.emit({ type: 'text_delta', delta: text });
}

async function routeServerMessage (state: CodexAppServerState, message: JsonRpcServerMessage): Promise<unknown> {
  if (state.cancelled || state.terminal) {
    if (message.method === 'item/tool/call') {
      return dynamicToolErrorOutput(new Error('The run is no longer active.'));
    }

    return { decision: 'decline' };
  }

  const params = getRecord(message.params);

  if (message.method === 'item/agentMessage/delta') {
    const delta = getString(params?.delta);

    if (delta) {
      const itemId = getString(params?.itemId);

      if (itemId) {
        state.emittedAgentMessageIds.add(itemId);
      } else {
        state.emittedUnidentifiedDelta = true;
      }
      await state.sink.emit({ type: 'text_delta', delta });
    }
    armIdleTimer(state);

    return undefined;
  }

  if (message.method === 'item/completed') {
    await emitCompletedAgentMessage(state, getRecord(params?.item));

    return undefined;
  }

  if (message.method === 'thread/tokenUsage/updated') {
    const usage = normalizeThreadUsage(getRecord(params?.tokenUsage)?.last);

    if (usage) {
      state.lastNativeUsage = usage;
      await state.sink.emit({ type: 'usage', usageId: randomUUID(), usage });
    }

    return undefined;
  }

  if (message.method === 'item/tool/call') {
    return executeDynamicTool(state, params);
  }

  if (message.method === 'turn/completed') {
    return completeTurn(state, params);
  }

  if (message.method === 'turn/started') {
    const turn = getRecord(params?.turn);

    state.activeTurnId = getString(turn?.id) ?? state.activeTurnId;

    return undefined;
  }

  if (message.method.endsWith('/requestApproval')) {
    return { decision: 'decline' };
  }

  return undefined;
}

async function executeCanvasProposalTool (state: CodexAppServerState, params: Record<string, unknown> | undefined): Promise<unknown> {
  if (state.currentSnapshot.capabilities.readOnly) {
    return dynamicToolErrorOutput(new Error('Canvas mutation access is unavailable for this run.'));
  }
  try {
    if (!resolveActiveToolScopes(state).includes('canvas:propose')) {
      return dynamicToolErrorOutput(new HTTPError(403, 'TOOL_SCOPE_DENIED', 'This run cannot propose canvas edits.'));
    }
    await state.context.assertRunCanPerformSideEffects?.();
  } catch (error) {
    return dynamicToolErrorOutput(error);
  }
  const callId = getString(params?.callId);
  const proposalId = callId ? `codex-${state.input.runId}-${callId}` : `codex-${state.input.runId}-${randomUUID()}`;

  await state.sink.emit({ type: 'tool_use', toolUseId: proposalId, name: CANVAS_PROPOSAL_TOOL_NAME, input: params?.arguments });

  if (state.pendingProposal) {
    const error = new Error('Another canvas command proposal is already awaiting a host receipt. Wait for its receipt before proposing another command.');

    await state.sink.emit({ type: 'tool_result', toolUseId: proposalId, content: error.message, isError: true });

    return dynamicToolErrorOutput(error);
  }

  let proposal;

  try {
    proposal = normalizeCanvasProposal(state.input, params?.arguments, proposalId, state.currentRevision, state.context.builtInSkills);
  } catch (error) {
    const detail = error instanceof ProtocolValidationError || error instanceof SyntaxError
      ? error.message
      : 'Invalid canvas proposal arguments.';

    await state.sink.emit({ type: 'tool_result', toolUseId: proposalId, content: detail, isError: true });

    return dynamicToolErrorOutput(new Error(detail));
  }

  const receiptPromise = new Promise<CanvasCommandResult>((resolve, reject) => {
    state.pendingProposal = { proposalId, resolve, reject };
  });

  clearIdleTimer(state);
  await state.sink.emit({ type: 'canvas_command_proposal', proposal });

  try {
    const result = await receiptPromise;
    const update = prepareRuntimeTurnContext(state.input, state.currentSnapshot, state.deliveredContext);

    // The receipt includes the snapshot; attach restore semantics only when still undelivered.
    state.deliveredContext = update.hashes;
    armIdleTimer(state);

    const output = { ...result, snapshot: state.currentSnapshot,
      ...(state.input.projectRestoration && update.text ? { hostContext: update.text } : {}),
    };

    return structuredDynamicToolOutput(output, params?.supportedResultFormat === 'structuredContent');
  } catch (error) {
    return dynamicToolErrorOutput(error);
  }
}

async function executeDynamicTool (state: CodexAppServerState, params: Record<string, unknown> | undefined): Promise<unknown> {
  const toolName = getString(params?.tool);

  if (!toolName) {
    return dynamicToolErrorOutput(new Error('Dynamic tool call omitted its tool name.'));
  }
  if (toolName === CANVAS_PROPOSAL_TOOL_NAME) {
    return executeCanvasProposalTool(state, params);
  }
  const callId = getString(params?.callId);
  const toolUseId = callId ? `codex-app-server-${callId}` : `codex-app-server-${randomUUID()}`;

  await state.sink.emit({ type: 'tool_use', toolUseId, name: toolName, input: params?.arguments });

  const registry = state.hostTools?.();

  if (!registry) {
    const error = new Error(`Host tool '${toolName}' is unavailable.`);

    await state.sink.emit({ type: 'tool_result', toolUseId, content: error.message, isError: true });

    return dynamicToolErrorOutput(error);
  }

  try {
    const activeScopes = resolveActiveToolScopes(state);
    const result = await registry.execute({
      runId: state.input.runId,
      projectId: state.input.projectId,
      conversationId: state.input.conversationId,
      scopes: activeScopes,
      toolCallId: callId,
      toolToken: state.context.toolEnvironment?.ARTIS_TOOL_TOKEN,
      daemonUrl: state.context.toolEnvironment?.ARTIS_DAEMON_URL,
      signal: state.abortController.signal,
    }, toolName, params?.arguments);

    if (result instanceof ResourceDelivery) {
      await state.sink.emit({ type: 'tool_result', toolUseId, content: { ...result }, isError: false });
      const image = result.image;

      return { success: true, contentItems: [
        { type: 'inputText', text: JSON.stringify(result.modelResult()) },
        ...(image ? [{ type: 'inputImage', imageUrl: 'data:' + image.mimeType + ';base64,' + image.bytes.toString('base64') }] : []),
      ] };
    }
    if (toolName === 'canvas_render') {
      const render = getRecord(result);
      const reference = getString(render?.assetPath);
      const image = reference && PREVIEW_REFERENCE_PATTERN.test(reference)
        ? await state.mediaService?.readProjectImage(state.input.projectId, reference, state.input.runId) : undefined;
      const attached = image?.mimeType === 'image/png' && image.bytes.length <= 8_000_000;
      const receipt = {
        ...render, visualInputAttached: attached,
        ...(!attached ? { errorCode: render?.errorCode ?? 'RENDER_ASSET_UNAVAILABLE' } : {}),
      };

      await state.sink.emit({ type: 'tool_result', toolUseId, content: receipt, isError: !attached });
      if (!attached || !image) { return dynamicToolErrorOutput(new Error(String(receipt.errorCode))); }

      // App Server accepts images in contentItems only. Keep pixel data out of persisted events.
      return {
        success: true,
        contentItems: [
          { type: 'inputText', text: JSON.stringify(receipt) },
          { type: 'inputImage', imageUrl: 'data:image/png;base64,' + image.bytes.toString('base64') },
        ],
      };
    }
    await state.sink.emit({ type: 'tool_result', toolUseId, content: result, isError: false });

    return structuredDynamicToolOutput(result, params?.supportedResultFormat === 'structuredContent');
  } catch (error) {
    const result = dynamicToolErrorOutput(error);

    await state.sink.emit({ type: 'tool_result', toolUseId, content: result.errorMessage, isError: true });

    return result;
  }
}

async function completeTurn (state: CodexAppServerState, params: Record<string, unknown> | undefined): Promise<unknown> {
  if (state.terminal) {
    return undefined;
  }
  const turn = getRecord(params?.turn);
  const turnId = getString(turn?.id);

  if (turnId && state.activeTurnId && turnId !== state.activeTurnId) {
    return undefined;
  }

  const status = getString(turn?.status);

  if (status === 'completed') {
    // A final turn notification wins over process exit while the host saves the work.
    state.terminal = true;
    state.activeTurnId = undefined;
    clearIdleTimer(state);
    const items = turn?.items;

    if (Array.isArray(items)) {
      for (const itemValue of items) {
        await emitCompletedAgentMessage(state, getRecord(itemValue));
      }
    }
    try {
      await state.context.finalizeWorkspace?.();
    } catch (error) {
      await state.sink.fail('WORKSPACE_FINALIZE_FAILED', error instanceof Error ? error.message : 'Workspace finalization failed.');
      await closeCodexAppServerState(state);

      return undefined;
    }
    if (state.cancelled) { return; }
    state.session.complete(state.threadId, state.deliveredContext, state.lastNativeUsage);
    await state.sink.end('completed');
    await closeCodexAppServerState(state);
  } else if (status === 'failed' || status === 'interrupted') {
    state.terminal = true;
    state.activeTurnId = undefined;
    rejectPendingProposal(state, new Error('Codex turn did not complete.'));
    const turnError = getRecord(turn?.error);
    const message = getString(turnError?.message) ?? (status === 'interrupted' ? 'Codex turn was interrupted.' : 'Codex turn failed.');

    await state.sink.fail(status === 'interrupted' ? 'CODEX_APP_SERVER_INTERRUPTED' : 'CODEX_APP_SERVER_TURN_FAILED', message, status !== 'interrupted');
    await state.sink.end('failed');
    await closeCodexAppServerState(state);
  }

  return undefined;
}

