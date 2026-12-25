import { isResourceReference } from '@galacean/artis-app-protocol';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { Readable } from 'node:stream';
import type { CreateMediaTaskRequest, MediaConfigResponse, MediaModelDescriptor, MediaModelListResponse, MediaProviderId, MediaTaskRecord, MediaTaskResponse, UpdateMediaConfigRequest } from '@galacean/artis-app-protocol';
import type { MediaConfigStore } from './media-config-store.js';
import type { MediaOutputStore } from './media-output-store.js';
import type { MediaProvider } from './providers/types.js';
import { createCustomImageProvider } from './providers/custom-image-provider.js';
import { createCustomGatewayProvider } from './providers/custom-gateway-provider.js';
import { createVolcengineProvider } from './providers/volcengine-provider.js';
import type { MediaTaskStore } from '../storage/media-task-store.js';
import { MediaRequestConflictError } from '../storage/media-task-store.js';
import { MEDIA_PROVIDERS, resolveCapabilities } from './media-catalog.js';
import { MediaTimeoutError, MediaRepollPendingError } from './errors.js';
import { resolveBudgetMS } from './env.js';
import type { CreativeExecutionContext } from '../creative/creative-session-service.js';

const TERMINAL = new Set(['done', 'failed', 'interrupted', 'cancelled']);
const ACTIVE = new Set(['queued', 'running']);
/** Rows that reached a terminal state are garbage-collected after this TTL. */
const DEFAULT_TERMINAL_TTL_MS = 24 * 60 * 60_000;
/** Default maximum concurrent upstream generation requests per media provider. */
const DEFAULT_MAX_CONCURRENCY_PER_PROVIDER = 2;

function pngDimensions (bytes: Buffer, label: string, requireAlpha: boolean): { width: number; height: number } {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(signature) || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error(`${label} must be a valid PNG image.`);
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);

  if (width === 0 || height === 0 || requireAlpha && ![4, 6].includes(bytes[25])) {
    throw new Error(`${label} must have positive dimensions${requireAlpha ? ' and an alpha channel' : ''}.`);
  }

  return { width, height };
}

/** Errors are thrown when the media task status is not allowed to be polled again or lacks an upstream identifier. */
export class MediaRepollConflictError extends Error {
  constructor (message: string) {
    super(message);
    this.name = 'MediaRepollConflictError';
  }
}

/** Plugins and tools provide services for submitting, querying, and recovering media generation tasks. */
export class MediaService {
  private readonly providers: Map<MediaProviderId, MediaProvider>;
  private readonly controllers = new Map<string, AbortController>();
  private readonly executions = new Map<string, Promise<void>>();
  private readonly waiters = new Map<string, Set<() => void>>();
  private readonly inFlightByProvider = new Map<MediaProviderId, number>();
  private readonly queuedByProvider = new Map<MediaProviderId, { taskId: string; wake: (granted: boolean) => void }[]>();

  constructor (
    private readonly tasks: MediaTaskStore,
    private readonly config: MediaConfigStore,
    private readonly outputs: MediaOutputStore,
    providers: MediaProvider[] = [createCustomImageProvider(), createCustomGatewayProvider(), createVolcengineProvider()],
    private readonly terminalTtlMs?: number | undefined,
    private readonly maxConcurrencyPerProvider?: number | undefined,
  ) {
    this.providers = new Map(providers.map(provider => [provider.id, provider]));
  }

  /** @hidden */
  async initialize (): Promise<void> {
    await this.config.initialize();
    this.tasks.reconcileInterrupted();
    const terminalTtlMs = resolveBudgetMS('AA_MEDIA_TERMINAL_TTL_MS', this.terminalTtlMs, DEFAULT_TERMINAL_TTL_MS);

    this.tasks.reconcileTerminal(terminalTtlMs);
  }

  async readProjectImage (projectId: string, relativePath: string, runId?: string): Promise<{ bytes: Buffer; mimeType: string } | undefined> {
    try {
      if (runId && !isResourceReference(relativePath)) {
        const bytes = this.outputs.preview(projectId, runId, relativePath);

        return bytes ? { bytes, mimeType: 'image/png' } : undefined;
      }

      return await this.outputs.readInput(projectId, relativePath);
    } catch {
      return undefined;
    }
  }

  models (): MediaModelListResponse {
    const models = MEDIA_PROVIDERS.flatMap(provider => {
      const resolved = this.config.resolve(provider.id);

      return provider.surfaces.flatMap<MediaModelDescriptor>(surface => {
        const configuredModel = resolved.models[surface];

        return configuredModel ? [{
          id: configuredModel,
          label: configuredModel,
          hint: `Configured ${provider.label} model`,
          providerId: provider.id,
          surface,
          capabilities: resolveCapabilities(surface, configuredModel, provider.id),
        }] : [];
      });
    });

    return { protocolVersion: PROTOCOL_VERSION, providers: [...MEDIA_PROVIDERS], models };
  }

  configuration (): MediaConfigResponse {
    return { protocolVersion: PROTOCOL_VERSION, providers: this.config.summaries() };
  }

  async updateConfiguration (request: UpdateMediaConfigRequest): Promise<MediaConfigResponse> {
    return { protocolVersion: PROTOCOL_VERSION, providers: await this.config.update(request.providers) };
  }

  create (projectId: string, request: CreateMediaTaskRequest, creativeExecution?: CreativeExecutionContext): MediaTaskResponse | undefined {
    if (request.inputAssetPaths?.some(reference => !isResourceReference(reference))) {
      throw new Error('Resolve temporary previews within the originating run before starting a media task.');
    }
    this.assertSupported(request);
    const result = this.tasks.create(projectId, request, creativeExecution);

    if (!result) {
      return undefined;
    }
    if (result.created) {
      const execution = Promise.resolve().then(() => this.runWithProviderSlot(result.task));

      this.executions.set(result.task.id, execution);
      const clearExecution = (): void => {
        if (this.executions.get(result.task.id) === execution) {
          this.executions.delete(result.task.id);
        }
      };

      void execution.then(clearExecution, clearExecution);
    }

    return { protocolVersion: PROTOCOL_VERSION, task: result.task, created: result.created };
  }

  list (projectId: string): MediaTaskRecord[] {
    return this.tasks.list(projectId);
  }
  /** @hidden */
  deleteProjectProgress (projectId: string): void {
    this.tasks.deleteProjectProgress(projectId);
  }
  get (taskId: string): MediaTaskRecord | undefined {
    return this.tasks.get(taskId);
  }

  /** Upload project assets, detecting images, videos, or GE animation JSON from file contents. */
  async uploadAsset (projectId: string, fileName: string, dataBase64: string): Promise<{ path: string; fileName: string; mimeType: string; size: number }> {
    return this.outputs.saveUpload(projectId, fileName, Buffer.from(dataBase64, 'base64'));
  }

  async uploadAssetStream (projectId: string, fileName: string, input: Readable): Promise<{ path: string; fileName: string; mimeType: string; size: number }> {
    return this.outputs.saveUploadStream(projectId, fileName, input);
  }

  async uploadCanvasRender (projectId: string, runId: string, input: Readable): Promise<{ path: string; fileName: string; mimeType: string; size: number }> {
    return this.outputs.saveCanvasRender(projectId, runId, input);
  }

  /** @hidden */
  releasePreviews(projectId: string, runId: string): void {
    this.outputs.releasePreviews(projectId, runId);
  }

  retainPreview(projectId: string, runId: string, reference: string): Promise<string> {
    return this.outputs.retainPreview(projectId, runId, reference);
  }

  async uploadExportStream (projectId: string, fileName: string, input: Readable): Promise<{ path: string; fileName: string; mimeType: string; size: number }> {
    return this.outputs.saveExportStream(projectId, fileName, input);
  }

  async openResource(projectId: string, reference: string): Promise<{ path: string; mimeType: string; size: number } | undefined> {
    return this.outputs.openResource(projectId, reference);
  }

  async wait (taskId: string, timeoutMs = 25_000, options?: { untilTerminal?: boolean; signal?: AbortSignal }): Promise<MediaTaskRecord | undefined> {
    const current = this.tasks.get(taskId);

    if (!current || TERMINAL.has(current.status) || timeoutMs <= 0 || options?.signal?.aborted === true) {
      return current;
    }
    const untilTerminal = options?.untilTerminal === true;

    await new Promise<void>(resolve => {
      const listeners = this.waiters.get(taskId) ?? new Set();
      const finish = (): void => {
        clearTimeout(timer);
        options?.signal?.removeEventListener('abort', onAbort);
        listeners.delete(onNotify);
        if (listeners.size === 0) {
          this.waiters.delete(taskId);
        }
        resolve();
      };
      const onNotify = (): void => {
        if (untilTerminal) {
          const latest = this.tasks.get(taskId);

          if (latest && !TERMINAL.has(latest.status)) {
            return;
          }
        }
        finish();
      };
      const timer = setTimeout(finish, timeoutMs);
      const onAbort = (): void => finish();

      options?.signal?.addEventListener('abort', onAbort, { once: true });

      listeners.add(onNotify);
      this.waiters.set(taskId, listeners);
    });

    return this.tasks.get(taskId);
  }

  cancel (taskId: string): MediaTaskRecord | undefined {
    const task = this.tasks.get(taskId);

    if (!task || TERMINAL.has(task.status)) {
      return task;
    }
    this.dequeueProviderWaiter(task.providerId, taskId);
    this.controllers.get(taskId)?.abort();
    const result = this.tasks.setStatus(taskId, 'cancelled', { error: { code: 'CANCELLED', message: 'Media generation was cancelled.' } });

    this.notify(taskId);

    return result;
  }

  private cancelTasks (taskIds: readonly string[]): MediaTaskRecord[] {
    return [...new Set(taskIds)].flatMap(taskId => {
      const task = this.tasks.get(taskId);

      return task && ACTIVE.has(task.status) ? [this.cancel(taskId)!] : [];
    });
  }

  cancelCreativeExecution (sessionId: string, briefVersion: number): MediaTaskRecord[] {
    return this.cancelTasks(this.tasks.listActiveIdsByCreativeExecution(sessionId, briefVersion));
  }

  async cancelTasksAndWait (taskIds: readonly string[]): Promise<MediaTaskRecord[]> {
    const ids = [...new Set(taskIds)];

    ids.forEach(taskId => this.cancel(taskId));
    const executions = ids.flatMap(taskId => {
      const execution = this.executions.get(taskId);

      return execution ? [execution.catch(() => undefined)] : [];
    });

    await Promise.all(executions);

    return ids.flatMap(taskId => {
      const task = this.tasks.get(taskId);

      return task ? [task] : [];
    });
  }

  /** @hidden */
  async cancelProjectTasksAndWait (projectId: string): Promise<MediaTaskRecord[]> {
    const taskIds = this.tasks.list(projectId).map(task => task.id);

    return this.cancelTasksAndWait(taskIds);
  }

  /** @hidden */
  async cancelConversationTasksAndWait (projectId: string, conversationId: string): Promise<MediaTaskRecord[]> {
    return this.cancelTasksAndWait(this.tasks.listIdsByConversation(projectId, conversationId));
  }

  private assertSupported (request: CreateMediaTaskRequest): void {
    const config = this.config.resolve(request.providerId);
    const provider = MEDIA_PROVIDERS.find(candidate => candidate.id === request.providerId);

    if (!this.providers.has(request.providerId)) {
      throw new Error('Media provider is not executable.');
    }
    const expectedModel = config.models[request.surface];

    if (!expectedModel) {
      throw new Error('Media provider is not configured for this surface.');
    }
    if (request.model !== expectedModel) {
      throw new Error('Media request model does not match the configured model for this surface.');
    }
    if (!provider?.surfaces.includes(request.surface)) {
      throw new Error('Media provider does not support this surface.');
    }
    if (request.surface === 'audio' && request.inputAssetPaths?.length) {
      throw new Error('Audio generation does not accept input images.');
    }
    if (request.maskAssetPath) {
      if (request.surface !== 'image' || !['custom-image', 'custom-gateway'].includes(request.providerId) || !resolveCapabilities(request.surface, request.model, request.providerId).includes('inpaint')) {
        throw new Error('Masked edits require an image provider with inpaint capability.');
      }
      if (request.inputAssetPaths?.length !== 1 || !isResourceReference(request.inputAssetPaths[0]) || !isResourceReference(request.maskAssetPath)) {
        throw new Error('Masked edits require one PNG source and one PNG mask from project assets.');
      }
    }
  }

  private acquireProviderSlot (providerId: MediaProviderId, taskId: string): Promise<boolean> {
    if (this.tasks.get(taskId)?.status !== 'queued') {
      return Promise.resolve(false);
    }
    const maxConcurrency = resolveBudgetMS('AA_MEDIA_MAX_CONCURRENCY', this.maxConcurrencyPerProvider, DEFAULT_MAX_CONCURRENCY_PER_PROVIDER);
    const inFlight = this.inFlightByProvider.get(providerId) ?? 0;

    if (inFlight < maxConcurrency) {
      this.inFlightByProvider.set(providerId, inFlight + 1);

      return Promise.resolve(true);
    }

    return new Promise<boolean>(resolve => {
      const queue = this.queuedByProvider.get(providerId) ?? [];

      queue.push({ taskId, wake: resolve });
      this.queuedByProvider.set(providerId, queue);
    });
  }

  private dequeueProviderWaiter (providerId: MediaProviderId, taskId: string): void {
    const queue = this.queuedByProvider.get(providerId);

    if (!queue || queue.length === 0) {
      return;
    }
    const index = queue.findIndex(entry => entry.taskId === taskId);

    if (index >= 0) {
      const [removed] = queue.splice(index, 1);

      if (queue.length === 0) {
        this.queuedByProvider.delete(providerId);
      }
      removed.wake(false);
    }
  }

  private releaseProviderSlot (providerId: MediaProviderId): void {
    const queue = this.queuedByProvider.get(providerId);

    while (queue && queue.length > 0) {
      const next = queue.shift()!;

      if (queue.length === 0) {
        this.queuedByProvider.delete(providerId);
      }
      if (this.tasks.get(next.taskId)?.status === 'queued') {
        next.wake(true);

        return;
      }
      next.wake(false);
    }
    const inFlight = (this.inFlightByProvider.get(providerId) ?? 1) - 1;

    if (inFlight <= 0) {
      this.inFlightByProvider.delete(providerId);
    } else {
      this.inFlightByProvider.set(providerId, inFlight);
    }
  }

  private async runWithProviderSlot (task: MediaTaskRecord): Promise<void> {
    const granted = await this.acquireProviderSlot(task.providerId, task.id);

    if (!granted) {
      return;
    }
    try {
      await this.execute(task);
    } finally {
      this.releaseProviderSlot(task.providerId);
    }
  }

  /**
   * Thin coordinator that fans a task out to the owning `MediaProvider`. Each
   * provider is fully responsible for its own submission/poll/total budgets
   * (env-overridable; see `media/env.ts`); MediaService only handles user
   * cancel, marks `MEDIA_TIMEOUT` when the provider surfaces a
   * {@link MediaTimeoutError}, and otherwise records the provider error.
   */
  private async execute (task: MediaTaskRecord): Promise<void> {
    const controller = new AbortController();

    this.controllers.set(task.id, controller);
    try {
      if (this.tasks.get(task.id)?.status !== 'queued') {
        return;
      }
      this.tasks.setStatus(task.id, 'running');
      this.progress(task.id, 'Generation started.', 0);
      const provider = this.providers.get(task.providerId)!;
      const inputImages = [];

      for (const inputPath of task.request.inputAssetPaths ?? []) {
        inputImages.push(await this.outputs.readInput(task.projectId, inputPath));
      }
      const maskImage = task.request.maskAssetPath ? await this.outputs.readInput(task.projectId, task.request.maskAssetPath) : undefined;

      if (maskImage) {
        const source = pngDimensions(inputImages[0].bytes, 'Mask source', false);
        const mask = pngDimensions(maskImage.bytes, 'Mask', true);

        if (source.width !== mask.width || source.height !== mask.height) {
          throw new Error('Mask and source image must have the same dimensions.');
        }
      }
      const result = await provider.generate({
        projectId: task.projectId, surface: task.surface, model: task.model, prompt: task.request.prompt, options: task.request.options, inputImages, maskImage,
      }, this.config.resolve(task.providerId), controller.signal, (message, percent, externalTaskId) => {
        this.progress(task.id, message, percent, externalTaskId);
      });

      if (controller.signal.aborted) {
        return;
      }
      const file = await this.outputs.save(task.projectId, task.id, result.bytes, task.surface);

      if (controller.signal.aborted || this.tasks.get(task.id)?.status === 'cancelled') {
        await this.outputs.releaseGeneratedTaskResource(task.projectId, file.path, task.id);

        return;
      }
      this.tasks.setStatus(task.id, 'done', { file, usage: result.usage });
      this.progress(task.id, 'Generation completed.', 100);
    } catch (error) {
      // User-initiated cancel wins over provider error: the AbortController was
      // aborted while a downstream fetch was still in flight.
      if (controller.signal.aborted) {
        if (this.tasks.get(task.id)?.status !== 'cancelled') {
          this.tasks.setStatus(task.id, 'cancelled', { error: { code: 'CANCELLED', message: 'Media generation was cancelled.' } });
        }
      } else if (error instanceof MediaTimeoutError) {
        this.tasks.setStatus(task.id, 'failed', { error: { code: 'MEDIA_TIMEOUT', message: error.message } });
      } else {
        this.tasks.setStatus(task.id, 'failed', { error: { code: 'MEDIA_GENERATION_FAILED', message: error instanceof Error ? error.message : 'Media generation failed.' } });
      }
    } finally {
      this.controllers.delete(task.id);
      this.notify(task.id);
    }
  }

  /**
   * Restore polling of interrupted or failed tasks by using the upstream task identifier recorded; avoid redundant submissions.
   * @returns Updated task log; undefined is returned when a task is not found or the polling is terminated.
   * @throws When the state is not allowed, missing upstream identifier, or the service provider does not support recovery, a MediaRepollConflictError is thrown.
   */
  async repoll (taskId: string, signal?: AbortSignal): Promise<MediaTaskRecord | undefined> {
    const task = this.tasks.get(taskId);

    if (!task) {
      return undefined;
    }
    if (task.status !== 'interrupted' && task.status !== 'failed') {
      throw new MediaRepollConflictError(`Media task ${taskId} cannot be repolled — it is in status ${task.status}.`);
    }
    const externalTaskId = [...task.progress].reverse().find(entry => entry.externalTaskId)?.externalTaskId;

    if (!externalTaskId) {
      throw new MediaRepollConflictError(`Media task ${taskId} cannot be repolled — no external task id was recorded. Re-submit the task instead.`);
    }
    const provider = this.providers.get(task.providerId);

    if (!provider?.repoll) {
      throw new MediaRepollConflictError(`Media task ${taskId} cannot be repolled — provider ${task.providerId} is not available or does not support repoll.`);
    }
    const controller = new AbortController();
    const abortRepoll = (): void => controller.abort();

    signal?.addEventListener('abort', abortRepoll, { once: true });
    this.controllers.set(taskId, controller);
    try {
      this.tasks.setStatus(taskId, 'running');
      this.progress(taskId, `Repolling upstream task ${externalTaskId}…`, undefined, externalTaskId);
      const inputImages = [];

      for (const inputPath of task.request.inputAssetPaths ?? []) {
        inputImages.push(await this.outputs.readInput(task.projectId, inputPath));
      }
      const result = await provider.repoll(
        { projectId: task.projectId, surface: task.surface, model: task.model, prompt: task.request.prompt, options: task.request.options, inputImages },
        this.config.resolve(task.providerId), controller.signal,
        (message, percent, currentExternalTaskId) => {
          this.progress(taskId, message, percent, currentExternalTaskId ?? externalTaskId);
        },
        externalTaskId,
      );

      if (controller.signal.aborted) {
        return;
      }
      const file = await this.outputs.save(task.projectId, taskId, result.bytes, task.surface);

      if (controller.signal.aborted || this.tasks.get(taskId)?.status === 'cancelled') {
        await this.outputs.releaseGeneratedTaskResource(task.projectId, file.path, task.id);

        return this.tasks.get(taskId);
      }
      this.tasks.setStatus(taskId, 'done', { file, usage: result.usage });
      this.progress(taskId, 'Repoll completed.', 100, externalTaskId);

      return this.tasks.get(taskId);
    } catch (error) {
      // User-initiated cancel: keep the cancelled status already set by cancel().
      if (controller.signal.aborted) {
        if (this.tasks.get(taskId)?.status !== 'cancelled') {
          this.tasks.setStatus(taskId, 'cancelled', { error: { code: 'CANCELLED', message: 'Media generation was cancelled.' } });
        }

        return this.tasks.get(taskId);
      }
      // Upstream job is still running — flip back to `interrupted` so the
      // caller can retry repoll later; this is a transient, not a hard fail.
      if (error instanceof MediaRepollPendingError) {
        this.tasks.setStatus(taskId, 'interrupted', { error: { code: 'MEDIA_UPSTREAM_PENDING', message: error.message } });

        return this.tasks.get(taskId);
      }
      if (error instanceof MediaTimeoutError) {
        this.tasks.setStatus(taskId, 'failed', { error: { code: 'MEDIA_TIMEOUT', message: error.message } });

        return this.tasks.get(taskId);
      }
      this.tasks.setStatus(taskId, 'failed', { error: { code: 'MEDIA_GENERATION_FAILED', message: error instanceof Error ? error.message : 'Media repoll failed.' } });

      return this.tasks.get(taskId);
    } finally {
      signal?.removeEventListener('abort', abortRepoll);
      this.controllers.delete(taskId);
      this.notify(taskId);
    }
  }

  private progress (taskId: string, message: string, percent?: number, externalTaskId?: string): void {
    this.tasks.appendProgress(taskId, message, percent, externalTaskId);
    this.notify(taskId);
  }

  private notify (taskId: string): void {
    for (const listener of [...(this.waiters.get(taskId) ?? [])]) {
      listener();
    }
  }
}

export { MediaRequestConflictError };
