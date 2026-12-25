import type { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { TokenUsage } from './events';

/** Media generation target category, e.g., images, videos, or audio. */
export type MediaSurface = 'image' | 'video' | 'audio'
/** Organized by media categories. */
export type MediaSurfaceModels = Partial<Record<MediaSurface, string>>
/** Media model's ability to generate or edit executable content. */
export type MediaCapability = 't2i' | 'i2i' | 't2v' | 'i2v' | 'tts' | 'inpaint'
/** The identifier for selecting a media service provider. */
export type MediaProviderId = 'custom-image' | 'custom-gateway' | 'volcengine'

/** When registering as a media service provider, declare your identity and the scope of support. */
export type MediaProviderDescriptor = {
  id: MediaProviderId;
  label: string;
  hint: string;
  surfaces: MediaSurface[];
  defaultBaseUrl: string;
  docsUrl: string;
}

/** When choosing a media model, available identifiers, capabilities, and constraints are also considered. */
export type MediaModelDescriptor = {
  id: string;
  label: string;
  hint: string;
  providerId: MediaProviderId;
  surface: MediaSurface;
  capabilities: MediaCapability[];
}

/** The list of candidate media models returned when querying the media model. */
export type MediaModelListResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  providers: MediaProviderDescriptor[];
  models: MediaModelDescriptor[];
}

/** Summary of Media Service Provider Configuration for Display in the Configuration Interface */
export type MediaProviderConfigSummary = {
  providerId: MediaProviderId;
  apiKeyConfigured: boolean;
  apiKeyTail?: string;
  credentialSource: 'environment' | 'file' | 'none';
  baseUrl: string;
  models: MediaSurfaceModels;
  updatedAt?: string;
}

/** Configuration and information about available media service providers. */
export type MediaConfigResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  providers: MediaProviderConfigSummary[];
}

/** New or modify parameters provided when adding or modifying media service connections. */
export type MediaProviderConfigInput = {
  providerId: MediaProviderId;
  apiKey?: { action: 'preserve' | 'replace' | 'clear'; value?: string };
  baseUrl: string;
  models?: MediaSurfaceModels;
}

/** Modify the request to change the media service provider and model selection. */
export type UpdateMediaConfigRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  providers: MediaProviderConfigInput[];
}

/** The current execution phase or termination status of the media task. */
export type MediaTaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'interrupted' | 'cancelled'

/** Media task records that can be tracked for progress and queried for recovery. */
export type MediaTaskRecord = {
  id: string;
  projectId: string;
  clientRequestId: string;
  status: MediaTaskStatus;
  surface: MediaSurface;
  providerId: MediaProviderId;
  model: string;
  request: { prompt: string; assetName?: string; inputAssetPaths?: string[]; maskAssetPath?: string; options?: Record<string, unknown> };
  progress: { occurredAt: string; message: string; stage: MediaTaskStatus; percent?: number; externalTaskId?: MediaProgressExternalId }[];
  usage?: TokenUsage;
  file?: { path: string; mimeType: string; size: number };
  error?: { code: string; message: string };
  startedAt: string;
  endedAt?: string;
  createdAt: string;
  updatedAt: string;
}
/** The stage task identifier returned by the upstream service provider. After saving, it can be queried again to continue the process upon restart, avoiding the repeated submission of generation requests. */
export type MediaProgressExternalId = string

/** Submit parameters for generating tasks on the specified service provider and model. */
export type CreateMediaTaskRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  clientRequestId: string;
  surface: MediaSurface;
  providerId: MediaProviderId;
  model: string;
  prompt: string;
  assetName?: string;
  inputAssetPaths?: string[];
  maskAssetPath?: string;
  options?: Record<string, unknown>;
}

/** The result of the media tool used for the first generation and subsequent polling. */
export type MediaToolResult = {
  task: MediaTaskRecord;
  workspacePath?: string;
  workspaceError?: string;
  guidance?: string;
}

/** Retrieve the response for a single media task query. */
export type MediaTaskResponse = { protocolVersion: typeof PROTOCOL_VERSION; task: MediaTaskRecord; created?: boolean }
/** Retrieve the list of records returned when querying existing media tasks. */
export type MediaTaskListResponse = { protocolVersion: typeof PROTOCOL_VERSION; tasks: MediaTaskRecord[] }

/** The request used to upload a file as a project resource. */
export type UploadProjectAssetRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

/** After the upload is successful, information that can be used to reference project resources is available. */
export type UploadProjectAssetResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  asset: AssetAttachment;
}

/** The additional project resources attached to the message. `path` refers to the project resource reference, and cannot be used as a local file path. */
export type AssetAttachment = { path: string; fileName: string; mimeType: string; size: number }
