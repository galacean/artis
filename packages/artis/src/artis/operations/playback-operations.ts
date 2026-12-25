import type { ArtisServicePorts } from '../types';
/** PlaybackOperations command and runtime behavior, assembled by the Operations facade. @internal */
export class PlaybackOperations {
  /** Bind the required host capabilities.
   * @param artis Domain-specific operations rely on.
   */
  constructor (private readonly artis: Pick<ArtisServicePorts, 'player' | 'renderer' | 'item' | 'command'>) {}

  /**
   * Switch the main Player to play or pause state.
   * @param playState Target playback status
   */
  setPlayState (playState: 'play' | 'pause'): void {
    const player = this.artis.player;

    if (player == null) {
      return;
    }
    if (playState === 'play') {
      player.play?.();
    } else {
      player.pause?.();
    }
  }

  /**
   * Jump to the main synthesis progress by percentage, maintaining the current playback or pause state.
   * @param progress Target progress percentage; capped at 0 to 100
   */
  setPlayProgress (progress: number): void {
    const player = this.artis.player;

    if (player == null) {
      return;
    }
    const composition = player.getCompositions()?.[0];

    if (composition == null) {
      return;
    }
    const clamped = Math.min(100, Math.max(0, Number.isFinite(progress) ? progress : 0));
    const duration = composition.getDuration?.() ?? 0;
    const time = (duration * clamped) / 100;

    this.artis.renderer.goto(time, this.artis.renderer.playing, true);
  }

  /**
   * Read the current playback time of the video element.
   * @param id Video item ID
   */
  getVideoItemPlayTime (id: string): number {
    return this.artis.item.getVideoItemPlayTime(id);
  }

  /**
   * Set the playback time of video elements without changing their playback state.
   * @param id Video item ID
   * @param time Target time, expressed in seconds.
   */
  setVideoItemPlayTime (id: string, time: number): void {
    this.artis.command.execute('media.playback', { itemId: id, action: 'seek', time });
  }

  /**
   * Pause the specified video element.
   * @param id Video item ID
   */
  pauseVideoItem (id: string): void {
    this.artis.command.execute('media.playback', { itemId: id, action: 'pause' });
  }

  /**
   * Play the specified video element.
   * @param id Video item ID
   */
  playVideoItem (id: string): void {
    this.artis.command.execute('media.playback', { itemId: id, action: 'play' });
  }

  /**
   * Read the current playback time of the animation element.
   * @param id Effect Element ID
   */
  getEffectsItemPlayTime (id: string): number {
    return this.artis.item.getEffectsItemPlayTime(id);
  }

  /**
   * Set the duration of the animation element.
   * @param id Effect Element ID
   * @param time Target time, expressed in seconds.
   */
  setEffectsItemPlayTime (id: string, time: number): void {
    this.artis.command.execute('media.playback', { itemId: id, action: 'seek', time });
  }

  /**
   * Pause the specified animation element.
   * @param id Effect Element ID
   */
  pauseEffectsItem (id: string): void {
    this.artis.command.execute('media.playback', { itemId: id, action: 'pause' });
  }

  /**
   * Play the specified animation element.
   * @param id Effect Element ID
   */
  playEffectsItem (id: string): void {
    this.artis.command.execute('media.playback', { itemId: id, action: 'play' });
  }

  /** Start playing a specified video or Effect element from scratch.
   * @param id Media element ID
   */
  restartMediaItem (id: string): void {
    this.artis.command.execute('media.playback', { itemId: id, action: 'restart' });
  }
}
