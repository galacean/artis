/** The Artis performance monitoring phase. */
export enum PerfPhase {
  INIT = 'init',
  RESOURCE_LOAD = 'resource-load',
  SCENE_BUILD = 'scene-build',
  SCENE_ASSEMBLE = 'scene-assemble',
  SCENE_RENDER = 'scene-render',
  GIZMO_PREPARE = 'gizmo-prepare',
  READY = 'ready',
  METHOD = 'method',
}

/**
 * Performance phase identifier: Enum constant + Container external custom phase
 *
 * Use `Enum | (string & {})` to retain IDE autocompletion, while allowing business to extend their own phases.
 */
export type PerfPhaseToken = PerfPhase | (string & {})

/**
 * A single performance measurement record.
 */
export type PerfMetric = {
  /** Performance phase */
  phase: PerfPhaseToken;
  /** Calculate the time taken in milliseconds (end - start). */
  duration: number;
  /** Start timestamp (performance.now domain) */
  startTime: number;
  /** Additional context such as resource url / assetType / itemId / commandId */
  context?: Record<string, unknown>;
}

/**
 * Aggregate information into a single report.
 */
export type PerfReport = {
  /** The collection of metrics reported this time. */
  metrics: PerfMetric[];
  /** Total startup duration, set only in the READY phase and measured from construction to ready. */
  totalDuration?: number;
  /** Report the timestamp (performance.now domain). */
  timestamp: number;
}

/**
 * Receive a consolidated performance report.
 * @param report Performance metrics that have been settled and the time of the report.
 */
export type PerfMonitorCallback = (report: PerfReport) => void

/**
 * @internal
 * PerfMonitor uses dependency injection for the interface (pure read + time source).
 * perf-monitor has no reverse dependencies on business services; obtain timestamps only through now(),
 * with scene/history context passed by instrumentation callers through context to avoid circular dependencies.
 */
export type PerfMonitorDeps = {
  /** Use a time source for testing purposes; use () => performance.now() in production. */
  now: () => number;
}
