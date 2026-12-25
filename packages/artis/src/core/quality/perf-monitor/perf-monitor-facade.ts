import { PerfMonitor } from './perf-monitor';
import type { PerfMonitorCallback } from './types';

/**
 * @internal
 * The PerfMonitorFacade requires the minimum context to reference the monitored instance.
 * perf-monitor does not rely on the business service, and the time source is provided by the internal `performance.now()` in the facade.
 * Context is much lighter than ErrorMonitorFacade, so no additional history/command/item services need to be injected.
 */
export type PerfMonitorContext = {
  readonly target: Record<string, unknown>;
}

/**
 * @internal
 * Facade for managing the lifecycle of a performance monitoring instrument as needed.
 */
export class PerfMonitorFacade {
  private _monitor?: PerfMonitor;

  /** Get the performance monitor; undefined when not assembled. */
  get monitor (): PerfMonitor | undefined {
    return this._monitor;
  }

  /**
   * Enable PerfMonitor (idempotent).
   * Constructor toggles have no callback and only assemble the collector; runtime toggles also set the callback.
   *
   * @param callback optional performance reporting callback
   */
  install (callback?: PerfMonitorCallback): void {
    this._monitor ??= new PerfMonitor({
      /**
       * Read the current high-precision monotonic time stamp.
       * @returns Current high-precision monotonic timestamp
       */
      now: () => performance.now(),
    });
    if (callback) {
      this._monitor.setCallback(callback);
      // The INIT/READY measurements are emitted immediately after the collector is assembled, even if the callback is late.
      this._monitor.report();
    }
  }

  /**
   * Enable/Change Callback. Only update callback if not already installed.
   * Share the install() instance; if already installed during construction, only call setCallback here.
   *
   * @param callback Performance Reporting Callback
   */
  enable (callback: PerfMonitorCallback): void {
    this.install(callback);
  }

  /**
   * Destroy the monitor (clear the marker / metric / callback).
   */
  dispose (): void {
    this._monitor?.dispose();
    this._monitor = undefined;
  }
}
