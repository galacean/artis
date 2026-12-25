import type { StateNavigator } from '../../../state';
import { ItemCreateType } from '../../../../shared';
import { StateSwitchCommand } from './state-switch-command-base';

/** Public parameters for `state.itemCreate`. */
export type StateItemCreateCommandInput = {
  /** Create a type. */
  createType?: ItemCreateType;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type StateItemCreateCommandArgs = StateItemCreateCommandInput & {
  states: StateNavigator;
  /** Get the creation type before entering the creation state, which is used to restore the state upon exit. */
  getCreateType: () => ItemCreateType;
  /**
   * Set the element type used to create Gizmo.
   * @param value Enable the creation type
   */
  setCreateType: (value: ItemCreateType) => void;
}

/**
 * Configure the element type and switch to the interactive creation state without history.
 */
export class StateItemCreateCommand extends StateSwitchCommand {
  override readonly commandId = 'state.itemCreate';

  private readonly createType: ItemCreateType;
  private readonly prevCreateType: ItemCreateType;
  private readonly setCreateType: (value: ItemCreateType) => void;

  /**
   * Initialize the command for creating a state transition, snap the current creation type for restoration when exiting.
   * @param args Status navigator, create type read/write callbacks, and optional target type.
   * @internal
   */
  constructor (args: StateItemCreateCommandArgs) {
    super({
      commandId: 'state.itemCreate',
      stateId: 'itemCreate',
      states: args.states,
      source: { createType: args.createType ?? ItemCreateType.FRAME },
    });
    this.createType = args.createType ?? ItemCreateType.FRAME;
    this.setCreateType = args.setCreateType;
    this.prevCreateType = args.getCreateType();
    this.params = { ...this.params, createType: this.createType };
  }

  /** Enter itemCreate state and set gizmo createType. */
  override execute (): void {
    this.setCreateType(this.createType);
    super.execute();
  }

  /** Exit: return to the previous state and restore gizmo createType. */
  override undo (): void {
    this.setCreateType(this.prevCreateType);
    super.undo();
  }
}
