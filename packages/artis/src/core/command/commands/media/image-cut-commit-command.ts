import type { Command } from '../../types';

/**
 * The image cropping uses a normalized bounding box, with coordinates and dimensions ranging from 0 to 1.
 * The source and destination commands will reuse this data structure.
 */
export type NormalizedBox = {
  /** x-coordinate of the top-left corner. */
  x: number;
  /** Top-left vertical coordinate. */
  y: number;
  /** Width of the bounding box. */
  width: number;
  /** Height of the bounding box. */
  height: number;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ImageCutCommitCommandArgs = {
  /** Create a new bounding box for the cut. */
  newBox: NormalizedBox;
  /** The bounding box before interaction. */
  oldBox: NormalizedBox;
  /**
   * Apply the crop area.
   * @param box Normalize and crop bounding box
   */
  applyBox: (box: NormalizedBox) => void;
}

/**
 * @internal
 * Undoable command committing image crop-region changes.
 */
export class ImageCutCommitCommand implements Command {
  readonly id: string;
  readonly commandId = 'imageCut.commit';

  private newBox: NormalizedBox;
  private oldBox: NormalizedBox;
  private applyBox: (box: NormalizedBox) => void;

  /**
   * Construct a command to submit a cut, caching the new and old bounding boxes, and applying the callback.
   * @param args Command parameters (including the new and old crop bounding boxes and the applyBox callback)
   */
  constructor (args: ImageCutCommitCommandArgs) {
    this.id = `imageCut.commit_${Date.now()}`;
    this.newBox = args.newBox;
    this.oldBox = args.oldBox;
    this.applyBox = args.applyBox;
  }

  /** Apply the new bounding box for cropping. */
  execute (): void {
    this.applyBox(this.newBox);
  }

  /** Restore to the bounding box before interaction. */
  undo (): void {
    this.applyBox(this.oldBox);
  }

  /** Reapply the new cropping bounds. */
  redo (): void {
    this.applyBox(this.newBox);
  }
}
