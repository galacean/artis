import type { CanvasCommandResult, CanvasSnapshot, PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { AgentRuntimeAvailability, AgentRuntimeDescriptor, AgentRuntimeModelSelection } from './runtime';
import type { AssetAttachment } from './media';
import type { CanvasExportFormat, CanvasExportResult, CanvasRenderResult } from './events';
import type { PutCanvasRequest } from './canvas-persistence';
import type { SupportedLocale } from './locale';

/** The task progresses from being queued, executed, waiting, or paused to being completed, failed, or canceled. */
export type RunStatus = 'queued' | 'running' | 'awaiting_command_result' | 'suspended' | 'completed' | 'failed' | 'canceled'

/** Identify the identifier for tasks that are handled by a General Agent or plugin. */
export type AgentId = 'agent' | 'plugin'

/** The execution content of the task is distinguished by the `kind`; Agent requests are categorized, while plugin actions are handled. */
export type RunTask =
  | { kind: 'agent'; pluginPreferences?: Record<string, unknown>; regenerateExport?: { format: CanvasExportFormat; itemIds: string[] } }
  | { kind: 'plugin'; pluginId: string; action: string; input: Record<string, unknown> }

/** The current status, execution environment, and event progress, with `latestEventId` pointing to the most recent event. */
export type RunRecord = {
  runId: string;
  projectId: string;
  conversationId: string;
  status: RunStatus;
  runtimeId: string;
  agentId: AgentId;
  task: RunTask;
  /** The latest service event sequence number is used by the client to determine if the event flow has been synchronized. */
  latestEventId: number;
  terminalReason?: string;
}

/** Health check results include protocol version, service version, runtime state, and optional storage state. */
export type HealthResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  workspaceProtocolVersion: number;
  serviceVersion: string;
  runtimes: AgentRuntimeAvailability[];
  storage?: { ok: boolean; schemaVersion: number; journalMode: string };
  environment?: { dataDirectory: string; platform: string; arch: string; nodeVersion: string };
}

/** List the available execution environments provided. */
export type RuntimeListResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  runtimes: (AgentRuntimeDescriptor & AgentRuntimeAvailability)[];
}

/** The protocol used to connect to the model service provider. */
export type ProviderProfileProtocol = 'openai-compatible'

/** This feature allows selection or display of existing service provider configuration information. */
export type ProviderProfileSummary = {
  apiKeyConfigured: boolean;
  apiKeyTail?: string;
  baseUrl: string;
  displayName: string;
  id: string;
  maxTokens?: number;
  model: string;
  presetId?: string;
  protocol: ProviderProfileProtocol;
  updatedAt: string;
}

/** When configuring the service provider for the model, provide the address, protocol, model, and optional credentials. */
export type ProviderProfileInput = {
  apiKey?: string;
  baseUrl: string;
  displayName: string;
  id: string;
  maxTokens?: number;
  model: string;
  presetId?: string;
  protocol: ProviderProfileProtocol;
}

/** Summary of Model Service Providers Configured. */
export type ProviderProfileListResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  profiles: ProviderProfileSummary[];
}

/** The service provider model that is displayed and selected by the client. */
export type ProviderModelOption = {
  id: string;
  label: string;
}

/** List of optional models returned by the service provider. */
export type ProviderModelListResponse = {
  models: ProviderModelOption[];
  profileId: string;
  protocolVersion: typeof PROTOCOL_VERSION;
}

/** Error codes are used to distinguish reasons for service provider connection failures. */
export type ProviderConnectionErrorCode =
  | 'BAD_REQUEST'
  | 'CONNECTION_REFUSED'
  | 'CONNECTION_RESET'
  | 'DNS_ERROR'
  | 'FORBIDDEN'
  | 'INVALID_ADDRESS'
  | 'INVALID_BASE_URL'
  | 'INVALID_RESPONSE'
  | 'NETWORK_UNREACHABLE'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'TLS_ERROR'
  | 'UNAUTHORIZED'
  | 'UPSTREAM_UNAVAILABLE'

/** Connectivity check results and diagnostic information upon failure. */
export type ProviderConnectionTestResponse = {
  errorCode?: ProviderConnectionErrorCode;
  latencyMs: number;
  message?: string;
  ok: boolean;
  profileId: string;
  protocolVersion: typeof PROTOCOL_VERSION;
  sample?: string;
}

/** New or overwrite the specified model service configuration request. */
export type UpsertProviderProfileRequest = {
  profile: ProviderProfileInput;
  protocolVersion: typeof PROTOCOL_VERSION;
}

/** The information returned after saving the service provider configuration. */
export type UpsertProviderProfileResponse = {
  profile: ProviderProfileSummary;
  protocolVersion: typeof PROTOCOL_VERSION;
}

/** The input required to start a task in a specified project and session, including messages, execution environment, and canvas context. */
export type CreateRunRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  projectId: string;
  conversationId: string;
  /** The identifier assigned by the client for this request is reused when the same request is retried. */
  clientRequestId: string;
  message: string;
  /** Default language for the conversation. The user specifies the language when they explicitly require it. */
  locale?: SupportedLocale;
  attachments?: AssetAttachment[];
  runtimeId: string;
  agentId: AgentId;
  task: RunTask;
  canvasRevision: number;
  canvasVersion: number;
  canvasContentHash: string;
  canvasSnapshot: CanvasSnapshot;
  canvasElementIds?: string[];
  annotations?: import('./conversation').CanvasAnnotations;
  /** Raw PNG base64. Sent with the user turn, never registered as a project file. */
  annotationPreview?: string;
  modelConfigRef?: string;
  runtimeModel?: AgentRuntimeModelSelection;
}

/** After starting the task, the task information returned by the task serves as a tracking mechanism for subsequent events. */
export type CreateRunResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  run: RunRecord;
  created: boolean;
}

/** A missing key is a successful lookup. Failed lookups must never authorize a retry. */
export type RunReceiptResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  run: RunRecord | null;
}

/** Retrieve the current status and execution information of the query task. */
export type GetRunResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  run: RunRecord;
}

/** Cancel the request to return the task status. */
export type CancelRunResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  run: RunRecord;
}

/** Request for the host to return canvas command proposal execution results. */
export type SubmitProposalResultRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  conversationId: string;
  result: CanvasCommandResult;
  canvasCommit?: PutCanvasRequest;
}

/** Request a canvas snapshot by name, a layer tree, geometric information, or element details. */
export type CanvasReadRequest =
  | { protocolVersion: typeof PROTOCOL_VERSION; name: 'canvas_snapshot' | 'canvas_layer_tree' }
  | { protocolVersion: typeof PROTOCOL_VERSION; name: 'canvas_geometry'; elementIds?: string[] }
  | { protocolVersion: typeof PROTOCOL_VERSION; name: 'canvas_inspect'; elementIds?: string[]; types?: string[]; offset?: number; limit?: number }

/** Host requests the canvas rendering result to be submitted to the task. */
export type SubmitCanvasRenderResultRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  conversationId: string;
  result: CanvasRenderResult;
}

/** Host requests to export the result of the canvas submitted to the task. */
export type SubmitCanvasExportResultRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  conversationId: string;
  result: CanvasExportResult;
}

/** The range of the agent's request to render the content is defined by the parameters. */
export type CanvasToolRenderRequest = {
  workspaceFile?: boolean;
  protocolVersion: typeof PROTOCOL_VERSION;
  itemIds?: string[];
  time?: number;
}

/** The target and format provided by the Agent Tool when initiating the export. */
export type CanvasToolExportRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  format: CanvasExportFormat;
  itemIds: string[];
}

/** The error returned by the service. Categorize the reasons by code, and display details using the message. */
export type APIError = {
  protocolVersion: typeof PROTOCOL_VERSION;
  code: string;
  message: string;
}
