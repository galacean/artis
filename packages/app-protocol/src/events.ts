import type { CanvasCommandProposal, PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { MediaTaskRecord } from './media';
import type { InteractionRequest, InteractionState } from './interaction';

/** Token usage statistics for a single model call or task. */
export type TokenUsage = {
  unit?: 'tokens';
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  inputDetails?: TokenUsageDetails;
  outputDetails?: TokenUsageDetails;
  source?: 'provider-reported' | 'runtime-reported';
}

/** The disaggregated token usage provided by the model service provider. */
export type TokenUsageDetails = {
  textTokens?: number;
  imageTokens?: number;
  audioTokens?: number;
  videoTokens?: number;
  cachedTokens?: number;
}

/** Retrieve a paginated list of task events by event ID, using `nextAfterEventId` to request the next page. */
export type RunEventPage = {
  events: RunSSEEvent[];
  nextAfterEventId?: number;
}

/** A message from a model request should be faithful to the role and original content. */
export type ModelRequestMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content: unknown }

/** Follow the tool name, description, and parameter mode provided by the model. */
export type ModelRequestTool = { name: string; description?: string; schema?: unknown }

/** The context size submitted by the application, measured in UTF-8 bytes, cannot be used to estimate the token consumption by the model. */
export type RuntimeContextStats = {
  mode: 'seed' | 'resume' | 'update' | 'receipt' | 'reseed' | 'api';
  resumeInvalidationReason?: string;
  nativeSessionReused: boolean;
  stableIncluded: boolean;
  stableHash: string;
  bootstrapBytes: number;
  turnContextBytes: number;
  transcriptBytes: number;
  skillBodyBytes: number;
  schemaBytes: number;
  requestBytes: number;
}

/** Request information used to display and diagnose a model invocation. */
export type ModelRequestInfo = {
  runtimeId: string;
  model?: string;
  reasoning?: string;
  providerProfileId?: string;
  canvasRevision?: number;
  systemPrompt?: string;
  prompt?: string;
  promptTruncated?: boolean;
  messagesTruncated?: boolean;
  messages?: ModelRequestMessage[];
  tools?: ModelRequestTool[];
  contextStats?: RuntimeContextStats;
}

/** Request the host to render the specified canvas version. */
export type CanvasRenderRequest = {
  requestId: string;
  canvasRevision: number;
  snapshotId: string;
  background?: boolean;
  itemIds?: string[];
  time?: number;
}

/** Hosted image information returned after the host renders. */
export type CanvasRenderResult = {
  requestId: string;
  canvasRevision: number;
  snapshotId: string;
  /** Preview reference valid only within the current task. */
  assetPath?: string;
  workspacePath?: string;
  workspaceError?: string;
  errorCode?: string;
}

/** The target file formats supported by the canvas export request. */
export type CanvasExportFormat = 'png' | 'jpeg' | 'webp' | 'mp4' | 'gif' | 'ge' | 'psd' | 'zip'

/** Request the elements from the specified snapshot, with the result associated by the `requestId`. */
export type CanvasExportRequest = {
  requestId: string;
  canvasRevision: number;
  snapshotId: string;
  format: CanvasExportFormat;
  itemIds: string[];
}

/** The product information usable for the task after the canvas is exported. */
export type CanvasExportResult = {
  workspacePath?: string;
  workspaceError?: string;
  requestId: string;
  canvasRevision: number;
  snapshotId: string;
  asset?: { path: string; fileName: string; mimeType: string; size: number };
  errorCode?: string;
}

/** Business events within the task flow. Based on the type, messages, tool calls, interactions, and work results. */
export type AgentRunEventPayload =
  | { type: 'text_delta'; delta: string }
  | { type: 'thinking_delta'; delta: string }
  | { type: 'tool_use'; toolUseId: string; name: string; input: unknown }
  | { type: 'canvas_command_proposal'; proposal: CanvasCommandProposal }
  | { type: 'plugin_check_request'; requestId: string }
  | { type: 'canvas_render_request'; request: CanvasRenderRequest }
  | { type: 'canvas_export_request'; request: CanvasExportRequest }
  | { type: 'tool_result'; toolUseId: string; content: unknown; isError?: boolean }
  | { type: 'media_task'; task: MediaTaskRecord; workflowId?: string }
  | { type: 'work_results'; results: WorkResults }
  | { type: 'interaction_requested'; interaction: InteractionRequest }
  | { type: 'interaction_resolved'; interactionId: string; interactionVersion: number; state: Exclude<InteractionState, 'pending'>; responseId?: string }
  | { type: 'creative_session_updated'; sessionId: string; briefVersion: number; state: string; pendingInteractionId?: string }
  | { type: 'plugin'; pluginId: string; version: number; name: string; summary: string; data: Record<string, unknown> }
  | { type: 'status'; status: string; message?: string }
  | { type: 'usage'; usageId?: string; durationMs?: number; usage?: TokenUsage }
  | { type: 'model_request'; request: ModelRequestInfo }

/** A single message in the task event stream is tracked by `eventId` and read by `type`. */
export type RunSSEEvent =
  | {
    protocolVersion: typeof PROTOCOL_VERSION;
    eventId: number;
    occurredAt: string;
    runId: string;
    type: 'start';
    payload: { conversationId: string; runtimeId: string };
  }
  | {
    protocolVersion: typeof PROTOCOL_VERSION;
    eventId: number;
    occurredAt: string;
    runId: string;
    type: 'agent';
    payload: AgentRunEventPayload;
  }
  | {
    protocolVersion: typeof PROTOCOL_VERSION;
    eventId: number;
    occurredAt: string;
    runId: string;
    type: 'diagnostic';
    payload: { code: string; message: string };
  }
  | {
    protocolVersion: typeof PROTOCOL_VERSION;
    eventId: number;
    occurredAt: string;
    runId: string;
    type: 'error';
    payload: { code: string; message: string; retryable?: boolean };
  }
  | {
    protocolVersion: typeof PROTOCOL_VERSION;
    eventId: number;
    occurredAt: string;
    runId: string;
    type: 'end';
    payload: { reason: 'suspended' | 'completed' | 'failed' | 'canceled' };
  }
import type { WorkResults } from './work-results';
