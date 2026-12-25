import { Player, EventEmitter } from '../../../shared';
import type { spec, Composition } from '../../../shared';
import type { Disposable } from '../../types';
import type { PlayerAdapterOptions, PlayerAdapterEventMap } from './types';

let playerContainerSequence = 0;

/**
 * Normalize any value thrown by the third-party release logic to an Error.
 * @param error The value caught by the exception.
 * @returns Error that can be safely rethrown
 */
function toDisposeError (error: unknown): Error {
  return error instanceof Error
    ? error
    : new Error('[PlayerAdapter] A disposer threw a non-Error value.', { cause: error });
}

/**
 * @internal
 * Create, load scene, and lifecycle management for Effects Player.
 */
export class PlayerAdapter extends EventEmitter<PlayerAdapterEventMap> implements Disposable {
  player: Player;
  playerContainer: HTMLElement;
  /** Cache the container dimensions (reusing `buildPlayerContainer`). */
  private containerWidth: number;
  private containerHeight: number;
  /** Use pixel ratio cache (reusing Player constructor) */
  private readonly pixelRatio: number;

  private _currentScene: spec.JSONScene | undefined;
  /** Current business scenario involves composite; Player may also host custom overlay. */
  private sceneComposition: Composition | undefined;
  private _playing = false;
  private disposed = false;
  /** The scene loading generation; dispose or deferred loading will lose the submission right of the old Promise. */
  private loadGeneration = 0;
  private _time = 0;
  /** Resize the next pending physical canvas; only retain the last container change. */
  private cancelScheduledResize: (() => void) | undefined;
  /** Does the dimension exist that has not been submitted to the physical drawing buffer? */
  private pendingResize = false;
  /** The constructor parameters used by the current Player instance. */
  private playerOptions: ConstructorParameters<typeof Player>[0];
  /** Release the Player event on instance switch or destruction. */
  private playerEventDisposers: (() => void)[] = [];

  /**
   * Create `PlayerAdapter`, build `playerContainer`, and initialize GE Player instance.
   *
   * @param parentContainer The outer parent container `playerContainer` will be mounted beneath it.
   * @param options Initialize options (width, height, aspect ratio)
   */
  constructor (parentContainer: HTMLElement, options: PlayerAdapterOptions) {
    super();

    this.containerWidth = options.width;
    this.containerHeight = options.height;
    this.pixelRatio = options.pixelRatio ?? 2;

    this.playerContainer = this.buildPlayerContainer();
    parentContainer.appendChild(this.playerContainer);

    // Allow the engine to restore WebGL context in place without rebuilding Player.
    this.playerOptions = {
      container: this.playerContainer,
      pixelRatio: this.pixelRatio,
      interactive: true,
      env: 'editor',
      doNotHandleContextLost: false,
    };
    this.player = new Player(this.playerOptions);
    this.keepCanvasDisplaySize();

    this.setupPlayerEvents();
    this.setupManualContextRecovery();
  }

  /**
   * Construct the `playerContainer` DOM node (with fixed styles).
   */
  private buildPlayerContainer (): HTMLElement {
    const el = document.createElement('div');

    playerContainerSequence += 1;
    el.id = playerContainerSequence === 1
      ? 'player-container'
      : `player-container-${playerContainerSequence}`;
    el.dataset.artisPlayerContainer = '';
    el.style.position = 'absolute';
    // Display dimensions follow the host container; the physical drawing buffer is updated independently during the resize submission phase.
    el.style.width = '100%';
    el.style.height = '100%';
    const displayStyle = document.createElement('style');

    displayStyle.textContent = '[data-artis-player-container] > canvas { width: 100% !important; height: 100% !important; }';
    el.appendChild(displayStyle);

    return el;
  }

  /**
   * Dispose only of the underlying Player instance, leaving playerContainer DOM intact; shared with dispose.
   */
  private disposePlayerOnly (): void {
    const errors: unknown[] = [];

    for (const dispose of this.playerEventDisposers.splice(0)) {
      try {
        dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    try {
      this.player.dispose();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length === 1) {
      throw toDisposeError(errors[0]);
    }
    if (errors.length > 1) {
      throw new AggregateError(errors, '[PlayerAdapter] dispose failed');
    }
  }

  /** Current scenario */
  get currentScene (): spec.JSONScene | undefined {
    return this._currentScene;
  }

  /** Whether playback is active. */
  get playing (): boolean {
    return this._playing;
  }

  /**
   * Set the playback status.
   * @param value Whether to play
   */
  set playing (value: boolean) {
    this._playing = value;
  }

  /** Current playback time */
  get time (): number {
    return this._time;
  }

  /**
   * Set the current playback time.
   * @param value Time value
   */
  set time (value: number) {
    this._time = value;
  }

  /**
   * Load the scene and play it.
   *
   * Before loading, release only the old business composition runtime (VFXItem/component/object tree) to avoid accumulation across scene switches;
   * The Gizmo and other overlay compositions created by the host player are kept alive.
   * @param scene Load the loaded scene JSON
   */
  async loadScene (scene: spec.JSONScene): Promise<void> {
    if (this.disposed) {
      throw new Error('[PlayerAdapter] Cannot load a scene after dispose.');
    }
    const generation = ++this.loadGeneration;
    const previousComposition = this.sceneComposition;
    const composition = await this.player.loadScene(scene);

    if (this.disposed || generation !== this.loadGeneration) {
      composition?.dispose();
      throw new Error(this.disposed
        ? '[PlayerAdapter] Scene load was canceled by dispose.'
        : '[PlayerAdapter] Scene load was superseded by a newer request.');
    }
    if (composition == null) {
      throw new Error('[PlayerAdapter] Player returned no composition for the scene.');
    }
    try {
      composition.setIndex(0);
    } catch (error) {
      composition.dispose();
      throw error;
    }

    this._currentScene = scene;
    this.sceneComposition = composition;
    this._playing = true;
    this.emit('sceneLoaded', composition);
    previousComposition?.dispose();
  }

  /**
   * Switch to the scene (pause the old scene → unload → load the new scene)
   * @param scene "target scenario JSON to switch"
   */
  async switchScene (scene: spec.JSONScene): Promise<void> {
    await this.loadScene(scene);
  }

  /**
   * Pause playback
   */
  pause (): void {
    this._playing = false;
    this.player.pause();
  }

  /**
   * Restore playback
   */
  resume (): void {
    this._playing = true;
    void this.player.resume();
  }

  /**
   * Set the playback position.
   * @param time Target time
   */
  seek (time: number): void {
    this.sceneComposition?.setTime(time);
  }

  /**
   * Adapt to changes in container dimensions.
   * @param width Set the target width.
   * @param height Target altitude
   */
  resize (width: number, height: number): void {
    if (width === this.containerWidth && height === this.containerHeight) {
      return;
    }
    this.containerWidth = width;
    this.containerHeight = height;

    // Keep the physical canvas size to the next frame during the resize. Update the buffer with the new CSS.
    // displayed dimensions, avoiding a blank buffer after consecutive canvas.width/height writes.
    this.keepCanvasDisplaySize();
    this.pendingResize = true;
    if (this.cancelScheduledResize) {
      return;
    }

    // The viewport resize will be handled by `wiring` to flush the camera's latest frame immediately upon the resize event.
    // Here, a fallback is retained for two frames after direct call to PlayerAdapter.resize.
    /** Flush the wiring promptly to avoid deferred frame refreshes. */
    const scheduleFallback = (): void => {
      this.cancelScheduledResize = undefined;
      if (this.disposed) {
        return;
      }
      if (typeof globalThis.requestAnimationFrame === 'function') {
        const frameId = globalThis.requestAnimationFrame(() => {
          this.cancelScheduledResize = undefined;
          this.flushResize();
        });

        this.cancelScheduledResize = () => {
          globalThis.cancelAnimationFrame(frameId);
        };
      } else {
        const timerId = globalThis.setTimeout(() => {
          this.cancelScheduledResize = undefined;
          this.flushResize();
        }, 0);

        this.cancelScheduledResize = () => {
          globalThis.clearTimeout(timerId);
        };
      }
    };

    if (typeof globalThis.requestAnimationFrame === 'function') {
      const frameId = globalThis.requestAnimationFrame(scheduleFallback);

      this.cancelScheduledResize = () => {
        globalThis.cancelAnimationFrame(frameId);
      };
    } else {
      const timerId = globalThis.setTimeout(() => {
        this.cancelScheduledResize = undefined;
        this.flushResize();
      }, 0);

      this.cancelScheduledResize = () => {
        globalThis.clearTimeout(timerId);
      };
    }
  }

  /**
   * A physical resize is submitted to the physics engine after the latest viewport has been written to the player camera.
   * @internal The renderer wiring calls it; it falls back to an internal fallback when resized directly.
   */
  flushResize (): void {
    if (!this.pendingResize || this.disposed) {
      return;
    }
    this.pendingResize = false;
    this.cancelScheduledResize?.();
    this.cancelScheduledResize = undefined;

    // The `player.resize()` method reads the dimensions from `playerContainer` after the last write that occurred before the callback.
    // Commit the complete frame at the same time point so the new drawing buffer cannot expose a blank browser frame.
    this.player.resize();
    this.keepCanvasDisplaySize();
    this.player.tick(0);
  }

  /** Keep CSS display size synchronized with the host container to avoid a frame at the old size during physical resize. */
  private keepCanvasDisplaySize (): void {
    this.player.canvas.style.setProperty('width', '100%', 'important');
    this.player.canvas.style.setProperty('height', '100%', 'important');
  }

  /**
   * Destroy
   */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.loadGeneration++;
    this.cancelScheduledResize?.();
    this.cancelScheduledResize = undefined;
    this.pendingResize = false;

    let disposeError: unknown;

    try {
      this.disposePlayerOnly();
    } catch (error) {
      disposeError = error;
    }
    this.playerContainer.remove();
    for (const eventName of ['sceneLoaded', 'progress', 'contextLost', 'contextRestored'] as const) {
      for (const listener of this.getListeners(eventName)) {
        this.off(eventName, listener);
      }
    }
    if (disposeError !== undefined) {
      throw toDisposeError(disposeError);
    }
  }

  /**
   * Bind the `update`, `webglcontextlost`, and `webglcontextrestored` events to the `Player` object.
   */
  private setupPlayerEvents (): void {
    this.playerEventDisposers.push(this.player.on('update', () => {
      if (!this._playing) {
        return;
      }

      const composition = this.sceneComposition;

      if (!composition) {
        return;
      }

      const time = composition.time;

      this._time = time;
      const duration = composition.getDuration();
      const end = composition.isDestroyed;

      this.emit('progress', {
        duration,
        time,
        end,
        paused: !this._playing,
      });

      if (end) {
        this._playing = false;
      }
    }));

    this.playerEventDisposers.push(this.player.on('webglcontextlost', () => {
      this.emit('contextLost');
    }));

    this.playerEventDisposers.push(this.player.on('webglcontextrestored', () => {
      this.emit('contextRestored');
    }));
  }

  /**
   * Record the context loss triggered by the extension and request restoration after the lost event.
   * WebGL events do not provide source loss; the browser decides when to restore the GPU failure.
   */
  private setupManualContextRecovery (): void {
    const canvas = this.player.canvas;
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    const extension = gl?.getExtension('WEBGL_lose_context');

    if (!gl || !extension) {
      return;
    }

    const originalLoseContext = extension.loseContext;
    let manuallyLost = false;
    let restoreTimer: ReturnType<typeof setTimeout> | undefined;

    /** Determine if the context should be lost and record whether the context should be automatically restored during the current call. */
    const loseContext = (): void => {
      if (this.disposed) {
        return;
      }
      const wasLost = gl.isContextLost();

      originalLoseContext.call(extension);
      // Flag only losses caused by this call so existing GPU faults are not mistaken for manual triggers.
      if (!wasLost && gl.isContextLost()) {
        manuallyLost = true;
      }
    };
    /** Clear the manually lost marker and the pending recovery timer. */
    const clearRecovery = (): void => {
      manuallyLost = false;
      clearTimeout(restoreTimer);
      restoreTimer = undefined;
    };
    /** Schedule restoration after the context lost event is dispatched manually. */
    const onContextLost = (): void => {
      if (this.disposed || !manuallyLost || restoreTimer !== undefined) {
        return;
      }
      // Wait until the entire DOM lost-event dispatch completes; synchronous or microtask recovery may be too early.
      restoreTimer = setTimeout(() => {
        restoreTimer = undefined;
        if (!this.disposed && manuallyLost && gl.isContextLost()) {
          extension.restoreContext();
        }
      }, 0);
    };

    extension.loseContext = loseContext;
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', clearRecovery);
    this.playerEventDisposers.push(() => {
      clearRecovery();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', clearRecovery);
      // Remove the later-installed packaging; undo the own packaging before the Player.dispose explicitly removes the context.
      if (extension.loseContext === loseContext) {
        extension.loseContext = originalLoseContext;
      }
    });
  }
}
