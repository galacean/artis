import type { BaseState } from './base-state';
import type { StateGizmoBinding } from '../gizmo/gizmo-registry';
import type { GizmoTool, GizmoOwner } from '../../shared';

/** The stable identifier of the state; the official state uses `OfficialStateId`, and the extended state uses a business prefix string. */
export type StateId = OfficialStateId | (string & {})

/** Artis provides built-in interaction state identifiers. */
export enum OfficialStateId {
  /** Default selection and movement states. */
  MOVE = 'move',
  /** Hand state for panning the canvas. */
  HAND = 'hand',
  /** Drawing state for two-dimensional modeling. */
  SHAPE = 'shape',
  /** Drawing with a pen and node editing state. */
  PEN = 'pen',
  /** Image cropping status. */
  IMAGE_CUT = 'imageCut',
  /** Image extension status. */
  IMAGE_EXPAND = 'imageExpand',
  /** Image text editing state. */
  IMAGE_TEXT_EDIT = 'imageTextEdit',
  /** Image mask editing state. */
  IMAGE_MASK = 'imageMask',
  /** Element creation state. */
  ITEM_CREATE = 'itemCreate',
  /** Text editing state. */
  TEXT_EDIT = 'textEdit',
}

/** Declare the Gizmo binding set needed for the State. */
export type StateInteractionDefinition = {
  /** Register the Gizmo ID or factory in the order they are created. */
  readonly gizmos: readonly StateGizmoBinding[];
}

/**
 * Create a constructor contract for a State-specific GizmoTool.
 * @param owner The tool's Gizmo runtime context.
 */
export type StateGizmoToolConstructor = new (owner: GizmoOwner) => GizmoTool

/** Data emitted by the StateManager after a state transition completes. */
export type StateChangeEvent = {
  /** The initial state; it is empty for the first entry. */
  previousState: BaseState | undefined;
  /** The activity state after the transition is complete. */
  currentState: BaseState;
  /** Indicate the type of operation that triggered this transition. */
  transition: StateTransition;
  /** The business input parameter triggering this switch, which is passed through in its original form from the state entry point. */
  source?: Record<string, unknown>;
}

/** The StateManager supports state switching methods. */
export type StateTransition = 'set' | 'push' | 'pop' | 'replace'

/** The event and parameters contract emitted by the StateManager. */
export type StateManagerEventMap = {
  /** Status transition event. */
  stateChange: [event: StateChangeEvent];
  /** Register the status event. */
  stateRegistered: [stateId: StateId];
  /** Status logout event. */
  stateUnregistered: [stateId: StateId];
  /** Status replacement event. */
  stateReplaced: [stateId: StateId];
  /** Error event during the lifecycle state. */
  transitionError: [error: unknown, stateId: StateId, phase: StateLifecyclePhase];
}

/** The status lifecycle hook execution phase. */
export type StateLifecyclePhase = 'exit' | 'enter' | 'suspend' | 'resume' | 'ready' | 'notify'

/**
 * @internal
 * The internal bridge connects StateManager to Gizmo/ during runtime interaction.
 */
export type StateTransitionRuntime = {
  /** Prepare the explicit activation request; execute the same ID request, returning false to reject the switch, and do not replay. */
  prepareActivation?(state: BaseState, source?: Record<string, unknown>): boolean | void;
  /**
   * Activate the interaction runtime corresponding to the target state.
   * @param state The business state will become active.
   */
  apply(state: BaseState): void;
  /**
   * Reapply interaction to the current active state.
   * @param state Current activity state
   */
  reapply(state: BaseState): void;
  /**
   * Register state dependencies for the interactive runtime.
   * @param state New business status
   */
  registerState(state: BaseState): void;
  /**
   * Remove state dependencies from the interaction runtime.
   * @param state The business status that has been canceled.
   */
  unregisterState(state: BaseState): void;
}

/** Provides a navigation interface for querying and switching host states. */
export type StateNavigator = {
  /** Current activity state. */
  readonly activeState: BaseState;
  /**
   * Query the registered status.
   * @param stateId Target state ID
   */
  get(stateId: StateId): BaseState | undefined;
  /**
   * Switch to the target state and decide on `set`, `push`, or `pop` based on the state strategy.
   * @param stateId Target state ID
   * @param source The state parameter and event source; `shape` accepts primitives, `pen` accepts `mode` (create, edit, lasso).
   */
  activate(stateId: StateId, source?: Record<string, unknown>): void;
  /**
   * Suspend the current state and enter the target state.
   * @param stateId Temporary goal state ID
   * @param source Pass the business source to the event that triggers the state change.
   */
  push(stateId: StateId, source?: Record<string, unknown>): void;
  /**
   * Exit the current state and restore the top state of the stack.
   * @param source Pass the business source to the event that triggers the state change.
   */
  pop(source?: Record<string, unknown>): void;
}

/** Mapping of BaseState lifecycle events. */
export type BaseStateEventMap = {
  /** Enter stage event parameters. */
  enter: [];
  /** Event parameters for the exit phase. */
  exit: [];
  /** Parameters for the suspend phase event. */
  suspend: [];
  /** Event parameters during the recovery phase. */
  resume: [];
}
