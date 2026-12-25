import { StabilityMonitor } from './stability-monitor';
import type { ErrorMonitor } from '../error-monitor';
import type { FpsDropContext } from '../stats-report';
import type { StabilityMonitorCallback } from './types';
import type { PlayerAdapter } from '../../renderer/player';

/**
 * @internal
 * The minimum context required by the StabilityMonitorFacade is assembled.
 * - renderer: takes playerAdapter subscription to 'contextLost' signal (independent signal, not dependent on error)
 * - getErrorMonitor: Optional, returns the current ErrorMonitor (for injecting throttling before error hooks);
 * Return `undefined` when `error` is not enabled, and the signal does not work.
 * - onContextSignal: contextLost / contextRestored signal channel; the composition root uses it to forward the same event
 * Forward to diagnostic collectors and other consumers, sharing health metrics and real-time snapshots.
 */
export type StabilityMonitorContext = {
  readonly renderer: { readonly playerAdapter: Pick<PlayerAdapter, 'on'> };
  /**
   * Read the current error monitor.
   * @returns Returns `undefined` when error monitoring is not enabled.
   */
  readonly getErrorMonitor: () => ErrorMonitor | undefined;
  /** context signal export; notifies the health status, which is then decided by the root combination whether to forward to diagnostic collection. */
  readonly onContextSignal?: (signal: 'contextLost' | 'contextRestored') => void;
}

/**
 * @internal
 * Facade for managing stability monitors and signal subscriptions.
 */
export class StabilityMonitorFacade {
  private monitor?: StabilityMonitor;
  private readonly ctx: StabilityMonitorContext;
  private unsubContextLost?: () => void;
  private attachedErrorMonitor?: ErrorMonitor;

  /**
   * Create a stability monitoring face and save the renderer and error monitoring acquisitioner.
   * @param ctx The context required for the stable signal.
   */
  constructor (ctx: StabilityMonitorContext) {
    this.ctx = ctx;
  }

  /**
   * Enable stability monitoring.
   * Repeated calls update only the health callback; the composition root forwards FPS/report options to diagnostic collection.
   *
   * @param callback Health Change Callback
   */
  enable (callback: StabilityMonitorCallback): void {
    if (this.monitor) {
      this.monitor.setCallback(callback);

      return;
    }
    this.monitor = new StabilityMonitor({
      /**
       * Read the current wall clock timestamp.
       * @returns Get the current wall clock timestamp
       */
      now: () => Date.now(),
    });
    this.monitor.setCallback(callback);
    this.injectError();
    this.subscribeContextLost();
  }

  /**
   * After enabling the error monitoring delay, hook into the throttle before hook.
   * If the monitor is not enabled or connected to an error, perform no action.
   */
  attachError (): void {
    this.injectError();
  }

  /**
   * Record a low FPS drop (fps-drop) and integrate the FPS_DROP signal into health.
   * @param context The context in which the fps-drop event is triggered (FPS value, threshold, and duration).
   */
  reportFpsDrop (context: FpsDropContext): void {
    this.monitor?.reportFpsDrop(context);
  }

  /** Record FPS to restore the health when it drops below a threshold. Remove the FPS_DROP signal and recalculate the health. */
  reportFpsRecovered (): void {
    this.monitor?.reportFpsRecovered();
  }

  /** Record that the WebGL context is lost and the health value is set to 0. */
  reportContextLost (): void {
    this.monitor?.reportContextLost();
  }

  /** Record WebGL context recovery, remove CONTEXT_LOST, and recalculate health. */
  reportContextRestored (): void {
    this.monitor?.reportContextRestored();
  }

  /** Destroy the monitor (clear window, subscribe, callback). */
  dispose (): void {
    const unsubscribe = this.unsubContextLost;

    this.unsubContextLost = undefined;
    try {
      unsubscribe?.();
    } catch {
      // Listen for cleanup failures without blocking the monitor from releasing.
    }
    try {
      this.monitor?.dispose();
    } catch {
      // Stability monitoring is auxiliary; disposal exceptions must not escape.
    }
    this.monitor = undefined;
    this.attachedErrorMonitor = undefined;
  }

  /**
   * Connect the error stream before throttling to the monitor through ErrorMonitor.setStabilityHook.
   * Skip when error monitoring is disabled and monitor is undefined; attachError reconnects once it becomes available.
   */
  private injectError (): void {
    if (!this.monitor) {
      return;
    }
    const errorMonitor = this.ctx.getErrorMonitor();

    if (!errorMonitor) {
      return;
    }
    if (this.attachedErrorMonitor === errorMonitor) {
      return;
    }
    this.monitor.detachError();
    const attached = this.monitor.attachError(cb => {
      errorMonitor.setStabilityHook(cb);

      return () => {
        errorMonitor.setStabilityHook(undefined);
      };
    });

    this.attachedErrorMonitor = attached ? errorMonitor : undefined;
  }

  /**
   * Subscribe to Player context-loss/recovery events and update health alongside them.
   * Forward the same event through onContextSignal to the composition root; diagnostic snapshots do not create another listener set.
   */
  private subscribeContextLost (): void {
    if (!this.monitor) {
      return;
    }
    const monitor = this.monitor;
    const unsubs: (() => void)[] = [];

    try {
      unsubs.push(this.ctx.renderer.playerAdapter.on('contextLost', () => {
        monitor.reportContextLost();
        try {
          this.ctx.onContextSignal?.('contextLost');
        } catch {
          // Signal-forwarding exceptions must not affect health updates.
        }
      }));
      unsubs.push(this.ctx.renderer.playerAdapter.on('contextRestored', () => {
        monitor.reportContextRestored();
        try {
          this.ctx.onContextSignal?.('contextRestored');
        } catch {
          // Signal-forwarding exceptions must not affect health updates.
        }
      }));
    } catch {
      for (const unsubscribe of unsubs.reverse()) {
        try {
          unsubscribe();
        } catch {
          // Subscribe to rollbacks to continue handling other listeners.
        }
      }

      return;
    }
    this.unsubContextLost = () => {
      for (const unsubscribe of unsubs) {
        try {
          unsubscribe();
        } catch {
          // Unbind a single event listener without blocking the others.
        }
      }
    };
  }
}
