import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasCommandResult, CanvasContextUpdate } from '@galacean/artis-agent-sdk/protocol';
import { HEALTH_PATH } from '@galacean/artis-app-protocol';
import type {
  RunReceiptResponse,
  CancelRunResponse,
  CanvasRenderResult,
  CanvasExportResult,
  CreateRunRequest,
  CreateRunResponse,
  GetRunResponse,
  HealthResponse,
  ProviderConnectionTestResponse,
  ProviderModelListResponse,
  ProviderProfileInput,
  ProviderProfileListResponse,
  RuntimeListResponse,
  RuntimeModels,
  UpsertProviderProfileResponse,
  CanvasDocumentResponse,
  CanvasItemData,
  PutCanvasRequest,
  PutCanvasResponse,
  ExampleListResponse,
  ProjectListResponse,
  ProjectResponse,
  TitleInput,
  ConversationListResponse,
  ConversationResponse,
  MessageListResponse,
  RunEventPage,
  RunSSEEvent,
  MediaModelListResponse,
  MediaConfigResponse,
  UpdateMediaConfigRequest,
  CreateMediaTaskRequest,
  MediaTaskResponse,
  MediaTaskListResponse,
  PluginCatalog,
  PublishedView,
  UploadProjectAssetRequest,
  UploadProjectAssetResponse,
  CreativeSessionListResponse,
  InteractionSnapshotResponse,
  InteractionResponse,
  InteractionResponseSubmission,
  SubmitInteractionResponseResponse,
  DocumentSources,
  DocumentEditRequest,
  ProjectDocument,
  DocumentPreviewResponse,
  DocumentPreviewFile,
} from '@galacean/artis-app-protocol';
import { consumeRunEventStream } from './sse-client.js';
import type { SSEStreamHandlers } from './sse-client.js';
import { AppTransport } from './transport.js';
import type { AppConnection } from './transport.js';
import { ProjectGoneError } from './project-gone.js';

const CANVAS_SAVE_TIMEOUT_MS = 30_000;
const TERMINAL_RUN_STATUSES = new Set(['suspended', 'completed', 'failed', 'canceled']);

type RunHistoryCache = { events: RunSSEEvent[]; after: number; terminal: boolean };

/** When a service request fails, the error provided includes the business error code, the original message, and the HTTP status code. */
export class AppRequestError extends Error {
  constructor (readonly code: string, readonly originalMessage: string, readonly status: number) {
    super(originalMessage);
    this.name = 'AppRequestError';
  }
}

/** Connect to the Artis service to manage projects, sessions, tasks, canvases, and documents. You can pass in the service root address, connection configuration, or shared transmission instance. */
export class AppClient {
  readonly baseUrl: string;
  private readonly projectId?: string;
  private readonly runHistoryCache = new Map<string, RunHistoryCache>();
  private runHistoryConversationId?: string;

  readonly transport: AppTransport;
  private readonly getLocale?: () => import('@galacean/artis-app-protocol').SupportedLocale;
  private readonly onProjectGone?: (projectId: string) => void;
  private readonly errorFactory: (code: string, message: string, status: number) => AppRequestError;
  /** Create a connection or reuse an existing transmission instance. You can specify the default project and inject language, error handling, and project failure callbacks via options. */
  constructor (
    connection: string | AppConnection | AppTransport,
    projectId?: string,
    options: {
      getLocale?(): import('@galacean/artis-app-protocol').SupportedLocale;
      onProjectGone?(projectId: string): void;
      createError?(code: string, message: string, status: number): AppRequestError;
    } = {},
  ) {
    this.transport =
      connection instanceof AppTransport
        ? connection
        : new AppTransport(typeof connection === 'string' ? { baseURL: connection } : connection);
    this.baseUrl = this.transport.baseURL;
    this.projectId = projectId;
    this.onProjectGone = options.onProjectGone;
    this.getLocale = options.getLocale;
    this.errorFactory = options.createError ?? ((code, message, status) => new AppRequestError(code, message, status));
  }

  /** Read service version, protocol compatibility information, and runtime availability status. */
  async getHealth (signal?: AbortSignal): Promise<HealthResponse> {
    return this.request<HealthResponse>(HEALTH_PATH, { signal });
  }

  /** Get the synchronization address of the specified project workspace. */
  workspaceSyncURL(projectId: string): string {
    return this.transport.url(`/v1/projects/${encodeURIComponent(projectId)}/workspace-sync`);
  }

  /** Construct resource read addresses by hashing project and content IDs. */
  projectResourceURL(projectId: string, hash: string): string {
    return this.transport.url(`/v1/projects/${encodeURIComponent(projectId)}/resources/${encodeURIComponent(hash)}`);
  }

  /** Read document entry, file list, and version from canvas element. */
  getDocument(projectId: string, itemId: string, signal?: AbortSignal): Promise<ProjectDocument> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/document`, { signal });
  }

  /** Retrieve the source file that is editable and the current baseline from the document. */
  getDocumentSources(projectId: string, itemId: string, signal?: AbortSignal): Promise<DocumentSources> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/document/sources`, { signal });
  }

  /** Based on the changes made in the specified version, save the document and continue editing with the new version returned. */
  editDocument(projectId: string, itemId: string, change: DocumentEditRequest): Promise<{ revision: number }> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/document/edits`, {
      method: 'POST', body: JSON.stringify(change),
    });
  }

  /** Apply for a temporary preview address for document access and file snapshots, which must be recreated after expiration. */
  async createDocumentPreview(projectId: string, itemId: string, entry: string, files: DocumentPreviewFile[], signal?: AbortSignal): Promise<DocumentPreviewResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/document-preview`, {
      method: 'POST', signal, body: JSON.stringify({ entry, files, baseURL: this.transport.baseURL }),
    });
  }

  /** List the available execution environments for the service, and allow the user to refresh the probe results. */
  async getRuntimes (signal?: AbortSignal, options: { background?: boolean; refresh?: boolean } = {}): Promise<RuntimeListResponse> {
    const query = new URLSearchParams();

    if (options.background) { query.set('background', '1'); }
    if (options.refresh) { query.set('refresh', '1'); }

    return this.request<RuntimeListResponse>(`/v1/runtimes${query.size ? `?${query}` : ''}`, { signal });
  }

  /** Query the model selection and inference options for a specified runtime. */
  async getRuntimeModels (runtimeId: string, signal?: AbortSignal): Promise<RuntimeModels> {
    const { models, modelsSource, reasoningOptions } = await this.request<RuntimeModels>(`/v1/runtimes/${encodeURIComponent(runtimeId)}/models`, { signal });

    return { models, modelsSource, reasoningOptions };
  }

  /** List summaries of connection configurations for existing model service providers. */
  async getProviderProfiles (signal?: AbortSignal): Promise<ProviderProfileListResponse> {
    return this.request<ProviderProfileListResponse>('/v1/provider-profiles', { signal });
  }

  /** Add or update the configuration of the model service provider by marking. */
  async upsertProviderProfile (profile: ProviderProfileInput): Promise<UpsertProviderProfileResponse> {
    return this.request<UpsertProviderProfileResponse>(`/v1/provider-profiles/${encodeURIComponent(profile.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, profile }),
    });
  }

  /** Delete the saved model service configuration. */
  async deleteProviderProfile (profileId: string): Promise<void> {
    await this.request(`/v1/provider-profiles/${encodeURIComponent(profileId)}`, { method: 'DELETE', expectJSON: false });
  }

  /** Query the available models for this connection. */
  async getProviderModels (profileId: string): Promise<ProviderModelListResponse> {
    return this.request<ProviderModelListResponse>(`/v1/provider-profiles/${encodeURIComponent(profileId)}/models`);
  }

  /** Check the availability of the model service using the saved configuration. */
  async testProviderConnection (profileId: string): Promise<ProviderConnectionTestResponse> {
    return this.request<ProviderConnectionTestResponse>(`/v1/provider-profiles/${encodeURIComponent(profileId)}/connection-test`, { method: 'POST' });
  }

  /** Start a task in a specified session. Save the task identifier to be used for subscribing to events and returning canvas results. */
  async createRun (input: CreateRunRequest): Promise<CreateRunResponse> {
    return this.request<CreateRunResponse>('/v1/runs', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** Upload the local file to the project. You can cancel the transmission using the AbortSignal. */
  async uploadProjectFile(projectId: string, file: File, signal?: AbortSignal): Promise<UploadProjectAssetResponse> {
    const response = await this.transport.fetch(`/v1/projects/${encodeURIComponent(projectId)}/files?name=${encodeURIComponent(file.name)}`, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file, signal,
    });

    if (!response.ok) { throw await this.createRequestError(response, projectId); }

    return await response.json() as UploadProjectAssetResponse;
  }

  /** List examples of services currently offered. */
  async getExamples (): Promise<ExampleListResponse> {
    return this.request('/v1/examples', { headers: this.getLocale?.() ? { 'accept-language': this.getLocale() } : undefined });
  }
  /** Import the selected example into the project. */
  async importExample (id: string): Promise<ProjectResponse> {
    return this.request(`/v1/examples/${encodeURIComponent(id)}/import`, {
      method: 'POST', headers: this.getLocale?.() ? { 'accept-language': this.getLocale() } : undefined,
    });
  }
  /** List the projects that are currently accessible to the connection. */
  async getProjects (): Promise<ProjectListResponse> {
    return this.request('/v1/projects', { headers: this.getLocale?.() ? { 'accept-language': this.getLocale() } : undefined });
  }
  /** Create a project, title, and source must be provided. */
  async createProject (input: TitleInput): Promise<ProjectResponse> {
    return this.request('/v1/projects', { method: 'POST', body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, ...input }) });
  }
  /** Rename the project title to the text specified by the user. */
  async updateProject (projectId: string, title: string): Promise<ProjectResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}`, { method: 'PATCH', body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, title }) });
  }
  /** Delete the specified project successfully without returning any content. */
  async deleteProject (projectId: string): Promise<void> {
    await this.request(`/v1/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE', expectJSON: false });
  }
  /** Read the project canvas. Save with the version and contentHash of the same result. */
  async getCanvas<Item extends CanvasItemData = CanvasItemData> (projectId: string): Promise<CanvasDocumentResponse<Item>> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/canvas`);
  }
  /** Submit the canvas according to the expected version and hash, returning the saved state and the new baseline for subsequent edits. */
  async putCanvas (projectId: string, input: PutCanvasRequest, signal?: AbortSignal): Promise<PutCanvasResponse> {
    const timeout = AbortSignal.timeout(CANVAS_SAVE_TIMEOUT_MS);

    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/canvas`, { method: 'PUT', body: JSON.stringify(input), signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  }
  /** List the session summaries of the specified project. */
  async getConversations (projectId: string): Promise<ConversationListResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/conversations`);
  }
  /** In the project, establish a session and specify the source of the title. */
  async createConversation (projectId: string, input: TitleInput): Promise<ConversationResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/conversations`, { method: 'POST', body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, ...input }) });
  }
  /** Modify the title of a specific conversation in the project. */
  async updateConversation (projectId: string, conversationId: string, title: string): Promise<ConversationResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}`, { method: 'PATCH', body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, title }) });
  }
  /** Remove the specified session from the project. */
  async deleteConversation (projectId: string, conversationId: string): Promise<void> {
    await this.request(`/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}`, { method: 'DELETE', expectJSON: false });
  }
  async getAnnotationPreview(projectId: string, conversationId: string, clientRequestId: string, signal?: AbortSignal): Promise<Blob> {
    const response = await this.transport.fetch(`/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/annotation-previews/${encodeURIComponent(clientRequestId)}`, { signal });

    if (!response.ok) { throw await this.createRequestError(response, projectId); }

    return response.blob();
  }

  /** Read historical messages in batches. Pass `before` to load earlier messages. Set `includeRunHistory` to `false` to skip task event replay. */
  async getMessages (projectId: string, conversationId: string, before?: number, signal?: AbortSignal, options: { includeRunHistory?: boolean } = {}): Promise<MessageListResponse> {
    if (this.runHistoryConversationId !== conversationId) {
      this.runHistoryCache.clear();
      this.runHistoryConversationId = conversationId;
    }
    const query = before === undefined ? '' : `?before=${before}`;
    const page = await this.request<MessageListResponse>(`/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/messages${query}`, { signal });
    const messages = await Promise.all(page.messages.map(async message => {
      if (!message.runId || options.includeRunHistory === false) {
        return message;
      }
      const cacheKey = JSON.stringify([conversationId, message.runId]);
      const cached = this.runHistoryCache.get(cacheKey);

      // A suspended run can receive a later answer. Only refetch if its event cursor advanced.
      if (cached?.terminal && TERMINAL_RUN_STATUSES.has(message.runStatus ?? '') && (message.lastRunEventId ?? 0) <= cached.after) {
        const content = cached.events.flatMap(event => event.type === 'agent' && event.payload.type === 'text_delta' ? [event.payload.delta] : []).join('');

        return { ...message, events: cached.events, content: cached.events.length ? content : message.content, lastRunEventId: cached.events.at(-1)?.eventId ?? message.lastRunEventId };
      }

      const events = [...(cached?.events ?? [])];
      let after = cached?.after ?? 0;

      while (true) {
        signal?.throwIfAborted();
        let history: RunEventPage;

        try {
          history = await this.request<RunEventPage>(`/v1/runs/${encodeURIComponent(message.runId)}/history?after=${after}&all=true`, { conversationId, signal, projectId });
        } catch (error) {
          if (error instanceof AppRequestError && error.status === 404 && error.code === 'RUN_NOT_FOUND') {
            return message;
          }
          throw error;
        }

        events.push(...history.events);
        if (history.nextAfterEventId === undefined) {
          after = events.at(-1)?.eventId ?? after;

          break;
        }
        if (history.nextAfterEventId <= after) {
          throw new Error('Run history cursor did not advance.');
        }
        after = history.nextAfterEventId;
        this.runHistoryCache.set(cacheKey, { events, after, terminal: false });
      }

      this.runHistoryCache.set(cacheKey, { events, after, terminal: TERMINAL_RUN_STATUSES.has(message.runStatus ?? '') });
      const content = events.flatMap(event => event.type === 'agent' && event.payload.type === 'text_delta' ? [event.payload.delta] : []).join('');

      return { ...message, events, content: events.length ? content : message.content, lastRunEventId: events.at(-1)?.eventId ?? message.lastRunEventId };
    }));

    return { ...page, messages };
  }
  /** List the associated creative conversation sessions and their progress. */
  async getCreativeSessions (projectId: string, conversationId: string, signal?: AbortSignal): Promise<CreativeSessionListResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/creative-sessions`, { signal });
  }
  /** Retrieve the latest form and response status based on the interaction ID. */
  async getInteraction (projectId: string, conversationId: string, interactionId: string, signal?: AbortSignal): Promise<InteractionSnapshotResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/interactions/${encodeURIComponent(interactionId)}`, { signal });
  }
  /** Submit a response to the specified interaction using the version of the interaction that was read. */
  async submitInteractionResponse (projectId: string, conversationId: string, interactionId: string, input: InteractionResponse, canvasCapture?: InteractionResponseSubmission['canvasCapture']): Promise<SubmitInteractionResponseResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/interactions/${encodeURIComponent(interactionId)}/responses`, {
      method: 'POST',
      body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, response: input, locale: this.getLocale?.(), ...(canvasCapture ? { canvasCapture } : {}) }),
    });
  }
  /** Read the plugin directory provided by the host and enable status. */
  async getPlugins(signal?: AbortSignal): Promise<PluginCatalog> {
    return this.request('/v1/plugins', { signal });
  }
  /** Return a method that reads the renderer and returns the result of the check for a specified inspection request. */
  rendererCheck(projectId: string, runId: string, requestId: string) {
    const path = `/v1/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(runId)}/renderer-checks/${encodeURIComponent(requestId)}`;

    return {
      read: (signal: AbortSignal) => this.request<{ renderers: import('@galacean/artis-app-protocol').PackageRenderer[]; config?: import('@galacean/artis-app-protocol').PluginConfig; locales?: import('@galacean/artis-app-protocol').PluginLocales }>(path, { signal }),
      finish: (error?: string) => this.request(path, { method: 'POST', body: JSON.stringify({ ok: !error, error }) }),
    };
  }

  /** Retrieve service-level or specified project plugin settings. */
  getPluginSettings(projectId?: string, signal?: AbortSignal) {
    return this.request<Record<string, import('@galacean/artis-app-protocol').PluginSettings>>(
      '/v1/plugin-settings' + (projectId ? '?projectId=' + encodeURIComponent(projectId) : ''), { signal });
  }
  /** Fetch service-wide options or the choices available in a specific project. */
  getPluginOptions(id: string, projectId?: string, signal?: AbortSignal) {
    return this.request<import('@galacean/artis-app-protocol').PluginOptions>(
      '/v1/plugins/' + encodeURIComponent(id) + '/settings/options' + (projectId ? '?projectId=' + encodeURIComponent(projectId) : ''), { signal });
  }
  /** Submit plugin setting changes to the specified scope. */
  updatePluginSettings(id: string, change: import('@galacean/artis-app-protocol').PluginSettingsUpdate, projectId?: string) {
    return this.request<import('@galacean/artis-app-protocol').PluginSettings>(
      '/v1/plugins/' + encodeURIComponent(id) + '/settings' + (projectId ? '?projectId=' + encodeURIComponent(projectId) : ''),
      { method: 'PUT', body: JSON.stringify(change) });
  }

  /** Retrieve renderer script by plugin ID and content hash. */
  getPluginRenderer(id: string, hash: string, signal?: AbortSignal): Promise<{ script: string }> {
    return this.request('/v1/plugins/' + encodeURIComponent(id) + '/renderers/' + encodeURIComponent(hash), { signal });
  }
  /** Submit the plugin package and return the directory where it is installed. */
  async installPlugin(pkg: import('@galacean/artis-app-protocol').PluginPackage): Promise<PluginCatalog> {
    return this.request('/v1/plugins', { method: 'POST', body: JSON.stringify(pkg) });
  }
  /** Uninstall the specified plugin and return the updated directory. */
  async removePlugin(id: string): Promise<PluginCatalog> {
    return this.request('/v1/plugins/' + encodeURIComponent(id), { method: 'DELETE' });
  }
  /** Enable or disable plugins. Optionally, you can pass the expected fingerprint to avoid accidentally modifying the updated version. */
  async setPluginEnabled(id: string, enabled: boolean, expectedFingerprint?: string): Promise<PluginCatalog> {
    return this.request('/v1/plugins/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify({ enabled, expectedFingerprint }) });
  }
  private viewURL(projectId: string, reference: Pick<PublishedView, 'id' | 'revision' | 'contentHash'>) {
    return `/v1/projects/${encodeURIComponent(projectId)}/views/${encodeURIComponent(reference.id)}/revisions/${reference.revision}?contentHash=${encodeURIComponent(reference.contentHash)}`;
  }
  /** Retrieve the view of published works from the specified project. */
  async getPublishedView(projectId: string, reference: Pick<PublishedView, 'id' | 'revision' | 'contentHash'>, signal?: AbortSignal): Promise<PublishedView> {
    const view = await this.request<PublishedView>(this.viewURL(projectId, reference), { signal });

    if (view.id !== reference.id || view.revision !== reference.revision || view.contentHash !== reference.contentHash) {
      throw new Error('Published view does not match the saved reference.');
    }

    return view;
  }
  /** Read a specified file from a published view. */
  async getPublishedFile(projectId: string, view: PublishedView, file: string, signal?: AbortSignal): Promise<Blob> {
    const response = await this.transport.fetch(this.viewURL(projectId, view) + '&file=' + encodeURIComponent(file), { signal });

    if (!response.ok) { throw await this.createRequestError(response, projectId); }

    return response.blob();
  }
  /** Query the available media generation models on the server. */
  async getMediaModels (): Promise<MediaModelListResponse> {
    return this.request('/v1/media/models');
  }
  /** Read media service configuration and select the current model. */
  async getMediaConfig (): Promise<MediaConfigResponse> {
    return this.request('/v1/media/config');
  }
  /** Save media configuration and return the updated status. */
  async updateMediaConfig (input: UpdateMediaConfigRequest): Promise<MediaConfigResponse> {
    return this.request('/v1/media/config', { method: 'PUT', body: JSON.stringify(input) });
  }
  /** In the project, submit media generation tasks, track progress using the returned task ID. */
  async createMediaTask (projectId: string, input: CreateMediaTaskRequest): Promise<MediaTaskResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/media/generate`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }
  /** Query Media Generation Tasks Submitted to Projects */
  async listMediaTasks (projectId: string): Promise<MediaTaskListResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/media/tasks`);
  }
  /** Wait for the server status response of the specified media task. */
  async waitMediaTask (taskId: string, projectId?: string): Promise<MediaTaskResponse> {
    return this.request(`/v1/media/tasks/${encodeURIComponent(taskId)}/wait`, { method: 'POST', projectId });
  }
  /** Request cancellation of the media task and return the latest status. */
  async cancelMediaTask (taskId: string, projectId?: string): Promise<MediaTaskResponse> {
    return this.request(`/v1/media/tasks/${encodeURIComponent(taskId)}/cancel`, { method: 'POST', projectId });
  }
  /** Upload project assets in accordance with the protocol, obtaining resources that can be referenced in subsequent messages. */
  async uploadProjectAsset (projectId: string, input: UploadProjectAssetRequest): Promise<UploadProjectAssetResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/assets`, { method: 'POST', body: JSON.stringify(input) });
  }
  /** Upload the file as binary media to the specified project. */
  async uploadProjectBinaryAsset (projectId: string, file: File, signal?: AbortSignal): Promise<UploadProjectAssetResponse> {
    const response = await this.transport.fetch(`/v1/projects/${encodeURIComponent(projectId)}/assets/binary?name=${encodeURIComponent(file.name)}`, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream', accept: 'application/json' }, body: file, signal,
    });

    if (!response.ok) {
      throw await this.createRequestError(response, projectId);
    }

    return await response.json() as UploadProjectAssetResponse;
  }
  /** Upload the canvas rendering file required for the specified task. */
  async uploadCanvasRender (projectId: string, runId: string, file: File, signal?: AbortSignal): Promise<UploadProjectAssetResponse> {
    const response = await this.transport.fetch(`/v1/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(runId)}/canvas-renders`, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream', accept: 'application/json' }, body: file, signal,
    });

    if (!response.ok) {
      throw await this.createRequestError(response, projectId);
    }

    return await response.json() as UploadProjectAssetResponse;
  }
  /** Save the exported file as a project resource. */
  async uploadProjectExport (projectId: string, file: File, signal?: AbortSignal): Promise<UploadProjectAssetResponse> {
    const response = await this.transport.fetch(`/v1/projects/${encodeURIComponent(projectId)}/exports/binary?name=${encodeURIComponent(file.name)}`, {
      method: 'POST', headers: { 'content-type': 'application/octet-stream', accept: 'application/json' }, body: file, signal,
    });

    if (!response.ok) {
      throw await this.createRequestError(response, projectId);
    }

    return await response.json() as UploadProjectAssetResponse;
  }
  /** Restore access to existing upstream media tasks to avoid re-submitting generation requests. */
  async repollMediaTask (taskId: string): Promise<MediaTaskResponse> {
    return this.request(`/v1/media/tasks/${encodeURIComponent(taskId)}/repoll`, { method: 'POST' });
  }

  async getRunReceipt(projectId: string, conversationId: string, clientRequestId: string, signal?: AbortSignal): Promise<RunReceiptResponse> {
    return this.request<RunReceiptResponse>(`/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/run-requests/${encodeURIComponent(clientRequestId)}`, { signal, projectId, conversationId });
  }

  /** Query the status of the task and the latest event sequence number within the conversation. */
  async getRun (runId: string, conversationId: string, signal?: AbortSignal, projectId?: string): Promise<GetRunResponse> {
    return this.request<GetRunResponse>(`/v1/runs/${encodeURIComponent(runId)}`, { conversationId, signal, projectId });
  }

  /** Request cancellation of the task being handled in the session, and return the service confirmation status. */
  async cancelRun (runId: string, conversationId: string, projectId?: string): Promise<CancelRunResponse> {
    return this.request<CancelRunResponse>(`/v1/runs/${encodeURIComponent(runId)}/cancel`, {
      method: 'POST',
      conversationId,
      projectId,
    });
  }

  /** Sync a canvas snapshot or incremental changes for a specified task. */
  async sendCanvasContext (runId: string, input: CanvasContextUpdate): Promise<void> {
    await this.request(`/v1/runs/${encodeURIComponent(runId)}/canvas-context`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** Send the execution receipt of the canvas command proposal to the pending task. */
  async sendCommandResult (runId: string, conversationId: string, result: CanvasCommandResult, canvasCommit?: PutCanvasRequest): Promise<void> {
    await this.request(`/v1/runs/${encodeURIComponent(runId)}/command-proposals/${encodeURIComponent(result.proposalId)}/result`, {
      method: 'POST',
      body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, conversationId, result, ...(canvasCommit ? { canvasCommit } : {}) }),
    });
  }

  /** Return the canvas rendering result by request ID. */
  async sendCanvasRenderResult (runId: string, conversationId: string, result: CanvasRenderResult): Promise<void> {
    await this.request(`/v1/runs/${encodeURIComponent(runId)}/canvas-render/${encodeURIComponent(result.requestId)}/result`, {
      method: 'POST',
      body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, conversationId, result }),
    });
  }
  /** Return the canvas export result by request ID. */
  async sendCanvasExportResult (runId: string, conversationId: string, result: CanvasExportResult): Promise<void> {
    await this.request(`/v1/runs/${encodeURIComponent(runId)}/canvas-export/${encodeURIComponent(result.requestId)}/result`, {
      method: 'POST', conversationId,
      body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, conversationId, result }),
    });
  }

  /** After receiving task events from `afterEventId`, reconnection is initiated with the last processed sequence number. Signal `cancel` can stop reading. */
  async streamRunEvents (runId: string, conversationId: string, afterEventId: number, handlers: SSEStreamHandlers, signal: AbortSignal, projectId?: string): Promise<void> {
    const response = await this.transport.fetch(`/v1/runs/${encodeURIComponent(runId)}/events?after=${afterEventId}`, {
      headers: { 'x-artis-conversation-id': conversationId, ...(projectId ? { 'x-artis-project-id': projectId } : {}) },
      signal,
    });

    if (!response.ok) {
      throw await this.createRequestError(response, projectId);
    }
    await consumeRunEventStream(response, handlers, signal);
  }

  /** Derive client requests to service interfaces, automatically attach project and session information. Non-success responses are converted to request errors. */
  protected async request<T> (pathname: string, options: { body?: string; expectJSON?: boolean; method?: string; conversationId?: string; headers?: Record<string, string>; signal?: AbortSignal; projectId?: string } = {}): Promise<T> {
    const projectId = options.projectId ?? this.projectId ?? projectIdFromPath(pathname) ?? projectIdFromBody(options.body);
    const response = await this.transport.fetch(pathname, {
      method: options.method ?? 'GET',
      headers: {
        accept: 'application/json',
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(options.conversationId ? { 'x-artis-conversation-id': options.conversationId } : {}),
        ...options.headers,
      },
      body: options.body,
      signal: options.signal,
    });

    if (!response.ok) {
      throw await this.createRequestError(response, projectId);
    }
    if (options.expectJSON === false) {
      return undefined as T;
    }

    return await response.json() as T;
  }

  private async createRequestError (response: Response, projectId?: string): Promise<AppRequestError | ProjectGoneError> {
    try {
      const body = await response.json() as { code?: unknown; message?: unknown };
      const code = typeof body.code === 'string' ? body.code : 'DAEMON_REQUEST_FAILED';
      const message = typeof body.message === 'string' ? body.message : `Service request failed with ${response.status}.`;

      if (response.status === 404 && code === 'PROJECT_NOT_FOUND' && projectId) {
        const error = new ProjectGoneError(projectId, message);

        this.onProjectGone?.(projectId);

        return error;
      }

      return this.errorFactory(code, message, response.status);
    } catch {
      return this.errorFactory('APP_REQUEST_FAILED', `Service request failed with ${response.status}.`, response.status);
    }
  }
}

function projectIdFromPath (pathname: string): string | undefined {
  const match = pathname.match(/^\/v1\/projects\/([^/]+)/);

  return match ? decodeURIComponent(match[1]) : undefined;
}

function projectIdFromBody (body?: string): string | undefined {
  if (!body) {
    return undefined;
  }
  try {
    const value = JSON.parse(body) as { projectId?: unknown };

    return typeof value.projectId === 'string' ? value.projectId : undefined;
  } catch {
    return undefined;
  }
}
