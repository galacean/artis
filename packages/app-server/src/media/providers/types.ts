import type { MediaProviderId, MediaSurface } from '@galacean/artis-app-protocol';
import type { TokenUsage } from '@galacean/artis-app-protocol';
import type { ResolvedMediaProviderConfig } from '../media-config-store.js';

export type MediaProviderResult = { bytes: Buffer; usage?: TokenUsage }

export type MediaProviderInput = {
  projectId: string;
  surface: MediaSurface;
  model: string;
  prompt: string;
  options?: Record<string, unknown>;
  inputImages: { bytes: Buffer; mimeType: string }[];
  maskImage?: { bytes: Buffer; mimeType: string };
}

/** Progress callback kept by media providers. The optional `externalTaskId`
 * argument lets a provider persist the upstream job id (e.g. the gateway task
 * id returned by an async video POST) onto a progress entry, so a later repoll
 * can replay polling without re-submitting a paid request. */
export type MediaProgressCallback = (message: string, percent?: number, externalTaskId?: string) => void

export type MediaProvider = {
  id: MediaProviderId;
  generate (input: MediaProviderInput, config: ResolvedMediaProviderConfig, signal: AbortSignal, onProgress: MediaProgressCallback): Promise<MediaProviderResult>;
  /** Re-poll an upstream job the provider previously submitted, using the saved
   * `externalTaskId`. Default returns `undefined` (no resume support) so callers
   * know to fall back to a fresh submission. Implementations throw on transient
   * upstream errors. */
  repoll?(input: MediaProviderInput, config: ResolvedMediaProviderConfig, signal: AbortSignal, onProgress: MediaProgressCallback, externalTaskId: string): Promise<MediaProviderResult>;
}
