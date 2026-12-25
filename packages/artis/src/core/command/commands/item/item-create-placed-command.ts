import { generateGUID } from '../../../../shared';
import { deepClone } from '../../../../utils/common-utils';
import type { ItemService } from '../../../service';
import type {
  ItemSchema,
  ItemPlacement,
  PlaceableItemSchema,
  ItemPlacementOptions,
  ItemInitPositionNode,
  ItemInitPositionResult,
} from '../../../types';
import type { Command, CommandFailureInfo } from '../../types';
import { ItemCreateCommand } from './item-create-command';

/**
 * Public parameters of `item.createPlaced`.
 *
 * This type only describes business input; elements such as service, selection zone, and position calculator are internal command assembly parameters.
 */
export type ItemCreatePlacedCommandInput = {
  /** The schema for the created movable element. */
  schema: PlaceableItemSchema;
  /** Optional initial position strategy. */
  placement?: ItemPlacement;
  /** Is the new element selected after creation? */
  select?: boolean;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ItemCreatePlacedCommandArgs = ItemCreatePlacedCommandInput & {
  itemService: ItemService;
  /**
   * Calculate the initial position based on the element size and drop position options.
   * @param nodes The ID of the elements to be positioned and the list of dimensions are required.
   * @param options Optional configuration for arrangement, spacing, and positioning.
   */
  getInitPosition: (
    nodes: ItemInitPositionNode[],
    options?: ItemPlacementOptions,
  ) => ItemInitPositionResult[];
  /** Read the ID of the selected element before creation to restore it during cancellation. */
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
 * Combine the move, create, and optional selection update into a single command for a history of creation.
 */
export class ItemCreatePlacedCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.createPlaced';
  readonly isHistorical = true;
  readonly params: Record<string, unknown>;
  completion: Promise<void> = Promise.resolve();

  private readonly _schema: ItemSchema;
  private readonly select: boolean;
  private readonly createCommand: ItemCreateCommand;
  private readonly getSelectedIds: () => string[];
  private readonly applySelection: (ids: string[]) => void;
  private readonly toSelectionId: (itemId: string) => string;
  private oldSelectedIds?: string[];

  /**
   * Stabilize element positions and schema, and provide capabilities for creating and restoring selections.
   * @param args Create data, position options, elements, and zone dependencies.
   * @internal
   */
  constructor (args: ItemCreatePlacedCommandArgs) {
    this.id = `item.createPlaced_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this._schema = resolveSchema(args);
    this.select = args.select ?? false;
    this.getSelectedIds = args.getSelectedIds;
    this.applySelection = args.applySelection;
    this.toSelectionId = args.toSelectionId;
    this.createCommand = new ItemCreateCommand({
      schemas: this._schema,
      itemService: args.itemService,
    });
    this.params = {
      schema: deepClone(this._schema),
      placement: { mode: 'preserve' },
      select: this.select,
    };
  }

  /** Create elements and select their actual runtime ID when needed. */
  execute (): void {
    this.oldSelectedIds ??= [...this.getSelectedIds()];
    this.createWithSelection('execute');
  }

  /** Remove the newly created element, then restore the selection to its previous state. */
  undo (): void {
    this.createCommand.undo();
    this.completion = this.createCommand.completion;
    if (this.select && this.oldSelectedIds) {
      this.applySelection([...this.oldSelectedIds]);
    }
  }

  /** Use the fixed Schema to reconstruct and reselect the true ID. */
  redo (): void {
    this.createWithSelection('redo');
  }

  /** Export the solidified elements Schema to preserve the position mode replay creation operation. */
  serializeReplay (): { args: ItemCreatePlacedCommandInput; replayable: true } {
    return {
      args: {
        schema: deepClone(this._schema),
        placement: { mode: 'preserve' },
        select: this.select,
      },
      replayable: true,
    };
  }

  /** The ID of the last successfully executed/re-executed creation. */
  get createdId (): string | undefined {
    return this.createCommand.createdIds[0];
  }

  /** Keep consistent with the batch-creation result interface. */
  get createdIds (): string[] {
    return this.createCommand.createdIds;
  }

  /** The main details of the last time a resource was created, passing through the `item.create` underlay. */
  get failure (): CommandFailureInfo | undefined {
    return this.createCommand.failure;
  }

  /** The details of all resources created in the last creation phase, passed through the `item.create`. */
  get failures (): readonly CommandFailureInfo[] {
    return this.createCommand.failures;
  }

  /** Finalized creation Schema. */
  get schema (): ItemSchema {
    return deepClone(this._schema);
  }

  /**
   * Execute or redo the creation and update of the selection, rolling back the result if the selection is not successfully activated.
   * @param phase The current execution phase: First creation or re-execution.
   */
  private createWithSelection (phase: 'execute' | 'redo'): void {
    if (phase === 'execute') {
      this.createCommand.execute();
    } else {
      this.createCommand.redo();
    }
    this.completion = this.createCommand.completion;
    if (!this.select) {
      return;
    }
    try {
      const createdId = this.createdId;

      if (createdId == null || createdId === '') {
        throw new Error('[Artis] item.createPlaced 未获得创建元素 ID');
      }
      this.applySelection([this.toSelectionId(createdId)]);
    } catch (error) {
      this.createCommand.undo();
      if (this.oldSelectedIds) {
        this.applySelection([...this.oldSelectedIds]);
      }
      throw error;
    }
  }
}

/**
 * Verify the creation of data, complete the ID filling, and fix the final position according to the placement strategy.
 * @param args Element Schema, Placement Strategy, and Initial Position Calculation Capability.
 */
function resolveSchema (args: ItemCreatePlacedCommandArgs): ItemSchema {
  const schema = deepClone(args.schema);

  if (schema == null || typeof schema !== 'object' || schema.property == null || typeof schema.property !== 'object') {
    throw new Error('[Artis] item.createPlaced 参数 schema.property 必须为对象');
  }
  const property = schema.property as unknown as Record<string, unknown>;
  const id = schema.id ?? generateGUID();
  const position = property.position;
  const placement = deepClone(args.placement ?? (position === undefined
    ? { mode: 'auto' as const }
    : { mode: 'preserve' as const }));
  let finalPosition: [number, number];

  if (placement.mode === 'preserve') {
    finalPosition = requirePosition(position);
  } else if (placement.mode === 'auto') {
    const width = requirePositiveSize(property.width, 'width');
    const height = requirePositiveSize(property.height, 'height');

    finalPosition = requirePosition(args.getInitPosition(
      [{ id, nodeSize: { width, height } }],
      placement.options === undefined ? undefined : deepClone(placement.options),
    )[0]?.position);
  } else {
    throw new Error('[Artis] item.createPlaced 参数 placement.mode 必须为 preserve 或 auto');
  }

  return {
    ...schema,
    id,
    property: {
      ...schema.property,
      position: finalPosition,
    },
  } as ItemSchema;
}

/**
 * Validate the dimensions required for automatic alignment to be positive finite numbers.
 * @param value The width or height to be verified.
 * @param name The name of the field for the error message size.
 */
function requirePositiveSize (value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`[Artis] item.createPlaced 自动落位要求 schema.property.${name} 为正有限数值`);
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
    throw new Error('[Artis] item.createPlaced 要求 position 为两个有限数值');
  }

  return [value[0] as number, value[1] as number];
}
