import type { Command } from '../../types';

/**
 * @internal
 * Mask stroke data
 */
export type MaskLine = {
  points: [number, number][];
  brushSize: number;
  isEraser: boolean;
  /**
   * Shape type: 'stroke' for stroke, 'rect' for rectangle selection (points=[start, end] normalized).
   * Pass this field through to ensure that the rect strokes do not degenerate into 2-point lines during undo/redo operations.
   */
  shape?: 'stroke' | 'rect';
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type MaskCommitCommandArgs = {
  /** Generated new strokes due to the current interaction. */
  newLines: MaskLine[];
  /** All strokes before interaction */
  oldLines: MaskLine[];
  /** The snapshot of the texture after interaction (in base64 or pixel data format). */
  newTextureSnapshot: string;
  /** Take a snapshot of the texture before interaction. */
  oldTextureSnapshot: string;
  /**
   * Apply a complete Mask snapshot.
   * @param lines Set of strokes
   * @param textureSnapshot corresponding texture snapshots for strokes
   */
  applyMask: (lines: MaskLine[], textureSnapshot: string) => void;
}

/**
 * @internal
 * Submit a command to revert changes in the mask and texture.
 */
export class MaskCommitCommand implements Command {
  readonly id: string;
  readonly commandId = 'mask.commit';

  private newLines: MaskLine[];
  private oldLines: MaskLine[];
  private newTextureSnapshot: string;
  private oldTextureSnapshot: string;
  private applyMask: (lines: MaskLine[], textureSnapshot: string) => void;

  /**
   * Construct a Mask Command
   * @param args Include new-old strokes, new-old textures, and the `applyMask` callback.
   */
  constructor (args: MaskCommitCommandArgs) {
    this.id = `mask.commit_${Date.now()}`;
    this.newLines = args.newLines;
    this.oldLines = args.oldLines;
    this.newTextureSnapshot = args.newTextureSnapshot;
    this.oldTextureSnapshot = args.oldTextureSnapshot;
    this.applyMask = args.applyMask;
  }

  /** Apply the new stroke and texture mask */
  execute (): void {
    this.applyMask(this.newLines, this.newTextureSnapshot);
  }

  /** Undo: Restore strokes and textures to the state before interaction. */
  undo (): void {
    this.applyMask(this.oldLines, this.oldTextureSnapshot);
  }

  /** Reapply: Apply new strokes and textures */
  redo (): void {
    this.applyMask(this.newLines, this.newTextureSnapshot);
  }
}
