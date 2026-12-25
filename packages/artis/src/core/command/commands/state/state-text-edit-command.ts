import { StateSwitchCommand } from './state-switch-command-base';
import type { StateNavigator } from '../../../state';

/** @internal */
export type StateTextEditCommandArgs = StateTextEditCommandInput & {
  /** Status navigator. */
  states: StateNavigator;
}

/** The public parameter of `state.textEdit`. */
export type StateTextEditCommandInput = {
  /** The ID of the editable text element. */
  itemId: string;
  /** Does the editor select all text when entering edit mode? */
  selectAll?: boolean;
}

/**
 * Switch to the editing state of the specified text element.
 */
export class StateTextEditCommand extends StateSwitchCommand {
  override readonly commandId = 'state.textEdit';
  /** Create a command for switching between text editing states.
   * @param args The text editing parameters and state are dependent.
   * @internal
   */
  constructor (args: StateTextEditCommandArgs) {
    super({ commandId: 'state.textEdit', stateId: 'textEdit', states: args.states, source: { itemId: args.itemId, selectAll: args.selectAll ?? false } });
    this.params = { itemId: args.itemId, selectAll: args.selectAll ?? false };
  }
}
