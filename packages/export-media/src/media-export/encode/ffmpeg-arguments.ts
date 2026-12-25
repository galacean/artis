import type { GifConfig, ApngConfig } from '../../types';
import { GIF_QUALITY_TO_FFMPEG_ARGS, APNG_QUALITY_TO_FFMPEG_ARGS } from '../const';
import type { VideoArguments, ImageSequenceArguments } from '../types';
import { resolveExportFrameCount } from '../runtime/export-runtime';

/**
 * @internal
 * Generate APNG encoding parameters.
 * @param input Input sequence frame parameters
 * @param config Configure dimensions, frame rate, and quality for APNG.
 * @param output Output the filename.
 */
export function buildApngArguments (
  input: ImageSequenceArguments,
  config: ApngConfig = {},
  output = 'export.apng',
): string[] {
  const { fps, scale = '-1:-1', quality = 'highest' } = config;
  const filters = [`scale=${scale}:force_original_aspect_ratio=decrease:flags=lanczos`];

  if (fps != null && Number.isFinite(fps) && fps !== 0) {
    filters.push(`fps=${fps}`);
  }

  return [
    '-framerate', String(input.sourceFps), '-start_number', '1',
    '-i', `image-%4d.${input.imageType}`, '-vf', filters.join(','),
    '-plays', input.loop ? '0' : '1',
    '-compression_level', APNG_QUALITY_TO_FFMPEG_ARGS[quality], '-y', output,
  ];
}

/**
 * @internal
 * Generate GIF encoding parameters.
 * @param input Input sequence frame parameters
 * @param config Configure GIF dimensions, frame rate, and quality.
 * @param output Output the filename.
 */
export function buildGifArguments (
  input: ImageSequenceArguments,
  config: GifConfig = {},
  output = 'export.gif',
): string[] {
  const { fps, scale = '-1:-1', quality = 'highest' } = config;
  const filters = [`scale=${scale}:${GIF_QUALITY_TO_FFMPEG_ARGS[quality]}`];

  if (fps != null && Number.isFinite(fps) && fps !== 0) {
    filters.unshift(`fps=${fps}`);
  }

  return [
    '-framerate', String(input.sourceFps), '-start_number', '1',
    '-i', `image-%4d.${input.imageType}`, '-loop', input.loop ? '0' : '-1',
    '-vf', filters.join(','), '-y', output,
  ];
}

/**
 * @internal
 * Generate video encoding parameters that are shared by MP4 and AlphaMaskVideo.
 * @param input Frame sequence, duration, and output configuration.
 */
export function buildVideoArguments (input: VideoArguments): string[] {
  if (input.newTotalTime != null && (!Number.isFinite(input.newTotalTime) || input.newTotalTime <= 0)) {
    throw new Error('[Exporter] Target duration must be finite and greater than 0.');
  }
  // Retain every captured frame; use N / T for the input timebase to avoid CFR frame loss/duplication after setpts and speed errors from two-decimal rounding.
  const fps = input.newTotalTime == null ? input.sourceFps
    : resolveExportFrameCount(input.oldTotalTime, input.sourceFps) / input.newTotalTime;

  return [
    '-framerate', String(fps), '-start_number', '1',
    '-i', `image-%4d.${input.imageType}`, '-c:v', 'libx264', '-crf', '23',
    '-pix_fmt', 'yuv420p', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
    '-y', input.output,
  ];
}

/**
 * @internal
 * Generate mux parameters for video and audio tracks.
 * @param video name of the video input file
 * @param audio name of the audio input file
 * @param duration Output duration
 * @param output Output the filename.
 */
export function buildAudioMuxArguments (video: string, audio: string, duration: number, output: string): string[] {
  return ['-i', video, '-i', audio, '-c:v', 'copy', '-c:a', 'aac', '-t', String(duration), '-y', output];
}
