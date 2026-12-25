import type { StateNavigator } from '../../../state';
import { StateSwitchCommand } from './state-switch-command-base';

/** The public parameter of `state.imageMask`. */
export type StateImageMaskCommandInput = Record<string, never>

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type StateImageMaskCommandArgs = { states: StateNavigator }

/**
 * Switch to the image mask state without writing to history.
 */
export class StateImageMaskCommand extends StateSwitchCommand {
  override readonly commandId = 'state.imageMask';

  /**
   * Create a command to switch to a fixed image mask state.
   * @param args Provide the current interactive navigator.
   * @internal
   */
  constructor (args: StateImageMaskCommandArgs) {
    super({ commandId: 'state.imageMask', stateId: 'imageMask', states: args.states });
  }
}
