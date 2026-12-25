import { ArtisItemType } from '@galacean/artis';
import type { AssetImportCommandInput, ItemSchema, SpriteItemSchema } from '@galacean/artis';
import type { MediaModelDescriptor, MediaTaskRecord } from '@galacean/artis-app-protocol';
import { LocalizedError, localizedMessage } from '../../shared/i18n';
import type { DisplayMessage } from '../../shared/i18n';
import { projectAssetURL } from '../../shared/project-asset';
import {
  buildExpandClientRequestId,
  createPaddedImageFiles,
  expandTargetSize,
  providerImageSize,
  readImagePixelSize,
} from './canvas-image-expand-model';
import type { ExpandBox, ExpandMargins, ImageSize } from './canvas-image-expand-model';
import { executeImageExpandTask } from './canvas-media-task-adapter';
import type { MediaTaskClient } from './canvas-media-task-adapter';
import { buildImageExpandImportInput } from './canvas-media-output-adapter';
import type { MediaImageOutput } from './media-operation';

export type ImageExpandProgress = {
  phase: 'preparing' | 'uploading' | 'queued' | 'running' | 'importing' | 'success' | 'error' | 'cancelled';
  percent?: number;
  taskId?: string;
}

export type ImageExpandState = {
  status: 'idle' | 'preparing' | 'running' | 'success' | 'error' | 'cancelled';
  message?: DisplayMessage;
  progress?: ImageExpandProgress;
  retryAvailable: boolean;
}

type ImageExpandRetry = {
  itemId: string;
  sourceFingerprint: string;
  generatedUrl: string;
  output: MediaImageOutput;
  margins: ExpandMargins;
  generatedSize: ImageSize;
  taskId: string;
}

type ImportCommand = { completion?: Promise<unknown>; error?: Error; undo(): void }

export type ImageExpandControllerOptions = {
  projectId: string;
  getClient(): MediaTaskClient | undefined;
  getSource(itemId: string): ItemSchema | undefined;
  getSourceId(): string | undefined;
  canEdit(): boolean;
  importAsset(input: AssetImportCommandInput): ImportCommand;
  exitTool(): void;
  flush(): Promise<void>;
  onChange(state: ImageExpandState): void;
  prepare?: typeof createPaddedImageFiles;
  generate?: typeof executeImageExpandTask;
  readSize?: typeof readImagePixelSize;
  assetURL?(path: string): string;
}

function fingerprint (source: ItemSchema | undefined): string | undefined {
  if (source?.type !== ArtisItemType.SPRITE) {
    return undefined;
  }

  return JSON.stringify({ image: source.property.image, width: source.property.width, height: source.property.height,
    position: source.property.position, rotation: source.property.rotation, scale: source.property.scale, parentId: source.parentId });
}

export class CanvasImageExpandController {
  private controller?: AbortController;
  private taskId?: string;
  private request?: object;
  private undoImport?: () => void;
  private retryResult?: ImageExpandRetry;
  private box?: ExpandBox;
  private disposed = false;
  private state: ImageExpandState = { status: 'idle', retryAvailable: false };

  constructor (private readonly options: ImageExpandControllerOptions) { }

  get snapshot (): ImageExpandState { return this.state; }
  get lockedBox (): ExpandBox | undefined { return this.box; }
  get active (): boolean { return Boolean(this.controller ?? this.taskId ?? this.request ?? this.undoImport ?? this.retryResult); }

  reset (message?: DisplayMessage): void {
    this.invalidate();
    this.update({ status: 'idle', message, progress: undefined, retryAvailable: false });
  }

  cancel (): string | undefined {
    const taskId = this.invalidate();

    this.update({ status: 'cancelled', message: localizedMessage('canvas:canvasImageExpandController.imageExpansionTaskHasBeenCancelled'), progress: { phase: 'cancelled', ...(taskId ? { taskId } : {}) } });

    return taskId;
  }

  invalidate (): string | undefined {
    const taskId = this.taskId;
    const undo = this.undoImport;

    this.request = undefined;
    this.controller?.abort();
    this.controller = undefined;
    this.taskId = undefined;
    this.undoImport = undefined;
    this.retryResult = undefined;
    this.box = undefined;
    if (taskId) {
      void this.options.getClient()?.cancelMediaTask(taskId, this.options.projectId).catch(() => undefined);
    }
    try {
      undo?.();
    } catch {
      return taskId;
    } finally {
      this.update({ retryAvailable: false });
    }

    return taskId;
  }

  async apply (itemId: string, prompt: string, box: ExpandBox, model: MediaModelDescriptor): Promise<void> {
    const client = this.options.getClient();
    const source = this.options.getSource(itemId);
    const sourceFingerprint = fingerprint(source);

    if (this.disposed || !client || !this.options.canEdit() || this.options.getSourceId() !== itemId) {
      return;
    }
    if (source?.type !== ArtisItemType.SPRITE || typeof source.property.image !== 'string' || !source.property.image || !sourceFingerprint) {
      this.fail(localizedMessage('canvas:canvasImageExpandController.unableToReadOriginalPictureOrEnlarged'));

      return;
    }
    this.invalidate();
    const controller = new AbortController();
    const request = {};

    this.controller = controller;
    this.request = request;
    this.box = box;
    this.update({ status: 'preparing', message: undefined, progress: { phase: 'preparing' } });
    try {
      const sourcePath = source.property.image;
      const prepared = await (this.options.prepare ?? createPaddedImageFiles)(sourcePath.startsWith('assets/') ? this.assetURL(sourcePath) : sourcePath, box, controller.signal);

      if (!this.current(request)) {
        return;
      }
      const margins = prepared.margins;
      const target = expandTargetSize({ width: prepared.sourceWidth, height: prepared.sourceHeight }, margins);

      this.update({ progress: { phase: 'uploading' } });
      const task = await (this.options.generate ?? executeImageExpandTask)({
        client, projectId: this.options.projectId, sourceFile: prepared.sourceFile, maskFile: prepared.maskFile,
        clientRequestId: buildExpandClientRequestId(this.options.projectId, itemId, sourcePath, margins, model.id),
        providerId: model.providerId, model: model.id, prompt, providerSize: providerImageSize(target), signal: controller.signal,
        onProgress: task => { if (this.current(request)) { this.taskProgress(task); } },
      });

      if (!this.current(request)) {
        return;
      }
      this.taskId = task.id;
      if (task.status === 'cancelled' || task.status === 'interrupted') {
        this.update({ status: 'cancelled', message: localizedMessage('canvas:canvasImageExpandController.imageExpansionTaskHasBeenCancelled'), progress: { phase: 'cancelled', taskId: task.id } });

        return;
      }
      if (task.status !== 'done' || !task.file) {
        throw task.error?.message ? new Error(task.error.message) : new LocalizedError('canvas:canvasImageExpandController.imageExpansionTaskFailed');
      }
      const generatedUrl = this.assetURL(task.file.path);
      const generatedSize = await (this.options.readSize ?? readImagePixelSize)(generatedUrl, controller.signal);

      if (!this.current(request)) {
        return;
      }
      this.validateSource(itemId, sourceFingerprint);
      this.retryResult = { itemId, sourceFingerprint, generatedUrl: task.file.path, generatedSize, margins, taskId: task.id,
        output: { kind: 'image', assetPath: task.file.path, width: generatedSize.width, height: generatedSize.height } };
      this.update({ retryAvailable: true });
      await this.importResult(this.retryResult, request);
    } catch (error) {
      if (this.current(request)) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          this.cancel();
        } else {
          this.fail(error instanceof Error ? error : localizedMessage('canvas:canvasImageExpandController.imageExpansionFailed'));
        }
      }
    } finally {
      if (this.current(request)) {
        this.controller = undefined;
        this.taskId = undefined;
        this.undoImport = undefined;
        this.box = undefined;
      }
    }
  }

  async retry (): Promise<void> {
    const retry = this.retryResult;

    if (this.disposed || !retry || this.state.status === 'preparing' || this.state.status === 'running') {
      return;
    }
    const request = {};

    this.request = request;
    this.update({ status: 'running' });
    try {
      await this.importResult(retry, request);
    } catch (error) {
      if (this.current(request) && this.retryResult === retry) {
        this.fail(error instanceof Error ? error : localizedMessage('canvas:canvasImageExpandController.failedToImportImageExpansionResults'));
      }
    }
  }

  dispose (): void {
    this.disposed = true;
    this.invalidate();
  }

  private async importResult (retry: ImageExpandRetry, request: object): Promise<void> {
    if (!this.current(request)) {
      return;
    }
    if (!this.options.canEdit()) {
      throw new LocalizedError('canvas:canvasImageExpandController.canvasIsCurrentlyNotEditable');
    }
    const source = this.validateSource(retry.itemId, retry.sourceFingerprint);

    this.update({ message: undefined, progress: { phase: 'importing', percent: 100, taskId: retry.taskId } });
    try {
      const command = this.options.importAsset(buildImageExpandImportInput({ source, generatedUrl: retry.generatedUrl, output: retry.output,
        margins: retry.margins, generatedSize: retry.generatedSize, sourceItemId: retry.itemId, taskId: retry.taskId }));

      this.undoImport = () => command.undo();
      await command.completion;
      if (!this.current(request)) {
        return;
      }
      if (command.error) {
        throw command.error;
      }
      this.undoImport = undefined;
      this.retryResult = undefined;
      this.update({ status: 'success', retryAvailable: false,
        progress: { phase: 'success', percent: 100, taskId: retry.taskId } });
      this.options.exitTool();
      await this.options.flush();
    } catch (error) {
      if (this.current(request)) {
        const undo = this.undoImport;

        this.undoImport = undefined;
        try { undo?.(); } catch { throw error; }
      }
      throw error;
    }
  }

  private validateSource (itemId: string, sourceFingerprint: string): SpriteItemSchema {
    const source = this.options.getSource(itemId);

    if (source?.type !== ArtisItemType.SPRITE || fingerprint(source) !== sourceFingerprint || this.options.getSourceId() !== itemId) {
      throw new LocalizedError('canvas:canvasImageExpandController.originalPictureHasChangedAndEnlargementResult');
    }

    return source;
  }

  private taskProgress (task: MediaTaskRecord): void {
    this.taskId = task.id;
    const latest = task.progress.at(-1);
    const phase: ImageExpandProgress['phase'] = task.status === 'queued' ? 'queued' : task.status === 'running' ? 'running' : task.status === 'done' ? 'importing'
      : task.status === 'cancelled' || task.status === 'interrupted' ? 'cancelled' : 'error';

    this.update({ progress: { phase, percent: latest?.percent, taskId: task.id },
      message: phase === 'error' ? task.error?.message ?? localizedMessage('canvas:canvasImageExpandController.imageExpansionTaskFailed') : undefined,
      ...(phase === 'queued' || phase === 'running' ? { status: 'running' } : {}) });
  }

  fail (message: DisplayMessage): void {
    this.update({ status: 'error', retryAvailable: this.retryResult !== undefined, message,
      progress: { phase: 'error', taskId: this.taskId } });
  }

  private current (request: object): boolean { return !this.disposed && this.request === request; }

  private update (patch: Partial<ImageExpandState>): void {
    if (!this.disposed) {
      this.state = { ...this.state, ...patch };
      this.options.onChange(this.state);
    }
  }

  private assetURL (path: string): string { return this.options.assetURL?.(path) ?? projectAssetURL(this.options.projectId, path) ?? path; }
}
