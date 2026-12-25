// Each import registers its loader and components on the same Effects instance as Player.
import '@galacean/effects-plugin-ffd';
import '@galacean/effects-plugin-model';
import '@galacean/effects-plugin-multimedia';
import '@galacean/effects-plugin-rich-text';
import '@galacean/effects-plugin-spine';
import { Player } from '@galacean/effects';

/** The runtime structure of the `disposed` private field, used to detect if the player has been destroyed. */
interface PlayerDisposalState {
  disposed?: boolean;
}

/**
 * Read the runtime destroy state of the player using structural probing.
 * Player disposed is private in its type, so use a runtime probe rather than direct typed access.
 * @param player The probe player to be detected.
 */
function isPlayerDisposed (player: Player): boolean {
  return (player as unknown as PlayerDisposalState).disposed ?? false;
}

function clearPlayerSceneResources (player: Player): void {
  for (const composition of player.getCompositions()) {
    for (const texture of composition.textures) {
      if (!texture.isDestroyed) {
        texture.dispose();
      }
    }
  }
  if (!isPlayerDisposed(player)) {
    player.destroyCurrentCompositions();
  }
}
import type { Config, ExportOptions, ExportItemParams, ExportRuntimeResources } from '../types';

/**
 * @internal
 * Validate the frame size and the cropping range, and return the dimensions of the cropped output.
 */
export function resolveExportOutputSize ({ size, crop }: Pick<ExportItemParams, 'size' | 'crop'>): [number, number] {
  if (size.some(value => !Number.isFinite(value) || value <= 0)) {
    throw new Error('[Exporter] Invalid render size.');
  }
  if (!crop) {
    return [Math.ceil(size[0]), Math.ceil(size[1])];
  }
  const { x, y, width, height } = crop;

  if ([x, y, width, height].some(value => !Number.isFinite(value))
    || x < 0 || y < 0 || width <= 0 || height <= 0
    || x + width > size[0] || y + height > size[1]) {
    throw new Error('[Exporter] Invalid crop region.');
  }

  return [Math.ceil(width), Math.ceil(height)];
}

/**
 * @internal
 * Hold the Player and isolate the canvas lifecycle for media export.
 */
export class ExportRuntime {
  private resources?: ExportRuntimeResources;

  /**
   * Create a separate media export runtime.
   * @param onError Return runtime errors to the export orchestrator during player execution.
   */
  constructor (private readonly onError: (error: unknown) => void) {}

  /** Create or reuse a Player and canvas instance-specific for this exporter. */
  ensure (): ExportRuntimeResources {
    if (this.resources) {
      return this.resources;
    }
    const playerCanvas = document.createElement('canvas');

    playerCanvas.dataset.key = 'player-canvas';
    const outputCanvas = document.createElement('canvas');

    outputCanvas.dataset.key = 'container-canvas';
    outputCanvas.style.display = 'none';
    const player = new Player({
      canvas: playerCanvas,
      pixelRatio: 2,
      transparentBackground: true,
      env: 'editor',
      renderOptions: { willCaptureImage: true },
    });

    player.on('rendererror', this.onError);
    player.on('webglcontextlost', this.onError);
    this.resources = { player, playerCanvas, outputCanvas };

    return this.resources;
  }

  /**
   * Load a copy of the task scenario in isolation and pause at the initial state.
   * @param scene Export the scenario.
   */
  async loadScene (scene: ExportItemParams['scene']): Promise<void> {
    const { player } = this.ensure();

    clearPlayerSceneResources(player);
    const playScene = JSON.parse(JSON.stringify(scene)) as ExportItemParams['scene'];

    await player.loadScene(playScene, { env: 'editor', autoplay: false });
    player.pause();
  }

  /** Release the Player and the canvas held by this instance. */
  dispose (): void {
    if (!this.resources) {
      return;
    }
    this.resources.player.dispose();
    this.resources.playerCanvas.remove();
    this.resources.outputCanvas.remove();
    this.resources = undefined;
  }
}

/**
 * @internal
 * Parse export run configuration from the current Player and task parameters.
 * @param player The current export is Player.
 * @param task Current task
 */
export function resolveExportConfig (player?: Player, task?: ExportItemParams): Config {
  const composition = player?.getCompositions()[0];

  return {
    name: composition?.name ?? Date.now().toString(),
    oldTotalTime: composition?.getDuration() ?? 0,
    startTime: composition?.startTime ?? 0,
    newTotalTime: task?.time,
    fps: task?.fps ?? 30,
    backgroundColor: task?.backgroundColor ?? '#000000',
    loop: task?.loop ?? true,
    audioEnable: task?.audioEnable ?? false,
  };
}

/**
 * @internal
 * Calculate the total number of frames for all tasks.
 * @param options All tasks
 */
export function countExportFrames (options: ExportOptions): number {
  return options.reduce((sum, option) => {
    const duration = option.scene.compositions?.[0]?.duration ?? 0;

    return sum + resolveExportFrameCount(duration, option.fps ?? 30);
  }, 0);
}

/**
 * @internal
 * Validate duration/FPS and derive capture-frame count; capture the first frame even when a positive duration is shorter than one frame.
 * @param duration Duration in seconds (seconds)
 * @param fps Capture frame rate
 * @returns At least one frame must have a value of 1.
 */
export function resolveExportFrameCount (duration: number, fps: number): number {
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`[Exporter] Scene duration must be greater than 0. Received: ${duration}.`);
  }
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new Error(`[Exporter] FPS must be greater than 0. Received: ${fps}.`);
  }

  return Math.max(1, Math.round(duration * fps));
}

/**
 * @internal
 * Advance the Player time while avoiding wrapping around to the first frame when exactly at duration.
 * @param player The current Player
 * @param seconds Target absolute time
 * @param config Current export configuration
 * @param playing "Whether to continue playing"
 */
export function seekExportPlayer (player: Player, seconds: number, config: Config, playing = false): number {
  const maxTime = config.oldTotalTime * 1000 - ((config.oldTotalTime * 1000) % 15);
  const target = Math.min(seconds, maxTime / 1000);

  if (playing) {
    player.gotoAndPlay(target - config.startTime);
  } else {
    player.gotoAndStop(target - config.startTime);
  }

  return target;
}
