// diagnostics bar: internal exit for command trace / FPS state machine / snapshot
// Referenced here only by the composition root (artis) and tests; public contracts still use the core/quality barrel.
export { CommandTraceBuffer } from './command-trace-buffer';
/** @internal */
export { COMMAND_TRACE_CAPACITY } from './command-trace-buffer';
export type {
  CommandTraceChange,
  CommandTraceCommand,
  CommandTraceListener,
  CommandTraceReader,
  CommandTraceSource,
} from './types';

export {
  DEFAULT_FPS_COOLDOWN_MS,
  DEFAULT_FPS_RECOVERY_DURATION_MS,
  DEFAULT_FPS_THRESHOLD,
  DEFAULT_LOW_FPS_DURATION_MS,
  FpsMonitor,
} from './fps-monitor';
export type { FpsMonitorDeps } from './fps-monitor';

export type { StatsFrameSample, StatsProvider } from './stats-provider';
export { createGalaceanStatsProvider, createUnavailableStatsProvider } from './stats-plugin-adapter';

export { StatsReportCollector } from './stats-report-collector';
export type { StatsReportCollectorDeps } from './stats-report-collector';

export { StatsReportService } from './stats-report-service';
export type {
  StatsAutoCollectionHooks,
  StatsAutoCollectionOptions,
  StatsReportServiceDeps,
} from './stats-report-service';
