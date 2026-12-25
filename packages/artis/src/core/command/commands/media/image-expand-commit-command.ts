import type { Command } from '../../types';
import type { NormalizedBox } from './image-cut-commit-command';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ImageExpandCommitCommandArgs = {
  /** New bounding box for the new mesh. */
  newBox: NormalizedBox;
  /** "Before the interaction, the bounding box of the surrounding area is expanded." */
  oldBox: NormalizedBox;
  /**
   * Apply the map area.
   * @param box Normalize the bounding box of the expanded graph.
   */
  applyBox: (box: NormalizedBox) => void;
}

/**
 * @internal
 * Undoable command committing image expansion-region changes.
 */
export class ImageExpandCommitCommand implements Command {
  readonly id: string;
  readonly commandId = 'imageExpand.commit';

  private newBox: NormalizedBox;
  private oldBox: NormalizedBox;
  private applyBox: (box: NormalizedBox) => void;

  /**
   * Construct a command to submit an expanded image, cache the new and old bounding boxes, and apply the callback.
   * @param args Command parameters (including the new and old bounding boxes and the applyBox callback)
   */
  constructor (args: ImageExpandCommitCommandArgs) {
    this.id = `imageExpand.commit_${Date.now()}`;
    this.newBox = args.newBox;
    this.oldBox = args.oldBox;
    this.applyBox = args.applyBox;
  }

  /** Apply the new bounding box expansion. */
  execute (): void {
    this.applyBox(this.newBox);
  }

  /** Restore to the bounding box around the interactive object prior to interaction. */
  undo (): void {
    this.applyBox(this.oldBox);
  }

  /** Reapply the new bounding volume to the expanded graph. */
  redo (): void {
    this.applyBox(this.newBox);
  }
}
