import type { ItemCreateType } from '../../../../shared';
import type { BaseArtisEvents } from '../../../types/artis-events';
import { OfficialStateId } from '../../../state';
import type { StateId } from '../../../state';
import type { Command } from '../../types';
import type { StateItemCreateCommand } from './state-item-create-command';
import type { StateMoveCommand } from './state-move-command';

/**
 * The reason for canceling the interaction to create the session.
 */
type ItemCreateSessionCancelReason = 'tool-switch' | 'explicit' | 'dispose'

/** The final result of the interaction to create a session is returned by `state.itemCreateSession`. */
export type ItemCreateSessionResult =
  | { status: 'created'; itemId: string }
  | { status: 'cancelled'; reason: ItemCreateSessionCancelReason }

/** Public parameters for `state.itemCreateSession`. */
export type StateItemCreateSessionCommandInput = {
  /** The type of the created element. */
  createType: ItemCreateType;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type StateItemCreateSessionCommandArgs = StateItemCreateSessionCommandInput & {
  /** Create an exclusive activity slot that is created when an instance of the command registration is created, without bearing business logic. */
  scope: { active?: StateItemCreateSessionCommand };
  /**
   * Subscribe to the `complete` event of the element and return the function to unsubscribe.
   * @param listener Register an event listener for the element type and the result ID.
   */
  subscribeItemCreated: (
    listener: (info: Pick<BaseArtisEvents['item.create'][0], 'type' | 'id'>) => void,
  ) => () => void;
  /**
   * Subscribe to changes in the interaction state and return the function to unsubscribe.
   * @param listener Listen to the listener for the ID of the state after switching.
   */
  subscribeStateChange: (listener: (stateId: StateId) => void) => () => void;
  /**
   * Subscribe to the host instance's destruction event and return the function to unsubscribe.
   * @param listener Cleanup callback executed when an instance is destroyed.
   */
  subscribeDispose: (listener: () => void) => () => void;
  createStateCommand: StateItemCreateCommand;
  moveStateCommand: StateMoveCommand;
}

/**
 * Manage element creation state, matching results, and canceling/cleaning non-history sessions.
 */
export class StateItemCreateSessionCommand implements Command {
  readonly id: string;
  readonly commandId = 'state.itemCreateSession';
  readonly syncSource = 'skip';
  readonly completionKind = 'interaction';
  readonly isHistorical = false;
  readonly params: Record<string, unknown>;
  result!: Promise<ItemCreateSessionResult>;
  completion: Promise<void> = Promise.resolve();

  private readonly createType: ItemCreateType;
  private readonly scope: StateItemCreateSessionCommandArgs['scope'];
  private readonly subscribeItemCreated: StateItemCreateSessionCommandArgs['subscribeItemCreated'];
  private readonly subscribeStateChange: StateItemCreateSessionCommandArgs['subscribeStateChange'];
  private readonly subscribeDispose: StateItemCreateSessionCommandArgs['subscribeDispose'];
  private readonly createStateCommand: StateItemCreateCommand;
  private readonly moveStateCommand: StateMoveCommand;
  private readonly disposers: (() => void)[] = [];
  private settled = true;
  private resolveResult?: (result: ItemCreateSessionResult) => void;
  private _createdId?: string;

  /**
   * Create an exclusive activity slot, event subscription, and state transition command for assembly interaction.
   * @param args Create type, instance activity slots, events, and state dependencies.
   * @internal
   */
  constructor (args: StateItemCreateSessionCommandArgs) {
    this.id = `state.itemCreateSession_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.createType = args.createType;
    this.scope = args.scope;
    this.subscribeItemCreated = args.subscribeItemCreated;
    this.subscribeStateChange = args.subscribeStateChange;
    this.subscribeDispose = args.subscribeDispose;
    this.createStateCommand = args.createStateCommand;
    this.moveStateCommand = args.moveStateCommand;
    this.params = { createType: this.createType };
  }

  /** Cancel the existing request for the same instance, subscribe to all termination signals first, and then enter the creation state. */
  execute (): void {
    this.scope.active?.cancel();
    this.scope.active = this;
    this._createdId = undefined;
    this.settled = false;
    this.result = new Promise<ItemCreateSessionResult>(resolve => {
      this.resolveResult = resolve;
    });
    this.completion = this.result.then(() => undefined);

    try {
      this.disposers.push(
        this.subscribeItemCreated(info => {
          if (info.type === this.createType) {
            this.settleCreated(info.id);
          }
        }),
        this.subscribeStateChange(stateId => {
          if (stateId !== OfficialStateId.ITEM_CREATE) {
            this.settleCancelled('tool-switch', false);
          }
        }),
        this.subscribeDispose(() => {
          this.settleCancelled('dispose', false);
        }),
      );
      this.createStateCommand.execute();
    } catch (error) {
      this.settleCancelled('explicit', false);
      throw error;
    }
  }

  /** The undo of non-history commands is equivalent to explicitly canceling the current request. */
  undo (): void {
    this.cancel();
  }

  /** Reissue a new interaction creation request. */
  redo (): void {
    this.execute();
  }

  /** The result and completion will be settled after the cancellation, and no pending Promise will be left. */
  cancel (): void {
    this.settleCancelled('explicit', true);
  }

  /** mark that the session creation is not serializable to prevent replay attacks triggered by real-time user interaction. */
  serializeReplay (): { args: Record<string, unknown>; replayable: false } {
    return { args: {}, replayable: false };
  }

  /** Exposing the ID of the created type element after it is matched. */
  get createdId (): string | undefined {
    return this._createdId;
  }

  /** Ensure that this result interface is consistent with the results of other Commands. */
  get createdIds (): string[] {
    return this._createdId === undefined ? [] : [this._createdId];
  }

  /**
   * Create the result of the settlement match, unsubscribe from the subscription, and return the mobile state.
   * @param itemId The ID of the created element in the current session.
   */
  private settleCreated (itemId: string): void {
    if (this.settled || this.scope.active !== this) {
      return;
    }
    const resolve = this.resolveResult;

    this._createdId = itemId;
    this.cleanup();
    try {
      this.moveStateCommand.execute();
    } finally {
      resolve?.({ status: 'created', itemId });
      this.resolveResult = undefined;
    }
  }

  /**
   * Clear the settlement cancellation result and clean the session. Return the move state as needed.
   * @param reason The reason for the current session cancellation.
   * @param deactivate Is the user actively reverting to the moving state.
   */
  private settleCancelled (
    reason: ItemCreateSessionCancelReason,
    deactivate: boolean,
  ): void {
    if (this.settled || this.scope.active !== this) {
      return;
    }
    const resolve = this.resolveResult;

    this.cleanup();
    try {
      if (deactivate) {
        this.moveStateCommand.execute();
      }
    } finally {
      resolve?.({ status: 'cancelled', reason });
      this.resolveResult = undefined;
    }
  }

  /** Set the session to settled, release the activity slot, and unregister all event listeners. */
  private cleanup (): void {
    this.settled = true;
    if (this.scope.active === this) {
      this.scope.active = undefined;
    }
    for (const dispose of this.disposers.splice(0)) {
      dispose();
    }
  }
}
