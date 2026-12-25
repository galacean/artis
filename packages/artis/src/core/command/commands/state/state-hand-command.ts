import type { StateNavigator } from '../../../state';
import { StateSwitchCommand } from './state-switch-command-base';

/** The public parameter of `state.hand`. */
export type StateHandCommandInput = Record<string, never>

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type StateHandCommandArgs = { states: StateNavigator }

/**
 * Switch to hand-to-hand view mode without recording history.
 */
export class StateHandCommand extends StateSwitchCommand {
  override readonly commandId = 'state.hand';

  /**
   * Create a command to switch to the hand-to-hand mode.
   * @param args Provide the current interactive navigator.
   * @internal
   */
  constructor (args: StateHandCommandArgs) {
    super({ commandId: 'state.hand', stateId: 'hand', states: args.states });
  }
}
