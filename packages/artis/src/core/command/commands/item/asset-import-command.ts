import type { AssetType } from '../../../asset';
import { normalizeResourceError } from '../../../asset/resource-error';
import { CommandResourceStage } from '../../types';
import { generateGUID } from '../../../../shared';
import { createCommandFailure, captureItemFailures, createFailureRecorder } from '../../failure';
import { deepClone } from '../../../../utils/common-utils';
import { createAbortError } from '../../../../utils/abort-error';
import { ArtisItemType } from '../../../item';
import type {
  AssetSize,
  ItemSchema,
  ItemPlacement,
  AssetImportKind,
  ItemPlacementOptions,
  AssetImportSource,
  ImageImportSchemaOverrides,
  VideoImportSchemaOverrides,
  EffectImportSchemaOverrides,
  ItemInitPositionNode,
  ItemInitPositionResult,
} from '../../../types';
import type {
  ItemService,
  AssetImportService,
  AssetImportSession,
} from '../../../service';
import type { Command, CommandFailureInfo, CommandMutationSink } from '../../types';
import { ItemCreateCommand } from './item-create-command';

/**
 * Only for discriminating the union of AssetImportCommandInput.
 */
export type AssetImportBase = {
  /** URL or local file resource. */
  source: AssetImportSource;
  /** Initial positioning strategy for elements. */
  placement?: ItemPlacement;
  /** After importing, does the new element get selected? */
  select?: boolean;
}

/** Public discriminator parameters for the resource import command. */
export type AssetImportCommandInput =
  | AssetImportBase & {
    /** Resource type. */
    kind: `${AssetType.IMAGE}`;
    /** Element Schema. */
    schema?: ImageImportSchemaOverrides; }
  | AssetImportBase & {
    /** Resource type. */
    kind: `${AssetType.VIDEO}`;
    /** Element Schema. */
    schema?: VideoImportSchemaOverrides; }
  | AssetImportBase & {
    /** Resource type. */
    kind: `${AssetType.EFFECT}`;
    /** Element Schema. */
    schema?: EffectImportSchemaOverrides; }

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type AssetImportCommandArgs = AssetImportCommandInput & {
  itemService: ItemService;
  assetImportService: AssetImportService;
  /**
   * Calculate the initial position of the imported element based on the resource size and drop position options.
   * @param nodes The ID of the elements to be positioned and the list of dimensions are required.
   * @param options Optional arrangement, spacing, and exclusion element configuration.
   */
  getInitPosition: (
    nodes: ItemInitPositionNode[],
    options?: ItemPlacementOptions,
  ) => ItemInitPositionResult[];
  /** Read the ID of the selected element before import to restore it during the cancellation. */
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

type PreparedImport = {
  size: AssetSize;
  uploadFile?: File;
  finalUrl?: string;
}

const DEFAULT_SIZE: Record<AssetImportKind, AssetSize> = {
  image: { width: 300, height: 300 },
  video: { width: 400, height: 300 },
  effect: { width: 750, height: 1624 },
};

/**
 * Import single history asynchronous state machine from URL/File/Image/Video/Effect.
 */
export class AssetImportCommand implements Command {
  readonly id: string;
  readonly commandId = 'asset.import';
  readonly isHistorical = true;
  readonly params: Record<string, unknown>;
  replay?: { args: Record<string, unknown>; replayable: boolean };
  ready: Promise<void> = Promise.resolve();
  completion: Promise<void> = Promise.resolve();

  private readonly input: AssetImportCommandInput;
  private readonly kind: AssetImportKind;
  private readonly select: boolean;
  private readonly itemService: ItemService;
  private readonly assetImportService: AssetImportService;
  private readonly getInitPosition: AssetImportCommandArgs['getInitPosition'];
  private readonly getSelectedIds: () => string[];
  private readonly applySelection: (ids: string[]) => void;
  private readonly toSelectionId: (itemId: string) => string;
  private readonly initialSchema: ItemSchema;
  private readonly explicitPosition?: [number, number];
  private readonly placement: ItemPlacement;
  private readonly desiredParentId?: string;

  private createCommand?: ItemCreateCommand;
  private activeSession?: AssetImportSession;
  private oldSelectedIds?: string[];
  private currentId?: string;
  private finalSchema?: ItemSchema;
  private failureSchema?: ItemSchema;
  private failureError?: Error;
  private failureInfo?: CommandFailureInfo;
  private resourceGeneration = 0;
  private _finalUrl?: string;
  private mutationSink?: CommandMutationSink;

  /**
   * Validate the imported parameters, save the input snapshot, and establish a placeholder Schema and Positioning Strategy.
   * @param args Resources, Schema Override, Positioning Options, and Runtime Dependencies Import.
   * @internal
   */
  constructor (args: AssetImportCommandArgs) {
    this.id = `asset.import_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    validateInput(args);
    this.input = snapshotInput(args);
    this.kind = args.kind;
    this.select = args.select ?? true;
    this.itemService = args.itemService;
    this.assetImportService = args.assetImportService;
    this.getInitPosition = args.getInitPosition;
    this.getSelectedIds = args.getSelectedIds;
    this.applySelection = args.applySelection;
    this.toSelectionId = args.toSelectionId;

    const built = buildInitialSchema(this.input);

    this.initialSchema = built.schema;
    this.explicitPosition = built.explicitPosition;
    this.desiredParentId = built.schema.parentId;
    this.placement = deepClone(args.placement ?? (
      this.explicitPosition === undefined
        ? { mode: 'auto' as const }
        : { mode: 'preserve' as const }
    ));
    if (this.placement.mode === 'preserve' && !this.explicitPosition) {
      throw new Error('[Artis] asset.import preserve 落位要求 schema.property.position');
    }
    this.validateParent();
    this.params = buildParams(this.input, this.select);
  }

  /** Synchronously create a resource placeholder and start the probe -> layout -> upload/replace process. */
  execute (): void {
    this.resourceGeneration++;
    this.mutationSink = this.itemService.captureMutationSink();
    this.oldSelectedIds ??= [...this.getSelectedIds()];
    this.failureError = undefined;
    this.failureInfo = undefined;
    this.createItem(this.initialSchema, false);
    this.startPipeline();
  }

  /** "Cancel in transit I/O, delete placeholders/finished products, and restore the selection created before." */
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

  /** After the success, rebuild the final URL/Scheme directly; handle failure states by placing an error placeholder; restart the process for cancellations that are not completed. */
  redo (): void {
    this.resourceGeneration++;
    this.failureInfo = undefined;
    this.mutationSink = this.itemService.captureMutationSink();
    if (this.finalSchema) {
      this.redoFinalSchema();

      return;
    }
    if (this.failureSchema && this.failureError) {
      this.createItem(this.failureSchema, true);
      this.markResourceImportFailed(this.currentId!, this.failureError);
      this.failureInfo = createCommandFailure(this.failureError, {
        stage: CommandResourceStage.IMPORT,
        itemId: this.currentId,
        resourceUrl: this.input.source.type === 'url' ? this.input.source.url : undefined,
      });
      this.ready = Promise.resolve();
      this.completion = Promise.resolve();

      return;
    }
    this.createItem(this.initialSchema, false);
    this.startPipeline();
  }

  /** Explicitly cancel the reserved placeholder, close the pending loading. */
  cancel (): void {
    this.cancelActive(true);
  }

  /** After the success, replay only the final URL with the final schema; File and Provider never enter the replay. */
  serializeReplay (): { args: Record<string, unknown>; replayable: boolean } {
    if (!this.finalSchema || this._finalUrl == null || this._finalUrl === '') {
      return {
        args: { kind: this.kind, source: { type: this.input.source.type } },
        replayable: false,
      };
    }

    return {
      args: {
        kind: this.kind,
        source: { type: 'url', url: this._finalUrl },
        schema: schemaToOverrides(this.kind, this.finalSchema),
        placement: { mode: 'preserve' },
        select: this.select,
      },
      replayable: true,
    };
  }

  /** Read the ID of the last created placeholder or finished element. */
  get createdId (): string | undefined {
    return this.currentId;
  }

  /** Return the current creation result in a list format; return an empty list if no creation has been performed. */
  get createdIds (): string[] {
    return this.currentId === undefined ? [] : [this.currentId];
  }

  /** Read the final resource URL that has been successfully applied to an element. */
  get finalUrl (): string | undefined {
    return this._finalUrl;
  }

  /** Read the reason for the resource import failure from the current command record. */
  get error (): Error | undefined {
    return this.failureError;
  }

  /** Structured details of the most recent import failure; does not change completion resolve semantics. */
  get failure (): CommandFailureInfo | undefined {
    return this.failureInfo;
  }

  /** Unified Command Failure Details Export. */
  get failures (): readonly CommandFailureInfo[] {
    return this.failureInfo === undefined ? [] : [this.failureInfo];
  }

  /**
   * Create elements from snapshots and update selection, parent relationship, or zone settings on failure roll back.
   * @param schema The placeholder, finished, or failure state schema to be created.
   * @param attachParent Is the creation result immediately propagated to the parent container specified in the Schema.
   */
  private createItem (schema: ItemSchema, attachParent: boolean): void {
    const command = new ItemCreateCommand({
      schemas: deepClone(schema),
      itemService: this.itemService,
    });

    command.execute();
    this.createCommand = command;
    this.currentId = command.createdIds[0];
    if (!this.currentId) {
      command.undo();
      throw new Error('[Artis] asset.import 未获得创建元素 ID');
    }
    try {
      if (attachParent) {
        this.attachToParent(schema.parentId, this.mutationSink);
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

  /** Start an independent import session, synchronize dimensions, queue positioning, upload, and resource replacement. */
  private startPipeline (): void {
    this.cancelActive(false);
    const session = this.assetImportService.createSession();

    this.activeSession = session;
    const mutationSink = this.mutationSink;
    const prepared = this.prepareAsset(session);
    const currentId = this.currentId!;
    const layout = session.scheduleLayout(currentId, async context => {
      const asset = await prepared;

      session.assertActive();
      if (context.signal.aborted) {
        throw createAbortError('资源布局已取消');
      }
      this.commitLayout(currentId, asset.size, context.pendingIds, mutationSink);
      this.attachToParent(this.desiredParentId, mutationSink);

      return asset;
    });

    this.ready = layout.then(() => undefined);
    void this.ready.catch(() => undefined);
    this.completion = layout
      .then(asset => this.completeImport(session, currentId, asset, mutationSink))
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
   * Parse the import dimensions and prepare the URL for uploading or directly applying the resource.
   * @param session Manages the import session for the current detection, preprocessing, and cancellation signal.
   */
  private async prepareAsset (session: AssetImportSession): Promise<PreparedImport> {
    const source = this.input.source;

    if (source.type === 'url') {
      const size = this.kind === 'effect'
        ? this.resolveFinalSize(DEFAULT_SIZE.effect)
        : this.resolveFinalSize(await session.probeSize(this.kind, source.url));

      return { size, finalUrl: source.url };
    }

    if (this.kind === 'effect') {
      const prepared = await session.prepareEffect(source.file, this.currentId);

      return {
        size: this.resolveFinalSize(prepared.size ?? DEFAULT_SIZE.effect),
        uploadFile: prepared.file,
      };
    }

    const localUrl = session.createObjectURL(source.file);
    const size = await session.probeSize(this.kind, localUrl);

    return {
      size: this.resolveFinalSize(size),
      uploadFile: source.file,
    };
  }

  /**
   * Cover the original dimensions with explicit Schema dimensions and validate the final width and height.
   * @param nativeSize Resource discovery, animation preprocessing, or default size provided.
   */
  private resolveFinalSize (nativeSize: AssetSize): AssetSize {
    const property = getSchemaProperty(this.input);

    return {
      width: requirePositiveNumber(property.width ?? nativeSize.width, 'width'),
      height: requirePositiveNumber(property.height ?? nativeSize.height, 'height'),
    };
  }

  /**
   * Update the placeholder element's position and size according to the drop strategy, and record the actual changes.
   * @param currentId The current placeholder element ID to be submitted.
   * @param size The final element size determined after resources are prepared.
   * @param pendingIds IDs of all in-flight imported items to exclude from automatic placement.
   * @param mutationSink Log the changes in the command stream for asynchronous layout writes.
   */
  private commitLayout (
    currentId: string,
    size: AssetSize,
    pendingIds: string[],
    mutationSink?: CommandMutationSink,
  ): void {
    const position = this.placement.mode === 'preserve'
      ? [...this.explicitPosition!] as [number, number]
      : requirePosition(this.getInitPosition([{ id: currentId, nodeSize: size }], {
        ...(deepClone(this.placement.options) ?? {}),
        excludeIds: [...new Set([
          ...(this.placement.options?.excludeIds ?? []),
          ...pendingIds,
        ])],
      })[0]?.position);
    const item = this.itemService.getArtisItem(currentId);

    if (!item) {
      throw new Error(`[Artis] asset.import 布局时找不到占位元素: ${currentId}`);
    }
    this.itemService.updateItemTransform(currentId, {
      position,
      width: size.width,
      height: size.height,
    }, mutationSink);
  }

  /**
   * Upload resources on demand and replace placeholders. Save the final Schema and replay parameters upon success.
   * @param session Manage the import session for this upload and cancellation.
   * @param currentId The ID of the element that requires the final resource.
   * @param prepared The dimensions, file to be uploaded, or final URL determined during the resource preparation stage.
   * @param mutationSink Log changes to the command export when asynchronous resources are replaced.
   */
  private async completeImport (
    session: AssetImportSession,
    currentId: string,
    prepared: PreparedImport,
    mutationSink?: CommandMutationSink,
  ): Promise<void> {
    const finalUrl = prepared.finalUrl
      ?? (await session.uploadAsset(this.kind, prepared.uploadFile!)).url;

    session.assertActive();
    const recorder = createFailureRecorder();
    const changed = await captureItemFailures(this.itemService, recorder,
      () => this.itemService.replaceSourceSilent(currentId, finalUrl, { mutationSink }), { stage: CommandResourceStage.IMPORT });

    session.assertActive();
    if (!changed) {
      const loadError = recorder.failures[0]?.error;

      throw loadError instanceof Error
        ? loadError
        : new Error(`[Artis] asset.import 无法将最终资源应用到元素: ${currentId}`);
    }
    this._finalUrl = finalUrl;
    const schema = this.itemService.getItemSchema(currentId, true);

    if (!schema) {
      throw new Error(`[Artis] asset.import 完成后找不到元素: ${currentId}`);
    }
    this.finalSchema = deepClone(schema);
    this.failureSchema = undefined;
    this.failureError = undefined;
    this.failureInfo = undefined;
    this.replay = this.serializeReplay();
  }

  /**
   * Ignore errors related to cancellation or old sessions, and save the error state and snapshot for the current import failure.
   * @param session Generate an import session to filter out expired results.
   * @param currentId The ID of the associated import placeholder element.
   * @param error Errors captured during the resource preparation, layout, upload, or replacement stage.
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

    this.failureError = failure;
    this.failureInfo = createCommandFailure(failure, {
      stage: CommandResourceStage.IMPORT,
      itemId: currentId,
      resourceUrl: this.input.source.type === 'url' ? this.input.source.url : undefined,
    });
    const existingLoadError = this.itemService.getLoadError(currentId);

    if (existingLoadError == null || existingLoadError === '') {
      this.markResourceImportFailed(currentId, failure);
    }
    const schema = this.itemService.getItemSchema(currentId, true);

    this.failureSchema = schema === undefined ? undefined : deepClone(schema);
    this.replay = this.serializeReplay();
  }

  /** Save the final Schema after a successful operation and record resource recovery errors. */
  private redoFinalSchema (): void {
    this.createItem(this.finalSchema!, true);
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
  }

  /** Write-back import fails and includes resource address during URL import; local file import does not include an address parameter. @param id Placeholder element ID @param error Import failure reason */
  private markResourceImportFailed (id: string, error: Error): void {
    const resourceUrl = this.input.source.type === 'url' ? this.input.source.url : undefined;

    if (resourceUrl != null && resourceUrl !== '') {
      this.itemService.markResourceImportFailed(id, error, this.commandId, resourceUrl);
    } else {
      this.itemService.markResourceImportFailed(id, error, this.commandId);
    }
  }

  /**
   * Attach the current element to a specified Frame or Group, and record changes in parent-child relationships.
   * @param parentId Target parent container ID; leave empty to represent the root element.
   * @param mutationSink The command changes for writing the relationship between parent and child are recorded.
   */
  private attachToParent (parentId?: string, mutationSink?: CommandMutationSink): void {
    if (parentId == null || parentId === '' || this.currentId == null || this.currentId === '') {
      return;
    }
    const item = this.itemService.getArtisItem(this.currentId);

    if (item?.parentId === parentId) {
      return;
    }
    const parent = this.itemService.getArtisItem(parentId);

    if (!parent) {
      throw new Error(`[Artis] asset.import 找不到父元素: ${parentId}`);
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
      throw new Error(`[Artis] asset.import 父元素必须为 Frame 或 Group: ${parentId}`);
    }
  }

  /** Verify that the specified parent element is an existing Frame or Group. */
  private validateParent (): void {
    if (this.desiredParentId == null || this.desiredParentId === '') {
      return;
    }
    const parent = this.itemService.getArtisItem(this.desiredParentId);

    if (!parent || (parent.type !== ArtisItemType.FRAME && parent.type !== ArtisItemType.GROUP)) {
      throw new Error(`[Artis] asset.import 父元素必须为已存在的 Frame 或 Group: ${this.desiredParentId}`);
    }
  }

  /**
   * Cancel the current session resource, and end the loading state of the retained placeholder element as needed.
   * @param keepPlaceholder Whether to retain the placeholder and clear its import loading state.
   */
  private cancelActive (keepPlaceholder: boolean): void {
    const activeSession = this.activeSession;

    this.activeSession = undefined;
    activeSession?.cancel();
    if (keepPlaceholder && this.currentId != null && this.currentId !== '') {
      this.itemService.cancelResourceImport(this.currentId);
    }
  }

}

/**
 * Copy the import of configuration to isolate subsequent modifications, and retain the original `File` object for upload.
 * @param input The imported parameters provided by the caller.
 */
function snapshotInput (input: AssetImportCommandInput): AssetImportCommandInput {
  return {
    kind: input.kind,
    source: input.source.type === 'url'
      ? { type: 'url', url: input.source.url }
      : { type: 'file', file: input.source.file },
    schema: input.schema === undefined ? undefined : deepClone(input.schema),
    placement: input.placement === undefined ? undefined : deepClone(input.placement),
    select: input.select,
  };
}

/**
 * Generate an empty resource placeholder schema based on the resource category, and extract the explicit location.
 * @param input The saved imported parameters and optional schema override values.
 */
function buildInitialSchema (input: AssetImportCommandInput): {
  schema: ItemSchema;
  explicitPosition?: [number, number];
} {
  const schema = deepClone(input.schema ?? {}) as Record<string, unknown>;
  const property = deepClone((schema.property ?? {}) as Record<string, unknown>);
  const explicitPosition = property.position === undefined
    ? undefined
    : requirePosition(property.position);
  const defaults = DEFAULT_SIZE[input.kind];
  const width = property.width === undefined
    ? defaults.width
    : requirePositiveNumber(property.width, 'width');
  const height = property.height === undefined
    ? defaults.height
    : requirePositiveNumber(property.height, 'height');
  const sourceKey = sourceKeyFor(input.kind);
  const { [sourceKey]: _source, ...propertyWithoutSource } = property;
  const { property: _property, ...schemaRest } = schema;
  const type = input.kind === 'image'
    ? ArtisItemType.SPRITE
    : input.kind === 'video'
      ? ArtisItemType.VIDEO
      : ArtisItemType.EFFECTS;
  const normalizedProperty: Record<string, unknown> = {
    ...propertyWithoutSource,
    [sourceKey]: '',
    width,
    height,
    position: explicitPosition ?? [0, 0],
  };

  if (input.kind === 'image' || input.kind === 'video') {
    normalizedProperty.sizeMode ??= 'fixed';
  } else {
    normalizedProperty.autoFit ??= false;
  }

  return {
    schema: {
      ...schemaRest,
      id: typeof schemaRest.id === 'string' ? schemaRest.id : generateGUID(),
      name: typeof schemaRest.name === 'string'
        ? schemaRest.name
        : input.kind === 'image' ? '图片' : input.kind === 'video' ? '视频' : '动效',
      type,
      property: normalizedProperty,
    } as ItemSchema,
    explicitPosition,
  };
}

/**
 * Validate the source and destination parameters, rejecting Schema overrides of type or field.
 * @param input The command parameters for the validated resource import.
 */
function validateInput (input: AssetImportCommandArgs): void {
  if (!['image', 'video', 'effect'].includes(input.kind)) {
    throw new Error('[Artis] asset.import 参数 kind 必须为 image、video 或 effect');
  }
  if (input.source == null || typeof input.source !== 'object') {
    throw new Error('[Artis] asset.import 参数 source 必须为对象');
  }
  if (input.source.type === 'url') {
    if (typeof input.source.url !== 'string' || input.source.url.trim().length === 0) {
      throw new Error('[Artis] asset.import 参数 source.url 不能为空');
    }
  } else if (input.source.type === 'file') {
    if (input.source.file == null) {
      throw new Error('[Artis] asset.import 参数 source.file 不能为空');
    }
  } else {
    throw new Error('[Artis] asset.import 参数 source.type 必须为 url 或 file');
  }
  if (input.select !== undefined && typeof input.select !== 'boolean') {
    throw new Error('[Artis] asset.import 参数 select 必须为 boolean');
  }
  if (input.placement !== undefined
    && input.placement.mode !== 'auto'
    && input.placement.mode !== 'preserve') {
    throw new Error('[Artis] asset.import 参数 placement.mode 必须为 auto 或 preserve');
  }
  if (input.schema !== undefined) {
    if (!isRecord(input.schema)) {
      throw new Error('[Artis] asset.import 参数 schema 必须为对象');
    }
    if (Object.prototype.hasOwnProperty.call(input.schema, 'type')) {
      throw new Error('[Artis] asset.import 不允许覆盖 schema.type');
    }
    const property = (input.schema as { property?: unknown }).property;

    if (property !== undefined && !isRecord(property)) {
      throw new Error('[Artis] asset.import 参数 schema.property 必须为对象');
    }
    const sourceKey = sourceKeyFor(input.kind);

    if (property && Object.prototype.hasOwnProperty.call(property, sourceKey)) {
      throw new Error(`[Artis] asset.import 不允许覆盖 schema.property.${sourceKey}`);
    }
  }
}

/**
 * Read the attribute values from the imported parameters and return an empty object if not configured.
 * @param input Import parameters with optional schema coverage.
 */
function getSchemaProperty (input: AssetImportCommandInput): Record<string, unknown> {
  return (input.schema?.property ?? {});
}

/**
 * Map the import resource category to the resource field name as an attribute value.
 * @param kind Image, video, or animation resource category.
 */
function sourceKeyFor (kind: AssetImportKind): 'image' | 'video' | 'effects' {
  return kind === 'image' ? 'image' : kind === 'video' ? 'video' : 'effects';
}

/**
 * Remove type and resource fields from the final Schema to generate replayable coverage parameters.
 * @param kind Import kind used to determine the resource field.
 * @param schema Import the complete element schema after the successful import.
 */
function schemaToOverrides (kind: AssetImportKind, schema: ItemSchema): Record<string, unknown> {
  const { type: _type, property, ...schemaRest } = schema;
  const { [sourceKeyFor(kind)]: _source, ...propertyRest } = property as Record<string, unknown>;

  return {
    ...deepClone(schemaRest),
    property: deepClone(propertyRest),
  };
}

/**
 * Construct command diagnostic parameters using file metadata instead of the original File object.
 * @param input Import parameters from saved resources.
 * @param select The option is selected after applying the default value.
 */
function buildParams (input: AssetImportCommandInput, select: boolean): Record<string, unknown> {
  const source = input.source.type === 'url'
    ? { type: 'url', url: input.source.url }
    : {
      type: 'file',
      name: input.source.file.name,
      size: input.source.file.size,
      mimeType: input.source.file.type,
    };

  return {
    kind: input.kind,
    source,
    schema: input.schema === undefined ? undefined : deepClone(input.schema),
    placement: input.placement === undefined ? undefined : deepClone(input.placement),
    select,
  };
}

/**
 * Validate that the element's width and height are positive finite numbers.
 * @param value The value to be verified.
 * @param name The name of the field for the error message size.
 */
function requirePositiveNumber (value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`[Artis] asset.import schema.property.${name} 必须为正有限数值`);
  }

  return value;
}

/**
 * Verify that the position is composed of two finite values and return a copy of the coordinates.
 * @param value Two-dimensional position to validate.
 */
function requirePosition (value: unknown): [number, number] {
  if (!Array.isArray(value)
    || value.length !== 2
    || value.some(item => typeof item !== 'number' || !Number.isFinite(item))) {
    throw new Error('[Artis] asset.import position 必须为两个有限数值');
  }

  return [value[0] as number, value[1] as number];
}

/**
 * Check for a non-null, non-array object for Schema validation.
 * @param value The pending Schema or attribute values.
 */
function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Check whether the error is an AbortError from import cancellation.
 * @param error Error captured during the asynchronous import process.
 */
function isAbortError (error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}
