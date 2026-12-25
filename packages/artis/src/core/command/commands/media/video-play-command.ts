import type { Command } from '../../types';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type VideoPlayCommandArgs = {
  itemId: string;
  /**
   * Trigger the playback of the target video.
   * @param itemId The ID of the video element to play.
   */
  applyPlay: (itemId: string) => void;
}

/**
 * @internal
 * Trigger the command to play the video without writing to history.
 */
export class VideoPlayCommand implements Command {
  readonly id: string;
  readonly commandId = 'video.play';
  readonly syncSource = 'skip';
  readonly isHistorical = false;

  private itemId: string;
  private applyPlay: (itemId: string) => void;

  /**
   * Initialize the video playback command.
   * @param args Command parameters (itemId, applyPlay callback)
   */
  constructor (args: VideoPlayCommandArgs) {
    this.id = `video.play_${Date.now()}`;
    this.itemId = args.itemId;
    this.applyPlay = args.applyPlay;
  }

  /** Trigger the playback of a specified video element. */
  execute (): void {
    this.applyPlay(this.itemId);
  }

  /** Empty operation: The playback behavior does not require undo. */
  undo (): void { /* The playback behavior does not require undoing. */ }

  /** Empty operation: The playback behavior does not need to be redone. */
  redo (): void { /* The playback behavior does not need to be redone. */ }
}
