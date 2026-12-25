import type { spec } from '../../shared';

/** Save the extended configuration of the generator element. */
export type GeneratorExtension = {
  /** Extend the type to be `generator`. */
  type: 'generator';
  /** Generator resource type. */
  generatorType: 'sprite' | 'video';
  /** Generate a preview with a fill color. */
  fillColor: [number, number, number, number];
  /** Generator icon URL. */
  iconUrl: string;
}

/** Sprite generator resource. */
export type SpriteGeneratorResource = {
  /** Resource address. */
  url: string;
  /** Use the native dimensions. */
  size?: spec.vec2;
  /** The ID of the associated generator element. */
  itemId: string;
  /** Host expands the data. */
  extension?: Record<string, unknown>;
}

/** Video generator resources. */
export type VideoGeneratorResource = {
  /** Resource address. */
  url: string;
  /** Use the native dimensions. */
  size?: spec.vec2;
  /** Is silent playback allowed? */
  muted?: boolean;
  /** Does the image contain an alpha channel? */
  transparent?: boolean;
  /** Playback rate. */
  playbackRate?: number;
  /** Increase the volume. */
  volume?: number;
  /** The ID of the associated generator element. */
  itemId: string;
  /** Host expands the data. */
  extension?: Record<string, unknown>;
}

/** Union type of generator resources. */
export type GeneratorResource = SpriteGeneratorResource | VideoGeneratorResource

/** Configuration for the display style of generator elements. */
export type GeneratorStyleConfig = {
  /** Set the default fill color. */
  fillColor?: spec.vec4;
  /** Set the default icon address. */
  iconUrl?: string;
}
