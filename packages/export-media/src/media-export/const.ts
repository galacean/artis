/** @internal */
export const STATUS_MAP = {
  READY: 'ready',
  EXECUTABLE: 'executable',
  DISPOSE: 'dispose',
} as const;

/** @internal */
export const MEDIA_TYPE = {
  APNG: 'APNG',
  MP4: 'MP4',
  WebM: 'WebM',
  Images: 'Images',
  WebP: 'WebP',
  GIF: 'GIF',
  AlphaMaskVideo: 'AlphaMaskVideo',
} as const;

/** @internal */
export const STAGE_MAP = {
  IDLE: 'idle',
  CONVERT_IMAGE: 'convertImage',
  TRANSCODING: 'transcoding',
  AUDIO: 'audio',
} as const;

/** @internal */
export const EXPORT_NEED_TRANS_IMAGES_MAP = {
  JPEG: 'jpeg',
  WEBP: 'webp',
  PNG: 'png',
};

/** @internal */
export const EXPORT_STATUS_MAP = {
  DEFAULT: 'default',
  EXPORTING: 'exporting',
  SUCCESS: 'success',
  ERROR: 'error',
} as const;

/**
 * @internal
 * FFmpeg filter parameters corresponding to GIF quality levels.
 */
export const GIF_QUALITY_TO_FFMPEG_ARGS = {
  highest: 'flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=256[p];[s1][p]paletteuse',
  high: 'flags=bicubic,split[s0][s1];[s0]palettegen=max_colors=200[p];[s1][p]paletteuse',
  medium: 'flags=bilinear,split[s0][s1];[s0]palettegen=max_colors=64[p];[s1][p]paletteuse=dither=bayer',
  low: 'flags=neighbor,split[s0][s1];[s0]palettegen=max_colors=32[p];[s1][p]paletteuse=dither=none',
};

/**
 * @internal
 * The FFmpeg compression parameters corresponding to the APNG quality level.
 */
export const APNG_QUALITY_TO_FFMPEG_ARGS = {
  highest: '1',
  high: '3',
  medium: '6',
  low: '9',
};
