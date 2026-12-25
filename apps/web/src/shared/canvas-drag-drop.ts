/**
 * Shared canvas drag-import helpers for chat media and local file data channels.
 *
 * - Chat image/video dragging uses a custom MIME type carrying a `{ kind, url }` JSON payload;
 *   the canvas reads it on drop and imports a URL resource, matching `asset.import` with `source.type='url'`.
 * - For local file dragging, read `dataTransfer.files`, detect kind by MIME type/extension, and import with
 *   `source.type='file'`.
 */

import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS } from './project-asset';

/** Custom drag MIME identifying chat-media → canvas imports, avoiding conflicts with default drag behavior. */
export const CANVAS_DRAG_MIME = 'application/x-artis-canvas-import';

/** Resource kinds supported by canvas drag import. */
export type CanvasImportKind = 'image' | 'video'

/** Chat media drag payload. */
export type CanvasDragPayload = {
  kind: CanvasImportKind;
  url: string;
  projectResource?: { projectId: string; path: string };
}

/**
 * Write the chat media drag payload and `text/plain` as a fallback copy.
 *
 * @param dataTransfer DataTransfer carried by the drag event
 * @param payload Media resource information (kind + url)
 */
export function writeCanvasDragPayload (dataTransfer: DataTransfer, payload: CanvasDragPayload): void {
  dataTransfer.setData(CANVAS_DRAG_MIME, JSON.stringify(payload));
  dataTransfer.setData('text/plain', payload.url);
  dataTransfer.effectAllowed = 'copy';
}

/**
 * Read and validate the chat media drag payload; return undefined when missing or invalid.
 *
 * @param dataTransfer DataTransfer carried by the drag event
 */
export function readCanvasDragPayload (dataTransfer: DataTransfer): CanvasDragPayload | undefined {
  const raw = dataTransfer.getData(CANVAS_DRAG_MIME);

  if (!raw) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<CanvasDragPayload>;

    if (parsed
      && (parsed.kind === 'image' || parsed.kind === 'video')
      && typeof parsed.url === 'string'
      && parsed.url.trim().length > 0) {
      const resource = parsed.projectResource;

      return { kind: parsed.kind, url: parsed.url.trim(),
        ...(resource && typeof resource.projectId === 'string' && typeof resource.path === 'string'
          ? { projectResource: { projectId: resource.projectId, path: resource.path } } : {}),
      };
    }
  } catch {
    /* Ignore invalid payloads. */
  }

  return undefined;
}

/**
 * Detect importable local file kinds (image/video), preferring MIME type and falling back to extension.
 *
 * @param file Local file
 * @returns `image` or `video`; undefined for other file types
 */
export function fileImportKind (file: File): CanvasImportKind | undefined {
  if (file.type.startsWith('image/')) {
    return 'image';
  }
  if (file.type.startsWith('video/')) {
    return 'video';
  }
  const ext = file.name.split('.').pop()?.toLowerCase();

  if (!ext) {
    return undefined;
  }
  if (IMAGE_EXTENSIONS.has(ext)) {
    return 'image';
  }
  if (VIDEO_EXTENSIONS.has(ext)) {
    return 'video';
  }

  return undefined;
}
