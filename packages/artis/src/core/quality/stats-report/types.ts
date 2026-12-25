import type { CommandPhase } from '../../command/types';

/** The reason for the message trigger. */
export enum StatsReportReason {
  FPS_DROP = 'fps-drop',
  WEBGL_CONTEXT_LOST = 'webgl-context-lost',
  MANUAL = 'manual',
}

/** Message metadata. */
export type StatsReportMeta = {
  /** Generate the Artis version of the message. */
  artisVersion: string;
  /** The current message ID is used for association, retry, and deduplication. */
  reportId: string;
  /** The reason for generating the message. */
  reason: StatsReportReason;
}

/** stats returns FPS and Artis trigger context. */
export type FpsSnapshot = {
  /** stats returns the current FPS. */
  value: number;
  /** Artis low-FPS threshold; included only in fps-drop reports. */
  threshold?: never;
  /** Continuous duration below the threshold; included only in fps-drop reports. */
  belowThresholdDurationMs?: never;
} | {
  /** stats returns the current FPS. */
  value: number;
  /** The Artis has a low FPS threshold. */
  threshold: number;
  /** Duration of consecutive values below a threshold. */
  belowThresholdDurationMs: number;
}

/** The number of rendering resources returned by the stats plugin. */
export type StatsResourceCounts = {
  /** Draw the call count. */
  drawCall?: number;
  /** Number of triangles. */
  triangles?: number;
  /** Number of segments. */
  lines?: number;
  /** Number of points. */
  points?: number;
  /** Number of textures. */
  textures?: number;
  /** Number of Shaders. */
  shaders?: number;
  /** Number of GPU programs. */
  programs?: number;
}

/** stats returns GPU/Runtime resource data. */
export type GpuResourceSnapshot = {
  /** Did we successfully obtain the stats data? */
  available: true;
  /** Render resource count for pure numerical values. */
  counts: StatsResourceCounts;
  /** JS heap size (MB); plugin does not provide GPU memory bytes. */
  jsHeapUsedMb: number;
} | {
  /** The stats data is unavailable. */
  available: false;
  /** The reason for the unavailable data. */
  unavailableReason: string;
}

/** Canvas size and rendering context. */
export type CanvasSnapshot = {
  /** CSS dimensions, also as Artis logical canvas size. */
  cssWidth: number;
  /** Set the CSS pixel height. */
  cssHeight: number;
  /** The actual size of the WebGL drawing buffer. */
  drawingBufferWidth: number;
  /** Draw the buffer height. */
  drawingBufferHeight: number;
  /** The actual rendered pixel ratio used by Artis. */
  pixelRatio: number;
  /** The current WebGL context type. */
  contextType: 'webgl' | 'webgl2' | 'unknown';
}

/** Analyze and reconstruct scene elements data. */
export type ElementsSnapshot = {
  /** scene or composition identifier; omitted if no scene identifier. */
  sceneId?: string;
  /** Serializing element data. */
  items: readonly Record<string, unknown>[];
  /** The current selection state; an empty array when no elements are selected. */
  selectedIds: string[];
}

/** The settlement status of a single run in the command trajectory. */
export enum CommandTraceStatus {
  /** Complete */
  COMPLETED = 'completed',
  /** failure */
  FAILED = 'failed',
  /** pending */
  PENDING = 'pending',
}

/** The last data trajectory entry from a Command run; does not hold a Command instance. */
export type CommandTraceEntry = {
  /** Command type ID. */
  commandId: string;
  /** This is the run phase. */
  phase: CommandPhase;
  /** Does the object have replayable parameters? */
  replayable: boolean;
  /** Snapshot of business parameters that are serializable; local trajectory retains complete data, StatsReport will crop the data according to the de-identification rules. */
  args: Record<string, unknown>;
  /** The command declaration's key parameters; used for error diagnosis, defaults to omitted. */
  params?: Record<string, unknown>;
  /** The current run's completion status; it is explicitly recorded as completed upon synchronization success. */
  status: CommandTraceStatus;
}

/** No snapshot of the intermediate state of the canvas interaction has been committed to the Command. */
export type InteractionSnapshot = {
  /** Is drag-and-drop, transformation, or other interactive operations currently in progress? */
  active: boolean;
  /** The type of ongoing interaction; omitted when active is false. */
  actionType?: string;
}

/** Low FPS configuration; all options are covered by StabilityMonitorOptions. */
export type FpsMonitorOptions = {
  /** Low FPS threshold; stats FPS below this value start accumulating. */
  fpsThreshold: number;
  /** Duration between consecutive values below a threshold (ms); trigger once per FPS drop. */
  lowFpsDurationMs: number;
  /** Recovery duration in ms while FPS meets the threshold; return to normal after sustaining it for this duration. */
  recoveryDurationMs: number;
  /** Report cooldown duration (ms) repeatedly; do not report within the cooldown period. */
  cooldownMs: number;
}

/** The context is triggered when `fps-drop` occurs, and the `fps` field in the message is associated with the `FPS_DROP` signal. */
export type FpsDropContext = {
  /** stats returns the current FPS. */
  fps: number;
  /** The Artis has a low FPS threshold. */
  threshold: number;
  /** Duration of consecutive values below a threshold. */
  belowThresholdDurationMs: number;
}

/** FPS monitoring and error snapshots. */
export type StatsReport = {
  /** Message metadata. */
  meta: StatsReportMeta;
  /** stats returns FPS and Artis trigger context. */
  fps?: FpsSnapshot;
  /** stats returns GPU usage data. */
  gpu: GpuResourceSnapshot;
  /** Canvas size and rendering context. */
  canvas: CanvasSnapshot;
  /** Analyze and reconstruct scene elements data. */
  elements: ElementsSnapshot;
  /** The maximum number of recent entries to be retained is 100, sorted by their actual occurrence order. */
  commands: readonly CommandTraceEntry[];
  /** The intermediate state not submitted to the Command; active is false when no ongoing interaction is being processed. */
  interaction: InteractionSnapshot;
}
