import { Box2, Vector2 } from '../../../../shared';
import type { Command } from '../../types';

/** Common parameters for the editing box used by image cropping and expansion tools. */
export type ImageBoxConfigureInput = {
  /** Target element ID for the image editing. */
  itemId: string;
  /** Optional normalized bounding box. */
  box?: { x: number; y: number; width: number; height: number };
  /** Whether to lock the editing box aspect ratio. */
  lockAspectRatio?: boolean;
}

/** @internal */
export type ImageBoxConfigureCommandArgs = ImageBoxConfigureInput & {
  applyBox: (box: Box2) => void;
  applyLock: (lock: boolean) => void;
}

/** Public parameters of `imageCut.configure`. */
export type ImageCutConfigureCommandInput = ImageBoxConfigureInput

/** Public parameters of `imageExpand.configure`. */
export type ImageExpandConfigureCommandInput = ImageBoxConfigureInput

/**
 * Configure the editing box and the aspect ratio lock for image cropping or enlargement tools.
 */
export class ImageBoxConfigureCommand implements Command {
  readonly id: string;
  readonly isHistorical = false;
  readonly params: Record<string, unknown>;
  /** Create a command for an image editing box that does not enter the History.
   * @param commandId Corresponding image editing command ID
   * @param args Configure parameters and Gizmo callbacks.
   * @internal
   */
  constructor (
    /** The ID for the command in the image editing mode. */
    readonly commandId: 'imageCut.configure' | 'imageExpand.configure',
    /** Configure the image box and use the Gizmo callback. */
    private readonly args: ImageBoxConfigureCommandArgs,
  ) {
    if (!args.itemId) {
      throw new Error(`[Artis] ${commandId} 必须提供 itemId`);
    }
    if (args.box && (!Object.values(args.box).every(Number.isFinite) || args.box.width <= 0 || args.box.height <= 0)) {
      throw new Error(`[Artis] ${commandId} box 必须为有效正尺寸`);
    }
    this.id = `${commandId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.params = { itemId: args.itemId, box: args.box, lockAspectRatio: args.lockAspectRatio };
  }
  /** Apply the configuration to the current Gizmo. */
  execute (): void {
    if (this.args.lockAspectRatio !== undefined) {
      this.args.applyLock(this.args.lockAspectRatio);
    }
    if (this.args.box) {
      const b = this.args.box;

      this.args.applyBox(new Box2(new Vector2(b.x, b.y), new Vector2(b.x + b.width, b.y + b.height)));
    }
  }
  /** Temporary configuration edits do not trigger undo operations. */
  undo (): void { /** empty */}
  /** Reapply the temporary edit configuration. */
  redo (): void {
    this.execute();
  }
  /** mark the temporary edit configuration as non-persistent replay. */
  serializeReplay (): { args: Record<string, never>; replayable: false } {
    return { args: {}, replayable: false };
  }
}
