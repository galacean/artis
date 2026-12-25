import type { StateNavigator } from '../../../state';
import { StateSwitchCommand } from './state-switch-command-base';

/** The public parameter of `state.imageCut`. */
export type StateImageCutCommandInput = Record<string, never>

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type StateImageCutCommandArgs = { states: StateNavigator }

/**
 * Switch to image cropping mode without writing to history.
 */
export class StateImageCutCommand extends StateSwitchCommand {
  override readonly commandId = 'state.imageCut';

  /**
   * Create a command to switch to a fixed mode and a cropping mode.
   * @param args Provide the current interactive navigator.
   * @internal
   */
  constructor (args: StateImageCutCommandArgs) {
    super({ commandId: 'state.imageCut', stateId: 'imageCut', states: args.states });
  }
}
