import type { Box2 } from '../../../../shared';
import type { ViewportFitShiftParam } from '../../../types';
import type { Command } from '../../types';

/** The public parameters of `viewport.fitToBox`. */
export type ViewportFitToBoxCommandInput = {
  /** Element bounding box. */
  box?: Box2;
  /** Viewport Fitting Offset Parameter */
  shiftParam?: ViewportFitShiftParam;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ViewportFitToBoxCommandArgs = ViewportFitToBoxCommandInput & {
  /**
   * Adapt the specified bounding box to the viewport.
   * @param box The target content box; the default behavior is determined by the caller.
   * @param shiftParam Viewport Adaptation Offset Configuration
   */
  applyFitToBox: (box?: Box2, shiftParam?: ViewportFitShiftParam) => void;
}

/**
 * The command to adapt the viewport to a specified bounding box without writing to history.
 */
export class ViewportFitToBoxCommand implements Command {
  readonly id: string;
  readonly commandId = 'viewport.fitToBox';
  readonly syncSource = 'skip';
  /** Do not enter History: viewport adaptation for non-editing actions */
  readonly isHistorical = false;

  private box: Box2 | undefined;
  private shiftParam?: ViewportFitShiftParam;
  private applyFitToBox: ViewportFitToBoxCommandArgs['applyFitToBox'];

  /**
   * Initialize view adaptation command
   * @param args Parameters (box, shiftParam, applyFitToBox)
   * @internal
   */
  constructor (args: ViewportFitToBoxCommandArgs) {
    this.id = `viewport.fitToBox_${Date.now()}`;
    this.box = args.box;
    this.shiftParam = args.shiftParam;
    this.applyFitToBox = args.applyFitToBox;
  }

  /** Make the target content box fully display within the container. */
  execute (): void {
    this.applyFitToBox(this.box, this.shiftParam);
  }

  /** Empty operation: viewport manipulation does not require undo. */
  undo (): void { /* Viewport operations do not require revocation. */ }

  /** Empty operation: No viewport reflow is needed. */
  redo (): void { /* Viewport operations do not need to be redone. */ }
}
