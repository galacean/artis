import { ARTIS_VERSION } from '../../shared/version';
import { COMMAND_TRACE_CAPACITY } from './command-trace-buffer';
import { sanitizeCommandTraceEntry, sanitizeSnapshotRecord } from './snapshot-sanitizer';
import type { StatsProvider, StatsFrameSample } from './stats-provider';
import type { CommandTraceReader } from './types';
import { StatsReportReason } from '../../core/quality/stats-report/types';
import type {
  CanvasSnapshot,
  ElementsSnapshot,
  FpsDropContext,
  GpuResourceSnapshot,
  StatsReport,
} from '../../core/quality/stats-report/types';

/** The context is lost in the scenario where GPU data is unavailable. */
const CONTEXT_LOST_GPU_REASON = 'webgl-context-lost';

/** The StatsReportCollector depends on the injection interface (read-only port, not accessing the BaseArtis private fields directly). */
export type StatsReportCollectorDeps = {
  /** Generate a unique ID for the message; produce the `generateGUID` function. */
  createReportId: () => string;
  /** Inertial read of stats plugin adapter; default behavior indicates that the plugin is unavailable, returning snapshots without FPS/GPU data. */
  getStatsProvider?: () => StatsProvider | undefined;
  /** Read the original reason for the last provider initialization failure; the failed adapter layer is still referenced after it is released. */
  getStatsFailureReason?: () => string | undefined;
  /** The diagnostic command trace reads the port; provides the most recent entry and the intermediate state of the interaction. */
  commandTrace: CommandTraceReader;
  /** Read canvas dimensions, drawing buffer, pixelRatio, and context type. */
  getCanvasSnapshot: () => CanvasSnapshot;
  /** Generate a pure data element schema and select an element; throw an error if the operation fails. */
  captureElements: () => ElementsSnapshot;
}

/**
 * Unify the assembly of automatic (fps-drop / webgl-context-lost) and manual (manual) messages.
 * All three triggering paths share the same collector; the collector returns only plain JSON data, without exposing DOM.
 * WebGL context, Player, Command instance, or other runtime objects.
 */
export class StatsReportCollector {
  /** Read-only collector port. */
  private readonly deps: StatsReportCollectorDeps;

  /**
   * Inject a read-only collector port.
   * @param deps Message ID, stats provider, command trace, canvas/element ports
   */
  constructor (deps: StatsReportCollectorDeps) {
    this.deps = deps;
  }

  /**
   * Assemble a complete message in order and return the pure data.
   * @param reason The reason for the message trigger.
   * @param fpsDrop context on fps-drop; reason omitted
   * @returns Live snapshot message
   */
  async collect (reason: StatsReportReason, fpsDrop?: FpsDropContext): Promise<StatsReport> {
    // 1-2. Initialize and read the FPS/GPU sample from the most recent sample.
    const sample = await this.readSample();
    // 3-5. Read canvas state, items, command traces, and intermediate interaction state.
    const canvas = this.safeRead(this.deps.getCanvasSnapshot, {
      cssWidth: 0, cssHeight: 0, drawingBufferWidth: 0, drawingBufferHeight: 0,
      pixelRatio: 0, contextType: 'unknown',
    } satisfies CanvasSnapshot);
    const elements = this.readElements();
    const commands = [...this.deps.commandTrace.getRecentEntries(COMMAND_TRACE_CAPACITY)]
      .map(entry => sanitizeCommandTraceEntry(entry));
    const interaction = this.deps.commandTrace.getInteractionSnapshot();
    // 6. Assemble meta with the final message.
    const report: StatsReport = {
      meta: {
        artisVersion: ARTIS_VERSION,
        reportId: this.deps.createReportId(),
        reason,
      },
      ...(sample ? { fps: this.buildFps(reason, sample, fpsDrop) } : {}),
      gpu: this.buildGpu(reason, sample),
      canvas,
      elements,
      commands,
      interaction,
    };

    return report;
  }

  /**
   * Initialize and return the latest sample stats; plugins with exceptions are downgraded to no stats.
   * @returns Latest frame sample; undefined if the plugin is unavailable or no frame data exists
   */
  private async readSample (): Promise<StatsFrameSample | undefined> {
    const provider = this.deps.getStatsProvider?.();

    if (!provider) {
      return undefined;
    }
    try {
      await provider.init();
    } catch {
      // Initialize failure handled by plugin is not fake data.
    }
    if (!provider.available) {
      return undefined;
    }

    // When context is lost, retain the most recent valid sample value; otherwise, omit the message.
    return provider.getSample();
  }

  /**
   * Construct the payload with the fps field: `fps-drop` carries the threshold and duration, while `reason` only transmits the current value from `stats`.
   * @param reason The reason for the message trigger.
   * @param sample stats samples from the last frame.
   * @param fpsDrop fps-drop trigger context, valid only for FPS_DROP reason
   * @returns The fps field in the message.
   */
  private buildFps (reason: StatsReportReason, sample: StatsFrameSample, fpsDrop?: FpsDropContext) {
    if (reason === StatsReportReason.FPS_DROP && fpsDrop) {
      return {
        value: fpsDrop.fps,
        threshold: fpsDrop.threshold,
        belowThresholdDurationMs: fpsDrop.belowThresholdDurationMs,
      };
    }

    return { value: sample.fps };
  }

  /**
   * The assembly of the message for the GPU field: Context Lost is not available; data is missing, provide a clear reason.
   * @param reason The reason for the message trigger.
   * @param sample stats is available for sampling in the latest frame; unavailable when no data is available.
   * @returns The `gpu` field in the message.
   */
  private buildGpu (reason: StatsReportReason, sample: StatsFrameSample | undefined): GpuResourceSnapshot {
    if (reason === StatsReportReason.WEBGL_CONTEXT_LOST) {
      return { available: false, unavailableReason: CONTEXT_LOST_GPU_REASON };
    }
    if (!sample) {
      const provider = this.deps.getStatsProvider?.();
      const unavailableReason = provider?.unavailableReason ?? this.deps.getStatsFailureReason?.() ?? 'stats-unavailable';

      return { available: false, unavailableReason };
    }

    return {
      available: true,
      // Later frames may reuse the provider's latest sample; reports must own independent plain-data snapshots.
      counts: { ...sample.counts },
      jsHeapUsedMb: sample.jsHeapUsedMb,
    };
  }

  /** Throw an error explicitly when element collection fails, without silently truncating. */
  private readElements (): ElementsSnapshot {
    try {
      const elements = this.deps.captureElements();

      return {
        ...elements,
        items: elements.items.map(item => sanitizeSnapshotRecord(item)),
        selectedIds: [...elements.selectedIds],
      };
    } catch (error) {
      throw new Error(`[Artis] stats report elements capture failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }

  /**
   * Read-only port failure handling: return fallback on read failure, keeping the rest of the message available.
   * @param read Read-only port
   * @param fallback Return value when reading fails.
   * @returns Read the result or fallback.
   */
  private safeRead<T> (read: () => T, fallback: T): T {
    try {
      return read();
    } catch {
      return fallback;
    }
  }
}
