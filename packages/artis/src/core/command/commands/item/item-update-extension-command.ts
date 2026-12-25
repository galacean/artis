import type { BaseStore } from '../../../store';
import type { ItemService } from '../../../service';
import { isEqual, deepClone } from '../../../../utils/common-utils';
import type { Command } from '../../types';

/** The `item.updateExtension` method combines or replaces the mode. */
export type ItemUpdateExtensionMode = 'merge' | 'replace'

/**
 * The public parameters of `item.updateExtension`.
 */
export type ItemUpdateExtensionCommandInput = {
  /** Target element business ID. */
  itemId: string;
  /** To merge or replace JSON-safe extended data. */
  extension: Record<string, unknown>;
  /** Update the way to extend the data. */
  mode: ItemUpdateExtensionMode;
}

/**
 * @internal
 * The internal parameters of `item.updateExtension` include dependencies on `Store` and `ItemService`.
 */
export type ItemUpdateExtensionCommandArgs = ItemUpdateExtensionCommandInput & {
  store: BaseStore;
  itemService: ItemService;
}

/**
 * Update the element `extension` with a complete snapshot, supporting either merging or replacing the entire element.
 */
export class ItemUpdateExtensionCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.updateExtension';
  readonly syncSource = 'store';
  readonly isHistorical: boolean;
  readonly params: Record<string, unknown>;

  private readonly itemId: string;
  private readonly store: BaseStore;
  private readonly itemService: ItemService;
  private readonly _oldExtension: Record<string, unknown>;
  private readonly _newExtension: Record<string, unknown>;

  /**
   * Validate the update parameters and save the full snapshot of the extended data before and after the merge or replacement.
   * @param args Target element, extended data, update mode, and storage and element services.
   * @internal
   */
  constructor (args: ItemUpdateExtensionCommandArgs) {
    this.id = `item.updateExtension_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (args.mode !== 'merge' && args.mode !== 'replace') {
      throw new Error('[Artis] item.updateExtension 参数 mode 必须为 merge 或 replace');
    }
    if (!isPlainRecord(args.extension)) {
      throw new Error('[Artis] item.updateExtension 参数 extension 必须为普通对象');
    }

    this.itemId = args.itemId;
    this.store = args.store;
    this.itemService = args.itemService;
    const item = this.findItem();
    const input = deepClone(args.extension);

    this._oldExtension = deepClone(item.getAllExtension());
    this._newExtension = args.mode === 'merge'
      ? { ...this._oldExtension, ...input }
      : input;
    this.isHistorical = !isEqual(this._oldExtension, this._newExtension);
    this.params = {
      itemId: this.itemId,
      extension: deepClone(input),
      mode: args.mode,
    };
  }

  /** Calculate the complete new snapshot on the first application. */
  execute (): void {
    if (this.isHistorical) {
      this.apply(this._newExtension);
    }
  }

  /** Restore the full old snapshot upon construction. */
  undo (): void {
    if (this.isHistorical) {
      this.apply(this._oldExtension);
    }
  }

  /** Replay a new snapshot with a fixed version, not rebase it on the current extension. */
  redo (): void {
    this.execute();
  }

  /** replay uses `replace` with a complete new snapshot to avoid external state changes in the merge result. */
  serializeReplay (): { args: ItemUpdateExtensionCommandInput; replayable: true } {
    return {
      args: {
        itemId: this.itemId,
        extension: deepClone(this._newExtension),
        mode: 'replace',
      },
      replayable: true,
    };
  }

  /** Construct the old extension with a fixed version. */
  get oldExtension (): Record<string, unknown> {
    return deepClone(this._oldExtension);
  }

  /** Construct the new extension by computing it during construction. */
  get newExtension (): Record<string, unknown> {
    return deepClone(this._newExtension);
  }

  /** Throw an error when the target element is not found in the Store. */
  private findItem () {
    const item = this.store.items.find(candidate => candidate.id === this.itemId);

    if (!item) {
      throw new Error(`[Artis] item.updateExtension 找不到元素: ${this.itemId}`);
    }

    return item;
  }

  /**
   * Replace elements with a full snapshot and record attribute changes.
   * @param extension a complete snapshot of the applied extension data.
   */
  private apply (extension: Record<string, unknown>): void {
    const item = this.findItem();

    item.clearExtension();
    item.setExtensions(deepClone(extension));
    this.itemService.recordItemPropertyMutation(this.itemId, ['extension']);
  }
}

/**
 * Check for a non-null, non-array object for extension-data validation.
 * @param value Pending additional data.
 */
function isPlainRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
