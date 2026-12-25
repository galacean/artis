// stats-report barrel: Public contract for FPS monitoring and error snapshots.
// The FPS state machine, stats provider, collector, and diagnostic orchestration are implemented within the features/diagnostics namespace.
export { CommandTraceStatus, StatsReportReason } from './types';
export type {
  CanvasSnapshot,
  CommandTraceEntry,
  ElementsSnapshot,
  FpsDropContext,
  FpsMonitorOptions,
  FpsSnapshot,
  GpuResourceSnapshot,
  InteractionSnapshot,
  StatsReport,
  StatsReportMeta,
  StatsResourceCounts,
} from './types';
