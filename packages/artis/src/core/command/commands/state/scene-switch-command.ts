import type { Command } from '../../types';

/** The public parameters of `scene.switch`. */
export type SceneSwitchCommandInput = {
  /** Target hierarchy index. */
  targetIndex: number;
}

/**
 * @internal
 * Internal parameters and asynchronous scene switch callback.
 */
export type SceneSwitchCommandArgs = SceneSwitchCommandInput & {
  /** Switch to the previous scene index. */
  previousIndex: number;
  /**
   * Execute an asynchronous scene transition.
   * @param index Activate the scene index
   */
  applySwitchScene: (index: number) => Promise<void>;
}

/**
 * Support for undoable commands to switch between scenes in shared history.
 */
export class SceneSwitchCommand implements Command {
  readonly id: string;
  readonly commandId = 'scene.switch';
  readonly syncSource = 'skip';
  readonly completionKind = 'navigation';
  readonly deferHistoryUntilCompletion = true;
  completion: Promise<void> = Promise.resolve();

  private args: SceneSwitchCommandArgs;

  /**
   * Construct a command for scene transitions, caching transition parameters and callbacks.
   * @param args Command parameters (including target/scene index and applySwitchScene callback)
   * @internal
   */
  constructor (args: SceneSwitchCommandArgs) {
    this.id = `scene.switch_${Date.now()}`;
    this.args = args;
  }

  /** Asynchronously switch to the target scene and expose the signal for transaction completion. */
  execute (): void {
    this.completion = this.args.applySwitchScene(this.args.targetIndex);
  }

  /** Asynchronously roll back to the previous scene and refresh the transaction completion signal. */
  undo (): void {
    this.completion = this.args.applySwitchScene(this.args.previousIndex);
  }

  /** Switch to the target scene. */
  redo (): void {
    this.execute();
  }
}
