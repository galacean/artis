import type { AnyArtisErrorInfo, ErrorPhase } from '../../quality/error-monitor/types';
import type { ItemOperationFailureSink } from './types';
import type { ArtisWarningEventInfo } from '../../types/artis-events';
import { getResourceErrorDetails, normalizeResourceError } from '../../asset/resource-error';
/** Support for degraded reporting when no monitoring is available. @internal */
export class ItemDiagnosticsService {
  private failureSink?: ItemOperationFailureSink;

  /** Resource tasks must capture this operation's reporting channel when they start, not read it after await. */
  captureFailureSink (): ItemOperationFailureSink | undefined {
    return this.failureSink;
  }

  /** Start a task within the scope, returning immediately after the task completes. @param sink The current operation's exit point. @param action The synchronous start function. */
  withFailureSink<T> (sink: ItemOperationFailureSink | undefined, action: () => T): T {
    const previous = this.failureSink;

    this.failureSink = sink;
    try {
      return action();
    } finally {
      this.failureSink = previous;
    }
  }

  /**
   * @internal Event emit callback injected by BaseArtis so core does not depend back on the artis event bus.
   * The warning and error events are emitted from this; without injection, they degrade to console, ensuring that the core can run independently.
   */
  private emit?: <K extends keyof import('../../types/artis-events').BaseArtisEvents> (event: K, ...args: import('../../types/artis-events').BaseArtisEvents[K]) => void;
  /**
   * @internal The snapshot capture callback is provided by BaseArtis and bridges the ErrorMonitor.captureSnapshot method.
   * Produce AnyArtisErrorInfo with a scene snapshot and the last 5 Commands for error-payload reproduction/debugging.
   * Read monitor lazily; if ErrorMonitor is not assembled because the host has not called enableErrorMonitor, return minimal fallback data so error events can still emit.
   */
  private captureErrorSnapshot?: (error: unknown, phase: ErrorPhase, ctx?: { gizmoType?: string; commandId?: string; methodName?: string }) => AnyArtisErrorInfo | undefined;
  /** This is the current event export, to be read by asynchronous resource tasks for the latest binding. */
  get emitter () {
    return this.emit;
  }
  /**
   * Set the event listener to capture error snapshots.
   * @param emit The event emit callback.
   * @param captureErrorSnapshot Error snapshot capture callback
   */
  setEventEmitter (
    emit?: <K extends keyof import('../../types/artis-events').BaseArtisEvents> (event: K, ...args: import('../../types/artis-events').BaseArtisEvents[K]) => void,
    captureErrorSnapshot?: (error: unknown, phase: ErrorPhase, ctx?: { gizmoType?: string; commandId?: string; methodName?: string }) => AnyArtisErrorInfo | undefined,
  ): void {
    this.emit = emit;
    this.captureErrorSnapshot = captureErrorSnapshot;
  }

  /**
   * Log a warning event when no event export is configured.
   * @param info warning payload without timestamp
   * @internal
   */
  emitWarning (info: Omit<ArtisWarningEventInfo, 'timestamp'>): void {
    const payload: ArtisWarningEventInfo = { ...info, timestamp: Date.now() };

    if (this.emit) {
      this.emit('artis.warning', payload);
    } else {
      console.warn(`[Artis][warning:${payload.code}] ${payload.message}`);
    }
  }

  /**
   * Send an error event and return the error snapshot.
   * @param error Original error
   * @param phase Error phase (item-create / resource-load / interaction / ...)
   * @param ctx Add additional text.
   * @returns The error payload has diverged, allowing ErrorMonitor to reuse the same snapshot.
   * @internal
   */
  emitError (error: unknown, phase: ErrorPhase, ctx?: { gizmoType?: string; commandId?: string; methodName?: string }): AnyArtisErrorInfo {
    // If injected captureErrorSnapshot returns undefined while the monitor is transiently unavailable, fall back to minimal info so the event is retained.
    const info = this.captureErrorSnapshot?.(error, phase, ctx) ?? this.fallbackErrorInfo(error, phase, ctx);

    if (this.emit) {
      try {
        this.emit('artis.error', info);
      } catch (listenerError) {
        // Error-listener failures must not replace the original error being reported.
        console.error('[Artis] artis.error listener failed:', listenerError);
      }
    } else {
      console.error(`[Artis][error:${phase}]`, info.error, ctx);
    }

    return info;
  }

  /**
   * Construct the minimal error snapshot without scene state.
   * @param error Original error
   * @param phase Error handling phase
   * @param ctx optional command, method, or Gizmo context
   * @returns Minimum error message without scene snapshots
   * @internal
   */
  fallbackErrorInfo (error: unknown, phase: ErrorPhase, ctx?: { gizmoType?: string; commandId?: string; methodName?: string }): AnyArtisErrorInfo {
    const normalized = normalizeResourceError(error);
    const resourceDetails = getResourceErrorDetails(normalized);

    return {
      phase,
      error: normalized,
      ...resourceDetails,
      ...ctx,
      recentCommands: [],
      timestamp: Date.now(),
      artisVariant: 'Artis',
      snapshot: {
        sceneSize: { width: 0, height: 0 },
        viewport: { zoom: 1, translation: [0, 0], size: [0, 0], contentRatio: 1 },
        items: [],
        selectedItems: [],
      },
    };
  }
}
