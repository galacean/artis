/**
 * Canvas item export model: plain types, constants, and helpers independent of Artis instances or React.
 *
 * Defines input conventions for canvas-export-service and canvas-export-dialog,
 * using pure functions for independent testing and reuse across components.
 */
import type { ItemSchema } from '@galacean/artis';
import { ArtisItemType } from '@galacean/artis';
import { LocalizedError } from '../../shared/i18n';

/** Image export formats. */
export type ImageExportFormat = 'png' | 'jpeg' | 'webp'

/** Video/animation export formats. */
export type VideoExportFormat = 'mp4' | 'gif'

/** Artis internal media-export mediaType values. */
export type MediaTypeName = 'MP4' | 'GIF'

/** Item export capability categories used to drive UI and service dispatch. */
export type ExportKind = 'image' | 'group' | 'video' | 'effect' | 'unsupported'

export type ImageMimeMap = Record<ImageExportFormat, string>
export type VideoMimeMap = Record<VideoExportFormat, string>

/** Image format → MIME type. */
export const IMAGE_MIME: ImageMimeMap = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

/** Video format → MIME type. */
export const VIDEO_MIME: VideoMimeMap = { mp4: 'video/mp4', gif: 'image/gif' };

/** Video format → Artis internal mediaType. */
export const VIDEO_MEDIA_TYPE: Record<VideoExportFormat, MediaTypeName> = { mp4: 'MP4', gif: 'GIF' };

export const PSD_MIME = 'application/vnd.adobe.photoshop';
export const ZIP_MIME = 'application/zip';
export const GE_MIME = 'application/json';

/** Single-image export parameters. */
export type ImageExportOptions = {
  format: ImageExportFormat;
  /** Custom output size; if only one dimension is provided, derive the other from the item's native aspect ratio. */
  customSize?: { width?: number; height?: number } | null;
  /** JPEG / WebP quality, 0~1. */
  quality?: number;
}

/** Single-video/animation export parameters. */
export type VideoExportOptions = {
  format: VideoExportFormat;
  width: number;
  height: number;
  fps?: number;
  /** Transcoding progress callback (0~1). */
  onProgress?: (value: number) => void;
  /** Check for cancellation on every frame; return true to cancel immediately. */
  shouldCancel?: () => boolean;
}

/** PSD export parameters. */
export type PsdExportOptions = {
  fileName?: string;
}

export type CanvasExportTask =
  | { kind: 'image'; schema: ItemSchema; options: ImageExportOptions }
  | { kind: 'merged-image'; ids: string[]; options: ImageExportOptions }
  | { kind: 'video'; schema: ItemSchema; options: VideoExportOptions }
  | { kind: 'poster'; schema: ItemSchema }
  | { kind: 'effect'; schema: ItemSchema }
  | { kind: 'psd'; schema: ItemSchema; options?: PsdExportOptions }

export type ExportNaturalSize = { width?: number; height?: number }
export type ExportSizeSetting =
  | { mode: 'original' }
  | { mode: 'scale'; scale: number }
  | { mode: 'custom'; width?: number; height?: number }

export const EXPORT_SIZE_PRESETS = [
  { value: 'custom', scale: undefined },
  { value: '50', scale: 0.5 },
  { value: '75', scale: 0.75 },
  { value: '100', scale: 1 },
] as const;

export function resolveExportSize (natural: ExportNaturalSize, setting: ExportSizeSetting): { width: number; height: number } | null {
  if (setting.mode === 'original') {
    return null;
  }
  const custom = setting.mode === 'scale'
    ? { width: (natural.width ?? NaN) * setting.scale, height: (natural.height ?? NaN) * setting.scale }
    : { width: setting.width, height: setting.height };

  if ([custom.width, custom.height].some(value => value !== undefined && (!Number.isFinite(value) || value <= 0))) {
    throw new LocalizedError('canvas:canvasExportModel.exportSizeMustBeValidPositiveNumber');
  }
  if (custom.width === undefined && custom.height === undefined) {
    return null;
  }
  const size = computeCustomSize(natural.width ?? 0, natural.height ?? 0, custom);

  if (!size || size.width < 1 || size.height < 1) {
    throw new LocalizedError('canvas:canvasExportModel.exportSizeCannotBeDeterminedFillIn');
  }

  return size.width === natural.width && size.height === natural.height ? null : size;
}

export function createRasterExportTasks (
  schemas: ItemSchema[],
  settings: { format: ImageExportFormat | 'psd'; mode: 'part' | 'merge'; quality: number; size: ExportSizeSetting },
  getNaturalSize: (schema: ItemSchema | ItemSchema[]) => ExportNaturalSize,
): CanvasExportTask[] {
  if (schemas.length === 0) {
    return [];
  }
  if (settings.format === 'psd') {
    return schemas.map(schema => ({ kind: 'psd', schema }));
  }
  const format = settings.format;
  const options = (schema: ItemSchema | ItemSchema[]): ImageExportOptions => ({
    format,
    quality: settings.quality,
    customSize: resolveExportSize(getNaturalSize(schema), settings.size),
  });

  return settings.mode === 'merge' && schemas.length > 1
    ? [{ kind: 'merged-image', ids: schemas.flatMap(schema => schema.id ? [schema.id] : []), options: options(schemas) }]
    : schemas.map(schema => ({ kind: 'image', schema, options: options(schema) }));
}

/** Batch export parameters. */
export type BatchExportOptions = {
  /** Zip filename without extension. */
  zipName?: string;
  onProgress?: (value: number) => void;
  shouldCancel?: () => boolean;
}

/** Get an image item's original resource URL. */
export function getOriginalImageURL (schema: ItemSchema): string | undefined {
  return schema.type === ArtisItemType.SPRITE ? schema.property.image : undefined;
}

/** Get a video item's original resource URL. */
export function getOriginalVideoURL (schema: ItemSchema): string | undefined {
  return schema.type === ArtisItemType.VIDEO ? schema.property.video : undefined;
}

/** Get an animation item's original GE resource URL. */
export function getOriginalEffectURL (schema: ItemSchema): string | undefined {
  return schema.type === ArtisItemType.EFFECTS ? schema.property.effects : undefined;
}

/** Infer the extension from a URL without a leading dot; return an empty string if absent. */
export function inferExtension (url: string | undefined | null): string {
  if (!url) {
    return '';
  }
  const filename = url.split(/[?#]/)[0].split('/').pop() ?? url;
  const dot = filename.lastIndexOf('.');

  return dot < 0 ? '' : filename.slice(dot + 1).toLowerCase();
}

/** Recommend the default image export format from the item schema. */
export function recommendImageFormat (schema: ItemSchema): ImageExportFormat {
  const ext = inferExtension(getOriginalImageURL(schema));

  if (ext === 'webp') {
    return 'webp';
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    return 'jpeg';
  }

  return 'png';
}

/** Recommend the default video export format from the item schema. */
export function recommendVideoFormat (_schema: ItemSchema): VideoExportFormat {
  return 'mp4';
}

/** Determine the item's export capability category. */
export function getExportKind (schema: ItemSchema): ExportKind {
  switch (schema.type) {
    case ArtisItemType.SHAPE:
    case ArtisItemType.PEN:
    case ArtisItemType.SPRITE:
    case ArtisItemType.TEXT:
    case ArtisItemType.RICH_TEXT:
    case ArtisItemType.CARD:
    case ArtisItemType.GENERATOR:
    case ArtisItemType.FRAME:
      return 'image';
    case ArtisItemType.VIDEO:
      return 'video';
    case ArtisItemType.EFFECTS:
      return 'effect';
    case ArtisItemType.GROUP:
      return 'group';
    default:
      return 'unsupported';
  }
}

/** Scale custom image output dimensions proportionally; derive the missing dimension from the original aspect ratio. */
export function computeCustomSize (
  naturalW: number,
  naturalH: number,
  custom: { width?: number; height?: number } | null | undefined,
): { width: number; height: number } | null {
  if (!custom) {
    return null;
  }
  const { width: w, height: h } = custom;

  if (w && h) {
    return { width: Math.round(w), height: Math.round(h) };
  }
  if (naturalW < 1 || naturalH < 1) {
    return null;
  }
  const ratio = naturalW / naturalH;

  if (w) {
    return { width: Math.round(w), height: Math.round(w / ratio) };
  }
  if (h) {
    return { width: Math.round(h * ratio), height: Math.round(h) };
  }

  return null;
}

/** Infer the image format from the URL to support original-format downloads. */
export function inferImageFormatFromURL (url: string | undefined | null): ImageExportFormat {
  const ext = inferExtension(url);

  if (ext === 'webp') {
    return 'webp';
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    return 'jpeg';
  }

  return 'png';
}

/** Infer the video format from the URL to support original-format downloads. */
export function inferVideoFormatFromURL (url: string | undefined | null): VideoExportFormat | undefined {
  const ext = inferExtension(url);

  return ext === 'mp4' ? 'mp4' : ext === 'gif' ? 'gif' : undefined;
}

/** Generate a safe download filename. */
export function guessFileName (schema: ItemSchema, fallback: string): string {
  const candidate = schema.name?.trim() || schema.id?.trim();

  if (!candidate) {
    return fallback;
  }
  const cleaned = candidate.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);

  return cleaned || fallback;
}
