import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { parseCreateMediaTaskRequest } from '@galacean/artis-app-protocol';
import type { MediaTaskRecord, MediaToolResult } from '@galacean/artis-app-protocol';
import { MediaRepollConflictError } from '@galacean/artis-app-server/plugin';
import type { MediaService, CreativeExecutionContext } from '@galacean/artis-app-server/plugin';
import { resolveBudgetMS, resolvePollSchedule, DEFAULT_REPOLL_POLL_INTERVAL_INITIAL_MS, DEFAULT_REPOLL_POLL_INTERVAL_MAX_MS, DEFAULT_REPOLL_POLL_INTERVAL_BACKOFF } from '@galacean/artis-app-server/plugin';

/** Keep the public tool result identical for direct model calls and host tools. */
export function mediaToolResult (task: MediaTaskRecord, delivery: Pick<MediaToolResult, 'workspacePath' | 'workspaceError'> = {}): MediaToolResult {
  const result: MediaToolResult = { task, ...delivery };

  if (task.status === 'interrupted' || task.error?.code === 'MEDIA_TIMEOUT') {
    result.guidance = 'Use media_repoll with task.id if the host can resume this task. Never submit another generation to recover an existing result.';
  } else if (task.status === 'failed') {
    result.guidance = 'Report the failure. Keep the original references. A new paid attempt needs user authorization.';
  }

  return result;
}

const TERMINAL_STATUSES = new Set(['done', 'failed', 'interrupted', 'cancelled']);

export const MEDIA_GENERATION_TOOL_NAME = 'media_generate';

export const MEDIA_REPOLL_TOOL_NAME = 'media_repoll';

export class MediaGenerationToolError extends Error {
  constructor (readonly code: 'INVALID_ARGUMENTS' | 'MISSING_REFERENCES' | 'PROJECT_NOT_FOUND' | 'REQUEST_REJECTED', message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'MediaGenerationToolError';
  }
}

export class MediaRepollToolError extends Error {
  constructor (readonly code: 'MEDIA_TASK_NOT_FOUND' | 'NOT_REPOLLABLE', message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'MediaRepollToolError';
  }
}

export function createMediaGenerationTool (mediaService: MediaService): Record<string, unknown> | undefined {
  const configurations = new Map(mediaService.configuration().providers.map(configuration => [configuration.providerId, configuration]));
  const catalog = mediaService.models();
  const providerIds = catalog.providers
    .filter(provider => {
      const configuration = configurations.get(provider.id);

      return Boolean(configuration?.models) && provider.surfaces.some(surface => Boolean(configuration?.models[surface])) && (provider.id === 'custom-image' || provider.id === 'custom-gateway' || configuration?.apiKeyConfigured === true);
    })
    .map(provider => provider.id);
  const models = catalog.models.filter(model => providerIds.includes(model.providerId));

  if (providerIds.length === 0 || models.length === 0) {
    return undefined;
  }
  const surfaces = [...new Set(models.map(model => model.surface))];
  const modelIds = [...new Set(models.map(model => model.id))];
  const modelMapping = providerIds.map(providerId => {
    const ids = [...new Set(models.filter(model => model.providerId === providerId).map(model => model.id))];
    const perModel = ids.map(id => {
      const caps = models.find(model => model.id === id && model.providerId === providerId)?.capabilities ?? [];

      return `${id} [${caps.join(',')}]`;
    }).join(', ');

    return `${providerId}: ${perModel}`;
  }).join('; ');

  return {
    type: 'function',
    function: {
      name: MEDIA_GENERATION_TOOL_NAME,
      description: `Generate or edit a project media asset with a configured provider. Use only when the user explicitly requests generated media. Provider/model mappings with their declared capabilities: ${modelMapping}. Determine whether the request needs a specific source image or continuity with existing visual content. When it does, identify the matching attachment or project asset and pass its exact path via \`inputAssetPaths\`; use only models advertising the matching capability: 'i2i' for image references, 'i2v' for video references, or 'inpaint' for masked image edits. Do not silently omit a required reference or fall back to text-only generation; report missing assets or capabilities and ask whether to proceed without the reference. For masked edits, pass one PNG source image and a same-size RGBA PNG via \`maskAssetPath\`.`,
      parameters: {
        type: 'object', additionalProperties: false, required: ['surface', 'providerId', 'model', 'prompt', 'assetName'],
        properties: {
          surface: { type: 'string', enum: surfaces },
          providerId: { type: 'string', enum: providerIds },
          model: { type: 'string', enum: modelIds }, prompt: { type: 'string' },
          assetName: { type: 'string', maxLength: 128, description: 'Concise user-facing asset name. Reuse this exact value as the Canvas element name.' },
          inputAssetPaths: { type: 'array', items: { type: 'string' }, maxItems: 4, description: 'Exact project resource references of images relevant to the requested visual reference or continuity. Use only when the selected model advertises the matching capability: i2i for image references, i2v for video references, or inpaint for masked image edits.' },
          maskAssetPath: { type: 'string', description: 'Stable project reference to an RGBA PNG mask for one same-size PNG input image. Only supported by image providers/models with inpaint capability.' },
          options: { type: 'object', additionalProperties: true },
        },
      },
    },
  };
}

/** Signature used to dedup the live `media_task` SSE stream. Identical status,
 * externalTaskId, percent and (normalized) message collapse into one emit so a
 * long-running video no longer re-announces "RUNNING (elapsed 33s)" for every
 * gateway poll. Terminal transitions always emit. */
function mediaTaskSignature (task: MediaTaskRecord): string {
  if (TERMINAL_STATUSES.has(task.status)) {
    return `terminal:${task.status}`;
  }
  const latest = task.progress[task.progress.length - 1];

  if (!latest) {
    return `idle:${task.status}`;
  }
  const normalized = latest.message.replace(/elapsed\s+\d+s/g, 'elapsed Ns');

  return `${task.status}|${latest.externalTaskId ?? ''}|${typeof latest.percent === 'number' ? latest.percent : ''}|${normalized}`;
}

export async function executeMediaGenerationTool (input: {
  clientRequestId: string;
  runId?: string;
  draft: unknown;
  mediaService: MediaService;
  projectId: string;
  assertRunCanPerformSideEffects? (): Promise<void>;
  getCreativeExecutionContext? (): Promise<CreativeExecutionContext | undefined>;
  isCancelled (): boolean;
  onTask (task: MediaTaskRecord): Promise<void>;
}): Promise<MediaTaskRecord | undefined> {
  let request;

  try {
    request = parseCreateMediaTaskRequest({
      ...(input.draft && typeof input.draft === 'object' && !Array.isArray(input.draft) ? input.draft : {}),
      protocolVersion: PROTOCOL_VERSION,
      clientRequestId: input.clientRequestId,
    });
  } catch (error) {
    throw new MediaGenerationToolError('INVALID_ARGUMENTS', 'The provider returned invalid media arguments.', { cause: error });
  }
  if (request.assetName === undefined || request.assetName.trim().length === 0) {
    throw new MediaGenerationToolError('INVALID_ARGUMENTS', 'The provider must supply a user-facing asset name.');
  }
  let created;

  try {
    await input.assertRunCanPerformSideEffects?.();
    const creativeExecution = await input.getCreativeExecutionContext?.();

    const missingReferences = creativeExecution?.requiredInputAssetPaths?.filter(assetPath => !request.inputAssetPaths?.includes(assetPath)) ?? [];

    if (missingReferences.length > 0) {
      throw new MediaGenerationToolError(
        'MISSING_REFERENCES',
        `Missing confirmed reference assets: ${missingReferences.join(', ')}. Add every listed path to inputAssetPaths and retry; no media task was created.`,
      );
    }

    if (request.inputAssetPaths?.some(value => value.startsWith('artis-preview:'))) {
      const runId = input.runId;

      if (!runId) { throw new Error('Using a preview requires the current run.'); }
      request.inputAssetPaths = await Promise.all(request.inputAssetPaths.map(async value => value.startsWith('artis-preview:')
        ? input.mediaService.retainPreview(input.projectId, runId, value) : value));
      await input.assertRunCanPerformSideEffects?.();
    }
    if (input.isCancelled()) { return; }
    created = input.mediaService.create(input.projectId, request, creativeExecution);
  } catch (error) {
    if (error instanceof MediaGenerationToolError && error.code === 'MISSING_REFERENCES') {
      throw error;
    }
    throw new MediaGenerationToolError('REQUEST_REJECTED', error instanceof Error ? error.message : 'The media request was rejected.', { cause: error });
  }
  if (!created) {
    throw new MediaGenerationToolError('PROJECT_NOT_FOUND', 'The media project was not found.');
  }
  let task = created.task;

  await input.onTask(task);
  let lastSignature = mediaTaskSignature(task);

  while (!TERMINAL_STATUSES.has(task.status) && !input.isCancelled()) {
    task = await input.mediaService.wait(task.id) ?? task;
    // Dedup repeated in-flight progress events so a long video task no longer
    // fans out one `media_task` SSE for every gateway poll. We always surface
    // terminal transitions; identical status, externalTaskId, percent and
    // normalized message collapse into a single emit (the runtime still re-
    // polls each round behind the scenes, the agent just stops seeing the
    // noise). Diagnostic details remain in `task.progress` for the postmortem.
    const signature = mediaTaskSignature(task);

    if (signature === lastSignature) {
      continue;
    }
    await input.onTask(task);
    lastSignature = signature;
  }

  return input.isCancelled() ? undefined : task;
}

/**
 * Build the agent-facing JSON function-tool descriptor for `media_repoll`.
 * Returns undefined if no media provider is currently configured.
 */
export function createMediaRepollTool (mediaService: MediaService): Record<string, unknown> | undefined {
  const configurations = new Map(mediaService.configuration().providers.map(c => [c.providerId, c]));
  const catalog = mediaService.models();
  const providerIds = catalog.providers
    .filter(provider => {
      const configuration = configurations.get(provider.id);

      return Boolean(configuration?.models) && provider.surfaces.some(surface => Boolean(configuration?.models[surface])) && (provider.id === 'custom-image' || provider.id === 'custom-gateway' || configuration?.apiKeyConfigured === true);
    })
    .map(provider => provider.id);

  if (providerIds.length === 0) {
    return undefined;
  }

  return {
    type: 'function',
    function: {
      name: MEDIA_REPOLL_TOOL_NAME,
      description: 'Use task.id as taskId to resume an interrupted task or a task that failed with MEDIA_TIMEOUT. The host checks for a saved upstream job and returns the updated task in result.task. This never submits a new generation.',
      parameters: {
        type: 'object', additionalProperties: false, required: ['taskId'],
        properties: { taskId: { type: 'string', description: 'Local id of the interrupted or failed media task to resume.' } },
      },
    },
  };
}

/** Total time a single executeMediaRepollTool invocation may spend retrying before giving up. */
const DEFAULT_REPOLL_TOTAL_TIMEOUT_MS = 15 * 60_000;

/**
 * Execute the `media_repoll` tool for a given model-emitted task id. Re-polls
 * the upstream job, looping at the configured poll interval until the task is
 * terminal, the run is cancelled, or the repoll total-time budget elapses.
 * Throws a `MediaRepollToolError` for tool-invalid states (task not found,
 * task not repollable, bad arguments). Re-poll `MediaRepollConflictError`
 * values from the service are surfaced as the tool-level `NOT_REPOLLABLE`
 * code so the runtime maps them to a structured agent failure.
 */
export async function executeMediaRepollTool (input: {
  taskId: string;
  projectId?: string;
  mediaService: MediaService;
  isCancelled (): boolean;
  onTask (task: MediaTaskRecord): Promise<void>;
}): Promise<MediaTaskRecord | undefined> {
  const existing = input.mediaService.get(input.taskId);

  if (!existing) {
    throw new MediaRepollToolError('MEDIA_TASK_NOT_FOUND', `Media task ${input.taskId} was not found.`);
  }
  if (input.projectId && existing.projectId !== input.projectId) {
    throw new MediaRepollToolError('MEDIA_TASK_NOT_FOUND', `Media task ${input.taskId} was not found.`);
  }
  if (existing.status !== 'interrupted' && existing.status !== 'failed') {
    throw new MediaRepollToolError('NOT_REPOLLABLE', `Media task ${input.taskId} is in status ${existing.status}; only interrupted or failed tasks can be resumed.`);
  }
  if (input.isCancelled()) { return undefined; }
  if (existing.status === 'failed' && existing.error?.code !== 'MEDIA_TIMEOUT') {
    throw new MediaRepollToolError('NOT_REPOLLABLE', 'Only failed tasks with MEDIA_TIMEOUT can be resumed.');
  }
  let task = existing;

  await input.onTask(task);
  let lastSignature = mediaTaskSignature(task);
  const startedAt = Date.now();
  const totalMs = resolveBudgetMS('AA_MEDIA_REPOLL_TOTAL_TIMEOUT_MS', undefined, DEFAULT_REPOLL_TOTAL_TIMEOUT_MS);
  const pollSchedule = resolvePollSchedule({}, 'AA_MEDIA_REPOLL_POLL_INTERVAL', {
    initialMs: DEFAULT_REPOLL_POLL_INTERVAL_INITIAL_MS,
    maxMs: DEFAULT_REPOLL_POLL_INTERVAL_MAX_MS,
    factor: DEFAULT_REPOLL_POLL_INTERVAL_BACKOFF,
  });
  let pollMs = pollSchedule.mode === 'fixed' ? pollSchedule.intervalMs : pollSchedule.initialMs;
  let lastTaskStatus: MediaTaskRecord['status'] = existing.status;
  let attempts = 0;

  while ((attempts === 0 || task.status !== 'done' && task.status !== 'failed' && task.status !== 'cancelled') && !input.isCancelled() && Date.now() - startedAt < totalMs) {
    if (attempts > 0) {
      const remaining = totalMs - (Date.now() - startedAt);

      if (remaining <= 0) {
        break;
      }
      if (pollSchedule.mode === 'adaptive') {
        pollMs = task.status !== lastTaskStatus
          ? pollSchedule.initialMs
          : Math.min(Math.round(pollMs * pollSchedule.factor), pollSchedule.maxMs);
        lastTaskStatus = task.status;
      }
      await new Promise<void>(resolve => setTimeout(resolve, Math.min(pollMs, remaining)));
    }
    attempts += 1;
    try {
      task = (await input.mediaService.repoll(input.taskId)) ?? task;
    } catch (error) {
      if (error instanceof MediaRepollConflictError) {
        throw new MediaRepollToolError('NOT_REPOLLABLE', error.message, { cause: error });
      }
      throw error;
    }
    const signature = mediaTaskSignature(task);

    if (signature !== lastSignature) {
      await input.onTask(task);
      lastSignature = signature;
    }
  }

  return input.isCancelled() ? undefined : task;
}
