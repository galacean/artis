import type { PlayerAdapterOptions } from './player/types';
import { getBasicScene } from '../scene-io/protocol';
import { createResourceError } from '../asset/resource-error';
import type { ViewportState } from '../service';
import { BackgroundController } from './background';
import { PlayerAdapter } from './player';
import { syncSceneRenderOrder } from './player/sync-scene-render-order';
import type { LayerItem } from './player/sync-scene-render-order';
import type { Disposable, PagePreferences, ArtisBackgroundConfig } from '../types';
import {
  spec,
  Matrix4,
  Vector2,
  Vector3,
  Quaternion,
  viewSizeToNDC,
  VideoComponent,
  CompositionComponent,
} from '../../shared';
import type { Player, VFXItem } from '../../shared';

type MediaPlayState = {
  playing: boolean;
  currentTime?: number;
}

/**
 * @internal
 * Initialize options for the Renderer.
 */
export type RendererOptions = {
  /** Background Configuration */
  background?: ArtisBackgroundConfig;
  /** The player's pixel size is smaller than the others. */
  pixelRatio?: number;
  /** Page configuration */
  pagePreferences?: PagePreferences;
  /**
   * Set the playing strategy for the "goto" after editing: true = gotoAndPlay (default behavior, continues playing after editing).
   * false = gotoAndStop(SceneArtis, default, stop); as "Edit After Refresh Render"
   * Set the source for the unified playback strategy; the service layer invokes {@link Renderer#gotoEdit}.
   */
  editGotoPlaying?: boolean;
}

/**
 * @internal
 * Render service that coordinates player, background, and viewport updates.
 */
export class Renderer implements Disposable {
  readonly playerAdapter: PlayerAdapter;
  readonly background: BackgroundController;

  private container: HTMLElement;
  private disposed = false;
  /** Edit after goto has the `playing` policy (gotoEdit uses). By default, `Artis` is `true`, `SceneArtis` is `false`. */
  private readonly editGotoPlaying: boolean;

  /**
   * Create a Renderer instance, initialize the Player adapter and the background controller, and apply the initial background.
   *
   * @param container Render the DOM container that is mounted.
   * @param options Render initialization options (background, pixel ratio, page configuration)
   */
  constructor (container: HTMLElement, options: RendererOptions = {}) {
    this.container = container;
    this.editGotoPlaying = options.editGotoPlaying ?? true;

    const width = container.offsetWidth;
    const height = container.offsetHeight;

    const playerOptions: PlayerAdapterOptions = {
      width,
      height,
      pixelRatio: options.pixelRatio ?? 2,
    };

    this.playerAdapter = new PlayerAdapter(container, playerOptions);

    this.background = new BackgroundController();
    this.background.attach(this.playerAdapter.playerContainer);

    if (options.background) {
      this.background.applyConfig(options.background);
    }
  }

  /**
   * Load scene data and start rendering.
   *
   * @param input The URL of the scenario data or JSON file, defaulting to the built-in base scenario.
   * @param containerSize The container size, defaulting to the current container's actual size.
   */
  async run (input?: spec.JSONScene | string, containerSize?: spec.vec2): Promise<void> {
    const size = containerSize ?? [
      this.container.offsetWidth,
      this.container.offsetHeight,
    ] as spec.vec2;
    const scene = input != null && input !== '' ? await this.resolveScene(input) : getBasicScene(size);

    await this.playerAdapter.loadScene(scene);
  }

  /** The Player instance at the bottom. */
  get player (): Player {
    return this.playerAdapter.player;
  }

  /** Is the current playback state? */
  get playing (): boolean {
    return this.playerAdapter.playing;
  }

  /**
   * Set the playback status.
   * @param value Whether to play
   */
  set playing (value: boolean) {
    this.playerAdapter.playing = value;
    this.goto(this.time, value);
  }

  /** Current playback time */
  get time (): number {
    return this.playerAdapter.time;
  }

  /**
   * Set the current playback time.
   * @param value Time value
   */
  set time (value: number) {
    this.playerAdapter.time = value;
  }

  /**
   * Destroy
   */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    const errors: unknown[] = [];

    try {
      this.background.dispose();
    } catch (error) {
      errors.push(error);
    }
    try {
      this.playerAdapter.dispose();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length === 1) {
      throw errors[0];
    }
    if (errors.length > 1) {
      throw new AggregateError(errors, '[Renderer] dispose failed');
    }
  }

  /**
   * Apply viewport state to the Player camera (controlled by the ViewService's change event).
   *
   * @param state Viewport state (scaling, panning, content scaling)
   * @param containerSize Container pixel size for NDC conversion.
   */
  applyViewportToPlayer (state: ViewportState, containerSize: Vector2): void {
    const { zoom, translation, contentRatio } = state;
    const composition = this.playerAdapter.player.getCompositions()?.[0];

    if (composition == null) {
      return;
    }

    const effectiveScale = zoom * contentRatio;

    if (
      !Number.isFinite(containerSize.x) || containerSize.x <= 0 ||
      !Number.isFinite(containerSize.y) || containerSize.y <= 0 ||
      !Number.isFinite(effectiveScale) || effectiveScale <= 0
    ) {
      return;
    }

    const ndcTranslation = viewSizeToNDC(new Vector2(translation[0], translation[1]), containerSize);
    const viewportMatrix = new Matrix4().compose(
      new Vector3(ndcTranslation.x, ndcTranslation.y, 0),
      new Quaternion(),
      new Vector3(effectiveScale, effectiveScale, 1),
    );

    composition.camera.setViewportMatrix(viewportMatrix);
  }

  /**
   * Parse the scene input, returning JSON via URL query string, or return the object directly.
   *
   * @param sceneInput The URL of the JSON file containing the scenario data.
   * @returns Parsed scene data
   */
  private async resolveScene (sceneInput: spec.JSONScene | string): Promise<spec.JSONScene> {
    if (typeof sceneInput === 'string') {
      const response = await fetch(sceneInput, {
        mode: 'cors',
        credentials: 'omit',
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        throw createResourceError(new Error('Failed to fetch scene'), {
          requestUrl: sceneInput,
          resourceUrl: sceneInput,
          status: response.status,
          statusText: response.statusText,
        });
      }

      return (await response.json()) as spec.JSONScene;
    }

    return sceneInput;
  }

  /**
   * Jump to a specified time.
   *
   * @param time Target time
   * @param playing "Whether to continue playing (true to gotoAndPlay, false to gotoAndStop)"
   * @param preserveMediaPlayState Whether to keep the playback state of video/animation elements, default false.
   *   When `true`, the video and animation elements should maintain their original playback/pause state upon reaching `goto`.
   * @param preserveMediaPlayTime Whether to restore the independent playback time before video jump, default false. Enable on refresh.
   *   When the playback position is changed, close the video and make it follow the new main time axis position.
   */
  goto (time: number, playing = true, preserveMediaPlayState = false, preserveMediaPlayTime = false) {
    const player = this.playerAdapter.player;

    // Record the playback status of the video/transition before the goto command.
    let mediaStates: Map<string, MediaPlayState> | undefined;

    if (preserveMediaPlayState) {
      mediaStates = this.captureMediaPlayStates(player);
    }

    if (playing) {
      player.gotoAndPlay(time);
    } else {
      player.gotoAndStop(time);
    }
    this.playerAdapter.time = time;
    this.playerAdapter.playing = playing;

    // Restore playback state of video/animation.
    if (preserveMediaPlayState && mediaStates) {
      this.restoreMediaPlayStates(player, mediaStates, preserveMediaPlayTime);
    }
  }

  /**
   * Refresh the render after editing according to the {@link RendererOptions.editGotoPlaying} strategy to jump to the current/specified time.
   *
   * @param time Set the target time to the current `renderer.time` by default.
   * @param layers Current layers, supplied only when hierarchy changes; synchronize priorities before drawing
   */
  gotoEdit (time: number = this.time, layers?: readonly LayerItem[]): void {
    if (layers) {
      syncSceneRenderOrder(this.player.getCompositions()[0], layers);
    }
    this.goto(time, this.editGotoPlaying, true, true);
  }

  /**
   * Capture the playback state of all video and animation elements.
   *
   * @param player Create an instance of the Effects Player.
   * @returns Element instance ID → Mapping of playback state and video current time.
   */
  private captureMediaPlayStates (player: Player): Map<string, MediaPlayState> {
    const states = new Map<string, MediaPlayState>();
    const composition = player.getCompositions()?.[0];

    if (composition == null) {
      return states;
    }

    /**
     * Determine if the video is playing based on the component's active state and the underlying video's state.
     * @param videoComponent Video component
     * @returns Whether the video is currently playing
     */
    const isPlaying = (videoComponent: VideoComponent): boolean => {
      const video = videoComponent.video;

      return videoComponent.isVideoActive &&
        !!video &&
        !video.paused &&
        !video.ended;
    };

    this.traverseItems(composition.items, item => {
      if (item.type === spec.ItemType.video) {
        const videoComp = item.getComponent(VideoComponent);

        if (videoComp != null) {
          const currentTime = videoComp.getCurrentTime?.();

          states.set(item.getInstanceId(), {
            playing: isPlaying(videoComp),
            currentTime: typeof currentTime === 'number' && Number.isFinite(currentTime) ? currentTime : undefined,
          });
        }
      } else if (item.type === spec.ItemType.composition) {
        const compComp = item.getComponent(CompositionComponent);

        if (compComp != null) {
          // CompositionComponent does not expose playing publicly; read its actual value through a runtime projection without any.
          const playState = compComp as CompositionComponent & { playing?: unknown };

          states.set(item.getInstanceId(), { playing: Boolean(playState.playing) });
        }
      }
    });

    return states;
  }

  /**
   * Restore playback states of video and animation elements.
   *
   * @param player Create an instance of the Effects Player.
   * @param states Element instance ID → Mapping of playback state and video current time.
   * @param restoreVideoTime "Is the video restoring its current time?"
   */
  private restoreMediaPlayStates (player: Player, states: Map<string, MediaPlayState>, restoreVideoTime = false): void {
    const composition = player.getCompositions()?.[0];

    if (composition == null) {
      return;
    }

    this.traverseItems(composition.items, item => {
      const id = item.getInstanceId();
      const state = states.get(id);

      if (state === undefined) {
        return;
      }

      if (item.type === spec.ItemType.video) {
        const videoComp = item.getComponent(VideoComponent);

        if (videoComp != null) {
          if (restoreVideoTime && state.currentTime !== undefined) {
            videoComp.setCurrentTime?.(state.currentTime);
          }
          if (state.playing) {
            videoComp.playVideo();
          } else {
            videoComp.pauseVideo();
          }
        }
      } else if (item.type === spec.ItemType.composition) {
        const compComp = item.getComponent(CompositionComponent);

        if (compComp != null) {
          if (state.playing) {
            compComp.play();
          } else {
            compComp.pause();
          }
        }
      }
    });
  }

  /**
   * Recursively traverse all VFXItem
   *
   * @param items The list of elements to iterate over.
   * @param callback Each element's callback
   */
  private traverseItems (items: VFXItem[], callback: (item: VFXItem) => void): void {
    for (const item of items) {
      callback(item);
      if (item.children?.length > 0) {
        this.traverseItems(item.children, callback);
      }
    }
  }

  /**
   * Adapt to container size changes and notify the Player to re-layout.
   *
   * @param size The new container dimensions, defaulting to the current container's actual size.
   */
  resize (size?: Vector2) {
    size ??= new Vector2(this.container.offsetWidth, this.container.offsetHeight);
    this.playerAdapter.resize(...size.toArray());
  }
}
