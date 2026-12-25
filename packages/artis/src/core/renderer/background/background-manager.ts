import type { BackgroundPreset, BackgroundGridConfig } from './types';

/**
 * @internal
 * Manage canvas background rendering and viewport follow transformations.
 */
export class BackgroundManager {
  /**
   * Default grid configuration
   */
  static readonly DEFAULT_GRID_CONFIG: BackgroundGridConfig = {
    baseSize: 16,
    zoomCycle: 2,
    minSize: 8,
  };

  /**
   * Background preset configuration
   */
  static readonly PRESETS: Record<string, BackgroundPreset> = {
    'dot-board': {
      color: '#F5F5F5',
      image: 'radial-gradient(circle 1px at 8px 8px, #BBBBBB 50%, transparent 100%)',
      repeat: 'repeat',
      position: '0 0',
      size: '16px 16px',
    },
    'chess-board': {
      color: '#CCCCCC',
      image: 'linear-gradient(45deg, #FFFFFF 25%, transparent 25%, transparent 75%, #FFFFFF 75%),linear-gradient(45deg, #FFFFFF 25%, transparent 25%, transparent 75%, #FFFFFF 75%)',
      repeat: 'repeat',
      position: '0 0, 8px 8px',
      size: '16px 16px',
    },
  };

  private container: HTMLElement | null = null;
  private targetElement: HTMLElement | null = null;
  private originalBackground: Required<BackgroundPreset> | undefined;
  private config: BackgroundGridConfig;
  private basePosition = '';
  private baseSize = '';
  private positionLayerCount = 1;

  /**
   * Current background position (for following movement)
   */
  private offsetX = 0;
  private offsetY = 0;

  /**
   * Create a background manager and merge custom fields on the default grid configuration.
   * @param config optional grid size and zoom cycle configuration
   */
  constructor (config?: Partial<BackgroundGridConfig>) {
    this.config = { ...BackgroundManager.DEFAULT_GRID_CONFIG, ...config };
  }

  /**
   * Bind to container elements.
   * @param element The canvas element container.
   */
  attach (element: HTMLElement): void {
    if (this.container === element) {
      return;
    }
    this.detach();
    this.container = element;
    this.targetElement = element.parentElement;
    if (this.targetElement) {
      const { style } = this.targetElement;

      this.originalBackground = {
        color: style.backgroundColor,
        image: style.backgroundImage,
        repeat: style.backgroundRepeat,
        position: style.backgroundPosition,
        size: style.backgroundSize,
      };
    }
  }

  /**
   * Unbind from container elements.
   */
  detach (): void {
    if (this.targetElement && this.originalBackground) {
      const { style } = this.targetElement;

      style.backgroundColor = this.originalBackground.color;
      style.backgroundImage = this.originalBackground.image;
      style.backgroundRepeat = this.originalBackground.repeat;
      style.backgroundPosition = this.originalBackground.position;
      style.backgroundSize = this.originalBackground.size;
    }
    this.container = null;
    this.targetElement = null;
    this.originalBackground = undefined;
    this.offsetX = 0;
    this.offsetY = 0;
    this.basePosition = '';
    this.baseSize = '';
    this.positionLayerCount = 1;
  }

  /**
   * Background settings for the application
   * @param presetName Default name is set.
   * @param color optional background color coverage
   * @returns Returns false if the application is not successful (container or preset does not exist).
   */
  applyPreset (presetName: string, color?: string): boolean {
    if (!this.container) {
      return false;
    }

    const preset = BackgroundManager.PRESETS[presetName];

    if (preset == null) {
      console.warn(`Unknown background preset: ${presetName}`);

      return false;
    }

    return this.applyBackground({ ...preset, color: color ?? preset.color });
  }

  /**
   * Set the background to a solid color.
   * @param color Color value
   */
  setColorBackground (color: string): void {
    if (!this.container) {
      return;
    }

    const element = this.container.parentElement;

    if (!element) {
      return;
    }

    this.clearBackground(element);
    element.style.backgroundColor = color;
  }

  /**
   * Set the background to an image.
   * @param url The URL of the image.
   * @param fallbackColor The transparent area of the image or the background color used before loading.
   */
  setImageBackground (url: string, fallbackColor?: string): void {
    if (!this.container) {
      return;
    }

    const element = this.container.parentElement;

    if (!element) {
      return;
    }

    this.clearBackground(element);
    if (fallbackColor != null && fallbackColor !== '') {
      element.style.backgroundColor = fallbackColor;
    }
    element.style.backgroundImage = `url(${url})`;
  }

  /**
   * Create a chessboard background with customizable colors and grid sizes.
   * @param gridSize Size of a single chessboard square cycle
   * @param colorA Light grid color
   * @param colorB Dark shading and background color
   */
  setChessBoardBackground (gridSize = 16, colorA = '#FFFFFF', colorB = '#CCCCCC'): void {
    const size = this.normalizePositive(gridSize, 16);
    const half = size / 2;

    this.applyBackground({
      color: colorB,
      image: `linear-gradient(45deg, ${colorA} 25%, transparent 25%, transparent 75%, ${colorA} 75%),linear-gradient(45deg, ${colorA} 25%, ${colorB} 25%, ${colorB} 75%, ${colorA} 75%)`,
      repeat: 'repeat',
      position: `0 0, ${half}px ${half}px`,
      size: `${size}px ${size}px`,
    });
  }

  /**
   * Apply a customizable background with colors for the dots, spacing, and radius.
   * @param backgroundColor Set the background color of the bitmap.
   * @param dotColor Set the color of the point.
   * @param spacing Pulse width
   * @param dotRadius Radius/semi-diameter
   */
  setDotBoardBackground (
    backgroundColor = '#F5F5F5',
    dotColor = '#BBBBBB',
    spacing = 16,
    dotRadius = 1,
  ): void {
    const size = this.normalizePositive(spacing, 16);
    const radius = Math.min(this.normalizePositive(dotRadius, 1), size / 2);
    const center = size / 2;

    this.applyBackground({
      color: backgroundColor,
      image: `radial-gradient(circle ${radius}px at ${center}px ${center}px, ${dotColor} 100%, transparent 100%)`,
      repeat: 'repeat',
      position: '0 0',
      size: `${size}px ${size}px`,
    });
  }

  /**
   * Update the background transformation (follow the canvas movement and scaling).
   * @param shift The offset of the canvas's movement.
   * @param zoom Current zoom level
   */
  updateTransform (shift: { x: number; y: number }, zoom: number): void {
    if (!this.container) {
      return;
    }

    const parentElement = this.container.parentElement;

    if (!parentElement) {
      return;
    }

    this.offsetX += Number.isFinite(shift.x) ? shift.x : 0;
    this.offsetY += Number.isFinite(shift.y) ? shift.y : 0;

    const bgZoom = this.calculateZoomCycle(zoom);

    const minSize = this.normalizePositive(this.config.minSize, BackgroundManager.DEFAULT_GRID_CONFIG.minSize);
    const baseSize = this.normalizePositive(this.config.baseSize, BackgroundManager.DEFAULT_GRID_CONFIG.baseSize);
    const newSize = Math.max(minSize, baseSize * bgZoom);

    parentElement.style.backgroundPosition = this.positionLayerCount > 1
      ? `${this.offsetX}px ${this.offsetY}px, ${this.offsetX + newSize / 2}px ${this.offsetY + newSize / 2}px`
      : `${this.offsetX}px ${this.offsetY}px`;
    parentElement.style.backgroundSize = `${newSize}px ${newSize}px`;
  }

  /**
   * Reset the background position and size.
   */
  reset (): void {
    this.offsetX = 0;
    this.offsetY = 0;

    if (!this.container) {
      return;
    }

    const parentElement = this.container.parentElement;

    if (!parentElement) {
      return;
    }

    parentElement.style.backgroundPosition = this.basePosition;
    parentElement.style.backgroundSize = this.baseSize;
  }

  /**
   * Clear the background style.
   * @param element Clear elements that have background styles.
   */
  private clearBackground (element: HTMLElement): void {
    element.style.removeProperty('background-color');
    element.style.removeProperty('background-image');
    element.style.removeProperty('background-repeat');
    element.style.removeProperty('background-position');
    element.style.removeProperty('background-size');
    this.basePosition = '';
    this.baseSize = '';
    this.positionLayerCount = 1;
    this.offsetX = 0;
    this.offsetY = 0;
  }

  /**
   * Write the full background style into the current host and record the reset baseline transformation.
   * @param preset Write the complete background style.
   */
  private applyBackground (preset: BackgroundPreset): boolean {
    const element = this.targetElement;

    if (!element) {
      return false;
    }
    this.clearBackground(element);
    element.style.backgroundColor = preset.color ?? '';
    element.style.backgroundImage = preset.image ?? '';
    element.style.backgroundRepeat = preset.repeat ?? '';
    element.style.backgroundPosition = preset.position ?? '';
    element.style.backgroundSize = preset.size ?? '';
    this.basePosition = element.style.backgroundPosition;
    this.baseSize = element.style.backgroundSize;
    this.positionLayerCount = (preset.position?.split(',').length ?? 1);

    return true;
  }

  /**
   * Return a finite positive configuration value, or use the safe default.
   * @param value The validated configuration value
   * @param fallback Use the fallback value when invalid.
   */
  private normalizePositive (value: number, fallback: number): number {
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  /**
   * Calculate the loop scaling ratio.
   * zoom when [1, 2) is [1, 2). bgZoom = zoom.
   * When zoom is in [2, 4), bgZoom = zoom / 2.
   * zoom within [0.5, 1) results in bgZoom = zoom / 0.5.
   * @param zoom Current zoom level
   * @returns Normalize to a single scaling cycle.
   */
  private calculateZoomCycle (zoom: number): number {
    const { zoomCycle } = this.config;

    if (!Number.isFinite(zoom) || zoom <= 0 || !Number.isFinite(zoomCycle) || zoomCycle <= 1) {
      return 1;
    }
    const logZoom = Math.log(zoom) / Math.log(zoomCycle);
    const power = Math.floor(logZoom);

    return zoom / Math.pow(zoomCycle, power);
  }
}
