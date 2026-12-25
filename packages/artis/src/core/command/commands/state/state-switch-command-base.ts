import type { Command } from '../../types';
import type { StateId, StateNavigator } from '../../../state';
import type { ShapePrimitive } from '../../../../shared';
import type { PenEditingMode } from '../../../types/item-property';

/** The public parameter of `state.shape`. */
export type StateShapeCommandInput = { primitive?: ShapePrimitive };

/** The public parameter of `state.pen`. */
export type StatePenCommandInput = { mode?: PenEditingMode };

/**
 * Provide a public implementation for command to switch between interactive state without writing to history.
 */
export class StateSwitchCommand implements Command {
  readonly commandId: string;
  readonly syncSource = 'skip';
  readonly id: string;
  readonly isHistorical = false;
  /** Mutable: Command.params allows subclasses to add createType and other fields after super. */
  params: Record<string, unknown>;

  protected readonly stateId: StateId;
  protected readonly states: StateNavigator;
  protected readonly source?: Record<string, unknown>;
  /** Construct the prior state ID for the snapshot, to be used for undoing the changes. */
  protected readonly prevStateId: StateId;

  /**
   * Initialize the state transition command and snap the current state before any activated side effects.
   * @param args Command ID, Target State, Navigator, and Optional Activation Source
   * @internal
   */
  constructor (args: { commandId: string; stateId: StateId; states: StateNavigator; source?: Record<string, unknown> }) {
    this.commandId = args.commandId;
    this.id = `${args.commandId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.stateId = args.stateId;
    this.states = args.states;
    this.source = args.source;
    this.prevStateId = this.states.activeState.id;
    this.params = { stateId: this.stateId, prevStateId: this.prevStateId };
  }

  /** Cut to target state */
  execute (): void {
    this.states.activate(this.stateId, this.source);
  }

  /** Go back to the previous state */
  undo (): void {
    this.states.activate(this.prevStateId);
  }

  /** Re-enable the target state; reuse `execute` to retain subclass-specific configuration. */
  redo (): void {
    this.execute();
  }

  /** Mark interaction-state transitions as non-replayable to keep transient UI state out of data reproduction. */
  serializeReplay (): { args: Record<string, unknown>; replayable: false } {
    return { args: {}, replayable: false };
  }
}
