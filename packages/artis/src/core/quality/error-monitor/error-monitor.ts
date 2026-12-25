import type { ErrorPhase, ErrorMonitorDeps, AnyArtisErrorInfo, SceneSnapshotBase, ArtisSnapshotExtras, ErrorMonitorCallback, CommandSnapshot } from './types';
import { getResourceErrorDetails, normalizeResourceError } from '../../asset/resource-error';

/** Throttle window (ms): Only one report per key within this time. */
const THROTTLE_MS = 500;

/**
 * @internal
 * Capture, throttle, and report Artis runtime errors.
 */
export class ErrorMonitor {
  private deps: ErrorMonitorDeps;
  private callback?: ErrorMonitorCallback;
  /** Record throttling log: `errorKey` → Timestamp of the last reported time */
  private throttleMap = new Map<string, number>();
  /**
   * Stability monitoring hook: Inject before throttling, record the full raw error stream (including discarded errors with the same key).
   * StabilityMonitorFacade is injected, providing the raw signal source for error rate/same cause aggregation.
   */
  private stabilityHook?: (info: { errorKey: string; timestamp: number; phase: string }) => void;

  /**
   * Construct an error monitoring system, injecting dependencies.
   *
   * @param deps Historical/Scenario/Viewport read-only references Dependency Injection
   */
  constructor (deps: ErrorMonitorDeps) {
    this.deps = deps;
  }

  /**
   * Set or update the error callback.
   *
   * @param callback Error reporting callback
   */
  setCallback (callback: ErrorMonitorCallback): void {
    this.callback = callback;
  }

  /**
   * Inject a stability count hook (triggered before `report()`, so it records into the full raw error stream).
   * Does not produce additional behavior when not injected and does not affect the throttling logic of the error callback.
   *
   * @param cb Hook callback; undefined can unbind
   */
  setStabilityHook (cb?: (info: { errorKey: string; timestamp: number; phase: string }) => void): void {
    this.stabilityHook = cb;
  }

  /**
   * Throttle and report errors on the error key.
   * @param error     Original error (any type, converted to Error internally)
   * @param phase     Error phase
   * @param ctx       Add the following context (gizmoType / commandId / methodName).
   * @param capturedInfo optional captured payload for reuse in both business events and monitoring callbacks
   */
  report (
    error: unknown,
    phase: ErrorPhase,
    ctx: { gizmoType?: string; commandId?: string; methodName?: string } = {},
    capturedInfo?: AnyArtisErrorInfo,
  ): void {
    const normalizedError = normalizeResourceError(error);

    // The key is phase + gizmoType + commandId + methodName + error.message, with a maximum length of 60 characters.
    const contextKey = [ctx.gizmoType, ctx.commandId, ctx.methodName].filter(Boolean).join('|');
    const errorKey = [
      phase,
      contextKey,
      normalizedError.message.slice(0, 60),
    ].join('|');

    const now = Date.now();

    // Stability hook: Record the full history of all errors before throttling (including duplicates with the same key, for aggregation and statistical purposes).
    try {
      this.stabilityHook?.({ errorKey, timestamp: now, phase });
    } catch {
      // Stability sampling is an auxiliary capability; its exceptions must not interrupt the main error channel.
    }
    if (!this.callback) {
      return;
    }
    const lastReport = this.throttleMap.get(errorKey) ?? 0;

    if (now - lastReport < THROTTLE_MS) {
      return;
    }
    this.throttleMap.set(errorKey, now);

    // When `artis.error` and a monitoring callback are called simultaneously to handle the same error, the consumer can pass the captured payload.
    // Avoid duplicate history probing and scene snapshot collection.
    const info = capturedInfo ?? this.captureSnapshot(error, phase, ctx, now);

    try {
      this.callback(info);
    } catch {
      // The callback should throw an error, but it should be silent to prevent the error from propagating recursively.
    }
  }

  /**
   * Capture snapshots of errors that are not influenced by throttling and callback configuration.
   * @param error     Original error (any type, converted to Error internally)
   * @param phase     Error phase
   * @param ctx       Add the following context (gizmoType / commandId / methodName).
   * @param timestamp optional timestamp (report path receives the now after the throttle is judged; omitted to use the current time of the call)
   */
  captureSnapshot (
    error: unknown,
    phase: ErrorPhase,
    ctx: { gizmoType?: string; commandId?: string; methodName?: string } = {},
    timestamp: number = Date.now(),
  ): AnyArtisErrorInfo {
    const normalizedError = normalizeResourceError(error);

    const base = this.captureBaseSnapshot();
    const resourceDetails = getResourceErrorDetails(normalizedError);

    // Variants and dedicated snapshots are kept in sync with the discriminator.
    const tagged = this.safeGet(this.deps.getArtisErrorSnapshot);
    const recentCommands = this.captureRecentCommands();
    const common = {
      phase,
      error: normalizedError,
      ...resourceDetails,
      ...ctx,
      recentCommands,
      preItems: base.preItems,
      timestamp,
    };

    if (tagged?.variant === 'SceneArtis') {
      return {
        ...common,
        artisVariant: 'SceneArtis',
        snapshot: { ...base, ...tagged.snapshot },
      };
    }
    // If the `tagged` property is not available (either because the hook is not injected or an error is thrown), `items` or `selectedItems` are used as fallback.
    const artisFields: ArtisSnapshotExtras = tagged?.variant === 'Artis'
      ? tagged.snapshot
      : { items: [], selectedItems: [] };

    return {
      ...common,
      artisVariant: 'Artis',
      snapshot: { ...base, ...artisFields },
    };
  }

  /**
   * Dispose the throttled records and callback references (called when disposing).
   */
  dispose (): void {
    this.throttleMap.clear();
    this.callback = undefined;
    this.stabilityHook = undefined;
  }

  /**
   * Capture the last 5 Command snapshots.
   *
   * @returns Retrieve the recent snapshots of the Command; handle read exceptions by setting the array to an empty array.
   */
  private captureRecentCommands (): CommandSnapshot[] {
    return this.safeGet(() => [...this.deps.getRecentCommands(5)]) ?? [];
  }

  /**
   * Capture snapshots of all Artis variants shared scenarios.
   * @returns There are multiple snapshot scenarios.
   */
  private captureBaseSnapshot (): SceneSnapshotBase {
    const sceneSize = this.safeGet(this.deps.getSceneSize) ?? { width: 0, height: 0 };
    const viewport = this.safeGet(this.deps.getViewport) ?? {
      zoom: 1,
      translation: [0, 0] as [number, number],
      size: [0, 0] as [number, number],
      contentRatio: 1,
    };

    return {
      sceneSize,
      viewport,
    };
  }

  /**
   * Safe call optional getter: returns undefined on failure or exception. Used to fallback to shared getter for variant snapshots.
   * Prevent one throwing getter from discarding the entire snapshot during reporting.
   *
   * @param getter optional read-only data retrieval function
   * @returns The return value of the getter; undefined is returned when not provided or when the operation fails.
   */
  private safeGet<T> (getter?: () => T): T | undefined {
    if (!getter) {
      return undefined;
    }
    try {
      return getter();
    } catch {
      return undefined;
    }
  }
}
