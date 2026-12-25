import { PerfPhase } from './types';
import type { PerfMetric, PerfReport, PerfPhaseToken, PerfMonitorDeps, PerfMonitorCallback } from './types';

/**
 * @internal
 * Record and aggregate Artis lifecycle performance metrics.
 */
export class PerfMonitor {
  private deps: PerfMonitorDeps;
  private callback?: PerfMonitorCallback;
  /** markId is the timestamp of the start time. */
  private marks = new Map<string, number>();
  /** Clear the accumulated measure zone after reporting, including the report() call. */
  private metrics: PerfMetric[] = [];
  private disposed = false;

  /**
   * Construct a performance monitor and inject time dependencies.
   *
   * @param deps Inject the time source (now) using dependency injection.
   */
  constructor (deps: PerfMonitorDeps) {
    this.deps = deps;
  }

  /**
   * Set/Update the callback for reporting.
   *
   * Construct a switch that is enabled but the callback is missing, causing metrics to accumulate even when the enablePerfMonitor is true.
   * Post the callback to report() to ensure that "new(perf:true) after enable(cb)" order does not cause INIT to be lost.
   *
   * @param callback Performance Reporting Callback
   */
  setCallback (callback: PerfMonitorCallback): void {
    if (this.disposed) {
      return;
    }
    this.callback = callback;
  }

  /**
   * Start the marker
   *
   * @param id Declare a unique ID (as determined by the caller, e.g., 'init', 'scene-build')
   */
  mark (id: string): void {
    if (this.disposed) {
      return;
    }
    this.marks.set(id, this.deps.now());
  }

  /**
   * Settlement flag and generate measure to accumulate.
   *
   * @param id      use the id when marking.
   * @param phase   Performance phase
   * @param context Additional context such as resource url / assetType
   * @returns Return `undefined` if the ID has not been marked.
   */
  measure (
    id: string,
    phase: PerfPhaseToken,
    context?: Record<string, unknown>,
  ): PerfMetric | undefined {
    if (this.disposed) {
      return undefined;
    }
    const startTime = this.marks.get(id);

    if (startTime === undefined) {
      return undefined;
    }
    const duration = this.deps.now() - startTime;

    // After settling the account, remove the flag to prevent memory leaks and avoid double settlement.
    this.marks.delete(id);
    const metric: PerfMetric = { phase, duration, startTime, context };

    this.metrics.push(metric);

    return metric;
  }

  /**
   * Report the current cumulative metrics (e.g., emit('ready') to report the overall value)
   *
   * Return silently without a callback or a cumulative measure; handle exceptions in the callback silently, without affecting the main flow.
   */
  report (): void {
    if (this.disposed || !this.callback || this.metrics.length === 0) {
      return;
    }
    const metrics = this.metrics;

    this.metrics = [];
    const readyMetric = metrics.find(m => m.phase === PerfPhase.READY);
    const reportData: PerfReport = {
      metrics: [...metrics],
      totalDuration: readyMetric?.duration,
      timestamp: this.deps.now(),
    };

    try {
      this.callback(reportData);
    } catch {
      // The callback should report an error, but it should be silent and not affect the main test flow.
    }
  }

  /**
   * Dispose when called during cleanup.
   */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.callback = undefined;
    this.marks.clear();
    this.metrics = [];
  }
}
