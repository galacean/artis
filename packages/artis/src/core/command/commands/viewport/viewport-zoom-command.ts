import type { Vector2 } from '../../../../shared';
import type { Command } from '../../types';

/** The public parameter of `viewport.zoom`. */
export type ViewportZoomCommandInput = {
  /** Scale increment. */
  zoomDelta: number;
  /** Center point. */
  center?: Vector2;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ViewportZoomCommandArgs = ViewportZoomCommandInput & {
  center: Vector2;
  /**
   * Scale around specified viewport coordinates.
   * @param zoomDelta Scale increment
   * @param center Set the viewport coordinates of the center of the zoom.
   */
  applyZoom: (zoomDelta: number, center: Vector2) => void;
}

/**
 * The command to center the view around a specified center point without writing to history.
 */
export class ViewportZoomCommand implements Command {
  readonly id: string;
  readonly commandId = 'viewport.zoom';
  readonly syncSource = 'skip';
  /** Do not enter History: viewport zooming is not an editing action */
  readonly isHistorical = false;

  private zoomDelta: number;
  private center: Vector2;
  private applyZoom: (zoomDelta: number, center: Vector2) => void;

  /**
   * Initialize the view zoom command.
   * @param args The command parameters (zoomDelta, center, the zoom callback `applyZoom`),
   * @internal
   */
  constructor (args: ViewportZoomCommandArgs) {
    this.id = `viewport.zoom_${Date.now()}`;
    this.zoomDelta = args.zoomDelta;
    this.center = args.center;
    this.applyZoom = args.applyZoom;
  }

  /** Zoom in or out from a specified center point. */
  execute (): void {
    this.applyZoom(this.zoomDelta, this.center);
  }

  /** Empty operation: viewport manipulation does not require undo. */
  undo (): void { /* Viewport operations do not require revocation. */ }

  /** Empty operation: No viewport reflow is needed. */
  redo (): void { /* Viewport operations do not need to be redone. */ }
}
