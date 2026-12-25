import type { spec } from '@galacean/effects';

/** Quality levels for GIF/APNG encoding. */
export type ExportMediaQuality = 'highest' | 'high' | 'medium' | 'low'

/** Optional configuration for MP4 task codecs. */
export type MP4Config = {
  /** "Set the last JPEG frame into the `extras` of the `complete` event." */
  isExportLastFrameJPEG?: boolean;
}

/** The optional encoding configuration for the GIF task. */
export type GifConfig = {
  /** Output the frame rate; use the task frame rate if omitted. */
  fps?: number;
  /** The expression `320:-1` represents the dimensions for the output, typically used in video processing with FFmpeg. */
  scale?: string;
  /** The GIF quality level is by default `highest`. */
  quality?: ExportMediaQuality;
}

/** The optional encoding configuration for the APNG task. */
export type ApngConfig = {
  /** Output the frame rate; use the task frame rate if omitted. */
  fps?: number;
  /** The expression `320:-1` represents the dimensions for the output, typically used in video processing with FFmpeg. */
  scale?: string;
  /** The APNG encoding quality level is by default `highest`. */
  quality?: ExportMediaQuality;
}
/** Clip the task size at the pixel coordinates, with the origin at the top-left corner. */
export type ExportMediaCrop = {
  /** Set the left top x-coordinate of the clipping region. */
  x: number;
  /** Set the left top y-coordinate of the clipping region. */
  y: number;
  /** Crop width; must be positive. */
  width: number;
  /** Crop height; must be positive. */
  height: number;
}

/** The option to capture and encode a single task scenario using `ExportItemParams` as the root task type. */
export type ExportMediaItemOptions = {
  /** The dimensions of the complete scene; it is also output when `crop` is not set. */
  size: [number, number];
  /** Per-frame crop bounds; width/height determine output dimensions without changing scene camera or layout. */
  crop?: ExportMediaCrop;
  /** Load and capture the complete JSONScene in a frame-by-frame manner. */
  scene: spec.JSONScene;
  /** Export duration in seconds; use the original duration of the scenario if not set. */
  time?: number;
  /** Whether to generate an audio track for MP4 export; otherwise, ignore this option. */
  audioEnable?: boolean;
  /** Capture frame rate by default `30`. */
  fps?: number;
  /** GIF, APNG, and WebP are by default looped. */
  loop?: boolean;
  /** Capture the background color; pass an empty string to retain a transparent background. */
  backgroundColor?: string;
  /** MP4-specific encoding options. */
  mp4Config?: MP4Config;
  /** GIF-specific encoding options. */
  gifConfig?: GifConfig;
  /** APNG-specific encoding options. */
  apngConfig?: ApngConfig;
}
