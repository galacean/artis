import type { VideoItemSchema, VideoItemProperty } from '../types';
import { generateGUID } from '../../shared';
import { ArtisItemType } from './types';
import type { VideoItemOptions } from './types';
import { BaseItem } from './base-item';
import { deepClone } from '../../utils/common-utils';

/** A Video element driven by a video resource. */
export class VideoItem extends BaseItem {
  /**
   * Element type
   */
  readonly type = ArtisItemType.VIDEO;

  /**
   * Element properties
   */
  property: VideoItemProperty;

  /**
   * Initialize the video element's pixel geometry, playback properties, resource address, and size adaptability mode.
   * @param options Initial values for video element options and optional properties.
   */
  constructor (options: VideoItemOptions) {
    super(options);

    this.property = {
      position: options.property?.position ?? [0, 0],
      rotation: options.property?.rotation ?? [0, 0, 0],
      width: options.property?.width ?? 0,
      height: options.property?.height ?? 0,
      scale: options.property?.scale ?? [1, 1],
      loadingTips: options.property?.loadingTips,
      errorText: options.property?.errorText,
      video: options.property?.video ?? '',
      poster: options.property?.poster,
      muted: options.property?.muted ?? true,
      transparent: options.property?.transparent ?? false,
      playbackRate: options.property?.playbackRate ?? 1,
      volume: options.property?.volume ?? 0,
      sizeMode: options.property?.sizeMode ?? 'fixed',
    };
  }

  /** Get the element's dimension mode. */
  get sizeMode (): 'auto' | 'fixed' {
    return this.property.sizeMode ?? 'fixed';
  }

  /**
   * The video address.
   */
  get video (): string {
    return this.property.video;
  }

  /**
   * Set the video address.
   * @param value The video address.
   */
  set video (value: string) {
    this.property.video = value;
  }

  /**
   * Position
   */
  get position (): [number, number] {
    return this.property.position;
  }

  /**
   * Set the position.
   * @param value The position coordinates [x, y].
   */
  set position (value: [number, number]) {
    this.property.position = value;
  }

  /**
   * width
   */
  get width (): number {
    return this.property.width;
  }

  /**
   * Set the width.
   * @param value width
   */
  set width (value: number) {
    this.property.width = value;
  }

  /**
   * height
   */
  get height (): number {
    return this.property.height;
  }

  /**
   * Set the height.
   * @param value height
   */
  set height (value: number) {
    this.property.height = value;
  }

  /**
   * Rotate (2D rotation angle)
   */
  get rotation (): number {
    return this.property.rotation[2];
  }

  /**
   * Set the rotation angle (2D).
   * @param value Rotate the angle.
   */
  set rotation (value: number) {
    this.property.rotation[2] = value;
  }

  /**
   * Is silent
   */
  get muted (): boolean {
    return this.property.muted ?? true;
  }

  /**
   * Set whether to mute.
   * @param state Is silent
   */
  set muted (state: boolean) {
    this.property.muted = state;
  }

  /** Returns whether the video uses transparent video rendering. */
  get transparent (): boolean {
    return this.property.transparent ?? false;
  }

  /**
   * Set whether the video is transparent.
   * @param state Is transparent?
   */
  set transparent (state: boolean) {
    this.property.transparent = state;
  }

  /**
   * Adjust the volume.
   */
  get volume (): number {
    return this.property.volume ?? 0;
  }

  /**
   * Set the playback volume.
   * @param value Volume
   */
  set volume (value: number) {
    this.property.volume = value;
  }

  /**
   * Set the playback rate.
   */
  get playbackRate (): number {
    return this.property.playbackRate ?? 1;
  }

  /**
   * Set the playback rate.
   * @param value Set the playback rate.
   */
  set playbackRate (value: number) {
    this.property.playbackRate = value;
  }

  /**
   * Convert to VideoItemSchema
   * @param withParent Does the element have a parent node ID?
   * @returns VideoItemSchema object
   */
  toSchema (withParent?: boolean): VideoItemSchema {
    return {
      ...this.getBaseSchema(withParent),
      type: ArtisItemType.VIDEO,
      property: deepClone(this.property),
    };
  }

  /**
   * Clone an ArtisItem
   * @returns Create a new VideoItem instance.
   */
  clone (): VideoItem {
    return new VideoItem({
      id: generateGUID(),
      name: this.name,
      parentId: this.parentId,
      duration: this.duration,
      delay: this.delay,
      endBehavior: this.endBehavior,
      visible: this.visible,
      isLocked: this.isLocked,
      isCoreEditable: this.isCoreEditable,
      property: deepClone(this.property),
      extension: this.getAllExtension(),
    });
  }
}

/**
 * Type guard: Check if the value is a VideoItem
 * @param obj Check object
 * @returns Whether this is a VideoItem instance
 */
export function isVideoItem (obj: unknown): obj is VideoItem {
  return obj instanceof VideoItem;
}
