import type { MediaPlaybackInput } from '../../../service';
import type { Command } from '../../types';

/** @internal */
export type MediaPlaybackCommandArgs = MediaPlaybackInput & {
  /** Unified media playback distribution callback. */
  applyPlayback: (input: MediaPlaybackInput) => void;
}

/** Public parameters for `media.playback`. */
export type MediaPlaybackCommandInput = MediaPlaybackInput

/**
 * Control playback, pause, seek, and restart media elements.
 */
export class MediaPlaybackCommand implements Command {
  readonly id = `media.playback_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  readonly commandId = 'media.playback';
  readonly syncSource = 'skip';
  readonly isHistorical = false;
  readonly params: Record<string, unknown>;
  /** Create a media playback command that does not enter the History.
   * @param args Play parameters and distribution callbacks
   * @internal
   */
  constructor (private readonly args: MediaPlaybackCommandArgs) {
    if (!args.itemId) {
      throw new Error('[Artis] media.playback 必须提供 itemId');
    }
    if (args.action === 'seek' && (!Number.isFinite(args.time) || args.time! < 0)) {
      throw new Error('[Artis] media.playback seek 必须提供非负 time');
    }
    this.params = { ...args, applyPlayback: undefined };
    delete this.params.applyPlayback;
  }
  /** Execute playback control action. */
  execute (): void {
    this.args.applyPlayback(this.args);
  }
  /** The playback state does not trigger a rollback operation. */
  undo (): void { /** empty */}
  /** Re-run the playback control action. */
  redo (): void {
    this.execute();
  }
  /** mark the runtime playback control as non-persistent replay. */
  serializeReplay (): { args: Record<string, never>; replayable: false } {
    return { args: {}, replayable: false };
  }
}
