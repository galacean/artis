import { loadGalaceanStatsPlugin } from '../../shared';
import type { Player } from '../../shared';
import type { StatsFrameSample, StatsProvider } from './stats-provider';

/** The original `PerformanceData` field from the `stats` contract for the plugin `monitor` is used for every frame callback. */
type PluginFrameData = {
  /** stats returns the current FPS. */
  fps: number;
  /** JS heap usedJSHeapSize in MB, truncated with >>0; Chromium only, otherwise 0. */
  memory: number;
  /** This frame's draw call count. */
  drawCall: number;
  /** Count the number of triangle graphic elements in this frame. */
  triangles: number;
  /** Count the number of line segments in this frame. */
  lines: number;
  /** Count the number of point graphics in this frame. */
  points: number;
  /** Current texture count. */
  textures: number;
  /** Current shader count. */
  shaders: number;
  /** Count the current program. */
  programs: number;
}

/** The minimum structure type of the StatsComponent plugin; the plugin's subpath is not open for export, and this is only a declaration for consumption. */
type PluginStatsComponent = {
  /** Performance monitor plugin; 'update' event is called once per frame and carries PerformanceData. */
  monitor: {
    /**
     * Subscribe to monitor events.
     * @param event Event name; stats data only flow through 'update'
     * @param listener Frame callback
     * @returns Unregister function
     */
    on (event: 'update', listener: (data: PluginFrameData) => void): () => void;
  };
}

/** The minimum structure type for the Stats plugin; the constructor connects to the Player, and the `getComponent` method awaits the internal scene readiness. */
type PluginStats = {
  /** Wait for the built-in stats scene to be ready and return its components; return undefined on failure. */
  getComponent (): Promise<PluginStatsComponent | undefined>;
  /** Release plugin components and hooks; ensure that the plugin is idempotent. */
  dispose (): void;
}
/**
 * Create a stats plugin adapter from Player.
 *
 * - Attach the plugin instance after Player creation; its constructor calls loadScene and attaches StatsComponent to the composition;
 * - Therefore, this factory is only called after the ready event, and the same Player should only create one instance (creating a new instance will load multiple stats compositions).
 * - Return unavailable provider when the player is missing or an error occurs during plugin module loading, and continue the main flow without data forgery.
 *
 * @param getPlayer Read the Player currently used for rendering; return undefined if not ready.
 * @param getContainer Read the mount container of the plugin's hidden panel; default to the plugin's default (document.body).
 * @returns The plugin adapter layer for the stats plugin.
 */
export function createGalaceanStatsProvider (
  getPlayer: () => Player | undefined,
  getContainer?: () => HTMLElement | undefined,
): StatsProvider {
  let player: Player;

  try {
    player = getPlayer() as Player;
  } catch {
    player = undefined as unknown as Player;
  }
  if (player === undefined || player === null) {
    return createUnavailableStatsProvider('stats-plugin-player-unavailable');
  }

  return new GalaceanStatsProvider(player, safeGetContainer(getContainer));
}

/**
 * Create a provider that is always unavailable, used for snapshots when plugins are missing or Player is not ready.
 * @param reason Write the message with the fixed reason of gpu.unavailableReason.
 * @returns The provider is not available.
 */
export function createUnavailableStatsProvider (reason: string): StatsProvider {
  return {
    available: false,
    unavailableReason: reason,
    async init () { /* The provider is not available, so no initialization is needed. */ },
    onSample () {
      return () => { /* Subscribe to non-frame data. */ };
    },
    getSample () {
      return undefined;
    },
    dispose () { /* No plugin resources are available. */ },
  };
}

/**
 * When reading from the container fails, gracefully downgrade to the plugin's default mount point.
 * @param getContainer Read the port of the hidden panel container mounted by the plugin; default returns undefined.
 * @returns An available container; undefined on failure or no port provided.
 */
function safeGetContainer (getContainer?: () => HTMLElement | undefined): HTMLElement | undefined {
  try {
    return getContainer?.();
  } catch {
    return undefined;
  }
}

/** Map @galacean/effects-plugin-stats per-frame data to Artis samples. */
export class GalaceanStatsProvider implements StatsProvider {
  private readonly player: Player;
  private readonly container?: HTMLElement;
  private readonly listeners = new Set<(sample: StatsFrameSample) => void>();
  private latest?: StatsFrameSample;
  private disposed = false;
  private failureReason?: string;
  private pluginStats?: PluginStats;
  private unregisterUpdate?: () => void;
  private initialized?: Promise<void>;

  /**
   * Bind Player; create Stats instance and plugin module lazily at init().
   * @param player Completed rendering for the player's own scene.
   * @param container The mount container for the plugin's hidden panel; defaults to the plugin's default (document.body).
   */
  constructor (player: Player, container?: HTMLElement) {
    this.player = player;
    this.container = container;
  }

  /** Is the plugin successfully initialized and ready to provide samples? */
  get available (): boolean {
    return !this.disposed && this.unregisterUpdate !== undefined;
  }

  /** Reason the plugin is unavailable; undefined when available is true. */
  get unavailableReason (): string | undefined {
    return this.available ? undefined : this.failureReason ?? 'stats-plugin-not-initialized';
  }

  /** Wait for plugin modules to load and component registration to complete; resolve on failure (availability is queried via `available`). */
  async init (): Promise<void> {
    this.initialized ??= this.initInternal();
    await this.initialized;
  }

  /**
   * Subscribe to samples every frame.
   * @param listener receive the callback for the most recent sample
   * @returns Unregister function
   */
  onSample (listener: (sample: StatsFrameSample) => void): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Read the last sample; return undefined when no valid frame data is available. */
  getSample (): StatsFrameSample | undefined {
    return this.latest;
  }

  /** Release plugin resources; repeat with an empty operation. */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.listeners.clear();
    try {
      this.unregisterUpdate?.();
    } catch {
      // Plugin listener-cleanup failures must not escape into the main flow.
    }
    this.unregisterUpdate = undefined;
    try {
      this.pluginStats?.dispose();
    } catch {
      // Plugin disposal exceptions must not escape into the main flow.
    }
    this.pluginStats = undefined;
  }

  /** Load plugin modules and connect to the `update` event on each frame; fail only if any loading is unsuccessful. */
  private async initInternal (): Promise<void> {
    const statsModule = await loadGalaceanStatsPlugin();

    if (this.disposed || !statsModule) {
      if (!this.disposed) {
        this.failureReason = 'stats-plugin-load-failed';
      }

      return;
    }
    try {
      this.pluginStats = new statsModule.Stats(this.player, {
        // Do not render any stats panels to the DOM.
        visible: false,
        // The plugin always creates hidden panel DOM; mount it in the Artis container rather than polluting document.body.
        ...(this.container ? { container: this.container } : {}),
      });
      const component = await this.pluginStats.getComponent();

      if (this.disposed || !component) {
        throw new Error('stats component unavailable');
      }
      this.unregisterUpdate = component.monitor.on('update', data => {
        if (this.disposed) {
          return;
        }
        try {
          const sample = toArtisSample(data);

          this.latest = sample;
          for (const listener of this.listeners) {
            try {
              listener(sample);
            } catch {
              // Individual subscriber exceptions should not disrupt other subscribers.
            }
          }
        } catch {
          // Fail silently on single frame conversion failure, waiting for the next frame data.
        }
      });
    } catch (error) {
      this.failureReason = `stats-plugin-init-failed: ${error instanceof Error ? error.message : String(error)}`;
      try {
        this.pluginStats?.dispose();
      } catch {
        // Roll back the plugin instance caused by the rollback, leaving no hanging resources.
      }
      this.pluginStats = undefined;
    }
  }
}

/**
 * Map the PerformanceData field to Artis samples.
 * The plugin does not report GPU memory bytes. memory is JS heap usedJSHeapSize (MB, truncated, Chromium only),
 * which the collector stores separately in jsHeapUsedMb to keep it apart from rendering resource counts.
 * @param data The `update` event of the plugin carries the original frame data.
 * @returns Artis samples per frame in its unified form.
 */
function toArtisSample (data: PluginFrameData): StatsFrameSample {
  return {
    fps: data.fps,
    jsHeapUsedMb: data.memory,
    counts: {
      drawCall: data.drawCall,
      triangles: data.triangles,
      lines: data.lines,
      points: data.points,
      textures: data.textures,
      shaders: data.shaders,
      programs: data.programs,
    },
  };
}
