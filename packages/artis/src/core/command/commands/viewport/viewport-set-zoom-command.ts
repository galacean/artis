import { Vector2 } from '../../../../shared';
import type { Command } from '../../types';

/** @internal */
export type ViewportSetZoomCommandArgs = ViewportSetZoomCommandInput & {
  /** Execute the callback for viewport scaling. */
  applyZoom: (zoom: number, center?: Vector2) => void;
}

/** The public parameter of `viewport.setZoom`. */
export type ViewportSetZoomCommandInput = {
  /** Set the absolute scaling value. */
  zoom: number;
  /** optional center coordinate for zooming. */
  center?: [number, number];
}

/**
 * Set the viewport zoom to a specified value, supporting a specified zoom center.
 */
export class ViewportSetZoomCommand implements Command {
  readonly id = `viewport.setZoom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  readonly commandId = 'viewport.setZoom';
  readonly syncSource = 'skip';
  readonly isHistorical = false;
  readonly params: Record<string, unknown>;
  /** Create an absolute zoom command that does not enter the History.
   * @param args Scale parameters and view callback
   * @internal
   */
  constructor (private readonly args: ViewportSetZoomCommandArgs) {
    if (!Number.isFinite(args.zoom) || args.zoom <= 0) {
      throw new Error('[Artis] viewport.setZoom 参数 zoom 必须为正数');
    }
    if (args.center && (!Number.isFinite(args.center[0]) || !Number.isFinite(args.center[1]))) {
      throw new Error('[Artis] viewport.setZoom center 必须为有限数值');
    }
    this.params = { zoom: args.zoom, center: args.center };
  }
  /** Apply absolute scaling values. */
  execute (): void {
    this.args.applyZoom(this.args.zoom, this.args.center ? new Vector2(...this.args.center) : undefined);
  }
  /** The viewport operation does not trigger a revert operation. */
  undo (): void { /** empty */ }
  /** Reapply the absolute scaling value. */
  redo (): void {
    this.execute();
  }
  /** mark viewport operations as non-persistent replay. */
  serializeReplay (): { args: Record<string, never>; replayable: false } {
    return { args: {}, replayable: false };
  }
}
