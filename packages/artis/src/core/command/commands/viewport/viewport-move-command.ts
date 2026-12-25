import type { Command } from '../../types';

/** Public parameters of `viewport.move` */
export type ViewportMoveCommandInput = {
  /** Horizontal displacement increment. */
  deltaX: number;
  /** Vertical displacement increment. */
  deltaY: number;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type ViewportMoveCommandArgs = ViewportMoveCommandInput & {
  /**
   * Translate the view by a delta in viewport coordinates.
   * @param dx Horizontal delta
   * @param dy Vertical delta
   */
  applyMove: (dx: number, dy: number) => void;
}

/**
 * Command translating the viewport without writing history.
 */
export class ViewportMoveCommand implements Command {
  readonly id: string;
  readonly commandId = 'viewport.move';
  readonly syncSource = 'skip';
  /** Do not enter History: viewport scrolling without editing action */
  readonly isHistorical = false;

  private deltaX: number;
  private deltaY: number;
  private applyMove: (dx: number, dy: number) => void;

  /**
   * Initialize the view translation command.
   * @param args Command parameters (deltaX, deltaY, translation callback applyMove)
   * @internal
   */
  constructor (args: ViewportMoveCommandArgs) {
    this.id = `viewport.move_${Date.now()}`;
    this.deltaX = args.deltaX;
    this.deltaY = args.deltaY;
    this.applyMove = args.applyMove;
  }

  /** Translate the view by delta. */
  execute (): void {
    this.applyMove(this.deltaX, this.deltaY);
  }

  /** Empty operation: viewport manipulation does not require undo. */
  undo (): void { /* Viewport operations do not require revocation. */ }

  /** Empty operation: No viewport reflow is needed. */
  redo (): void { /* Viewport operations do not need to be redone. */ }
}
