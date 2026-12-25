import type { FpsDropContext, FpsMonitorOptions } from '../../core/quality/stats-report/types';
import type { StatsFrameSample } from './stats-provider';

/** Default low FPS threshold. */
export const DEFAULT_FPS_THRESHOLD = 30;
/** Default low FPS duration (ms) for continuous judgment. */
export const DEFAULT_LOW_FPS_DURATION_MS = 3_000;
/** Default duration for restoration (ms). */
export const DEFAULT_FPS_RECOVERY_DURATION_MS = 1_000;
/** Default repeat reporting cooldown duration (ms). */
export const DEFAULT_FPS_COOLDOWN_MS = 60_000;

/** The FpsMonitor uses dependency injection. */
export type FpsMonitorDeps = {
  /** Monotonic clock source for state checks only; excluded from reports. */
  now: () => number;
  /**
   * Status exemption: document.hidden, Artis not ready, Player has disposed.
   * Returns true in scenarios where the context is lost or cannot be recovered, and does not start or reset the low FPS timer.
   */
  isSuspended: () => boolean;
  /** Trigger a fps-drop snapshot once. */
  onFpsDrop: (context: FpsDropContext) => void;
  /** Notify health recovery on reported → normal once FPS meets the threshold for the required duration. */
  onFpsRecovered: () => void;
}

/**
 * Use the stats FPS value to implement a low FPS state machine, recovery, and cooldown.
 *
 * ~~~text
 * normal
 *   └─ stats.fps < threshold for lowFpsDurationMs, with cooldown ended → reported
 * reported
 *   Trigger a fps-drop snapshot once, cooldownMs duration is not repeated reporting.
 *   stats.fps greater than or equal to threshold and recoveryDurationMs is greater than or equal to normal recoveryDurationMs.
 * ~~~
 *
 * Drive state entirely from per-frame samples, without separate timers; no samples means no triggers, including hidden pages.
 */
export class FpsMonitor {
  /** Time source and exemption callback port. */
  private readonly deps: FpsMonitorDeps;
  /** Configuration for the state machine (default values take precedence). */
  private options: FpsMonitorOptions;
  /** The current state machine is in the normal state, with a countdown, and the reported state has been reported but is pending restoration. */
  private state: 'normal' | 'reported' = 'normal';
  /** The start time of the first occurrence of consecutive values below a threshold; cleared when the value falls below the threshold or is exempted. */
  private lowSince?: number;
  /** The start time for consecutive compliance; used for recoveryDurationMs to trigger the recovery. */
  private recoveredSince?: number;
  /** The last reported time; used as the baseline for the cooldownMs duration. */
  private lastReportAt?: number;
  /** Disable the marker; ignore all samples after dispose. */
  private disposed = false;

  /**
   * Inject the time source, exemption conditions, and state machine configuration.
   * @param deps Time source, exemption callback, and state export
   * @param options Cover the default thresholds and durations; default values are defined in the constant definitions.
   */
  constructor (deps: FpsMonitorDeps, options: Partial<FpsMonitorOptions> = {}) {
    this.deps = deps;
    this.options = normalizeOptions({
      fpsThreshold: options.fpsThreshold ?? DEFAULT_FPS_THRESHOLD,
      lowFpsDurationMs: options.lowFpsDurationMs ?? DEFAULT_LOW_FPS_DURATION_MS,
      recoveryDurationMs: options.recoveryDurationMs ?? DEFAULT_FPS_RECOVERY_DURATION_MS,
      cooldownMs: options.cooldownMs ?? DEFAULT_FPS_COOLDOWN_MS,
    });
  }

  /** Update the threshold configuration while preserving the current state machine state. */
  updateOptions (options: Partial<FpsMonitorOptions>): void {
    if (this.disposed) {
      return;
    }
    this.options = normalizeOptions({ ...this.options, ...options });
  }

  /** Read the current threshold configuration from the collector and fill it into the fps.threshold field. */
  get threshold (): number {
    return this.options.fpsThreshold;
  }

  /**
   * Sample a frame from stats and advance the state machine.
   * Reset the timer when the exemption condition is met or the sampling is invalid, and do not advance any conversion.
   * @param sample stats are sampled every frame.
   * @param atMs The monotonic time stamp of this frame; defaults to `deps.now()`.
   */
  handleSample (sample: StatsFrameSample, atMs: number = this.deps.now()): void {
    if (this.disposed) {
      return;
    }
    const fps = sample.fps;

    if (typeof fps !== 'number' || !Number.isFinite(fps) || this.deps.isSuspended()) {
      this.lowSince = undefined;
      this.recoveredSince = undefined;

      return;
    }
    const { fpsThreshold, lowFpsDurationMs, recoveryDurationMs, cooldownMs } = this.options;

    if (this.state === 'normal') {
      if (fps >= fpsThreshold) {
        this.lowSince = undefined;

        return;
      }
      this.lowSince ??= atMs;
      const belowMs = atMs - this.lowSince;

      if (belowMs < lowFpsDurationMs) {
        return;
      }
      const cooldownReady = this.lastReportAt === undefined || atMs - this.lastReportAt >= cooldownMs;

      if (!cooldownReady) {
        return;
      }
      this.lastReportAt = atMs;
      this.lowSince = undefined;
      this.state = 'reported';
      try {
        this.deps.onFpsDrop({ fps, threshold: fpsThreshold, belowThresholdDurationMs: belowMs });
      } catch {
        // Snapshot callback exceptions must not affect the state machine.
      }

      return;
    }
    // reported: The system is recovering; once recovered, it returns to normal, and it continues to report after the last report at the lastReportAt cooldown limit.
    if (fps >= fpsThreshold) {
      this.recoveredSince ??= atMs;
      if (atMs - this.recoveredSince >= recoveryDurationMs) {
        this.recoveredSince = undefined;
        this.lowSince = undefined;
        this.state = 'normal';
        try {
          this.deps.onFpsRecovered();
        } catch {
          // Recovery callback exceptions must not affect the state machine.
        }
      }

      return;
    }
    this.recoveredSince = undefined;
  }

  /**
   * Reset continuous timing during suspension; retain reported/cooldown state to avoid duplicate reports after resuming.
   * The facade is called when the page is hidden, Context Lost, or restored.
   */
  resetTimers (): void {
    if (this.disposed) {
      return;
    }
    this.lowSince = undefined;
    this.recoveredSince = undefined;
  }

  /** Failures in snapshot assembly trigger a reassembly of the low FPS state machine, allowing subsequent low-frame-rate windows to be captured. */
  rearmAfterReportFailure (): void {
    if (this.disposed) {
      return;
    }
    this.state = 'normal';
    this.lastReportAt = undefined;
    this.resetTimers();
  }

  /** Disable the state machine; subsequent samples are ignored. */
  dispose (): void {
    this.disposed = true;
  }
}

function normalizeOptions (options: FpsMonitorOptions): FpsMonitorOptions {
  const values: Array<[string, number]> = [
    ['fpsThreshold', options.fpsThreshold],
    ['lowFpsDurationMs', options.lowFpsDurationMs],
    ['recoveryDurationMs', options.recoveryDurationMs],
    ['cooldownMs', options.cooldownMs],
  ];

  for (const [name, value] of values) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`[FpsMonitor] ${name} must be a finite non-negative number, received ${value}.`);
    }
  }

  return options;
}
