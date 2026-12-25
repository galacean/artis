import { BackgroundManager } from './background-manager';
import type { Disposable, ArtisBackgroundConfig } from '../../types';
import type { ViewportState } from '../../service/view';

/**
 * @internal
 * Coordinate canvas background configuration with viewport transformations.
 */
export class BackgroundController implements Disposable {
  private manager: BackgroundManager;
  private _currentConfig: ArtisBackgroundConfig | undefined;

  /**
   * Create a background controller that holds a reference to the BackgroundManager's mounting lifecycle.
   */
  constructor () {
    this.manager = new BackgroundManager();
  }

  /**
   * Bind the container.
   *
   * @param container Background-mounted DOM container
   */
  attach (container: HTMLElement): void {
    this.manager.attach(container);
    if (this._currentConfig) {
      this.applyConfig(this._currentConfig);
    }
  }

  /**
   * Unbind the container.
   */
  detach (): void {
    this.manager.detach();
  }

  /**
   * Get the current background configuration.
   */
  get currentConfig (): ArtisBackgroundConfig | undefined {
    return this._currentConfig ? { ...this._currentConfig } : undefined;
  }

  /**
   * Background configuration (automatically distributed based on the union type)
   *
   * @param config Background configuration (color, image, board, dot matrix)
   */
  applyConfig (config: ArtisBackgroundConfig): void {
    this._currentConfig = { ...config };

    switch (config.type) {
      case 'color':
        this.manager.setColorBackground(config.color);

        break;
      case 'image':
        this.manager.setImageBackground(config.url, config.fallbackColor);

        break;
      case 'chess-board':
        this.manager.setChessBoardBackground(config.gridSize, config.colorA, config.colorB);

        break;
      case 'dot-board':
        this.manager.setDotBoardBackground(
          config.backgroundColor,
          config.dotColor,
          config.spacing,
          config.dotRadius,
        );

        break;
    }
  }

  /**
   * Update the background position to follow the viewport.
   *
   * @param state Viewport state (scaling, panning, content scaling)
   * @param shift Background offset quantity
   */
  updateTransform (state: ViewportState, shift: { x: number; y: number }): void {
    this.manager.updateTransform(shift, state.zoom * state.contentRatio);
  }

  /**
   * Reset the background position.
   */
  reset (): void {
    this.manager.reset();
  }

  /**
   * Destroy
   */
  dispose (): void {
    this.manager.detach();
  }
}
