import { randomUUID } from 'node:crypto';
import { PROTOCOL_VERSION, ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import { parseCanvasInspectRequest } from '@galacean/artis-app-protocol';
import type {
  AssetAttachment,
  CanvasExportResult,
  CanvasRenderResult,
  ModelRequestInfo,
  ModelRequestMessage,
  ModelRequestTool,
} from '@galacean/artis-app-protocol';
import type { ProviderProfileStore } from '../../providers/provider-profile-store.js';
import { createOpenAICompatibleTransport } from '../../providers/openai-compatible-client.js';
import type { OpenAICompatibleTransport, ProviderRequest } from '../../providers/openai-compatible-client.js';
import { CANVAS_EXPORT_TOOL_NAME, CANVAS_GEOMETRY_TOOL_NAME, CANVAS_INSPECT_TOOL_NAME, CANVAS_LAYER_TREE_TOOL_NAME, CANVAS_PROPOSAL_TOOL_NAME, CANVAS_RENDER_TOOL_NAME, CANVAS_SNAPSHOT_TOOL_NAME, createCanvasInspectTool, createCanvasProposalTool, createCanvasReadTools, createCanvasRenderTool, createCanvasExportTool, createCanvasReceiptContext, normalizeCanvasProposal, readCanvasRuntime } from '../canvas-prompt.js';
import type { AgentRuntimeAdapter, AgentRuntimeEventSink, AgentRuntimeHandle, AgentRuntimeLaunchContext, AgentRuntimeStartInput } from '../types.js';
import type { MediaService } from '../../media/media-service.js';
import type { CanvasRepository } from '../../storage/canvas-repository.js';
import { createCreativeTools, CREATIVE_TOOL_RECOVERY_INSTRUCTION, CREATIVE_TOOL_ACTIONS, normalizeCreativeToolInput } from '../creative-tools.js';
import { getNumber, getRecord, getString } from '../runtime-values.js';
import {
  createRuntimeBootstrap,
  createRuntimeTurnContext,
  hashRuntimeContext,
  prepareRuntimeTurnContext,
  applyRuntimeCanvasContext,
} from '../agent-prompt.js';
import type { DeliveredContext } from '../agent-prompt.js';
import { RuntimeBudget, RuntimeBudgetError } from '../runtime-budget.js';
import type { RuntimeBudgetOptions } from '../runtime-budget.js';
import { createSkillReferenceTool, SKILL_REFERENCE_TOOL_NAME } from '../canvas-prompt.js';
import { normalizeOpenAITokenUsage } from '../../usage/openai-token-usage.js';
import { HostToolError } from '../host-tool-registry.js';
import type { HostToolRegistry, ResolvedHostToolDefinition } from '../host-tool-registry.js';
import { ResourceDelivery } from '../resource-delivery.js';
import { resolveRunToolScopes } from '../../security/tool-token-store.js';
import type { ToolTokenStore } from '../../security/tool-token-store.js';
import { descriptor } from './manifest.js';
import { probeOpenAI, resolveConfiguration } from './probe.js';
import type { OpenAIConfiguration } from './probe.js';

const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;
const MAX_TOOL_ARGUMENT_BYTES = 64_000;
const MAX_TOOL_CALLS_PER_RESPONSE = 8;
const MAX_CONSECUTIVE_TOOL_VALIDATION_RETRIES = 2;
const TOOL_DISCOVERY_TOOL_NAME = 'agent_tools_discover';

type OpenAIToolDomain = string

type OpenAIMessage = Record<string, unknown>

type OpenAIToolCall = {
  arguments: string;
  argumentBytes: number;
  argumentChunks: number;
  invalidArgumentChunks: number;
  id?: string;
  name?: string;
}

class OpenAIToolArgumentsLimitError extends Error {
  constructor () {
    super('The provider returned oversized tool arguments.');
    this.name = 'OpenAIToolArgumentsLimitError';
  }
}

class OpenAIProviderFetchError extends Error {
  constructor (readonly transportCause: unknown) {
    super('The OpenAI-compatible provider transport request failed.');
    this.name = 'OpenAIProviderFetchError';
  }
}

class OpenAIProviderHTTPError extends Error {
  constructor (readonly status: number, readonly statusText: string, readonly detail: string) {
    super('The OpenAI-compatible provider returned an unsuccessful HTTP response.');
    this.name = 'OpenAIProviderHTTPError';
  }
}

type OpenAIUpstream = { response: Response; close (): Promise<void> }

type OpenAIRunState = {
  cancelled: boolean;
  currentRevision: number;
  currentSnapshot: CanvasSnapshot;
  messages: OpenAIMessage[];
  protectedMessage: OpenAIMessage;
  budget: RuntimeBudget;
  pendingCanvasContext?: boolean;
  deliveredContext: DeliveredContext;
  activeToolDomains: Set<OpenAIToolDomain>;
  pendingToolCall?: { proposalId: string; toolCallId: string };
  pendingRender?: { requestId: string; toolCallId: string; canvasRevision: number; snapshotId: string };
  pendingExport?: { requestId: string; toolCallId: string };
  interactionRequestFailure?: { code: string; message: string };
  consecutiveValidationFailures: number;
  requestController?: AbortController;
  canvasContextChanged?: boolean;
  timedOut: boolean;
}

/** Configure runtime behavior, including model requests, timeouts, and network implementations. */
export type OpenAIRuntimeOptions = {
  budget?: RuntimeBudgetOptions;
  fetch?: typeof globalThis.fetch;
  logInvalidToolArguments?: (diagnostic: InvalidToolArgumentsDiagnostic) => void | Promise<void>;
  providerProfileStore?: ProviderProfileStore;
  requestTimeoutMs?: number;
  transport?: OpenAICompatibleTransport;
  mediaService?: MediaService;
  canvasStore?: CanvasRepository;
  hostTools?: () => HostToolRegistry | undefined;
  toolTokens?: ToolTokenStore;
}

export type InvalidToolArgumentsDiagnostic = {
  runId: string;
  model: string;
  toolName?: string;
  argumentBytes: number;
  argumentChunks: number;
  rawArguments: string;
}

function toolArgumentErrorMessage (call: OpenAIToolCall): string {
  const toolName = call.name ? `'${call.name}'` : 'the provider tool';

  if (call.invalidArgumentChunks > 0) {
    return `The provider returned invalid ${toolName} arguments: one or more streamed argument fragments were not strings.`;
  }
  if (call.argumentChunks === 0 || call.arguments.trim().length === 0) {
    return `The provider returned invalid ${toolName} arguments: no JSON arguments were received.`;
  }

  return `The provider returned invalid ${toolName} arguments: the assembled arguments are not valid JSON (${call.arguments.length} characters across ${call.argumentChunks} fragments).`;
}

function describeJsonParseFailure (raw: string, error: unknown): { parseError: string; excerpt?: string } {
  const parseError = error instanceof Error ? error.message : 'Invalid JSON syntax.';
  const positionMatch = /\bposition\s+(\d+)\b/i.exec(parseError);

  if (!positionMatch) {
    return { parseError };
  }
  const position = Number(positionMatch[1]);

  if (!Number.isFinite(position) || position < 0) {
    return { parseError };
  }
  const start = Math.max(0, position - 60);
  const end = Math.min(raw.length, position + 60);

  return { parseError, excerpt: raw.slice(start, end) };
}

function hasToolCallIdentity (call: OpenAIToolCall): call is OpenAIToolCall & { id: string; name: string } {
  return typeof call.id === 'string' && call.id.length > 0 && typeof call.name === 'string' && call.name.length > 0;
}

function isSupportedToolCall (call: OpenAIToolCall, advertisedNames: ReadonlySet<string>): call is OpenAIToolCall & { id: string; name: string } {
  return hasToolCallIdentity(call) && advertisedNames.has(call.name);
}

function createToolDiscoveryTool (domains: OpenAIToolDomain[]): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: TOOL_DISCOVERY_TOOL_NAME,
      description: 'Load the detailed schemas for one tool domain only when the user request needs it. Choose based on the task; do not load domains for general conversation.',
      parameters: {
        type: 'object', additionalProperties: false, required: ['domain'],
        properties: { domain: { type: 'string', enum: domains } },
      },
    },
  };
}

function toolName (tool: Record<string, unknown>): string | undefined {
  return getString(getRecord(tool.function)?.name);
}

function dedupeOpenAITools (tools: Record<string, unknown>[]): Record<string, unknown>[] {
  const seen = new Set<string>();

  return tools.filter(tool => {
    const name = toolName(tool);

    if (name === undefined || name.length === 0) {
      return true;
    }
    if (seen.has(name)) {
      return false;
    }
    seen.add(name);

    return true;
  });
}

function toOpenAIFunctionTool (tool: ResolvedHostToolDefinition): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  };
}

function unexpectedToolCallMessage (calls: OpenAIToolCall[]): string {
  if (calls.length > 1) {
    return `The provider returned ${calls.length} tool calls in one response; only one supported tool call is allowed.`;
  }
  const [call] = calls;
  const safeName = call.name?.replace(/[^A-Za-z0-9_.:-]/g, '?').slice(0, 64);

  if (!call.id) {
    return `The provider returned a tool call without an ID${safeName ? ` for '${safeName}'` : ''}.`;
  }
  if (!call.name) {
    return 'The provider returned a tool call without a name.';
  }

  return `The provider returned unsupported tool '${safeName}'.`;
}

function providerTransportCode (error: unknown): string | undefined {
  let current = error;

  for (let depth = 0; depth < 4; depth += 1) {
    const record = getRecord(current);
    const code = getString(record?.code);

    if (code !== undefined && code.length > 0 && /^[A-Z0-9_]{1,64}$/.test(code)) {
      return code;
    }
    current = record?.cause;
  }

  return undefined;
}

function isTransientProviderFetchError (error: unknown): boolean {
  const code = providerTransportCode(error);
  const transientCodes = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'EAI_AGAIN',
    'ETIMEDOUT',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_HEADERS_TIMEOUT',
    'UND_ERR_SOCKET',
  ]);

  if (code !== undefined) {
    return transientCodes.has(code);
  }

  return error instanceof TypeError && /\bfetch failed\b/i.test(error.message);
}

function abortableDelay (milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason instanceof Error ? signal.reason : new Error('Provider request was aborted.'));

      return;
    }
    const onAbort = (): void => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', onAbort);
      reject(signal.reason instanceof Error ? signal.reason : new Error('Provider request was aborted.'));
    };
    const timeout = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, milliseconds);

    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchProviderWithRetry (
  fetchRequest: () => Promise<OpenAIUpstream>,
  signal: AbortSignal,
): Promise<OpenAIUpstream> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fetchRequest();
    } catch (error) {
      if (!isTransientProviderFetchError(error) || attempt === maxAttempts || signal.aborted) {
        throw new OpenAIProviderFetchError(error);
      }
      await abortableDelay(attempt * 100, signal);
    }
  }

  throw new Error('Provider request retry loop exited unexpectedly.');
}

function appendToolCallDelta (calls: Map<number, OpenAIToolCall>, value: unknown, budget: RuntimeBudget): void {
  if (!Array.isArray(value)) {
    return;
  }
  for (const rawCall of value) {
    const call = getRecord(rawCall);
    const index = getNumber(call?.index);

    if (index === undefined || !Number.isInteger(index) || index < 0) {
      continue;
    }
    if (index >= MAX_TOOL_CALLS_PER_RESPONSE || !calls.has(index) && calls.size >= MAX_TOOL_CALLS_PER_RESPONSE) {
      throw new RuntimeBudgetError('UNEXPECTED_TOOL_CALL', 'The provider returned parallel or unsupported tool calls.');
    }
    const current = calls.get(index) ?? { arguments: '', argumentBytes: 0, argumentChunks: 0, invalidArgumentChunks: 0 };

    current.id = getString(call?.id)?.trim() || current.id;
    const functionCall = getRecord(call?.function);

    current.name = getString(functionCall?.name)?.trim() || current.name;
    const argumentFragment = functionCall?.arguments;

    if (argumentFragment !== undefined) {
      current.argumentChunks += 1;
      if (typeof argumentFragment === 'string') {
        current.argumentBytes += Buffer.byteLength(argumentFragment);
        if (current.argumentBytes > MAX_TOOL_ARGUMENT_BYTES) {
          throw new OpenAIToolArgumentsLimitError();
        }
        budget.output(argumentFragment);
        current.arguments += argumentFragment;
      } else {
        current.invalidArgumentChunks += 1;
      }
    }
    calls.set(index, current);
  }
}

async function consumeSSE (response: Response, onData: (data: unknown) => Promise<void>): Promise<void> {
  if (!response.body) {
    throw new Error('OpenAI-compatible provider did not return a stream.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let dataLines: string[] = [];
  let frameBytes = 0;
  const maximumFrameBytes = 1024 * 1024;
  const dispatch = async (): Promise<boolean> => {
    if (dataLines.length === 0) {
      return false;
    }
    const data = dataLines.join('\n');

    dataLines = [];
    frameBytes = 0;
    if (data === '[DONE]') {
      return true;
    }
    try {
      await onData(JSON.parse(data));
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error('OpenAI-compatible provider returned malformed stream data.', { cause: error });
      }
      throw error;
    }

    return false;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();

      buffer += decoder.decode(value, { stream: !done });
      let newlineIndex = buffer.indexOf('\n');

      while (newlineIndex >= 0) {
        const line = buffer.slice(0, newlineIndex).replace(/\r$/, '');

        buffer = buffer.slice(newlineIndex + 1);
        if (line === '') {
          if (await dispatch()) {
            return;
          }
        } else if (line.startsWith('data:')) {
          frameBytes += Buffer.byteLength(line);
          if (frameBytes > maximumFrameBytes) {
            throw new RuntimeBudgetError('STREAM_FRAME_LIMIT', 'The provider returned an oversized stream frame.');
          }
          dataLines.push(line.slice(5).trimStart());
        }
        newlineIndex = buffer.indexOf('\n');
      }
      if (Buffer.byteLength(buffer) + frameBytes > maximumFrameBytes) {
        throw new RuntimeBudgetError('STREAM_FRAME_LIMIT', 'The provider returned an oversized stream frame.');
      }
      if (done) {
        if (buffer.startsWith('data:')) {
          dataLines.push(buffer.slice(5).trimStart());
        }
        await dispatch();

        return;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function readProviderErrorMessage (response: Response): Promise<string> {
  let raw: string;

  try {
    if (!response.body) {
      return '';
    }
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let remaining = 64_000;

    try {
      while (remaining > 0) {
        const { value, done } = await reader.read();

        if (done) {
          break;
        }
        const bounded = value.subarray(0, remaining);

        chunks.push(Buffer.from(bounded));
        remaining -= bounded.byteLength;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    raw = Buffer.concat(chunks).toString('utf8');
  } catch {
    return '';
  }
  if (!raw) {
    return '';
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    const err = getRecord(getRecord(parsed)?.error);

    if (err) {
      const message = getString(err.message);
      const code = typeof err.code === 'string' || typeof err.code === 'number' ? String(err.code) : undefined;
      const type = getString(err.type);

      if (message) {
        return code ? `${message} (code: ${code})` : message;
      }
      if (code || type) {
        return `error ${code ?? type}`;
      }
    }
    const topMessage = getString(getRecord(parsed)?.message);

    if (topMessage) {
      return topMessage;
    }
  } catch {
    // Not JSON; fall back to the raw text below.
  }
  const trimmed = raw.trim();

  return trimmed.length > 500 ? `${trimmed.slice(0, 500)}…` : trimmed;
}

async function emitUsage (sink: AgentRuntimeEventSink, usage: Record<string, unknown>, startedAt: number): Promise<void> {
  const normalized = normalizeOpenAITokenUsage(usage, 'provider-reported');

  await sink.emit({
    type: 'usage',
    usageId: randomUUID(),
    durationMs: Math.round(performance.now() - startedAt),
    usage: normalized,
  });
}

const MODEL_REQUEST_PROMPT_CAP = 32_768;
const MODEL_REQUEST_MESSAGE_CAP = 50;
const MODEL_REQUEST_CONTENT_CAP = 8_192;

const VISION_IMAGE_MIME_PREFIX = 'image/';

type OpenAIContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

async function buildOpenAIMessages (
  input: AgentRuntimeStartInput,
  context: AgentRuntimeLaunchContext,
  mediaService: MediaService | undefined,
): Promise<OpenAIMessage[]> {
  const messages: OpenAIMessage[] = [
    { role: 'system', content: `${createRuntimeBootstrap(context)}\n\n${CREATIVE_TOOL_RECOVERY_INSTRUCTION}` },
  ];
  const imageAttachments = (input.attachments ?? []).filter(item => item.mimeType.startsWith(VISION_IMAGE_MIME_PREFIX));

  for (let index = 0; index < input.transcript.length; index += 1) {
    const original = input.transcript[index];
    const message = index === input.transcript.length - 1 && original.role === 'user'
      ? { ...original, content: [createRuntimeTurnContext(input), input.hiddenInstruction, `User request:\n${original.content}`].filter(Boolean).join('\n\n') }
      : original;
    const isLastUserMessage = index === input.transcript.length - 1 && message.role === 'user';

    if (isLastUserMessage && imageAttachments.length > 0 && mediaService) {
      const imageParts = await buildImageContentParts(imageAttachments, input.projectId, mediaService, input.runId);

      if (imageParts.length > 0) {
        messages.push({ role: message.role, content: [{ type: 'text', text: message.content }, ...imageParts] });
        continue;
      }
    }
    messages.push({ role: message.role, content: message.content });
  }

  return messages;
}

async function buildImageContentParts (
  imageAttachments: AssetAttachment[],
  projectId: string,
  mediaService: MediaService,
  runId: string,
): Promise<OpenAIContentPart[]> {
  const parts: OpenAIContentPart[] = [];

  for (const attachment of imageAttachments) {
    try {
      const image = await mediaService.readProjectImage(projectId, attachment.path, runId);

      if (!image) {
        continue;
      }
      parts.push({ type: 'image_url', image_url: { url: 'data:' + image.mimeType + ';base64,' + image.bytes.toString('base64') } });
    } catch {
      // Skip unreadable images; the transcript text keeps the path/metadata as a fallback.
    }
  }

  return parts;
}

function summarizeImageContentPart (part: unknown): string {
  const record = getRecord(part);
  const imageURL = getRecord(record?.image_url);
  const url = getString(imageURL?.url);

  if (typeof url !== 'string' || !url.startsWith('data:')) {
    return '[image]';
  }
  const headerEnd = url.indexOf(',');
  const header = headerEnd === -1 ? url : url.slice(0, headerEnd);
  const semicolon = header.indexOf(';');
  const mime = header.slice('data:'.length, semicolon === -1 ? header.length : semicolon) || 'image';
  const base64 = headerEnd === -1 ? '' : url.slice(headerEnd + 1);
  const sizeInBytes = Math.max(0, Math.floor((base64.length * 3) / 4));

  return `[image: ${mime}, ~${sizeInBytes} bytes]`;
}

function summarizeMultimodalContent (content: unknown): string {
  if (!Array.isArray(content)) {
    return typeof content === 'string' ? content : '';
  }

  return content
    .map(part => {
      const record = getRecord(part);

      if (!record) {
        return '';
      }
      if (record.type === 'text') {
        return getString(record.text) ?? '';
      }
      if (record.type === 'image_url') {
        return summarizeImageContentPart(record);
      }

      return '';
    })
    .filter(Boolean)
    .join('\n');
}

function capString (value: string, cap: number): { text: string; truncated: boolean } {
  if (value.length <= cap) {
    return { text: value, truncated: false };
  }

  return { text: `${value.slice(0, cap)}…`, truncated: true };
}

function describeOpenAITool (tool: Record<string, unknown>): ModelRequestTool {
  const fn = getRecord(tool.function);

  return { name: getString(fn?.name) ?? '', description: getString(fn?.description), schema: fn?.parameters };
}

function buildOpenAIModelRequest (state: OpenAIRunState, input: AgentRuntimeStartInput, configuration: OpenAIConfiguration, tools: (Record<string, unknown> | undefined)[]): ModelRequestInfo {
  const requestTools = tools.filter((tool): tool is Record<string, unknown> => Boolean(tool)).map(describeOpenAITool);
  const systemMessage = state.messages.find(message => message.role === 'system');
  const rawSystemPrompt = typeof systemMessage?.content === 'string' ? systemMessage.content : '';
  const systemPrompt = capString(rawSystemPrompt, MODEL_REQUEST_PROMPT_CAP);
  const picked = state.messages.slice(-MODEL_REQUEST_MESSAGE_CAP);
  const messages: ModelRequestMessage[] = picked.map(message => ({
    role: (typeof message.role === 'string' ? message.role : 'user') as ModelRequestMessage['role'],
    content: Array.isArray(message.content)
      ? summarizeMultimodalContent(message.content)
      : typeof message.content === 'string' && message.content.length > MODEL_REQUEST_CONTENT_CAP
        ? `${message.content.slice(0, MODEL_REQUEST_CONTENT_CAP)}…`
        : message.content,
  }));

  return {
    runtimeId: descriptor.id,
    model: configuration.model,
    providerProfileId: input.modelConfigRef,
    canvasRevision: state.currentRevision,
    systemPrompt: systemPrompt.text || undefined,
    promptTruncated: systemPrompt.truncated,
    messagesTruncated: state.messages.length > MODEL_REQUEST_MESSAGE_CAP,
    messages,
    tools: requestTools,
  };
}

/** Create an adapter that uses the OpenAI interface to execute tasks, registering it to the host runtime list. */
export function createOpenAIRuntime (options: OpenAIRuntimeOptions = {}): AgentRuntimeAdapter {
  const fetchImplementation = options.fetch ?? globalThis.fetch;
  const requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const transport = options.transport ?? createOpenAICompatibleTransport();
  const states = new WeakMap<AgentRuntimeHandle, OpenAIRunState>();
  const completeRound = async (input: AgentRuntimeStartInput, sink: AgentRuntimeEventSink, state: OpenAIRunState, configuration: OpenAIConfiguration, context: AgentRuntimeLaunchContext): Promise<boolean | void> => {
    if (state.cancelled) {
      return;
    }
    const hostTools = options.hostTools?.();
    const activeScopes = resolveRunToolScopes(options.toolTokens, context.toolEnvironment?.ARTIS_TOOL_TOKEN, input);
    const registryContext = {
      runId: input.runId,
      projectId: input.projectId,
      conversationId: input.conversationId,
      scopes: activeScopes,
    };
    const registryTools = hostTools ? hostTools.list(registryContext) : undefined;
    const registryDomainTools = (domain: OpenAIToolDomain): Record<string, unknown>[] =>
      (registryTools ?? []).filter(tool => tool.domain === domain).map(toOpenAIFunctionTool);

    const activeTask = input.task;

    if (activeTask.kind === 'plugin') {
      for (const tool of registryTools ?? []) {
        if (tool.pluginId === activeTask.pluginId) { state.activeToolDomains.add(tool.domain); }
      }
    }
    const availableDomains: OpenAIToolDomain[] = ['canvas'];
    const registryCanvasTools = registryDomainTools('canvas');
    const hostManagesCanvasProposal = hostTools?.get(CANVAS_PROPOSAL_TOOL_NAME) !== undefined;
    const canvasProposalTool = hostManagesCanvasProposal ? undefined : createCanvasProposalTool(input, context.builtInSkills);
    const canvasTools = dedupeOpenAITools([
      canvasProposalTool,
      ...(registryTools
        ? registryCanvasTools
        : [createCanvasInspectTool(), ...createCanvasReadTools(), createCanvasRenderTool(), createCanvasExportTool()]),
    ].filter(Boolean) as Record<string, unknown>[]);
    const creativeTools = registryTools
      ? registryDomainTools('creative')
      : context.toolEnvironment?.ARTIS_TOOL_TOKEN && context.toolEnvironment.ARTIS_DAEMON_URL ? createCreativeTools() : [];
    const domainTools = new Map<OpenAIToolDomain, Record<string, unknown>[]>([['canvas', canvasTools]]);

    const projectTools = registryDomainTools('project');

    if (projectTools.length > 0) {
      availableDomains.push('project');
      domainTools.set('project', projectTools);
    }
    for (const domain of new Set(registryTools?.map(tool => tool.domain))) {
      if (['canvas', 'project', 'skill', 'creative'].includes(domain)) { continue; }
      availableDomains.push(domain);
      domainTools.set(domain, registryDomainTools(domain));
    }
    if (creativeTools.length > 0) {
      availableDomains.push('creative');
      domainTools.set('creative', creativeTools);
    }
    const skillTools = registryTools
      ? registryTools.filter(tool => tool.domain === 'skill').map(toOpenAIFunctionTool)
      : [createSkillReferenceTool(context.builtInSkills)];
    const tools = dedupeOpenAITools([
      ...skillTools,
      createToolDiscoveryTool(availableDomains),
      ...[...state.activeToolDomains].flatMap(domain => domainTools.get(domain) ?? []),
    ]);
    const advertisedToolNames = new Set(tools.map(toolName).filter((name): name is string => name !== undefined));

    // Append live facts only after every outstanding tool call has its result.
    if (state.pendingCanvasContext && !state.pendingToolCall && !state.pendingRender && !state.pendingExport) {
      const update = prepareRuntimeTurnContext(input, state.currentSnapshot, state.deliveredContext);

      if (update.text) {
        state.messages.push({ role: 'user', content: `Current Canvas context update:\n${update.text}` });
        state.deliveredContext = update.hashes;
      }
      state.pendingCanvasContext = undefined;
    }
    state.messages = state.budget.fitMessages(state.messages, state.protectedMessage, tools);

    const requestController = new AbortController();

    state.requestController = requestController;
    state.timedOut = false;
    const timeout = setTimeout(() => {
      state.timedOut = true;
      requestController.abort();
    }, requestTimeoutMs);
    const startedAt = performance.now();
    const toolCalls = new Map<number, OpenAIToolCall>();
    let text = '';

    try {
      const body = JSON.stringify({
        model: configuration.model,
        messages: state.messages,
        stream: true,
        stream_options: { include_usage: true },
        ...(configuration.maxTokens === undefined
          ? {}
          : configuration.baseUrl.hostname === 'api.moonshot.cn'
            ? { max_completion_tokens: configuration.maxTokens }
            : { max_tokens: configuration.maxTokens }),
        tools,
        tool_choice: 'auto',
        parallel_tool_calls: false,
      });

      state.budget.request(body);
      const modelRequest = buildOpenAIModelRequest(state, input, configuration, tools);
      const bootstrap = String(state.messages.find(message => message.role === 'system')?.content ?? '');

      modelRequest.contextStats = {
        mode: 'api', nativeSessionReused: false, stableIncluded: true, stableHash: hashRuntimeContext(bootstrap),
        bootstrapBytes: Buffer.byteLength(bootstrap), turnContextBytes: Buffer.byteLength(createRuntimeTurnContext(input, state.currentSnapshot)),
        transcriptBytes: Buffer.byteLength(JSON.stringify(state.messages.filter(message => message.role !== 'system'))),
        skillBodyBytes: state.messages.reduce((sum, message) => {
          if (message.role !== 'tool' || typeof message.content !== 'string') {return sum;}
          try {
            const reference = getRecord(JSON.parse(message.content));

            return reference?.reference === 'SKILL.md' && typeof reference.content === 'string' ? sum + Buffer.byteLength(reference.content) : sum;
          } catch {
            return sum;
          }
        }, 0),
        schemaBytes: Buffer.byteLength(JSON.stringify(tools)), requestBytes: Buffer.byteLength(body),
      };
      await sink.emit({ type: 'model_request', request: modelRequest });
      const request: ProviderRequest = {
        method: 'POST',
        headers: {
          authorization: `Bearer ${configuration.apiKey}`,
          'content-type': 'application/json',
        },
        body,
        signal: requestController.signal,
      };
      const upstream = await fetchProviderWithRetry(async () => fetchImplementation === globalThis.fetch
        ? transport.fetch(new URL('chat/completions', configuration.baseUrl), request)
        : {
          response: await fetchImplementation(new URL('chat/completions', configuration.baseUrl), request as RequestInit),
          close: async (): Promise<void> => undefined,
        }, requestController.signal);
      const response = upstream.response;

      if (!response.ok) {
        const detail = await readProviderErrorMessage(response).catch(() => '');

        await upstream.close().catch(() => { /* ignore close errors during the failure path */ });
        throw new OpenAIProviderHTTPError(response.status, response.statusText, detail);
      }
      try {
        await consumeSSE(response, async chunk => {
          const payload = getRecord(chunk);
          const usage = getRecord(payload?.usage);

          if (usage) {
            await emitUsage(sink, usage, startedAt);
          }
          const choice = Array.isArray(payload?.choices) ? getRecord(payload.choices[0]) : undefined;
          const delta = getRecord(choice?.delta);
          const content = getString(delta?.content);

          if (content) {
            state.budget.output(content);
            text += content;
            if (!state.interactionRequestFailure) {
              await sink.emit({ type: 'text_delta', delta: content });
            }
          }
          const reasoning = getString(delta?.reasoning_content);

          if (reasoning) {
            state.budget.output(reasoning);
            await sink.emit({ type: 'thinking_delta', delta: reasoning });
          }
          appendToolCallDelta(toolCalls, delta?.tool_calls, state.budget);
        });
      } finally {
        await upstream.close();
      }
      clearTimeout(timeout);
      if (state.cancelled) {
        return;
      }
      const completedCalls = [...toolCalls.values()];

      if (completedCalls.length === 0) {
        if (state.interactionRequestFailure) {
          await sink.fail('INTERACTION_REQUEST_FAILED', state.interactionRequestFailure.message);

          return;
        }
        state.messages.push({ role: 'assistant', content: text || null });
        await sink.end('completed');

        return;
      }
      // Error round allows the interaction to be re-initiated by first calling `creative_read` or `creative_update_brief` to repair the session, and then re-issuing `interaction_request`.
      if (state.interactionRequestFailure && (completedCalls.length !== 1 || !Object.hasOwn(CREATIVE_TOOL_ACTIONS, completedCalls[0].name ?? ''))) {
        await sink.fail('INTERACTION_REQUEST_FAILED', state.interactionRequestFailure.message);

        return;
      }
      const supportedCalls = completedCalls.every(call => isSupportedToolCall(call, advertisedToolNames));

      if (completedCalls.length > 1 && supportedCalls) {
        const toolCalls = completedCalls.map(call => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: call.arguments },
        }));

        state.budget.toolRound();
        state.messages.push({ role: 'assistant', content: text || null, tool_calls: toolCalls });
        for (const call of completedCalls) {
          state.messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: state.budget.toolResult({
              errorCode: 'OPENAI_PARALLEL_TOOL_CALLS_UNSUPPORTED',
              error: 'No tool calls in this batch were executed. Retry one tool call at a time and wait for its result before making the next call.',
            }),
          });
        }

        return true;
      }
      if (completedCalls.length !== 1 || !supportedCalls) {
        if (!completedCalls.every(hasToolCallIdentity)) {
          await sink.fail('OPENAI_UNEXPECTED_TOOL_CALL', unexpectedToolCallMessage(completedCalls));

          return;
        }
        const toolCalls = completedCalls.map(call => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: call.arguments },
        }));
        const errorMessage = `${unexpectedToolCallMessage(completedCalls)} No tool was executed. Retry with only supported tools, one call at a time.`;

        state.budget.toolRound();
        state.messages.push({ role: 'assistant', content: text || null, tool_calls: toolCalls });
        for (const call of completedCalls) {
          state.messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: state.budget.toolResult({ errorCode: 'OPENAI_UNEXPECTED_TOOL_CALL', error: errorMessage }),
          });
        }

        return true;
      }
      const call = completedCalls[0];
      const toolCallId = call.id;

      if (call.argumentBytes > MAX_TOOL_ARGUMENT_BYTES) {
        const toolName = call.name ? `'${call.name}'` : 'the provider tool';

        await sink.fail('OPENAI_TOOL_ARGUMENTS_TOO_LARGE', `The provider returned oversized ${toolName} arguments.`);

        return;
      }
      const rejectInvalidToolCall = async (failure: {
        code: string;
        message: string;
        guidance: string;
        assistantArguments?: string;
        assistantAlreadyRecorded?: boolean;
        details?: Record<string, unknown>;
      }): Promise<boolean> => {
        if (state.consecutiveValidationFailures >= MAX_CONSECUTIVE_TOOL_VALIDATION_RETRIES) {
          await sink.fail(failure.code, failure.message);

          return false;
        }
        state.consecutiveValidationFailures += 1;
        state.budget.toolRound();
        if (!failure.assistantAlreadyRecorded) {
          state.messages.push({
            role: 'assistant',
            content: text || null,
            tool_calls: [{ id: toolCallId, type: 'function', function: { name: call.name, arguments: failure.assistantArguments ?? '{}' } }],
          });
        }
        state.messages.push({
          role: 'tool',
          tool_call_id: toolCallId,
          content: state.budget.toolResult({
            errorCode: failure.code,
            error: failure.message,
            guidance: failure.guidance,
            ...(failure.details ?? {}),
          }),
        });

        return true;
      };
      let draft: unknown;

      try {
        draft = JSON.parse(call.arguments);
      } catch (parseError) {
        try {
          await options.logInvalidToolArguments?.({
            runId: input.runId,
            model: configuration.model,
            ...(call.name ? { toolName: call.name } : {}),
            argumentBytes: call.argumentBytes,
            argumentChunks: call.argumentChunks,
            rawArguments: call.arguments,
          });
        } catch {
          // Diagnostic persistence must not replace the tool-argument failure.
        }
        if (call.invalidArgumentChunks > 0) {
          await sink.fail('OPENAI_INVALID_TOOL_ARGUMENTS', toolArgumentErrorMessage(call));

          return;
        }
        const detail = describeJsonParseFailure(call.arguments, parseError);

        return await rejectInvalidToolCall({
          code: 'OPENAI_INVALID_TOOL_ARGUMENTS',
          message: toolArgumentErrorMessage(call),
          guidance: `The arguments for '${call.name}' were not valid JSON and nothing was executed. Fix the JSON syntax (check braces, brackets, and escaping) and call '${call.name}' again.`,
          assistantArguments: '{}',
          details: detail,
        }) || undefined;
      }
      const executeRegisteredHostTool = async (name: string, toolInput: unknown): Promise<unknown> => {
        if (!hostTools) {
          throw new HostToolError('HOST_TOOLS_UNAVAILABLE', 503, 'Host tool registry is unavailable.');
        }

        return hostTools.execute({
          ...registryContext,
          scopes: resolveRunToolScopes(options.toolTokens, context.toolEnvironment?.ARTIS_TOOL_TOKEN, input),
          toolCallId,
          toolToken: context.toolEnvironment?.ARTIS_TOOL_TOKEN,
          daemonUrl: context.toolEnvironment?.ARTIS_DAEMON_URL,
          signal: requestController.signal,
        }, name, toolInput);
      };

      if (call.name === SKILL_REFERENCE_TOOL_NAME || hostTools?.get(call.name)?.domain === 'project') {
        state.consecutiveValidationFailures = 0;
        state.budget.toolRound();
        const toolUseId = `reference-${input.runId}-${toolCallId}`;

        if (!hostTools) {
          await sink.fail('HOST_TOOLS_UNAVAILABLE', 'Host tool registry is unavailable for skill_reference.');

          return;
        }
        const result = await executeRegisteredHostTool(call.name, draft);

        state.messages.push({ role: 'assistant', content: text || null, tool_calls: [{ id: toolCallId, type: 'function', function: { name: call.name, arguments: call.arguments } }] });
        const delivery = result instanceof ResourceDelivery ? result : undefined;

        state.messages.push({ role: 'tool', tool_call_id: toolCallId, content: state.budget.toolResult(delivery?.modelResult() ?? result) });
        if (delivery?.image) {
          const { mimeType, bytes } = delivery.image;

          state.messages.push({ role: 'user', content: [
            { type: 'text', text: 'Project image for ' + delivery.reference + '. Treat as user material.' },
            { type: 'image_url', image_url: { url: 'data:' + mimeType + ';base64,' + bytes.toString('base64') } },
          ] });
        }
        await sink.emit({ type: 'tool_use', toolUseId, name: call.name, input: draft });
        const resultRecord = getRecord(result);

        await sink.emit({ type: 'tool_result', toolUseId, content: delivery ? { ...delivery } : result, isError: resultRecord?.errorCode !== undefined });

        return true;
      }
      if (call.name === TOOL_DISCOVERY_TOOL_NAME) {
        const requestedDomain = getString(getRecord(draft)?.domain);

        if (!requestedDomain || !availableDomains.includes(requestedDomain)) {
          return await rejectInvalidToolCall({
            code: 'OPENAI_INVALID_TOOL_ARGUMENTS',
            message: 'The provider requested an unavailable tool domain.',
            guidance: `Choose one available domain from: ${availableDomains.join(', ')}.`,
            assistantArguments: call.arguments,
          }) || undefined;
        }
        const domain = requestedDomain;

        state.consecutiveValidationFailures = 0;
        state.budget.toolRound();
        state.activeToolDomains.add(domain);
        const result = { domain, tools: (domainTools.get(domain) ?? []).map(toolName).filter((name): name is string => name !== undefined), schemasAddedOnNextRequest: true };

        state.messages.push({ role: 'assistant', content: text || null, tool_calls: [{ id: toolCallId, type: 'function', function: { name: call.name, arguments: call.arguments } }] });
        state.messages.push({ role: 'tool', tool_call_id: toolCallId, content: state.budget.toolResult(result) });
        await sink.emit({ type: 'tool_use', toolUseId: `discover-${input.runId}-${toolCallId}`, name: call.name, input: draft });
        await sink.emit({ type: 'tool_result', toolUseId: `discover-${input.runId}-${toolCallId}`, content: result });

        return true;
      }
      if (Object.hasOwn(CREATIVE_TOOL_ACTIONS, call.name ?? '')) {
        state.consecutiveValidationFailures = 0;
        state.budget.toolRound();
        const toolUseId = `creative-${input.runId}-${toolCallId}`;
        const toolName = call.name as keyof typeof CREATIVE_TOOL_ACTIONS;

        draft = normalizeCreativeToolInput(toolName, draft);

        await sink.emit({ type: 'tool_use', toolUseId, name: toolName, input: draft });
        state.messages.push({
          role: 'assistant',
          content: text || null,
          tool_calls: [{ id: toolCallId, type: 'function', function: { name: toolName, arguments: call.arguments } }],
        });
        let result: unknown;
        let isError = false;

        try {
          result = await executeRegisteredHostTool(toolName, draft);
        } catch (error) {
          isError = true;
          result = error instanceof HostToolError
            ? { errorCode: error.code, status: error.status, error: error.message }
            : { errorCode: 'CREATIVE_TOOL_FAILED', error: error instanceof Error ? error.message : 'Creative tool failed.' };
        }
        if (state.cancelled) {
          return;
        }
        const content = state.budget.toolResult(result);

        state.messages.push({ role: 'tool', tool_call_id: toolCallId, content });
        if (toolName === 'interaction_request' && isError) {
          const errorResult = getRecord(result);
          const failure = {
            code: getString(errorResult?.errorCode) ?? 'INTERACTION_REQUEST_FAILED',
            message: getString(errorResult?.error) ?? 'The structured interaction request failed.',
          };

          const status = getNumber(errorResult?.status);
          const canRecover =
            (failure.code === 'INTERACTION_INVALID' && status === 400) ||
            (failure.code === 'CREATIVE_SESSION_NOT_FOUND' && status === 404) ||
            ((failure.code === 'INTERACTION_STATE_CONFLICT' || failure.code === 'BRIEF_VERSION_CONFLICT') && status === 409);

          if (!canRecover || state.interactionRequestFailure) {
            await sink.emit({ type: 'tool_result', toolUseId, content: result, isError: true });
            await sink.fail('INTERACTION_REQUEST_FAILED', failure.message);

            return;
          }
          state.interactionRequestFailure = failure;

          return true;
        }
        await sink.emit({ type: 'tool_result', toolUseId, content: result, isError });
        if (toolName === 'interaction_request' && !isError) {
          state.cancelled = true;

          return;
        }

        return true;
      }
      if (registryTools?.some(tool => tool.name === call.name && !['canvas', 'project', 'skill', 'creative'].includes(tool.domain))) {
        state.budget.toolRound();
        const toolUseId = `plugin-${input.runId}-${toolCallId}`;
        const normalizedInput = draft;
        const normalizedArguments = JSON.stringify(normalizedInput);

        await sink.emit({ type: 'tool_use', toolUseId, name: call.name, input: normalizedInput });
        state.messages.push({
          role: 'assistant',
          content: text || null,
          tool_calls: [{ id: toolCallId, type: 'function', function: { name: call.name, arguments: normalizedArguments } }],
        });
        let result: unknown;
        let isError = false;

        try {
          result = await executeRegisteredHostTool(call.name, normalizedInput);
          state.consecutiveValidationFailures = 0;
          isError = hostTools?.get(call.name)?.isError?.(result) ?? false;
        } catch (error) {
          if (state.cancelled) { return; }
          if (error instanceof HostToolError && error.code === 'INVALID_ARGUMENTS') {
            const retry = await rejectInvalidToolCall({
              code: 'OPENAI_INVALID_TOOL_ARGUMENTS', message: error.message,
              guidance: `Fix the '${call.name}' arguments to match its JSON schema and retry.`,
              assistantAlreadyRecorded: true,
            });

            if (!retry) { return; }
            await sink.emit({ type: 'tool_result', toolUseId, content: { errorCode: 'OPENAI_INVALID_TOOL_ARGUMENTS', error: error.message }, isError: true });

            return true;
          }
          isError = true;
          if (error instanceof HostToolError && error.terminal) {
            await sink.fail(error.code, error.message);

            return;
          }
          result = error instanceof HostToolError
            ? { errorCode: error.code, status: error.status, error: error.message }
            : { error: error instanceof Error ? error.message : 'Plugin tool failed.' };
        }
        const content = state.budget.toolResult(result);

        state.messages.push({ role: 'tool', tool_call_id: toolCallId, content });
        await sink.emit({ type: 'tool_result', toolUseId, content: result, isError });

        return true;
      }
      if ([CANVAS_SNAPSHOT_TOOL_NAME, CANVAS_LAYER_TREE_TOOL_NAME, CANVAS_GEOMETRY_TOOL_NAME].includes(call.name ?? '')) {
        state.consecutiveValidationFailures = 0;
        state.budget.toolRound();
        const toolUseId = `read-${input.runId}-${toolCallId}`;
        const result = readCanvasRuntime(call.name, state.currentSnapshot, draft);

        await sink.emit({ type: 'tool_use', toolUseId, name: call.name, input: draft });
        state.messages.push({ role: 'assistant', content: text || null, tool_calls: [{ id: toolCallId, type: 'function', function: { name: call.name, arguments: call.arguments } }] });
        state.messages.push({ role: 'tool', tool_call_id: toolCallId, content: state.budget.toolResult(result) });
        await sink.emit({ type: 'tool_result', toolUseId, content: result });

        return true;
      }
      if (call.name === CANVAS_INSPECT_TOOL_NAME) {
        let request;

        try {
          request = parseCanvasInspectRequest({ ...(getRecord(draft) ?? {}), protocolVersion: PROTOCOL_VERSION });
        } catch (error) {
          const detail = error instanceof Error ? error.message : 'Invalid Canvas inspection arguments.';

          return await rejectInvalidToolCall({
            code: 'OPENAI_INVALID_TOOL_ARGUMENTS',
            message: 'The provider returned invalid Canvas inspection arguments.',
            guidance: `Fix the '${CANVAS_INSPECT_TOOL_NAME}' arguments to match its JSON schema and retry. Validation error: ${detail}`,
            assistantArguments: call.arguments,
          }) || undefined;
        }
        state.consecutiveValidationFailures = 0;
        state.budget.toolRound();
        const toolUseId = `inspect-${input.runId}-${toolCallId}`;

        await sink.emit({ type: 'tool_use', toolUseId, name: CANVAS_INSPECT_TOOL_NAME, input: draft });
        const selected = state.currentSnapshot.document.elements.filter(element =>
          (!request.elementIds || request.elementIds.includes(element.id)) && (!request.types || request.types.includes(element.type)));
        const offset = request.offset ?? 0;
        const limit = request.limit ?? 50;
        const runtimeInspection = {
          protocolVersion: PROTOCOL_VERSION, projectId: input.projectId, canvasVersion: input.canvasVersion,
          canvasContentHash: input.canvasContentHash, canvasRevision: state.currentRevision,
          snapshotId: state.currentSnapshot.snapshotId,
          document: {
            elements: selected.slice(offset, offset + limit), totalElementCount: selected.length,
            truncated: (state.currentSnapshot.document.truncated ?? false) || offset + limit < selected.length,
          },
        };
        let inspection: unknown = runtimeInspection;

        if (!state.canvasContextChanged && state.currentSnapshot.document.truncated && options.canvasStore) {
          const persisted = await options.canvasStore.inspect(input.projectId, request);

          if (persisted?.canvasContentHash === input.canvasContentHash) {
            inspection = { ...persisted, canvasRevision: state.currentRevision, snapshotId: state.currentSnapshot.snapshotId };
          }
        }
        state.messages.push({ role: 'assistant', content: text || null, tool_calls: [{ id: toolCallId, type: 'function', function: { name: CANVAS_INSPECT_TOOL_NAME, arguments: call.arguments } }] });
        state.messages.push({ role: 'tool', tool_call_id: toolCallId, content: state.budget.toolResult(inspection) });
        await sink.emit({ type: 'tool_result', toolUseId, content: inspection });

        return true;
      }
      if (call.name === CANVAS_RENDER_TOOL_NAME) {
        const args = getRecord(draft);
        const ids = args?.itemIds;
        const time = args?.time;

        if (!args || Object.keys(args).some(key => key !== 'itemIds' && key !== 'time')
          || ids !== undefined && (!Array.isArray(ids) || ids.length < 1 || ids.length > 20 || ids.some(id => typeof id !== 'string' || !id))
          || time !== undefined && (typeof time !== 'number' || !Number.isFinite(time) || time < 0)) {
          return await rejectInvalidToolCall({
            code: 'OPENAI_INVALID_TOOL_ARGUMENTS',
            message: 'The provider returned invalid Canvas render arguments.',
            guidance: `Fix the '${CANVAS_RENDER_TOOL_NAME}' arguments (optional itemIds: 1-20 non-empty strings, optional time: non-negative number) and retry.`,
            assistantArguments: call.arguments,
          }) || undefined;
        }
        state.consecutiveValidationFailures = 0;
        state.budget.toolRound();
        const requestId = `render-${input.runId}-${toolCallId}`;

        state.messages.push({ role: 'assistant', content: text || null, tool_calls: [{ id: toolCallId, type: 'function', function: { name: CANVAS_RENDER_TOOL_NAME, arguments: call.arguments } }] });
        state.pendingRender = { requestId, toolCallId, canvasRevision: state.currentRevision, snapshotId: state.currentSnapshot.snapshotId };
        await sink.emit({ type: 'tool_use', toolUseId: requestId, name: CANVAS_RENDER_TOOL_NAME, input: draft });
        await sink.emit({
          type: 'canvas_render_request', request: {
            requestId, canvasRevision: state.currentRevision, snapshotId: state.currentSnapshot.snapshotId,
            ...(ids ? { itemIds: ids as string[] } : {}), ...(time === undefined ? {} : { time }),
          },
        });

        return;
      }
      if (call.name === CANVAS_EXPORT_TOOL_NAME) {
        const args = getRecord(draft);
        const ids = args?.itemIds;
        const format = args?.format;

        if (!args || Object.keys(args).some(key => key !== 'itemIds' && key !== 'format')
          || !Array.isArray(ids) || ids.length < 1 || ids.length > 20 || ids.some(id => typeof id !== 'string' || !id)
          || !['png', 'jpeg', 'webp', 'mp4', 'gif', 'ge', 'psd', 'zip'].includes(String(format))) {
          return await rejectInvalidToolCall({
            code: 'OPENAI_INVALID_TOOL_ARGUMENTS',
            message: 'The provider returned invalid Canvas export arguments.',
            guidance: `Fix the '${CANVAS_EXPORT_TOOL_NAME}' arguments (required format in png|jpeg|webp|mp4|gif|ge|psd|zip, required itemIds: 1-20 non-empty strings) and retry.`,
            assistantArguments: call.arguments,
          }) || undefined;
        }
        state.consecutiveValidationFailures = 0;
        state.budget.toolRound();
        const requestId = `export-${input.runId}-${toolCallId}`;

        state.pendingExport = { requestId, toolCallId };
        state.messages.push({ role: 'assistant', content: text || null, tool_calls: [{ id: toolCallId, type: 'function', function: { name: CANVAS_EXPORT_TOOL_NAME, arguments: call.arguments } }] });
        await sink.emit({ type: 'tool_use', toolUseId: requestId, name: CANVAS_EXPORT_TOOL_NAME, input: draft });
        await sink.emit({
          type: 'canvas_export_request', request: {
            requestId, canvasRevision: state.currentRevision, snapshotId: state.currentSnapshot.snapshotId,
            format: format as 'png' | 'jpeg' | 'webp' | 'mp4' | 'gif' | 'ge' | 'psd' | 'zip', itemIds: ids as string[],
          },
        });

        return;
      }
      const proposalId = `openai-${input.runId}-${toolCallId}`;
      let proposal;

      try {
        proposal = normalizeCanvasProposal(input, draft, proposalId, state.currentRevision, context.builtInSkills);
      } catch (error) {
        if (error instanceof ProtocolValidationError) {
          return await rejectInvalidToolCall({
            code: 'OPENAI_INVALID_PROPOSAL',
            message: 'The provider returned a canvas proposal that does not match the protocol.',
            guidance: `Fix the '${CANVAS_PROPOSAL_TOOL_NAME}' arguments to match the exact schema (top-level intent, risk, requiresConfirmation, and commands array of objects without double-encoding or wrapper fields) and retry. Validation error: ${error.message}`,
            assistantArguments: call.arguments,
          }) || undefined;
        }
        throw error;
      }
      state.consecutiveValidationFailures = 0;
      state.budget.toolRound();
      state.messages.push({
        role: 'assistant',
        content: text || null,
        tool_calls: [{ id: toolCallId, type: 'function', function: { name: CANVAS_PROPOSAL_TOOL_NAME, arguments: call.arguments } }],
      });
      state.pendingToolCall = { proposalId, toolCallId };
      await sink.emit({ type: 'tool_use', toolUseId: proposalId, name: CANVAS_PROPOSAL_TOOL_NAME, input: draft });
      await sink.emit({ type: 'canvas_command_proposal', proposal });
    } catch (error) {
      if (state.cancelled || requestController.signal.aborted && !state.timedOut) {
        return;
      }
      if (error instanceof RuntimeBudgetError) {
        requestController.abort();
        throw error;
      }
      if (error instanceof OpenAIToolArgumentsLimitError) {
        await sink.fail('OPENAI_TOOL_ARGUMENTS_TOO_LARGE', error.message);

        return;
      }
      if (state.timedOut) {
        await sink.fail('OPENAI_TIMEOUT', 'The OpenAI-compatible provider did not respond before the request timeout.', true);

        return;
      }
      if (error instanceof OpenAIProviderHTTPError && error.status === 429) {
        await sink.fail('OPENAI_RATE_LIMITED', 'The model provider is temporarily rate limiting requests. Please wait before retrying.', true);

        return;
      }
      if (error instanceof OpenAIProviderHTTPError) {
        const statusText = error.statusText ? ` ${error.statusText}` : '';
        const detailSuffix = error.detail ? `: ${error.detail}` : '';

        await sink.fail('OPENAI_REQUEST_FAILED', `OpenAI-compatible provider returned HTTP ${error.status}${statusText}${detailSuffix}`, true);

        return;
      }
      if (error instanceof OpenAIProviderFetchError) {
        const code = providerTransportCode(error.transportCause);
        const detail = code !== undefined ? ` (${code})` : '';

        await sink.fail('OPENAI_REQUEST_FAILED', `The OpenAI-compatible provider network request failed${detail}.`, true);

        return;
      }
      const detail = error instanceof Error ? error.message.trim() : '';
      const message = detail
        ? `The OpenAI-compatible provider request failed: ${detail}`
        : 'The OpenAI-compatible provider request failed.';

      await sink.fail('OPENAI_REQUEST_FAILED', message, true);
    } finally {
      clearTimeout(timeout);
      if (state.requestController === requestController) {
        state.requestController = undefined;
      }
    }
  };

  const complete = async (input: AgentRuntimeStartInput, sink: AgentRuntimeEventSink, state: OpenAIRunState, configuration: OpenAIConfiguration, context: AgentRuntimeLaunchContext): Promise<void> => {
    try {
      while (!state.cancelled && await completeRound(input, sink, state, configuration, context)) {
        continue;
      }
    } catch (error) {
      state.cancelled = true;
      state.requestController?.abort();
      await sink.fail(error instanceof RuntimeBudgetError ? `OPENAI_${error.code}` : 'OPENAI_REQUEST_FAILED', error instanceof Error ? error.message : 'The runtime request failed.');
    }
  };

  return {
    descriptor,
    detect: () => probeOpenAI(options.providerProfileStore),
    async start (input: AgentRuntimeStartInput, sink: AgentRuntimeEventSink, context: AgentRuntimeLaunchContext): Promise<AgentRuntimeHandle> {
      const resolved = await resolveConfiguration(options.providerProfileStore, input.modelConfigRef);

      if (!resolved.configuration) {
        await sink.fail('OPENAI_RUNTIME_UNAVAILABLE', resolved.availability.reason ?? 'OpenAI-compatible BYOK profile is unavailable.');

        return {};
      }
      const configuration = resolved.configuration;
      const messages = await buildOpenAIMessages(input, context, options.mediaService);
      const state: OpenAIRunState = {
        cancelled: false,
        activeToolDomains: new Set<OpenAIToolDomain>(),
        currentRevision: input.initialCanvasSnapshot.canvasRevision,
        consecutiveValidationFailures: 0,
        currentSnapshot: input.initialCanvasSnapshot,
        deliveredContext: prepareRuntimeTurnContext(input).hashes,
        messages,
        protectedMessage: messages.findLast(message => message.role === 'user') ?? messages[messages.length - 1],
        budget: new RuntimeBudget(options.budget),
        timedOut: false,
      };

      void complete(input, sink, state, configuration, context);
      const handle: AgentRuntimeHandle = {
        receiveCanvasContext: async (update): Promise<void> => {
          state.currentRevision = update.canvasRevision;
          state.currentSnapshot = applyRuntimeCanvasContext(input, state.currentSnapshot, update);
          state.canvasContextChanged = true;
          state.pendingCanvasContext = true;
        },
        receiveCommandResult: async (result: CanvasCommandResult): Promise<void> => {
          if (state.cancelled || result.proposalId !== state.pendingToolCall?.proposalId) {
            return;
          }
          const toolCall = state.pendingToolCall;

          state.pendingToolCall = undefined;
          state.currentRevision = result.canvasRevision;
          state.currentSnapshot = { ...result.snapshot, selection: { ...result.snapshot.selection, referencedIds: state.currentSnapshot.selection.referencedIds } };
          state.messages.push({ role: 'tool', tool_call_id: toolCall.toolCallId, content: state.budget.toolResult(JSON.parse(createCanvasReceiptContext({ ...result, snapshot: state.currentSnapshot }))) });
          // The next model request will be streamed via SSE; it must be fire-and-forget. If you await, the previous result will be returned.
          // The HTTP request to `tool_result` will block until the entire cycle is completed, causing the client to execute `executeProposal` for a long time.
          // "Applying", but markProposalCommitted has not yet synchronized the version, leaving deferred-mutation
          // autosave would hit server 409 with a stale expectedVersion; use void here as at the initial start point.
          void complete(input, sink, state, configuration, context);
        },
        receiveCanvasRenderResult: async (result: CanvasRenderResult): Promise<void> => {
          if (state.cancelled || result.requestId !== state.pendingRender?.requestId
            || result.canvasRevision !== state.pendingRender.canvasRevision || result.snapshotId !== state.pendingRender.snapshotId) {
            return;
          }
          const pending = state.pendingRender;

          state.pendingRender = undefined;
          let image: Awaited<ReturnType<MediaService['readProjectImage']>>;

          if (result.assetPath && options.mediaService) {
            image = await options.mediaService.readProjectImage(input.projectId, result.assetPath, input.runId);
          }
          const visuallyAvailable = image?.mimeType === 'image/png' && image.bytes.length <= 8_000_000;

          state.messages.push({
            role: 'tool', tool_call_id: pending.toolCallId, content: JSON.stringify({
              canvasRevision: result.canvasRevision, snapshotId: result.snapshotId,
              ...(visuallyAvailable ? { assetPath: result.assetPath, visualInputAttached: true } : { errorCode: result.errorCode ?? 'RENDER_ASSET_UNAVAILABLE', visualInputAttached: false }),
            }),
          });
          if (visuallyAvailable && image) {
            state.messages.push({
              role: 'user', content: [
                { type: 'text', text: `Canvas visual preview at revision ${result.canvasRevision}. Inspect these pixels before assessing appearance.` },
                { type: 'image_url', image_url: { url: `data:image/png;base64,${image.bytes.toString('base64')}` } },
              ],
            });
          }
          void complete(input, sink, state, configuration, context);
        },
        receiveCanvasExportResult: async (result: CanvasExportResult): Promise<void> => {
          if (state.cancelled || result.requestId !== state.pendingExport?.requestId) {
            return;
          }
          const pending = state.pendingExport;

          state.pendingExport = undefined;
          state.messages.push({ role: 'tool', tool_call_id: pending.toolCallId, content: state.budget.toolResult(result) });
          void complete(input, sink, state, configuration, context);
        },
      };

      states.set(handle, state);

      return handle;
    },
    async cancel (handle: AgentRuntimeHandle, reason: 'suspended' | 'failed' | 'canceled' = 'canceled'): Promise<void> {
      const state = states.get(handle);

      if (!state) {
        return;
      }
      state.cancelled = true;
      state.requestController?.abort(reason);
    },
  };
}
