import type { StateNavigator } from '../../../state';
import { StateSwitchCommand } from './state-switch-command-base';

/** The public parameter for `state.imageExpand`. */
export type StateImageExpandCommandInput = Record<string, never>

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type StateImageExpandCommandArgs = { states: StateNavigator }

/**
 * Switch to image border mode without writing to history.
 */
export class StateImageExpandCommand extends StateSwitchCommand {
  override readonly commandId = 'state.imageExpand';

  /**
   * Create a command to switch to an image border mode.
   * @param args Provide the current interactive navigator.
   * @internal
   */
  constructor (args: StateImageExpandCommandArgs) {
    super({ commandId: 'state.imageExpand', stateId: 'imageExpand', states: args.states });
  }
}
