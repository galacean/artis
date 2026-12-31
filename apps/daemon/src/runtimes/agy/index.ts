import { randomUUID } from 'node:crypto';
import type { CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import { PREVIEW_REFERENCE_PATTERN, hostMCPURL, isResourceReference } from '@galacean/artis-app-protocol';
import type { AgentRuntimeAvailability } from '@galacean/artis-app-protocol';
import { normalizeCanvasProposal, resolveRunToolScopes } from '@galacean/artis-app-server/tools';
import type { MediaService, HostToolRegistry, ToolTokenStore } from '@galacean/artis-app-server/tools';
import {
  prepareRuntimeTurnContext,
  previousMessages,
  hashRuntimeContext,
  applyRuntimeCanvasContext,
  nativeSession,
  RuntimeBudget,
  RuntimeBudgetError,
} from '@galacean/artis-app-server/runtime';
import type {
  AgentRuntimeAdapter,
  AgentRuntimeHandle,
  AgentRuntimeLaunchContext,
  AgentRuntimeStartInput,
  DeliveredContext,
  AgentSessionPersistence,
  RuntimeBudgetOptions,
} from '@galacean/artis-app-server/runtime';
import { agyBootstrap } from './bootstrap.js';
import { manifest } from './manifest.js';
import { AgyACPClient } from './acp-client.js';
import { agyError, classifyAgyRefusal } from './failure.js';
import { probeAgy, listAgyModels } from './probe.js';
import { getArray, getRecord, getString } from '../shared/values.js';

type AgyRuntimeOptions = {
  sessionStore?: AgentSessionPersistence;
  mediaService?: Pick<MediaService, 'readProjectImage'>;
  executablePath?: string;
  environment?: NodeJS.ProcessEnv;
  probeTimeoutMs?: number;
  requestTimeoutMs?: number;
  budget?: RuntimeBudgetOptions;
  detect?: () => Promise<AgentRuntimeAvailability>;
  hostTools?: () => HostToolRegistry | undefined;
  toolTokens?: ToolTokenStore;
}

type AgyState = {
  cancelled: boolean;
  prompting: boolean;
  snapshot: CanvasSnapshot;
  deliveredContext: DeliveredContext;
  pendingProposal?: { id: string; resolve(receipt: CanvasCommandResult): void; reject(error: Error): void };
  sessionId?: string;
  client?: AgyACPClient;
  response: string;
}

function assertProposalActive (state: AgyState, signal?: AbortSignal): void {
  if (state.cancelled || signal?.aborted === true) { throw agyError('AGY_CANCELLED', 'The Canvas proposal was cancelled.'); }
}

function failureCode (error: Error & { code?: string }): string {
  if (error instanceof RuntimeBudgetError) { return 'AGY_' + error.code; }

  return error.code?.startsWith('AGY_') === true ? error.code : 'AGY_EXECUTION_FAILED';
}

export function createAgyMCPServer (context: AgentRuntimeLaunchContext): {
  type: 'http'; name: 'artis'; url: string; headers: { name: string; value: string }[];
} {
  const token = context.toolEnvironment?.ARTIS_TOOL_TOKEN;
  const daemonUrl = context.toolEnvironment?.ARTIS_DAEMON_URL;

  if (token === undefined || token.length === 0 || daemonUrl === undefined || daemonUrl.length === 0) {
    throw agyError('AGY_MCP_UNAVAILABLE', 'Run-scoped host MCP access is required.');
  }
  let url: string;

  try { url = hostMCPURL(daemonUrl); } catch {
    throw agyError('AGY_MCP_UNAVAILABLE', 'The host MCP address is invalid.');
  }

  return { type: 'http', name: 'artis', url, headers: [{ name: 'Authorization', value: 'Bearer ' + token }] };
}

async function imageContent (input: AgentRuntimeStartInput, media: AgyRuntimeOptions['mediaService']): Promise<Record<string, unknown>[]> {
  const content: Record<string, unknown>[] = [];

  for (const attachment of input.attachments ?? []) {
    if (!attachment.mimeType.startsWith('image/')) { continue; }
    const image = isResourceReference(attachment.path) ? await media?.readProjectImage(input.projectId, attachment.path)
      : PREVIEW_REFERENCE_PATTERN.test(attachment.path) ? await media?.readProjectImage(input.projectId, attachment.path, input.runId) : undefined;

    if (!image || !image.mimeType.startsWith('image/') || image.bytes.length === 0 || image.bytes.length > 16 * 1024 * 1024) {
      throw agyError('AGY_INVALID_ATTACHMENT', 'Image attachment is unavailable in this project or exceeds 16 MiB.');
    }
    content.push({ type: 'image', mimeType: image.mimeType, data: image.bytes.toString('base64') });
  }

  return content;
}

async function openAgySession (
  client: AgyACPClient,
  capabilities: Record<string, unknown>,
  connection: { cwd: string; mcpServers: ReturnType<typeof createAgyMCPServer>[] },
  sessionId?: string,
) {
  const methods = getRecord(capabilities.sessionCapabilities);
  const method = getRecord(methods?.resume) || methods?.resume === true ? 'session/resume'
    : capabilities.loadSession === true || getRecord(methods?.load) ? 'session/load' : undefined;

  if (sessionId !== undefined && method !== undefined) {
    try {
      // Rebind this run's MCP credentials. Ignore replayed events until session/prompt.
      const result = await client.request(method, { ...connection, sessionId });

      if (result.sessionId !== undefined && result.sessionId !== sessionId) {
        throw agyError('AGY_INVALID_OUTPUT', 'agy resumed a different session.');
      }

      return { session: result, sessionId, resumed: true };
    } catch (error) {
      const failure = error as Error & { code?: string; upstreamCode?: number };

      if (failure.upstreamCode !== -32601 && failure.code !== 'AGY_SESSION_NOT_FOUND'
        && !(failure.code === 'AGY_EXECUTION_FAILED' && /(?:session|conversation).*(?:not found|unknown|does not exist)|unknown session/i.test(failure.message))) {
        throw error;
      }
    }
  }
  const session = await client.request('session/new', connection);

  return { session, sessionId: getString(session.sessionId), resumed: false };
}

function promptForTurn (input: AgentRuntimeStartInput, bootstrap: string, turnContext: string, budget: RuntimeBudget, resumed: boolean): string {
  const required = [
    resumed ? '' : bootstrap, turnContext, input.hiddenInstruction,
    'User request:\n' + input.message,
  ].filter(Boolean).join('\n\n');
  const protectedMessage = { role: 'user', content: required };
  const history = resumed ? [] : previousMessages(input);
  const retained = budget.fitMessages([...history, protectedMessage], protectedMessage);
  const transcript = retained.slice(0, -1);
  const prompt = [transcript.length ? 'Earlier conversation:\n' + JSON.stringify(transcript) : '', required].filter(Boolean).join('\n\n');

  budget.request(prompt);

  return prompt;
}

export function createAgyRuntime (options: AgyRuntimeOptions = {}): AgentRuntimeAdapter {
  const environment = { ...(options.environment ?? process.env) };
  const executablePath = options.executablePath ?? environment.ARTIS_AGENT_AGY_PATH ?? manifest.descriptor.command;

  // Host credentials are delivered only in the MCP connection, never to native shell tools.
  delete environment.ARTIS_TOOL_TOKEN;
  delete environment.ARTIS_DAEMON_URL;
  const detect = options.detect ?? (() => probeAgy(executablePath, environment, options.probeTimeoutMs));
  const states = new WeakMap<AgentRuntimeHandle, AgyState>();

  return {
    ...manifest,
    listModels: () => listAgyModels(executablePath, environment, options.probeTimeoutMs),
    detect,
    async start (input, sink, context): Promise<AgentRuntimeHandle> {
      const availability = context.availability?.runtimeId === manifest.descriptor.id ? context.availability : await detect();

      if (!availability.available) {
        await sink.fail('AGY_UNAVAILABLE', availability.reason ?? 'agy CLI is unavailable.');

        return {};
      }
      const budget = new RuntimeBudget(options.budget);
      const state: AgyState = {
        cancelled: false, prompting: false, snapshot: input.initialCanvasSnapshot, response: '',
        deliveredContext: {},
      };
      const tools = new Set<string>();
      const completedTools = new Set<string>();
      const onMessage = async (message: Record<string, unknown>): Promise<void> => {
        const params = getRecord(message.params);

        if (message.id !== undefined) {
          if (message.method !== 'session/request_permission') {
            state.client!.send({ id: message.id, error: { code: -32601, message: 'Unsupported client method.' } });

            return;
          }
          const call = getRecord(params?.toolCall);
          const name = getString(call?.name);
          const grant = options.toolTokens?.validateAny(context.toolEnvironment?.ARTIS_TOOL_TOKEN);
          const allowed = !state.cancelled && params?.sessionId === state.sessionId && grant?.runId === input.runId && grant.projectId === input.projectId
            && options.hostTools?.()?.list({ runId: input.runId, projectId: input.projectId, conversationId: input.conversationId, scopes: grant.scopes })
              .some(tool => name === 'mcp__artis__' + tool.name || name === 'mcp_artis_' + tool.name) === true;

          if (allowed) { await context.assertRunCanPerformSideEffects?.(); }
          const kind = allowed && !state.cancelled ? 'allow_once' : 'reject_once';
          const option = getArray(params?.options)?.map(getRecord).find(option => option?.kind === kind);

          state.client!.send({ id: message.id, result: { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } } });

          return;
        }
        if (message.method !== 'session/update' || params === undefined || params.sessionId !== state.sessionId || !state.prompting || state.cancelled) { return; }
        const update = getRecord(params.update);

        if (!update) { return; }
        const content = getRecord(update.content);
        const text = getString(content?.text);

        if (update.sessionUpdate === 'agent_message_chunk' && content?.type === 'text' && text !== undefined) {
          state.response += text;
          await sink.emit({ type: 'text_delta', delta: text });
        } else if (update.sessionUpdate === 'agent_thought_chunk' && text !== undefined) {
          await sink.emit({ type: 'thinking_delta', delta: text });
        } else if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
          const id = getString(update.toolCallId);

          if (id === undefined) { return; }
          if (!tools.has(id)) {
            budget.toolRound();
            tools.add(id);
            await sink.emit({ type: 'tool_use', toolUseId: id, name: getString(update.name) ?? 'agy.' + (getString(update.kind) ?? 'tool'), input: update.rawInput ?? { title: update.title } });
          }
          if ((update.status === 'completed' || update.status === 'failed') && !completedTools.has(id)) {
            completedTools.add(id);
            await sink.emit({ type: 'tool_result', toolUseId: id, content: JSON.parse(budget.toolResult(update.rawOutput ?? update.content ?? null)), isError: update.status === 'failed' });
          }
        }
      };
      const handle: AgentRuntimeHandle = {
        async receiveCanvasContext (update) {
          if (!state.cancelled) { state.snapshot = applyRuntimeCanvasContext(input, state.snapshot, update); }
        },
        async receiveCommandResult (receipt) {
          if (state.cancelled || receipt.proposalId !== state.pendingProposal?.id) { return; }
          state.snapshot = { ...receipt.snapshot, selection: { ...receipt.snapshot.selection, referencedIds: state.snapshot.selection.referencedIds } };
          state.pendingProposal.resolve({ ...receipt, snapshot: state.snapshot });
        },
        async requestCanvasProposal (draft, signal) {
          assertProposalActive(state, signal);
          if (state.pendingProposal) { throw agyError('AGY_PROPOSAL_PENDING', 'Wait for the previous Canvas receipt.'); }
          await context.assertRunCanPerformSideEffects?.();
          assertProposalActive(state, signal);
          const proposal = normalizeCanvasProposal(input, draft, 'agy-' + input.runId + '-' + randomUUID(), state.snapshot.canvasRevision, context.builtInSkills);

          if (state.snapshot.capabilities.readOnly || proposal.commands.length > state.snapshot.capabilities.maxCommands || proposal.commands.some(command => !state.snapshot.capabilities.commands.includes(command.commandId))) {
            throw agyError('AGY_INVALID_PROPOSAL', 'The proposal exceeds current Canvas capabilities.');
          }
          budget.toolRound();
          const receipt = new Promise<CanvasCommandResult>((resolve, reject) => { state.pendingProposal = { id: proposal.proposalId, resolve, reject }; });

          void receipt.catch(() => undefined);
          const abort = () => state.pendingProposal?.reject(agyError('AGY_CANCELLED', 'The Canvas proposal was cancelled.'));

          signal?.addEventListener('abort', abort, { once: true });
          state.client?.setWaitingForReceipt(true);
          try {
            await sink.emit({ type: 'tool_use', toolUseId: proposal.proposalId, name: 'canvas_command_proposal', input: draft });
            await sink.emit({ type: 'canvas_command_proposal', proposal });
            const result = await receipt;
            const update = prepareRuntimeTurnContext(input, state.snapshot, state.deliveredContext);

            state.deliveredContext = update.hashes;

            return update.text ? { receipt: result, canvasContextUpdate: update.text } : { receipt: result };
          } finally {
            signal?.removeEventListener('abort', abort);
            state.pendingProposal = undefined;
            state.client?.setWaitingForReceipt(false);
          }
        },
      };

      states.set(handle, state);
      void (async () => {
        try {
          const mcpServer = createAgyMCPServer(context);
          const images = await imageContent(input, options.mediaService);

          if (state.cancelled) { return; }
          state.client = new AgyACPClient(executablePath, context.projectCwd, environment, budget, onMessage);
          const initialized = await state.client.request('initialize', { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'artis-agent', version: '0.0.1' } });

          if (initialized.protocolVersion !== 1) { throw agyError('AGY_PROTOCOL_UNSUPPORTED', 'agy ACP protocol version 1 is required.'); }
          const capabilities = getRecord(initialized.agentCapabilities);

          if (!capabilities || getRecord(capabilities.mcpCapabilities)?.http !== true) {
            throw agyError('AGY_MCP_UNSUPPORTED', 'agy must support HTTP MCP with custom headers.');
          }
          const bootstrap = agyBootstrap(context);
          const checkpoint = nativeSession({
            sessionStore: options.sessionStore, runtimeId: manifest.descriptor.id, input, context, bootstrap,
            scopes: resolveRunToolScopes(options.toolTokens, context.toolEnvironment?.ARTIS_TOOL_TOKEN, input),
            providerIdentity: hashRuntimeContext({ executablePath, home: environment.HOME, version: availability.version }),
          });

          checkpoint.begin();
          const { session, sessionId, resumed } = await openAgySession(state.client, capabilities,
            { cwd: context.projectCwd, mcpServers: [mcpServer] }, checkpoint.previous?.nativeSessionId);

          state.sessionId = sessionId;
          if (state.sessionId === undefined || state.sessionId.length === 0) { throw agyError('AGY_INVALID_OUTPUT', 'agy did not create an ACP session.'); }
          const model = input.runtimeModel?.model;

          if (model !== undefined && model.length > 0 && model !== 'default') { await state.client.request('session/set_model', { sessionId: state.sessionId, modelId: model }); }
          const reasoning = input.runtimeModel?.reasoning;

          if (reasoning !== undefined && reasoning.length > 0 && reasoning !== 'default') {
            const config = getArray(session.configOptions)?.map(getRecord).find(option => option?.category === 'thought_level');

            if (!config || getArray(config.options)?.some(option => getRecord(option)?.value === reasoning) !== true) { throw agyError('AGY_CONFIGURATION_ERROR', 'The selected reasoning effort is unsupported.'); }
            await state.client.request('session/set_config_option', { sessionId: state.sessionId, configId: config.id, value: reasoning });
          }
          if (state.cancelled) { return; }
          const turn = prepareRuntimeTurnContext(input, state.snapshot, resumed ? checkpoint.previous?.deliveredContext : undefined);
          const prompt = promptForTurn(input, bootstrap, turn.text, budget, resumed);

          state.deliveredContext = turn.hashes;

          await sink.emit({ type: 'model_request', request: { runtimeId: manifest.descriptor.id, model, reasoning, canvasRevision: state.snapshot.canvasRevision, prompt: prompt.slice(0, 65_536), promptTruncated: prompt.length > 65_536 } });

          state.prompting = true;
          const result = await state.client.request('session/prompt', { sessionId: state.sessionId, prompt: [{ type: 'text', text: prompt }, ...images] }, options.requestTimeoutMs ?? 120_000);

          state.prompting = false;
          if (state.cancelled) { return; }
          const refusal = classifyAgyRefusal(state.response);

          if (refusal) { throw refusal; }
          if (result.stopReason !== 'end_turn') { throw agyError('AGY_INCOMPLETE_RESPONSE', 'agy stopped before completing the request (' + String(result.stopReason) + ').'); }
          checkpoint.complete(state.sessionId, state.deliveredContext);
          await sink.end('completed');
        } catch (value) {
          if (!state.cancelled) {
            const error = value as Error & { code?: string; retryable?: boolean };

            if (!state.sessionId) { context.invalidateAvailability?.(); }
            await sink.fail(failureCode(error), error.message, error.retryable === true);
          }
        } finally {
          await state.client?.close();
        }
      })();

      return handle;
    },
    async cancel (handle, _reason = 'canceled') {
      const state = states.get(handle);

      if (!state) { return; }
      state.cancelled = true;
      state.pendingProposal?.reject(agyError('AGY_CANCELLED', 'The Canvas proposal was cancelled.'));
      state.client?.send({ method: 'session/cancel', params: { sessionId: state.sessionId } });
      await state.client?.close();
    },
  };
}
