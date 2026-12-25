import { CommandResourceStage } from '../../types';
import { generateGUID } from '../../../../shared';
import { createCommandFailure, captureItemFailures, createFailureRecorder } from '../../failure';
import { deepClone } from '../../../../utils/common-utils';
import { createAbortError } from '../../../../utils/abort-error';
import { enrichResourceError, normalizeResourceError } from '../../../asset/resource-error';
import { ArtisItemType } from '../../../item';
import type {
  ItemService,
  AssetImportService,
  AssetImportSession,
} from '../../../service';
import type { SpriteItemSchema } from '../../../types';
import type { Command, CommandFailureInfo, CommandMutationSink } from '../../types';
import { ItemCreateCommand } from '../item/item-create-command';
import type { NormalizedBox } from './image-cut-commit-command';

/** Public parameters of `sprite.createFromCut` */
export type SpriteCreateFromCutCommandInput = {
  /** The ID of the Sprite element as the source for the cut. */
  sourceItemId: string;
  /** Crop the region using normalized image coordinates. */
  cropBox: NormalizedBox;
  /** Set the pixel spacing around the resource's perimeter. */
  gap?: number;
  /** Does the Sprite get selected after it is created? */
  select?: boolean;
}

/** Image cropping parameters for encoding, used with the `{@link encodeSpriteCut}` method. */
export type SpriteCutEncoderInput = {
  /** Source image URL. */
  imageUrl: string;
  /** Normalize and crop the region. */
  cropBox: NormalizedBox;
  /** Output the filename. */
  fileName: string;
  /** Cancel the signal. */
  signal: AbortSignal;
}

/**
 * @internal
 * Crop the specified normalization area of the image into a file and return the output pixel dimensions.
 * @param input Source image URL, cropping area, output file name, and cancellation signal.
 */
export type SpriteCutEncoder = (input: SpriteCutEncoderInput) => Promise<{
  file: File;
  pixelSize: { width: number; height: number };
}>

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type SpriteCreateFromCutCommandArgs = SpriteCreateFromCutCommandInput & {
  itemService: ItemService;
  assetImportService: AssetImportService;
  encodeCut: SpriteCutEncoder;
  /** Read the selection before the cut to restore it when undoing. */
  getSelectedIds: () => string[];
  /**
   * Apply the specified element ID list as the current selection.
   * @param ids List of selected runtime element IDs.
   */
  applySelection: (ids: string[]) => void;
  /**
   * Convert the business element ID to the runtime ID used for the selection.
   * @param itemId Business Element ID to be converted.
   */
  toSelectionId: (itemId: string) => string;
}

/**
 * Crop the source Sprite's image data and create a new resource and new Sprite.
 */
export class SpriteCreateFromCutCommand implements Command {
  readonly id: string;
  readonly commandId = 'sprite.createFromCut';
  readonly isHistorical = true;
  readonly params: Record<string, unknown>;
  ready: Promise<void> = Promise.resolve();
  completion: Promise<void> = Promise.resolve();

  private readonly sourceItemId: string;
  private readonly sourceUrl: string;
  private readonly cropBox: NormalizedBox;
  private readonly gap: number;
  private readonly select: boolean;
  private readonly itemService: ItemService;
  private readonly assetImportService: AssetImportService;
  private readonly encodeCut: SpriteCutEncoder;
  private readonly getSelectedIds: () => string[];
  private readonly applySelection: (ids: string[]) => void;
  private readonly toSelectionId: (itemId: string) => string;
  private readonly initialSchema: SpriteItemSchema;
  private readonly sourceSnapshot: SpriteItemSchema;

  private createCommand?: ItemCreateCommand;
  private activeSession?: AssetImportSession;
  private oldSelectedIds?: string[];
  private currentId?: string;
  private finalSchema?: SpriteItemSchema;
  private failureSchema?: SpriteItemSchema;
  private failureError?: Error;
  private failureInfo?: CommandFailureInfo;
  private resourceGeneration = 0;
  private _finalUrl?: string;
  private mutationSink?: CommandMutationSink;

  /**
   * Validate the source Sprite against the crop area and save the source snapshot and new element placeholder data.
   * @param args Source element, cropping box, padding, encoding, import, and selection dependencies.
   * @internal
   */
  constructor (args: SpriteCreateFromCutCommandArgs) {
    this.id = `sprite.createFromCut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (typeof args.sourceItemId !== 'string' || args.sourceItemId.length === 0) {
      throw new Error('[Artis] sprite.createFromCut 参数 sourceItemId 不能为空');
    }
    this.sourceItemId = args.sourceItemId;
    this.itemService = args.itemService;
    const source = args.itemService.getArtisItem(args.sourceItemId);

    if (source?.type !== ArtisItemType.SPRITE) {
      throw new Error(`[Artis] sprite.createFromCut 源元素必须为 Sprite: ${args.sourceItemId}`);
    }
    const sourceSchema = source.toSchema(true);

    if (sourceSchema.type !== ArtisItemType.SPRITE) {
      throw new Error(`[Artis] sprite.createFromCut 无法读取 Sprite Schema: ${args.sourceItemId}`);
    }
    this.sourceSnapshot = deepClone(sourceSchema);
    this.sourceUrl = sourceSchema.property.image?.trim() ?? '';
    if (!this.sourceUrl) {
      throw new Error('[Artis] sprite.createFromCut 源 Sprite 缺少 canonical image URL');
    }
    this.cropBox = normalizeCropBox(args.cropBox);
    this.gap = args.gap ?? 20;
    if (typeof this.gap !== 'number' || !Number.isFinite(this.gap) || this.gap < 0) {
      throw new Error('[Artis] sprite.createFromCut 参数 gap 必须为非负有限数值');
    }
    this.select = args.select ?? true;
    if (typeof this.select !== 'boolean') {
      throw new Error('[Artis] sprite.createFromCut 参数 select 必须为 boolean');
    }
    this.assetImportService = args.assetImportService;
    this.encodeCut = args.encodeCut;
    this.getSelectedIds = args.getSelectedIds;
    this.applySelection = args.applySelection;
    this.toSelectionId = args.toSelectionId;
    this.validateSourceGeometry();
    this.validateParent(sourceSchema.parentId);
    this.initialSchema = this.buildInitialSchema();
    this.params = {
      sourceItemId: this.sourceItemId,
      cropBox: deepClone(this.cropBox),
      gap: this.gap,
      select: this.select,
    };
  }

  /** Create a new Sprite synchronously, asynchronously cut, encode, upload, and replace the source. */
  execute (): void {
    this.resourceGeneration++;
    this.mutationSink = this.itemService.captureMutationSink();
    this.oldSelectedIds ??= [...this.getSelectedIds()];
    this.failureError = undefined;
    this.failureInfo = undefined;
    this.createItem(this.initialSchema);
    this.ready = Promise.resolve();
    this.startPipeline();
  }

  /** Do not cut or upload; delete only the new Sprite; the source Sprite is never involved in the undo process. */
  undo (): void {
    this.resourceGeneration++;
    this.mutationSink = this.itemService.captureMutationSink();
    this.cancelActive(false);
    this.createCommand?.undo();
    if (this.select && this.oldSelectedIds) {
      this.applySelection([...this.oldSelectedIds]);
    }
    this.ready = Promise.resolve();
    this.completion = Promise.resolve();
    this.failureInfo = undefined;
  }

  /** After a successful operation, use the final Schema to rebuild, avoiding redundant cropping and uploads. */
  redo (): void {
    this.resourceGeneration++;
    this.failureInfo = undefined;
    this.mutationSink = this.itemService.captureMutationSink();
    if (this.finalSchema) {
      this.createItem(this.finalSchema);
      this.ready = Promise.resolve();
      const generation = this.resourceGeneration;
      const child = this.createCommand!;
      const itemId = this.currentId;

      this.completion = child.completion.then(() => {
        if (generation !== this.resourceGeneration) {
          return;
        }
        this.failureInfo = child.failure;
        this.failureError = child.failure?.error;
      }).catch((error: unknown) => {
        if (generation !== this.resourceGeneration) {
          return;
        }
        const failure = normalizeResourceError(error);

        this.failureError = failure;
        this.failureInfo = child.failure ?? createCommandFailure(failure, {
          stage: CommandResourceStage.LOAD,
          itemId,
        });
      });
      void this.completion.catch(() => undefined);

      return;
    }
    if (this.failureSchema && this.failureError) {
      this.createItem(this.failureSchema);
      this.itemService.markResourceImportFailed(
        this.currentId!,
        this.failureError,
        this.commandId,
        this.sourceUrl,
      );
      this.failureInfo = createCommandFailure(this.failureError, {
        stage: CommandResourceStage.IMPORT,
        itemId: this.currentId,
        resourceUrl: this.sourceUrl,
      });
      this.ready = Promise.resolve();
      this.completion = Promise.resolve();

      return;
    }
    this.createItem(this.initialSchema);
    this.ready = Promise.resolve();
    this.startPipeline();
  }

  /** Explicitly cancel the placeholder, but stop encoding/uploading and close the loading. */
  cancel (): void {
    this.cancelActive(true);
  }

  /** The code explicitly marks the replay as non-replayable when using Canvas/CORS and an Upload Provider. */
  serializeReplay (): { args: SpriteCreateFromCutCommandInput; replayable: false } {
    return {
      args: {
        sourceItemId: this.sourceItemId,
        cropBox: deepClone(this.cropBox),
        gap: this.gap,
        select: this.select,
      },
      replayable: false,
    };
  }

  /** Read the ID of the latest created Sprite. */
  get createdId (): string | undefined {
    return this.currentId;
  }

  /** Return a list of new Sprite IDs; return an empty list if no Sprite has been created. */
  get createdIds (): string[] {
    return this.currentId === undefined ? [] : [this.currentId];
  }

  /** Read the URL of the final resource after uploading a cropped file and successfully applying it. */
  get finalUrl (): string | undefined {
    return this._finalUrl;
  }

  /** Read the failure reason for current cut, upload, or resource replacement process records. */
  get error (): Error | undefined {
    return this.failureError;
  }

  /** Structured details of the latest cropped-image import failure; does not change completion resolve semantics. */
  get failure (): CommandFailureInfo | undefined {
    return this.failureInfo;
  }

  /** Unified Command Failure Details Export. */
  get failures (): readonly CommandFailureInfo[] {
    return this.failureInfo === undefined ? [] : [this.failureInfo];
  }

  /** Generate a placeholder positioned to the right of the source element, based on the source element snapshot, crop ratio, and spacing. */
  private buildInitialSchema (): SpriteItemSchema {
    const property = this.sourceSnapshot.property;
    const scale = requireScale(property.scale);
    const sourceWidth = requirePositiveNumber(property.width, 'width');
    const sourceHeight = requirePositiveNumber(property.height, 'height');
    const width = sourceWidth * this.cropBox.width;
    const height = sourceHeight * this.cropBox.height;
    const sourcePosition = requirePosition(property.position);
    const absScaleX = Math.abs(scale[0]);
    const absScaleY = Math.abs(scale[1]);
    const position: [number, number] = [
      sourcePosition[0] + ((sourceWidth * absScaleX) + (width * absScaleX)) / 2 + this.gap,
      sourcePosition[1] - ((sourceHeight * absScaleY) - (height * absScaleY)) / 2,
    ];

    return {
      type: ArtisItemType.SPRITE,
      id: generateGUID(),
      name: `${this.sourceSnapshot.name ?? '图片'}-裁切`,
      parentId: this.sourceSnapshot.parentId,
      property: {
        image: '',
        width,
        height,
        position,
        scale,
        sizeMode: 'fixed',
      },
    };
  }

  /**
   * Create a cut-off result element and restore the parent container to its original state. If the operation fails, roll back the changes.
   * @param schema Create a placeholder, finished, or failure state Sprite Schema.
   */
  private createItem (schema: SpriteItemSchema): void {
    const command = new ItemCreateCommand({ schemas: deepClone(schema), itemService: this.itemService });

    command.execute();
    this.createCommand = command;
    this.currentId = command.createdIds[0];
    if (!this.currentId) {
      command.undo();
      throw new Error('[Artis] sprite.createFromCut 未获得新 Sprite ID');
    }
    try {
      this.attachToParent(schema.parentId, this.mutationSink);
      if (schema.parentId != null && schema.parentId !== '') {
        this.itemService.updateItemTransform(this.currentId, {
          position: [...schema.property.position!],
          width: schema.property.width,
          height: schema.property.height,
          scale: [...(schema.property.scale ?? [1, 1])],
        }, this.mutationSink);
      }
      if (this.select) {
        this.applySelection([this.toSelectionId(this.currentId)]);
      }
    } catch (error) {
      command.undo();
      if (this.oldSelectedIds) {
        this.applySelection([...this.oldSelectedIds]);
      }
      throw error;
    }
  }

  /** Start a cancelable cropping, uploading, and source swapping process, and save the final result. */
  private startPipeline (): void {
    this.cancelActive(false);
    const session = this.assetImportService.createSession();
    const currentId = this.currentId!;
    const mutationSink = this.mutationSink;

    this.activeSession = session;
    this.completion = Promise.resolve()
      .then(() => this.encodeCut({
        imageUrl: this.sourceUrl,
        cropBox: deepClone(this.cropBox),
        fileName: `sprite-cut-${this.sourceItemId}.png`,
        signal: session.signal,
      }))
      .then(async result => {
        session.assertActive();
        const { url } = await session.uploadAsset('image', result.file);

        session.assertActive();
        const recorder = createFailureRecorder();
        const changed = await captureItemFailures(this.itemService, recorder,
          () => this.itemService.replaceSourceSilent(currentId, url, { mutationSink }), { stage: CommandResourceStage.IMPORT });

        session.assertActive();
        if (!changed) {
          const loadError = recorder.failures[0]?.error;

          throw loadError instanceof Error
            ? loadError
            : new Error(`[Artis] sprite.createFromCut 无法应用裁切资源: ${currentId}`);
        }
        this._finalUrl = url;
        const schema = this.itemService.getItemSchema(currentId, true);

        if (schema?.type !== ArtisItemType.SPRITE) {
          throw new Error(`[Artis] sprite.createFromCut 完成后找不到新 Sprite: ${currentId}`);
        }
        this.finalSchema = deepClone(schema);
        this.failureSchema = undefined;
        this.failureError = undefined;
        this.failureInfo = undefined;
      })
      .catch((error: unknown) => {
        this.handlePipelineError(session, currentId, error);
      })
      .finally(() => {
        if (this.activeSession === session) {
          this.activeSession = undefined;
        }
        session.dispose();
        mutationSink?.({ type: 'scene.refresh' });
      });
    void this.completion.catch(() => undefined);
  }

  /**
   * Ignore cancellation or old session errors and save the error state and snapshot for the current cut failure.
   * @param session Generate an import session to filter out expired results.
   * @param currentId The ID of the new Sprite created during this cut.
   * @param error Capture errors during the cropping, uploading, or source switching stages.
   */
  private handlePipelineError (
    session: AssetImportSession,
    currentId: string,
    error: unknown,
  ): void {
    if (isAbortError(error) || this.activeSession !== session) {
      return;
    }
    const failure = normalizeResourceError(error);
    const loadError = this.itemService.getLoadError(currentId);

    this.failureError = failure;
    this.failureInfo = createCommandFailure(failure, {
      stage: CommandResourceStage.IMPORT,
      itemId: currentId,
      resourceUrl: this.sourceUrl,
    });
    if (loadError == null || loadError === '') {
      this.itemService.markResourceImportFailed(currentId, failure, this.commandId, this.sourceUrl);
    }
    const schema = this.itemService.getItemSchema(currentId, true);

    this.failureSchema = schema?.type === ArtisItemType.SPRITE
      ? deepClone(schema)
      : undefined;
  }

  /**
   * Attach the new Sprite to a specified Frame or Group, and record the changes in parent-child relationships.
   * @param parentId Target parent container ID; leave empty to represent the root element.
   * @param mutationSink The command changes for writing the relationship between parent and child are recorded.
   */
  private attachToParent (parentId?: string, mutationSink?: CommandMutationSink): void {
    if ((parentId == null || parentId === '')
      || (this.currentId == null || this.currentId === '')) {
      return;
    }
    const item = this.itemService.getArtisItem(this.currentId);

    if (item?.parentId === parentId) {
      return;
    }
    const parent = this.itemService.getArtisItem(parentId);

    if (!parent) {
      throw new Error(`[Artis] sprite.createFromCut 找不到父元素: ${parentId}`);
    }
    if (parent.type === ArtisItemType.FRAME) {
      this.itemService.moveItemsToFrame([this.currentId], parentId, mutationSink);
    } else if (parent.type === ArtisItemType.GROUP) {
      this.itemService.restoreGroupChildren(
        parentId,
        [...parent.property.children, this.currentId],
        [this.currentId],
        mutationSink,
      );
    } else {
      throw new Error(`[Artis] sprite.createFromCut 父元素必须为 Frame 或 Group: ${parentId}`);
    }
  }

  /** Validate the source Sprite's width, height, position, and scale to meet the layout calculation requirements. */
  private validateSourceGeometry (): void {
    const property = this.sourceSnapshot.property;

    requirePositiveNumber(property.width, 'width');
    requirePositiveNumber(property.height, 'height');
    requirePosition(property.position);
    requireScale(property.scale);
  }

  /**
   * Verify that the source element's parent container is an existing Frame or Group.
   * @param parentId The ID of the parent container to validate; no check is performed if omitted.
   */
  private validateParent (parentId?: string): void {
    if (parentId == null || parentId === '') {
      return;
    }
    const parent = this.itemService.getArtisItem(parentId);

    if (!parent || (parent.type !== ArtisItemType.FRAME && parent.type !== ArtisItemType.GROUP)) {
      throw new Error(`[Artis] sprite.createFromCut 父元素必须为已存在的 Frame 或 Group: ${parentId}`);
    }
  }

  /**
   * Cancel the current cut-off import session and end the loading state of the new placeholder element as needed.
   * @param keepPlaceholder Whether to retain the new placeholder and clear its import loading state.
   */
  private cancelActive (keepPlaceholder: boolean): void {
    this.activeSession?.cancel();
    this.activeSession = undefined;
    if (keepPlaceholder && this.currentId != null && this.currentId !== '') {
      this.itemService.cancelResourceImport(this.currentId);
    }
  }

}

/**
 * The browser's Canvas default encoder; cross-domain images require an untrusted CORS policy.
 * @param input Source image URL, normalized cropping area, output file name, and cancellation signal.
 * @returns The dimensions of the image file after encoding.
 */
export async function encodeSpriteCut (input: SpriteCutEncoderInput): Promise<{
  file: File;
  pixelSize: { width: number; height: number };
}> {
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    throw new Error('[Artis] sprite.createFromCut 当前环境不支持图片 Canvas 编码');
  }
  const image = await loadImage(input.imageUrl, input.signal);

  throwIfAborted(input.signal);
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;

  if (imageWidth <= 0 || imageHeight <= 0) {
    throw new Error('[Artis] sprite.createFromCut 无法读取源图片原生尺寸');
  }
  const canvas = document.createElement('canvas');

  canvas.width = Math.max(1, Math.round(imageWidth * input.cropBox.width));
  canvas.height = Math.max(1, Math.round(imageHeight * input.cropBox.height));
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('[Artis] sprite.createFromCut 无法创建 Canvas 2D 上下文');
  }
  try {
    context.drawImage(
      image,
      imageWidth * input.cropBox.x,
      imageHeight * input.cropBox.y,
      imageWidth * input.cropBox.width,
      imageHeight * input.cropBox.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const blob = await canvasToBlob(canvas, input.signal);

    if (typeof File === 'undefined') {
      throw new Error('[Artis] sprite.createFromCut 当前环境不支持 File');
    }

    return {
      file: new File([blob], input.fileName, { type: 'image/png' }),
      pixelSize: { width: canvas.width, height: canvas.height },
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'SecurityError') {
      throw new Error('[Artis] sprite.createFromCut Canvas 被 CORS 污染，源图片需允许匿名跨域读取', { cause: error });
    }
    throw error;
  }
}

/**
 * Validate the cropping box to ensure it falls within the normalized image range and reject boxes with an empty intersection.
 * @param box Normalize and crop the region based on the image's width and height.
 */
function normalizeCropBox (box: NormalizedBox): NormalizedBox {
  if (box == null || typeof box !== 'object') {
    throw new Error('[Artis] sprite.createFromCut 参数 cropBox 必须为对象');
  }
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    if (typeof box[key] !== 'number' || !Number.isFinite(box[key])) {
      throw new Error(`[Artis] sprite.createFromCut cropBox.${key} 必须为有限数值`);
    }
  }
  if (box.width <= 0 || box.height <= 0) {
    throw new Error('[Artis] sprite.createFromCut cropBox 必须具有正面积');
  }
  const left = clamp(box.x, 0, 1);
  const top = clamp(box.y, 0, 1);
  const right = clamp(box.x + box.width, 0, 1);
  const bottom = clamp(box.y + box.height, 0, 1);

  if (right <= left || bottom <= top) {
    throw new Error('[Artis] sprite.createFromCut cropBox 与源图片没有有效交集');
  }

  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Load the source image in an anonymous cross-domain mode, rejecting the Promise on failure or cancellation.
 * @param url The source image resource address for the cropped image.
 * @param signal Signal to cancel the current image loading.
 */
function loadImage (url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    let settled = false;
    /** Remove the image load and unload listeners to prevent multiple callbacks after the result is settled. */
    const cleanup = () => {
      image.onload = null;
      image.onerror = null;
      signal.removeEventListener('abort', onAbort);
    };
    /**
     * Only settle the image loading result once, and remove the related listeners first.
     * @param action Execute the success or failure of the settlement operation after cleanup.
     */
    const settle = (action: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      action();
    };
    /** Set the loading of the cropped source image to a cancellation error. */
    const onAbort = () => {
      settle(() => {
        reject(createAbortError('图片裁切加载已取消'));
      });
    };

    image.onload = () => {
      settle(() => {
        resolve(image);
      });
    };
    image.onerror = () => {
      settle(() => {
        void enrichResourceError(
          new Error(`[Artis] sprite.createFromCut 源图片加载失败: ${url}`),
          url,
          { resourceUrl: url },
        ).then(reject);
      });
    };
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) {
      onAbort();

      return;
    }
    image.crossOrigin = 'anonymous';
    image.src = url;
  });
}

/**
 * Convert the canvas content to a PNG Blob, rejecting the Promise if encoding fails or the user cancels.
 * @param canvas Draw the canvas for the result of the sanctions cut.
 * @param signal Signal to cancel the current encoding wait.
 */
function canvasToBlob (canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    let settled = false;
    /** Change the error to cancel when cutting the image and waiting for settlement. */
    const onAbort = () => {
      settle(() => {
        reject(createAbortError('图片裁切编码已取消'));
      });
    };
    /**
     * Only settle the canvas encoding result once and remove the cancel listener.
     * @param action Execute the success or failure of the settlement operation after cleanup.
     */
    const settle = (action: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      signal.removeEventListener('abort', onAbort);
      action();
    };

    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) {
      onAbort();

      return;
    }
    try {
      canvas.toBlob(blob => {
        if (blob) {
          settle(() => {
            resolve(blob);
          });
        } else {
          settle(() => {
            reject(new Error('[Artis] sprite.createFromCut Canvas 编码结果为空'));
          });
        }
      }, 'image/png');
    } catch (error) {
      settle(() => {
        reject(normalizeResourceError(error));
      });
    }
  });
}

/**
 * Verify that the source Sprite's width and height are positive finite numbers.
 * @param value The value to be verified.
 * @param key The source element dimension field name for error messages.
 */
function requirePositiveNumber (value: unknown, key: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`[Artis] sprite.createFromCut 源 Sprite ${key} 必须为正有限数值`);
  }

  return value;
}

/**
 * Validate the source Sprite's position to be two finite numbers and return a copy.
 * @param value The source element's two-dimensional position to be validated.
 */
function requirePosition (value: unknown): [number, number] {
  if (!Array.isArray(value)
    || value.length !== 2
    || value.some(item => typeof item !== 'number' || !Number.isFinite(item))) {
    throw new Error('[Artis] sprite.createFromCut 源 Sprite position 非法');
  }

  return [value[0] as number, value[1] as number];
}

/**
 * Validate the source Sprite's scaling by returning a copy.
 * @param value Scale the source element dimensionally.
 */
function requireScale (value: unknown): [number, number] {
  if (!Array.isArray(value)
    || value.length !== 2
    || value.some(item => typeof item !== 'number' || !Number.isFinite(item))) {
    throw new Error('[Artis] sprite.createFromCut 源 Sprite scale 非法');
  }

  return [value[0] as number, value[1] as number];
}

/**
 * Limit the value to the given closed interval.
 * @param value Need to limit the range of the value.
 * @param min The minimum allowed value.
 * @param max Maximum allowed value.
 */
function clamp (value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Check for the cancellation signal of the crop process and throw an `AbortError` if the cancellation is requested.
 * @param signal The cancellation signal for the current crop import session.
 */
function throwIfAborted (signal: AbortSignal): void {
  if (signal.aborted) {
    throw createAbortError('图片裁切已取消');
  }
}

/**
 * Check whether the error is an AbortError from crop-flow cancellation.
 * @param error Capture the error from the import process.
 */
function isAbortError (error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}
