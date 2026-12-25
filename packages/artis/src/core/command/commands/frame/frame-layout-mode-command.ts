import type { Command } from '../../types';
import type { BaseStore } from '../../../store';
import type { FrameItem } from '../../../item';
import type { ItemService } from '../../../service';
import { FrameLayoutMode } from '../../../../shared';
import type { LayoutInfo } from '../../../../shared';

/** The public parameter of `frame.layoutMode`. */
export type FrameLayoutModeCommandInput = {
  /** Target canvas ID. */
  frameId: string;
  /** Target layout mode. */
  targetMode: 'auto' | 'free';
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type FrameLayoutModeCommandArgs = FrameLayoutModeCommandInput & {
  itemService: ItemService;
  store: BaseStore;
}

type LayoutModeSnapshot = {
  /** Old layout mode */
  oldMode: 'auto' | 'free';
  /** Old position of child element */
  positions: Map<string, [number, number]>;
  /** The old layoutInfos */
  layoutInfos: Record<string, LayoutInfo> | undefined;
  /** The old dimensions [width, height] */
  frameSize: [number, number];
  /** The old center point position [x, y] (the center point will shift when the size changes, it needs to be restored as well). */
  framePosition: [number, number];
}

/**
 * Switch to Frame layout mode with support for undo/redo commands.
 */
export class FrameLayoutModeCommand implements Command {
  readonly id: string;
  readonly commandId = 'frame.layoutMode';

  private frameId: string;
  private targetMode: 'auto' | 'free';
  private itemService: ItemService;
  private store: BaseStore;
  private oldSnapshot: LayoutModeSnapshot | undefined;
  private _mode: 'auto' | 'free';

  /**
   * Initializes layout mode switching command, saves target Frame and target mode.
   * @param args Frame ID, Target Mode, and Dependent Service/Store
   * @internal
   */
  constructor (args: FrameLayoutModeCommandArgs) {
    this.id = `frame.layoutMode_${Date.now()}`;
    this.frameId = args.frameId;
    this.targetMode = args.targetMode;
    this.itemService = args.itemService;
    this.store = args.store;
    this._mode = this.getFrameItem()?.property.layoutMode === FrameLayoutMode.AUTO ? 'auto' : 'free';
  }

  /** The current layout mode. */
  get mode (): 'auto' | 'free' {
    return this._mode;
  }

  /** First snapshot on execution and switch to target layout mode. */
  execute (): void {
    this.oldSnapshot ??= this.captureSnapshot();
    this.itemService.updateFrameLayoutMode(this.frameId, this.targetMode);
    this._mode = this.targetMode;
  }

  /** Restore mode, Frame dimensions/position, child positions, and layoutInfos from the snapshot. */
  undo (): void {
    if (!this.oldSnapshot) {
      return;
    }
    const frameItem = this.getFrameItem();

    if (!frameItem) {
      return;
    }
    const snapshot = this.oldSnapshot;

    // 1. First, restore layoutInfos to ensure that the updateFrameLayoutMode operation transitions to auto.
    //    applyFrameAutoLayout recalculates from the correct row and column information.
    frameItem.property.layoutInfos = snapshot.layoutInfos
      ? this.cloneLayoutInfos(snapshot.layoutInfos)
      : undefined;

    // 2. Restore layout mode by calling `updateFrameLayoutMode` (synchronizing background color and other side effects).
    //    If `oldMode` is `auto`, the internal implementation will trigger a `applyFrameAutoLayout` once.
    this.itemService.updateFrameLayoutMode(this.frameId, snapshot.oldMode);
    this._mode = snapshot.oldMode;

    // 3. Restore the frame size and center point position (covering step 2's automatic layout recalculations).
    this.itemService.updateFrameItemSize(this.frameId, [...snapshot.frameSize]);
    frameItem.property.position = [...snapshot.framePosition];

    // 4. Restore the position of child elements (covering step 2's possible automatic layout reflow results)
    for (const [itemId, oldPosition] of snapshot.positions) {
      this.itemService.updateItemTransform(itemId, { position: oldPosition });
    }
  }

  /** Switch to the target layout mode again. */
  redo (): void {
    this.itemService.updateFrameLayoutMode(this.frameId, this.targetMode);
    this._mode = this.targetMode;
  }

  /**
   * Capture a snapshot of mode, child positions, Frame dimensions/position, and layoutInfos.
   * @returns Layout mode snapshot (returns a default zero-value snapshot when the Frame does not exist).
   */
  private captureSnapshot (): LayoutModeSnapshot {
    const frameItem = this.getFrameItem();
    const oldMode: 'auto' | 'free' = frameItem?.property?.layoutMode === FrameLayoutMode.AUTO ? 'auto' : 'free';
    const positions = new Map<string, [number, number]>();

    let frameSize: [number, number] = [0, 0];
    let framePosition: [number, number] = [0, 0];

    if (frameItem) {
      frameSize = [frameItem.property.width, frameItem.property.height];
      framePosition = [frameItem.property.position[0], frameItem.property.position[1]];

      for (const childId of frameItem.property.children) {
        const child = this.store.items.find(i => i.id === childId);

        if (child) {
          positions.set(childId, [...child.property.position] as [number, number]);
        }
      }
    }

    const layoutInfos = frameItem?.property?.layoutInfos
      ? this.cloneLayoutInfos(frameItem.property.layoutInfos)
      : undefined;

    return { oldMode, positions, layoutInfos, frameSize, framePosition };
  }

  /**
   * Search for the target Frame element from the store.
   * @returns The `FrameItem` that matches, undefined otherwise.
   */
  private getFrameItem (): FrameItem | undefined {
    return this.store.items.find(i => i.id === this.frameId) as FrameItem | undefined;
  }

  /**
   * Deep-copy the layoutInfos mapping.
   * @param source The source of layoutInfos
   * @returns Copy the `layoutInfos` after the operation.
   */
  private cloneLayoutInfos (source: Record<string, LayoutInfo>): Record<string, LayoutInfo> {
    const cloned: Record<string, LayoutInfo> = {};

    for (const [id, info] of Object.entries(source)) {
      cloned[id] = {
        row: info.row,
        column: info.column,
        position: info.position ? [info.position[0], info.position[1]] : undefined,
      };
    }

    return cloned;
  }
}
