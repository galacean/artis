import { FpsMonitor } from './fps-monitor';
import type { StatsProvider } from './stats-provider';
import { StatsReportCollector } from './stats-report-collector';
import type { CommandTraceReader } from './types';
import { StatsReportReason } from '../../core/quality/stats-report/types';
import type {
  CanvasSnapshot,
  ElementsSnapshot,
  FpsDropContext,
  FpsMonitorOptions,
  StatsReport,
} from '../../core/quality/stats-report/types';

/** Host callback for automatic sampling and health check linkage. */
export type StatsAutoCollectionHooks = {
  /** Receive auto-reporting (fps-drop / webgl-context-lost); Host is responsible for reporting and persistence. */
  onStatsReport: (report: StatsReport) => void;
  /** When the fps-drop event is triggered, notify the health by adding the FPS_DROP signal. */
  onFpsDrop?: (context: FpsDropContext) => void;
  /** When FPS stays above the threshold and returns to normal, notify health tracking to remove FPS_DROP. */
  onFpsRecovered?: () => void;
}

/** FpsMonitor configuration for FPS monitoring and automatic collection; default thresholds are specified in FpsMonitor. */
export type StatsAutoCollectionOptions = Partial<FpsMonitorOptions> & StatsAutoCollectionHooks

/** StatsReportService assembles the minimal context required. */
export type StatsReportServiceDeps = {
  /** Monotonic clock source, such as performance.now, used only for FPS-threshold duration checks. */
  now: () => number;
  /** Generate a unique ID for the message; produce the `generateGUID` function. */
  createReportId: () => string;
  /** Whether rendering is ready; create the provider only after Player is ready. */
  isReady: () => boolean;
  /**
   * Status exemption: document.hidden, Artis not ready, Player has disposed;
   * Context Lost: Avoiding state stacking within the facade.
   */
  isSuspended: () => boolean;
  /** Create the stats plugin adapter lazily; the same Player instance is created only once. */
  createStatsProvider: () => StatsProvider;
  /** The diagnostic command trace is read-only; instance assembly starts recording, and reports are fetched on demand. */
  commandTrace: CommandTraceReader;
  /** Read canvas dimensions, drawing buffer, pixelRatio, and context type. */
  getCanvasSnapshot: () => CanvasSnapshot;
  /** Generate a pure data element schema and select an element; rethrow the collection error on failure. */
  captureElements: () => ElementsSnapshot;
}

/**
 * Service for monitoring FPS and diagnostic arrangements for error snapshots.
 *
 * - The command trace is continuously recorded by the `CommandTraceBuffer` instance during the assembly period, reporting as-needed for the most recent operations.
 * - The provider should be created only when the Player is ready and only once for the same Player.
 * - FPS_DROP, Context Lost, and manual collection share the same collector;
 * - The message is automatically handed over to the host through the `onStatsReport` event; the SDK does not perform any network uploads internally.
 */
export class StatsReportService {
  /** Configure the port (time source, provider factory, canvas/element collector, etc.). */
  private readonly deps: StatsReportServiceDeps;
  /** Unify collector for collecting both automatic and manual messages. */
  private readonly collector: StatsReportCollector;
  /** Low FPS state machine; created on the first auto-collection. */
  private fpsMonitor?: FpsMonitor;
  /** Stats plugin adapter, created after Player is ready and only once per Player. */
  private statsProvider?: StatsProvider;
  /** The function to unsubscribe from the sample subscription per frame. */
  private unregisterSample?: () => void;
  /** Page-visibility listener cleanup function; installed only in browsers with automatic collection enabled. */
  private unregisterVisibility?: () => void;
  /** Automatically collect callbacks and threshold configuration; synchronize updates when enabling. */
  private autoOptions?: StatsAutoCollectionOptions;
  /** Enable automatic collection (set `true` after `enableAutoCollection` and `false` after `dispose`). */
  private autoEnabled = false;
  /** Whether provider has started; idempotent after tryStart succeeds. */
  private started = false;
  /** The original reason for the last provider initialization failure; reinitialize and clear the message when the provider is rebuilt, and refer to the message during downgrade. */
  private statsFailureReason?: string;
  /** Provider initialization is in progress; prevent concurrent creation of multiple stats compositions. */
  private starting = false;
  /** Release the marker; set it to 1, and all entry points perform only the null operation. */
  private disposed = false;
  /** Is this the first message generated since the Context Lost condition occurred (only one message is generated upon a Context Lost condition). */
  private contextLost = false;

  /**
   * Create a collector and attach command traces. The provider and FPS state machine are created on demand.
   * @param deps time source, message ID, provider factory, canvas/element collector port
   */
  constructor (deps: StatsReportServiceDeps) {
    this.deps = deps;
    this.collector = new StatsReportCollector({
      createReportId: deps.createReportId,
      getStatsProvider: () => this.statsProvider,
      getStatsFailureReason: () => this.statsFailureReason,
      commandTrace: deps.commandTrace,
      getCanvasSnapshot: deps.getCanvasSnapshot,
      captureElements: deps.captureElements,
    });
  }

  /**
   * Enable automatic collection (fps-drop and webgl-context-lost).
   * Duplicate calls update the state machine configuration and callbacks; start immediately upon becoming ready.
   * Disable auto collection by calling `{@link disableAutoCollection}`.
   * @param options Host report callback, health-update channel, and overridable thresholds
   */
  enableAutoCollection (options: StatsAutoCollectionOptions): void {
    if (this.disposed) {
      return;
    }
    this.autoEnabled = true;
    this.autoOptions = options;
    if (!this.fpsMonitor) {
      this.fpsMonitor = new FpsMonitor({
        now: this.deps.now,
        isSuspended: () => this.isSuspended(),
        onFpsDrop: context => {
          try {
            this.autoOptions?.onFpsDrop?.(context);
          } catch {
            // Health callback exceptions must not interrupt diagnostic snapshot collection.
          }
          void this.emitAutoReport(StatsReportReason.FPS_DROP, context);
        },
        onFpsRecovered: () => {
          try {
            this.autoOptions?.onFpsRecovered?.();
          } catch {
            // Health callback exceptions must not interrupt the sampling state machine.
          }
        },
      }, options);
    } else {
      this.fpsMonitor.updateOptions(options);
    }
    this.bindVisibilityReset();
    this.tryStart();
  }

  /**
   * Disable automatic collection (fps-drop and webgl-context-lost): remove host callbacks and FPS state machine.
   * Stop the continuous timer; manual collectStatsReport is unaffected.
   * The initialized provider and sample subscription are preserved for the same Player, preventing the stats composition from being reinitialized.
   * Re-enable `enableAutoCollection` and feed the new FPS state machine with direct subscriptions.
   */
  disableAutoCollection (): void {
    if (this.disposed || !this.autoEnabled) {
      return;
    }
    this.autoEnabled = false;
    this.autoOptions = undefined;
    try {
      this.unregisterVisibility?.();
    } catch {
      // Visibility-listener removal exceptions must not escape.
    }
    this.unregisterVisibility = undefined;
    try {
      this.fpsMonitor?.dispose();
    } catch {
      // State-machine disposal exceptions must not escape.
    }
    this.fpsMonitor = undefined;
  }

  /**
   * Called by the host after Player is ready to create provider and attach per-frame sampling; repeated calls are idempotent.
   * Render the component in a pending state until it is ready, waiting for the next call.
   */
  tryStart (): void {
    if (this.disposed || !this.autoEnabled) {
      return;
    }
    this.startProvider();
  }

  /** Create a provider when stats are needed for the first time either automatically or manually. */
  private startProvider (): void {
    if (this.disposed || this.started || this.starting || !this.deps.isReady()) {
      return;
    }
    let provider: StatsProvider;

    try {
      provider = this.deps.createStatsProvider();
    } catch {
      return;
    }
    this.statsProvider = provider;
    this.starting = true;

    let initialization: Promise<void>;

    try {
      initialization = provider.init();
    } catch {
      this.statsProvider = undefined;
      this.starting = false;
      try {
        provider.dispose();
      } catch {
        // Rollback exceptions after initialization failure must not escape.
      }

      return;
    }
    void initialization
      .then(() => {
        if (this.disposed || this.statsProvider !== provider) {
          return;
        }
        if (!provider.available) {
          // Initialization of the settlement process is complete, but the plugin is unavailable (host global not positioned, module missing, etc.).
          // Record the original reason for reference in the dropped message, release the current adapter layer, and trigger the next explicit invocation.
          // When ready, manually collect, or re-enable automatic, rebuild.
          // Prevent started from permanently blocking a UMD host that provides globals later.
          this.statsFailureReason = provider.unavailableReason;
          this.statsProvider = undefined;
          try {
            provider.dispose();
          } catch {
            // Exceptions while disposing of an unavailable adapter must not escape.
          }

          return;
        }
        this.statsFailureReason = undefined;
        this.started = true;
        this.unregisterSample = provider.onSample(sample => {
          this.fpsMonitor?.handleSample(sample, this.deps.now());
        });
      })
      .catch(() => {
        if (this.statsProvider !== provider) {
          return;
        }
        this.statsFailureReason = provider.unavailableReason ?? 'stats-provider-init-failed';
        this.statsProvider = undefined;
        try {
          provider.dispose();
        } catch {
          // Rollback exceptions after initialization failure must not escape.
        }
      })
      .finally(() => {
        this.starting = false;
      });
  }

  /**
   * Manually collect a message without triggering FPS_DROP or CONTEXT_LOST events, and without uploading.
   * @returns Live snapshot message
   */
  async collectStatsReport (): Promise<StatsReport> {
    if (this.disposed) {
      throw new Error('[Artis] stats reporting has been disposed');
    }
    this.startProvider();

    return this.collector.collect(StatsReportReason.MANUAL);
  }

  /**
   * Record a single Context Lost event: Only one message is generated for the same Context Lost event.
   * Forwarded from the host in the `contextLost` event; restored via {@link reportContextRestored}.
   */
  reportContextLost (): void {
    if (this.disposed || this.contextLost) {
      return;
    }
    this.contextLost = true;
    this.fpsMonitor?.resetTimers();
    if (this.autoEnabled) {
      void this.emitAutoReport(StatsReportReason.WEBGL_CONTEXT_LOST);
    }
  }

  /** Record context restoration, allowing re-collection on the next loss. */
  reportContextRestored (): void {
    if (this.disposed) {
      return;
    }
    this.contextLost = false;
    this.fpsMonitor?.resetTimers();
  }

  /** Current overall exemption status: Host-side exemption + Context Lost not restored. */
  private isSuspended (): boolean {
    if (this.contextLost) {
      return true;
    }

    return this.deps.isSuspended();
  }

  /**
   * Assemble the automatic message and pass it to the host callback; collect exceptions silently, without affecting the main rendering flow.
   * @param reason Triggered by the FPS_DROP or WEBGL_CONTEXT_LOST reason.
   * @param fpsDrop fps-drop trigger context, included only for FPS_DROP reason
   */
  private async emitAutoReport (reason: StatsReportReason, fpsDrop?: FpsDropContext): Promise<void> {
    let report: StatsReport;

    try {
      report = await this.collector.collect(reason, fpsDrop);
    } catch {
      if (reason === StatsReportReason.FPS_DROP) {
        this.fpsMonitor?.rearmAfterReportFailure();
        try {
          this.autoOptions?.onFpsRecovered?.();
        } catch {
          // Health callback exceptions must not prevent the state machine from rearming.
        }
      }

      // The snapshot auto fails to throw; FPS state machine rearm, and the next low frame window re-collection.

      return;
    }
    try {
      this.autoOptions?.onStatsReport(report);
    } catch {
      // Host callback exceptions must not affect completed snapshot settlement.
    }
  }

  /**
   * Clearing the FPS counter when the page is hidden or restored.
   * Install listeners only while automatic collection is enabled so manual APIs have no global constructor-time side effects.
   */
  private bindVisibilityReset (): void {
    if (this.unregisterVisibility || typeof document === 'undefined') {
      return;
    }
    const onVisibilityChange = (): void => {
      this.fpsMonitor?.resetTimers();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    this.unregisterVisibility = () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      this.unregisterVisibility = undefined;
    };
  }

  /** Release the provider, FPS state machine, and sample subscription. The command trajectory is released by the instance lifecycle. */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    try {
      this.unregisterVisibility?.();
    } catch {
      // Visibility-listener removal exceptions must not escape.
    }
    this.unregisterVisibility = undefined;
    try {
      this.unregisterSample?.();
    } catch {
      // Sampling-listener removal exceptions must not escape.
    }
    this.unregisterSample = undefined;
    try {
      this.fpsMonitor?.dispose();
    } catch {
      // State-machine disposal exceptions must not escape.
    }
    this.fpsMonitor = undefined;
    try {
      this.statsProvider?.dispose();
    } catch {
      // Plugin disposal exceptions must not escape.
    }
    this.statsProvider = undefined;
    this.autoOptions = undefined;
    this.autoEnabled = false;
    this.started = false;
    this.statsFailureReason = undefined;
    this.starting = false;
  }
}
