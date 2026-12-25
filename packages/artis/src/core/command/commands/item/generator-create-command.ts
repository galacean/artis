import { ItemCreateType } from '../../../../shared';
import { deepClone } from '../../../../utils/common-utils';
import { ArtisItemType } from '../../../item';
import { GeneratorType } from '../../../types';
import type { ItemPlacement, GeneratorItemSchema, PlaceableItemSchema } from '../../../types';
import type { Command, CommandFailureInfo } from '../../types';
import type {
  ItemCreatePlacedCommand,
  ItemCreatePlacedCommandInput,
} from './item-create-placed-command';
import type {
  ItemCreateSessionResult,
  StateItemCreateSessionCommand,
  StateItemCreateSessionCommandInput,
} from '../state/state-item-create-session-command';

/**
 * The public covered fields of the generator element Schema.
 * The resource address and generator type are handled by `generator.create` based on `generatorType`.
 */
export type GeneratorSchemaOverrides = Omit<
  Partial<GeneratorItemSchema>,
  'type' | 'property'
> & {
  /** The optional coverage values for generator element properties. */
  property?: Partial<Omit<GeneratorItemSchema['property'], 'generatorType'>>;
}

/**
 * The public parameters of `generator.create`.
 *
 * `direct` creates the item immediately; `interactive` enters the corresponding generator's interactive creation state.
 */
export type GeneratorCreateCommandInput =
  | {
    /** Directly create generator elements. */
    mode: 'direct';
    /** Generator type. */
    generatorType: GeneratorType;
    /** The optional `Schema` field covers values. */
    schema?: GeneratorSchemaOverrides;
    /** Optional initial position strategy. */
    placement?: ItemPlacement;
    /** Is the new element selected after creation? */
    select?: boolean;
  }
  | {
    /** Enter the interaction creation state. */
    mode: 'interactive';
    /** Generator type. */
    generatorType: GeneratorType;
    /** Interactively create without accepting direct schema overrides. */
    schema?: never;
    /** Interactively create without accepting pre-set position configuration. */
    placement?: never;
    /** Interact does not accept pre-selected configuration. */
    select?: never;
  }

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type GeneratorCreateCommandArgs = GeneratorCreateCommandInput & {
  /**
   * Construct a direct creation command with position and selection handling.
   * @param input Generate Schema, Positioning, and Selected Options.
   */
  createPlaced (input: ItemCreatePlacedCommandInput): ItemCreatePlacedCommand;
  /**
   * Construct an element that waits for user interaction to complete.
   * @param input The generated type for interactive interaction creation.
   */
  createSession (input: StateItemCreateSessionCommandInput): StateItemCreateSessionCommand;
}

/**
 * Direct creation and interactive session creation for the unified image/video generator.
 */
export class GeneratorCreateCommand implements Command {
  readonly id: string;
  readonly commandId = 'generator.create';
  readonly isHistorical: boolean;
  readonly params: Record<string, unknown>;
  result!: Promise<ItemCreateSessionResult>;
  completion: Promise<void> = Promise.resolve();

  get completionKind () {
    return this.mode === 'direct' ? 'write' : 'interaction';
  }

  private readonly mode: 'direct' | 'interactive';
  private readonly generatorType: GeneratorType;
  private readonly directCommand?: ItemCreatePlacedCommand;
  private readonly interactiveCommand?: StateItemCreateSessionCommand;
  private readonly select: boolean;
  private _createdId?: string;

  /**
   * Verify the generator type against the creation mode, and assemble the corresponding direct or interactive creation command.
   * @param args A factory for command-line tools that creates generators for parameters and two ways to create them.
   * @internal
   */
  constructor (args: GeneratorCreateCommandArgs) {
    this.id = `generator.create_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    validateGeneratorType(args.generatorType);
    this.mode = args.mode;
    this.generatorType = args.generatorType;

    if (args.mode === 'direct') {
      const schema = buildDirectSchema(args.generatorType, args.schema);

      this.select = args.select ?? true;
      this.directCommand = args.createPlaced({
        schema,
        placement: args.placement,
        select: this.select,
      });
      this.isHistorical = true;
      this.params = {
        mode: this.mode,
        generatorType: this.generatorType,
        schema: deepClone(args.schema),
        placement: deepClone(args.placement),
        select: this.select,
      };

      return;
    }

    if (args.mode !== 'interactive') {
      throw new Error('[Artis] generator.create 参数 mode 必须为 direct 或 interactive');
    }
    rejectInteractiveOverrides(args);
    this.select = true;
    this.interactiveCommand = args.createSession({
      createType: toItemCreateType(args.generatorType),
    });
    this.isHistorical = false;
    this.params = {
      mode: this.mode,
      generatorType: this.generatorType,
    };
  }

  /** direct creates a history; interactive starts an interactive session without history. */
  execute (): void {
    if (this.directCommand) {
      this.runDirect('execute');

      return;
    }
    this.runInteractive('execute');
  }

  /** directly restore elements and selections; interactive cancels pending requests. */
  undo (): void {
    if (this.directCommand) {
      this.directCommand.undo();
      this.completion = this.directCommand.completion;
    } else {
      this.interactiveCommand?.cancel();
    }
  }

  /** Reuse the `redo` semantics of each delegate. */
  redo (): void {
    if (this.directCommand) {
      this.runDirect('redo');

      return;
    }
    this.runInteractive('redo');
  }

  /** Cancel the interactive request; direct creation by History undo management. */
  cancel (): void {
    this.interactiveCommand?.cancel();
  }

  /** Export the directly created, immutable Schema; mode is non-replayable. */
  serializeReplay (): { args: Record<string, unknown>; replayable: boolean } {
    if (!this.directCommand) {
      return { args: {}, replayable: false };
    }
    const schema = this.directCommand.schema as GeneratorItemSchema;
    const { type: _type, property, ...schemaRest } = schema;
    const { generatorType: _generatorType, ...propertyRest } = property;

    return {
      args: {
        mode: 'direct',
        generatorType: this.generatorType,
        schema: {
          ...deepClone(schemaRest),
          property: deepClone(propertyRest),
        },
        placement: { mode: 'preserve' },
        select: this.select,
      },
      replayable: true,
    };
  }

  /** Read the ID of the last element created directly or interactively. */
  get createdId (): string | undefined {
    return this._createdId;
  }

  /** Return a list of the most recent result; return an empty list if no result is available. */
  get createdIds (): string[] {
    return this._createdId === undefined ? [] : [this._createdId];
  }

  /** The main detail of the last attempt to create a resource directly, where the interaction session does not involve an independent resource stage. */
  get failure (): CommandFailureInfo | undefined {
    return this.directCommand?.failure;
  }

  /** All resource-failure details from the most recent direct-creation phase. */
  get failures (): readonly CommandFailureInfo[] {
    return this.directCommand?.failures ?? [];
  }

  /**
   * Execute or redo the direct creation and saving of the result, rolling back if no element ID is obtained.
   * @param phase The current execution phase: First creation or re-execution.
   */
  private runDirect (phase: 'execute' | 'redo'): void {
    const command = this.directCommand!;

    if (phase === 'execute') {
      command.execute();
    } else {
      command.redo();
    }
    this.completion = command.completion;
    const itemId = command.createdId;

    if (itemId == null || itemId === '') {
      command.undo();
      throw new Error('[Artis] generator.create direct 未获得创建元素 ID');
    }
    this._createdId = itemId;
    this.result = Promise.resolve({ status: 'created', itemId });
  }

  /**
   * Start or restart the interactive session, updating the result upon completion of the current session.
   * @param phase The current execution phase: Initial start or re-run.
   */
  private runInteractive (phase: 'execute' | 'redo'): void {
    const command = this.interactiveCommand!;

    if (phase === 'execute') {
      command.execute();
    } else {
      command.redo();
    }
    this._createdId = undefined;
    this.result = command.result;
    this.completion = command.completion;
    void command.result.then(result => {
      if (this.result === command.result && result.status === 'created') {
        this._createdId = result.itemId;
      }
    });
  }
}

/**
 * The default generator size and name are combined, and the element type and generator type are not overwritten.
 * @param generatorType The type of the image or video generator to be created.
 * @param overrides The optional fields provided by the host are covered by the value.
 */
function buildDirectSchema (
  generatorType: GeneratorType,
  overrides?: GeneratorSchemaOverrides,
): PlaceableItemSchema {
  if (overrides !== undefined && (!isRecord(overrides) || Array.isArray(overrides))) {
    throw new Error('[Artis] generator.create 参数 schema 必须为对象');
  }
  const raw = deepClone((overrides ?? {}));

  if (Object.prototype.hasOwnProperty.call(raw, 'type')) {
    throw new Error('[Artis] generator.create 不允许覆盖 schema.type');
  }
  if (raw.property !== undefined && !isRecord(raw.property)) {
    throw new Error('[Artis] generator.create 参数 schema.property 必须为对象');
  }
  const property = deepClone((raw.property ?? {}) as Record<string, unknown>);

  if (Object.prototype.hasOwnProperty.call(property, 'generatorType')) {
    throw new Error('[Artis] generator.create 不允许覆盖 schema.property.generatorType');
  }
  const defaults = generatorType === GeneratorType.IMAGE
    ? { width: 1024, height: 1024, name: '图片生成器' }
    : { width: 1280, height: 720, name: '视频生成器' };
  const { property: _property, ...schemaRest } = raw;

  return {
    ...schemaRest,
    type: ArtisItemType.GENERATOR,
    name: typeof schemaRest.name === 'string' ? schemaRest.name : defaults.name,
    property: {
      ...property,
      generatorType,
      width: property.width ?? defaults.width,
      height: property.height ?? defaults.height,
    },
  } as PlaceableItemSchema;
}

/**
 * Reject parameters that apply only to direct creation when in interactive creation mode.
 * @param input The verification parameters for the interactive creation.
 */
function rejectInteractiveOverrides (input: GeneratorCreateCommandInput & Record<string, unknown>): void {
  for (const key of ['schema', 'placement', 'select']) {
    if (input[key] !== undefined) {
      throw new Error(`[Artis] generator.create interactive 不支持参数 ${key}`);
    }
  }
}

/**
 * Validate that generator type is image or video only.
 * @param value The type of the generator to be verified.
 */
function validateGeneratorType (value: GeneratorType): void {
  if (value !== GeneratorType.IMAGE && value !== GeneratorType.VIDEO) {
    throw new Error('[Artis] generator.create 参数 generatorType 必须为 image 或 video');
  }
}

/**
 * Map the generator output type to the element type of the interactive creation Gizmo.
 * @param value Image or video generator type.
 */
function toItemCreateType (value: GeneratorType): ItemCreateType {
  return value === GeneratorType.IMAGE
    ? ItemCreateType.IMAGE_GENERATOR
    : ItemCreateType.VIDEO_GENERATOR;
}

/**
 * Check for a non-null, non-array object to validate Schema override values.
 * @param value Schema or property overrides to check.
 */
function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
