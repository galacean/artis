import { isEffectsItem } from '../../item';
import {
  spec,
  VideoComponent,
  getPlayerItemById,
  CompositionComponent,
  pauseVideoComponent,
  playVideoComponent,
} from '../../../shared';
import type { ItemPlaybackServiceOptions } from './types';

/** Control parameters for playing a single media element. */
export type MediaPlaybackInput = {
  /** The ID of the media element. */
  itemId: string;
  /** Play control action. */
  action: 'play' | 'pause' | 'seek' | 'restart';
  /** seek to a specific time in seconds. */
  time?: number;
}

/**
 * @internal
 * Control the playback state and time of a single video or an Effects sub-assembly.
 */
export class ItemPlaybackService {
  private readonly options: ItemPlaybackServiceOptions;

  /**
   * Create a playback collaborator.
   * @param options Run-time dependencies
   */
  constructor (options: ItemPlaybackServiceOptions) {
    this.options = options;
  }

  /**
   * Read the current playback time of the video element.
   * @param id Item ID
   */
  getVideoItemPlayTime (id: string): number {
    const playerItem = this.options.findPlayerItemById(id);

    if (playerItem?.type !== spec.ItemType.video) {
      return 0;
    }

    return playerItem.getComponent(VideoComponent)?.getCurrentTime?.() ?? 0;
  }

  /**
   * Set the current playback time of the video element.
   * @param id Item ID
   * @param time Play time
   */
  setVideoItemPlayTime (id: string, time: number): void {
    const playerItem = this.options.findPlayerItemById(id);

    if (playerItem?.type === spec.ItemType.video) {
      playerItem.getComponent(VideoComponent)?.setCurrentTime?.(time);
    }
  }

  /**
   * Pause the video element.
   * @param id Item ID
   */
  pauseVideoItem (id: string): void {
    const playerItem = this.options.findPlayerItemById(id);

    if (playerItem?.type === spec.ItemType.video) {
      const videoComponent = playerItem.getComponent(VideoComponent);

      if (videoComponent != null) {
        pauseVideoComponent(videoComponent);
      }
    }
  }

  /**
   * Play the video element.
   * @param id Item ID
   */
  playVideoItem (id: string): void {
    const playerItem = this.options.findPlayerItemById(id);

    if (playerItem?.type === spec.ItemType.video) {
      const videoComponent = playerItem.getComponent(VideoComponent);

      if (videoComponent != null) {
        playVideoComponent(videoComponent);
      }
    }
  }

  /**
   * Read the current playback time of the Effects sub-Composite.
   * @param id Item ID
   */
  getEffectsItemPlayTime (id: string): number {
    return this.getEffectsComponent(id)?.getTime?.() ?? 0;
  }

  /**
   * Set the current playback time of the Effects subcomposition.
   * @param id Item ID
   * @param time Play time
   */
  setEffectsItemPlayTime (id: string, time: number): void {
    this.getEffectsComponent(id)?.setTime?.(time);
  }

  /**
   * Pause the Effects subcomposition.
   * @param id Item ID
   */
  pauseEffectsItem (id: string): void {
    this.getEffectsComponent(id)?.pause?.();
  }

  /**
   * Play the Effects sub-Composite.
   * @param id Item ID
   */
  playEffectsItem (id: string): void {
    this.getEffectsComponent(id)?.play?.();
  }

  /** Unify control for video playback and Effects.
   * @param input Playback Control Parameters
   */
  applyPlayback (input: MediaPlaybackInput): void {
    const { itemId, action } = input;

    if (action === 'seek') {
      this.setVideoItemPlayTime(itemId, input.time!);
      this.setEffectsItemPlayTime(itemId, input.time!);
    } else if (action === 'restart') {
      this.setVideoItemPlayTime(itemId, 0);
      this.setEffectsItemPlayTime(itemId, 0);
      this.playVideoItem(itemId);
      this.playEffectsItem(itemId);
    } else if (action === 'play') {
      this.playVideoItem(itemId);
      this.playEffectsItem(itemId);
    } else {
      this.pauseVideoItem(itemId);
      this.pauseEffectsItem(itemId);
    }
  }

  /**
   * Find the child synthesis components that are contained by the Effects element.
   * @param id Item ID
   */
  private getEffectsComponent (id: string): CompositionComponent | undefined {
    const artisItem = this.options.store.items.find(item => item.id === id);

    if (!isEffectsItem(artisItem) || !artisItem.subCompositionItemId) {
      return undefined;
    }
    const composition = this.options.renderer.player.getCompositions()[0];
    const compItem = getPlayerItemById(composition, artisItem.subCompositionItemId);

    if (compItem?.type !== spec.ItemType.composition) {
      return undefined;
    }

    return compItem.getComponent(CompositionComponent);
  }
}
