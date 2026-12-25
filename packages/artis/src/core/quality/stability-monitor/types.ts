import type { FpsDropContext, FpsMonitorOptions, StatsReport } from '../stats-report';

/** Stability signal from Artis. */
export enum StabilitySignal {
  CONTEXT_LOST = 'context-lost',
  ERROR_RATE = 'error-rate',
  ERROR_CLUSTER = 'error-cluster',
  MEMORY_GROWTH = 'memory-growth',
  FPS_DROP = 'fps-drop',
}

/** Stability signal identifier: Enum constant + Container for external custom signals. */
export type StabilitySignalToken = StabilitySignal | (string & {})

/** Health: 0 - Completely broken ~ 1 - Healthy */
export type HealthState = {
  /** 0 to 1, 1 represents full health. */
  score: number;
  /** List of triggered signals. */
  signals: StabilitySignal[];
  /** Summary of trigger reasons, to be displayed by the host. */
  reasons: string[];
  /** Wall clock timestamp (Date.now) */
  timestamp: number;
  /** The action suggestion is: 'recreate' for context-lost; otherwise, use 'none'. */
  recommendedAction?: RecommendedActionToken;
}

/** The host may take stability recovery actions; also provide string constant access methods. */
export const RecommendedAction = {
  RECREATE: 'recreate',
  RELOAD: 'reload',
  NONE: 'none',
} as const;

/** Support for old version string action types. */
export type RecommendedAction = typeof RecommendedAction[keyof typeof RecommendedAction];

/** The action identifier should be an internal enum value, allowing the host to extend with custom actions. */
export type RecommendedActionToken = RecommendedAction | (string & {})

/** Report stability information (i.e., a snapshot of a health degree change once). */
export type StabilityReport = HealthState

/**
 * receive a snapshot of a health change.
 * @param state Latest health status
 */
export type StabilityMonitorCallback = (state: HealthState) => void

/** Context for FPS monitoring and error snapshot triggers. */
export type FpsDropSignalContext = FpsDropContext

/**
 * Stability monitoring extension options: low FPS threshold for state machine and on-site message callbacks.
 * The message (StatsReport) is handed over to the host through the onStatsReport event, not entering the HealthState.
 */
export type StabilityMonitorOptions = Partial<FpsMonitorOptions> & {
  /**
   * Receive snapshots automatically (fps-drop / webgl-context-lost); Host is responsible for reporting and persisting.
   * @param report Stability report at the scene
   */
  onStatsReport?: (report: StatsReport) => void;
}

/**
 * @internal
 * StabilityMonitor uses dependency injection interface.
 * - now: The time source, producing () => Date.now()
 * - onError: Optional, subscribes to the error-monitor throttled original error stream; defaults to not working error class signals.
 * Return the cancellation subscription function.
 */
export type StabilityMonitorDeps = {
  /**
   * Read the current wall clock timestamp.
   * @returns Get the current wall clock timestamp
   */
  now: () => number;
  /**
   * Subscribe to the original error stream before throttling the error monitoring.
   * @param cb Accept an error key, timestamp, and stage callback.
   * @returns Unsubscribe function
   */
  onError?: (cb: (info: { errorKey: string; timestamp: number; phase: string }) => void) => () => void;
}
