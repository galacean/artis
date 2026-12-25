import type { CreateMediaTaskRequest, MediaTaskRecord, UploadProjectAssetResponse } from '@galacean/artis-app-protocol';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { translate as t } from '../../shared/i18n';

/** The daemon-facing surface used by canvas media operations. */
export type MediaTaskClient = {
  uploadProjectBinaryAsset: (projectId: string, file: File, signal?: AbortSignal) => Promise<UploadProjectAssetResponse>;
  createMediaTask: (projectId: string, input: CreateMediaTaskRequest) => Promise<{ task: MediaTaskRecord }>;
  waitMediaTask: (taskId: string, projectId?: string) => Promise<{ task: MediaTaskRecord }>;
  cancelMediaTask: (taskId: string, projectId?: string) => Promise<unknown>;
}

export type ImageExpandTaskInput = {
  client: MediaTaskClient;
  projectId: string;
  sourceFile: File;
  maskFile: File;
  clientRequestId: string;
  providerId: MediaTaskRecord['providerId'];
  model: string;
  prompt: string;
  providerSize: string;
  signal: AbortSignal;
  onProgress?: (task: MediaTaskRecord) => void;
}

const MEDIA_TERMINAL_STATUSES = new Set<MediaTaskRecord['status']>(['done', 'failed', 'interrupted', 'cancelled']);

/** Wait for progress notifications until the daemon returns a terminal task. */
export async function waitForMediaTask (
  client: Pick<MediaTaskClient, 'waitMediaTask' | 'cancelMediaTask'>,
  taskId: string,
  signal: AbortSignal,
  onProgress?: (task: MediaTaskRecord) => void,
  projectId?: string,
): Promise<MediaTaskRecord> {
  let aborted = signal.aborted;
  const onAbort = (): void => {
    aborted = true;
    void client.cancelMediaTask(taskId, projectId).catch(() => undefined);
  };

  signal.addEventListener('abort', onAbort, { once: true });
  try {
    while (!aborted) {
      const response = await client.waitMediaTask(taskId, projectId);

      signal.throwIfAborted();
      onProgress?.(response.task);
      if (MEDIA_TERMINAL_STATUSES.has(response.task.status)) {
        return response.task;
      }
    }
    throw new DOMException(t('canvas:canvasImageExpandModel.imageExpansionHasBeenCanceled'), 'AbortError');
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

/** Upload the padded source/mask, submit the provider task, and wait for completion. */
export async function executeImageExpandTask (input: ImageExpandTaskInput): Promise<MediaTaskRecord> {
  const { client, projectId, signal, onProgress } = input;

  signal.throwIfAborted();
  const [sourceUpload, maskUpload] = await Promise.all([
    client.uploadProjectBinaryAsset(projectId, input.sourceFile, signal),
    client.uploadProjectBinaryAsset(projectId, input.maskFile, signal),
  ]);

  signal.throwIfAborted();
  const mediaRequest: CreateMediaTaskRequest = {
    protocolVersion: PROTOCOL_VERSION,
    clientRequestId: input.clientRequestId,
    surface: 'image',
    providerId: input.providerId,
    model: input.model,
    prompt: input.prompt,
    inputAssetPaths: [sourceUpload.asset.path],
    maskAssetPath: maskUpload.asset.path,
    options: { size: input.providerSize },
  };
  const response = await client.createMediaTask(projectId, mediaRequest);

  if (signal.aborted) {
    await client.cancelMediaTask(response.task.id).catch(() => undefined);
    throw new DOMException(t('canvas:canvasImageExpandModel.imageExpansionHasBeenCanceled'), 'AbortError');
  }
  onProgress?.(response.task);

  return waitForMediaTask(client, response.task.id, signal, onProgress, projectId);
}
