import type { StatsResourceCounts } from '../../core/quality/stats-report/types';

/** The plugin samples the Artis side at every frame; the original fields are converted by the adapter layer. */
export type StatsFrameSample = {
  /** stats returns the current FPS. */
  fps: number;
  /** stats returns the JS heap usage (MB); it is 0 when not available for Chromium or plugins. */
  jsHeapUsedMb: number;
  /** Count the values as a count aggregation (key by stats), without URL, name, or detail data. */
  counts: StatsResourceCounts;
}

/**
 * The stats plugin's minimal compatible interface, not exposing plugin raw types to the business layer.
 * stats is the only reliable data source for FPS and GPU statistics; Artis does not recompute any means or percentiles.
 */
export type StatsProvider = {
  /** Is the plugin successfully initialized and ready to provide samples? */
  readonly available: boolean;
  /** Reason the plugin is unavailable; undefined when available is true. */
  readonly unavailableReason: string | undefined;
  /** Wait for plugin to asynchronously initialize settlement regardless of success or failure (resolve, reject is not used). */
  init (): Promise<void>;
  /** Subscribe to samples per frame; return unsubscription function. */
  onSample (listener: (sample: StatsFrameSample) => void): () => void;
  /** Read the last sample; return undefined when no valid frame data is available. */
  getSample (): StatsFrameSample | undefined;
  /** Release plugin resources; repeat with an empty operation. */
  dispose (): void;
}
