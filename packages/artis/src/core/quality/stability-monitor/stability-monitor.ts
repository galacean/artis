import { RecommendedAction, StabilitySignal } from './types';
import type { FpsDropSignalContext, HealthState, StabilityMonitorDeps, StabilityMonitorCallback } from './types';

/** Error sliding-window duration in ms: 1 minute (60000 ms). */
const ERROR_WINDOW_MS = 60_000;
/** Default error threshold: 10 original errors within a minute. */
const ERROR_RATE_THRESHOLD = 10;        // error-rate ≥ 10 per minute
/** The default threshold for co-occurrence is: at least 3 errors with the same `errorKey` within a minute. */
const ERROR_CLUSTER_THRESHOLD = 3;      // errorKey within 1 minute has ≥3 occurrences.
/** Each error class signal corresponds to a linear decrement in health. */
const PENALTY_PER_SIGNAL = 0.3;
const CONTEXT_LOST_REASON = 'WebGL 上下文丢失，等待 engine 自恢复';

/**
 * @internal
 * Aggregate errors and signals to compute Artis's health status.
 */
export class StabilityMonitor {
  private deps: StabilityMonitorDeps;
  private callback?: StabilityMonitorCallback;
  /** errorKey → Array of timestamps in the window (overdue) */
  private errorWindow = new Map<string, number[]>();
  private health: HealthState = { score: 1, signals: [], reasons: [], timestamp: 0, recommendedAction: RecommendedAction.NONE };
  private lastEmittedSignature?: string;
  private unsubError?: () => void;
  private expiryTimer?: ReturnType<typeof setTimeout>;
  private contextLost = false;
  private fpsDrop?: FpsDropSignalContext;
  private disposed = false;

  /**
   * Construct a stability monitor, injecting a time source and an optional error subscription.
   *
   * @param deps Injects dependencies (now provides the time source; onError subscribes to the error throttler before the hook).
   */
  constructor (deps: StabilityMonitorDeps) {
    this.deps = deps;
    if (deps.onError) {
      this.attachError(deps.onError);
    }
  }

  /**
   * Set or update the callback for health change notifications.
   * @param callback Health Change Callback
   */
  setCallback (callback: StabilityMonitorCallback): void {
    if (this.disposed) {
      return;
    }
    this.callback = callback;
  }

  /**
   * Connect the error stream before error throttling, idempotently.
   * The `deps.onError` method is designed to be idempotent when called during construction. It can also be used after the facade is enabled even if the error monitoring is delayed.
   *
   * @param subscribe Subscribe function to return cancellation of subscription.
   * @returns Returns the corresponding status when successfully connecting or subscribing.
   */
  attachError (subscribe: (cb: (info: { errorKey: string; timestamp: number; phase: string }) => void) => () => void): boolean {
    if (this.disposed || this.unsubError) {
      return false;
    }
    try {
      this.unsubError = subscribe(({ errorKey, timestamp }) => {
        this.recordError(errorKey, timestamp);
      });

      return true;
    } catch {
      this.unsubError = undefined;

      return false;
    }
  }

  /** Unsubscribe from the current error stream; calling it again is an empty operation. */
  detachError (): void {
    const unsubscribe = this.unsubError;

    this.unsubError = undefined;
    try {
      unsubscribe?.();
    } catch {
      // Stability sampling is auxiliary; listener-removal exceptions must not escape.
    }
  }

  /** Record that the WebGL context is lost and the health value is set to 0. */
  reportContextLost (): void {
    if (this.disposed) {
      return;
    }
    if (this.contextLost) {
      return;
    }
    this.contextLost = true;
    const now = this.deps.now();

    this.pruneExpired(now);
    this.recompute(now);
  }

  /**
   * Record a low FPS drop (fps-drop) and integrate the FPS_DROP signal into health.
   * @param context The context in which the fps-drop event is triggered (FPS value, threshold, and duration).
   */
  reportFpsDrop (context: FpsDropSignalContext): void {
    if (this.disposed) {
      return;
    }
    this.fpsDrop = context;
    const now = this.deps.now();

    this.pruneExpired(now);
    this.recompute(now);
  }

  /** Record FPS to restore the health when it drops below a threshold. Remove the FPS_DROP signal and recalculate the health. */
  reportFpsRecovered (): void {
    if (this.disposed || !this.fpsDrop) {
      return;
    }
    this.fpsDrop = undefined;
    const now = this.deps.now();

    this.pruneExpired(now);
    this.recompute(now);
  }

  /**
   * Record WebGL context recovery, remove CONTEXT_LOST, and recalculate health from the current error window.
   */
  reportContextRestored (): void {
    if (this.disposed) {
      return;
    }
    this.contextLost = false;
    const now = this.deps.now();

    this.pruneExpired(now);
    this.recompute(now);
  }

  /**
   * Dispose the window/subscription/callback (called when disposing to prevent callback reentrancy)
   */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (this.expiryTimer !== undefined) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = undefined;
    }
    this.detachError();
    this.callback = undefined;
    this.fpsDrop = undefined;
    this.errorWindow.clear();
  }

  /**
   * Write the original error to the sliding window and recalculate the health.
   * @param errorKey Stable key for aggregating similar errors
   * @param ts Error occurred at the wall clock timestamp.
   */
  private recordError (errorKey: string, ts: number): void {
    if (this.disposed) {
      return;
    }
    const now = Math.max(ts, this.deps.now());
    const arr = this.errorWindow.get(errorKey) ?? [];

    this.errorWindow.set(errorKey, [...arr, ts]);
    this.pruneExpired(now);
    this.recompute(now);
    this.scheduleExpiry();
  }

  /**
   * Recalculate health based on the current error window and context state.
   * @param ts This recalculates the wall clock time stamp.
   */
  private recompute (ts: number): void {
    let total = 0;
    const clusteredKeys: string[] = [];

    for (const [key, arr] of this.errorWindow) {
      total += arr.length;
      if (arr.length >= ERROR_CLUSTER_THRESHOLD) {
        clusteredKeys.push(key);
      }
    }

    const signals: StabilitySignal[] = [];
    const reasons: string[] = [];

    if (total >= ERROR_RATE_THRESHOLD) {
      signals.push(StabilitySignal.ERROR_RATE);
      reasons.push(`错误率 ${total}/${ERROR_WINDOW_MS / 1000}s`);
    }
    if (clusteredKeys.length > 0) {
      signals.push(StabilitySignal.ERROR_CLUSTER);
      reasons.push(`同因反复: ${clusteredKeys.length} 类`);
    }
    if (this.fpsDrop) {
      signals.push(StabilitySignal.FPS_DROP);
      reasons.push(`FPS ${this.fpsDrop.fps} 低于 ${this.fpsDrop.threshold} 已持续 ${(this.fpsDrop.belowThresholdDurationMs / 1000).toFixed(1)}s`);
    }

    // When the context is still lost, the score remains 0. The score can be recalculated after the event signal is removed.
    const score = this.contextLost ? 0 : Math.max(0, 1 - signals.length * PENALTY_PER_SIGNAL);

    this.health = {
      score,
      signals: this.contextLost ? [StabilitySignal.CONTEXT_LOST, ...signals] : signals,
      reasons: this.contextLost ? [CONTEXT_LOST_REASON, ...reasons] : reasons,
      timestamp: ts,
      // Only context-lost suggests recreate; error signals default to none for host-defined handling.
      recommendedAction: this.contextLost ? RecommendedAction.RECREATE : RecommendedAction.NONE,
    };
    this.emit();
  }

  /**
   * Clear all error keys with expired timestamps.
   * @param now Get the current wall clock time
   */
  private pruneExpired (now: number): void {
    for (const [key, timestamps] of this.errorWindow) {
      const active = timestamps.filter(timestamp => now - timestamp < ERROR_WINDOW_MS);

      if (active.length > 0) {
        this.errorWindow.set(key, active);
      } else {
        this.errorWindow.delete(key);
      }
    }
  }

  /** Schedule automatic health restoration based on the earliest error's expiration time. */
  private scheduleExpiry (): void {
    if (this.expiryTimer !== undefined) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = undefined;
    }
    let earliest = Number.POSITIVE_INFINITY;

    for (const timestamps of this.errorWindow.values()) {
      for (const timestamp of timestamps) {
        earliest = Math.min(earliest, timestamp);
      }
    }
    if (!Number.isFinite(earliest) || this.disposed) {
      return;
    }
    const delay = Math.max(0, earliest + ERROR_WINDOW_MS - this.deps.now());

    this.expiryTimer = setTimeout(() => {
      this.expiryTimer = undefined;
      const now = this.deps.now();

      this.pruneExpired(now);
      this.recompute(now);
      this.scheduleExpiry();
    }, delay);
  }

  /** Report a health change once (callback on error is silent, recursion prevention). */
  private emit (): void {
    if (this.disposed || !this.callback) {
      return;
    }
    const signature = [
      this.health.score,
      this.health.signals.join(','),
      this.health.reasons.join('|'),
      this.health.recommendedAction,
    ].join('::');

    if (signature === this.lastEmittedSignature) {
      return;
    }
    this.lastEmittedSignature = signature;
    try {
      this.callback({
        ...this.health,
        signals: [...this.health.signals],
        reasons: [...this.health.reasons],
      });
    } catch {
      // The callback itself throws an error, and it is silently handled.
    }
  }
}
