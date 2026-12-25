import type { StateNavigator } from '../../../state';
import { StateSwitchCommand } from './state-switch-command-base';

/** Public parameters of `state.move`. */
export type StateMoveCommandInput = Record<string, never>

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type StateMoveCommandArgs = { states: StateNavigator }

/**
 * Switch to the default move selection state without writing to history.
 */
export class StateMoveCommand extends StateSwitchCommand {
  override readonly commandId = 'state.move';

  /**
   * Create a command to switch to a default dynamic state.
   * @param args Provide the current interactive navigator.
   * @internal
   */
  constructor (args: StateMoveCommandArgs) {
    super({ commandId: 'state.move', stateId: 'move', states: args.states });
  }
}
