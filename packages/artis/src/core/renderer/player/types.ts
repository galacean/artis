import type { Composition } from '../../../shared';

/**
 * @internal
 * Event mapping for the PlayerAdapter.
 */
export type PlayerAdapterEventMap = {
  'sceneLoaded': [composition: Composition];
  'progress': [info: { duration: number; time: number; end: boolean; paused: boolean }];
  'contextLost': [];
  'contextRestored': [];
}

/**
 * @internal
 * PlayerAdapter initialization options.
 */
export type PlayerAdapterOptions = {
  width: number;
  height: number;
  pixelRatio?: number;
}
