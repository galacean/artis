/** Project resources use stable identities; addresses are resolved at the host boundary. */
import { parseResourceReference } from '@galacean/artis-app-protocol';
import { AppClient } from './api/app-client';

/** All supported resource extensions, categorized by surface. */
export const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'webp']);
export const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'webm']);
export const AUDIO_EXTENSIONS = new Set(['mp3', 'wav']);
export const EFFECT_EXTENSIONS = new Set(['json']);

const client = new AppClient();

/** Resolve a project resource without changing its stored identity. */
export function projectAssetURL (projectId: string, reference: string): string | undefined {
  const resource = parseResourceReference(reference);

  return resource ? client.projectResourceURL(projectId, resource.hash) : undefined;
}

export function projectExportURL (projectId: string, reference: string, fileName: string): string | undefined {
  if (!fileName || fileName.length > 255 || /[\\/\r\n]/.test(fileName)) { return undefined; }
  const url = projectAssetURL(projectId, reference);

  return url ? `${url}?download=1&name=${encodeURIComponent(fileName)}` : undefined;
}

/**
 * Infer resource kind (image/video/audio/effects) from a relative resource path.
 *
 * @param relativePath Resource path relative to the project
 * @returns Type string; undefined when the path is outside the allowlist
 */
export function mediaKindFromPath (relativePath: string): 'image' | 'video' | 'audio' | 'effects' | undefined {
  const ext = relativePath.split('.').pop()?.toLowerCase();

  if (!ext) {
    return undefined;
  }
  if (IMAGE_EXTENSIONS.has(ext)) {
    return 'image';
  }
  if (VIDEO_EXTENSIONS.has(ext)) {
    return 'video';
  }
  if (AUDIO_EXTENSIONS.has(ext)) {
    return 'audio';
  }
  if (EFFECT_EXTENSIONS.has(ext)) {
    return 'effects';
  }

  return undefined;
}
