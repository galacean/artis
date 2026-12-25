import type { StateNavigator } from '../../../state';
import { StateSwitchCommand } from './state-switch-command-base';

/** The public parameter of `state.imageTextEdit`. */
export type StateImageTextEditCommandInput = Record<string, never>

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type StateImageTextEditCommandArgs = { states: StateNavigator }

/**
 * Switch to the image and text editor mode without adding to the history.
 */
export class StateImageTextEditCommand extends StateSwitchCommand {
  override readonly commandId = 'state.imageTextEdit';

  /**
   * Create a command that always switches to image/text editing mode.
   * @param args Provide the current interactive navigator.
   * @internal
   */
  constructor (args: StateImageTextEditCommandArgs) {
    super({ commandId: 'state.imageTextEdit', stateId: 'imageTextEdit', states: args.states });
  }
}
