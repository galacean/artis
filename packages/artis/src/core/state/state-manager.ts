import { EventEmitter } from '../../shared';
import type { BaseState } from './base-state';
import { MoveState } from './presets';
import type {
  StateId,
  StateNavigator,
  StateTransition,
  StateLifecyclePhase,
  StateManagerEventMap,
  StateTransitionRuntime,
} from './types';
import type {
  GizmoRegistry,
  GizmoRegistrationId,
  RegisteredGizmoFactory,
} from '../gizmo/gizmo-registry';

/** Provide lifecycle callbacks for un-injected runtime scenarios without side effects. */
const noop = (): void => undefined;
const NOOP_RUNTIME: StateTransitionRuntime = {
  apply: noop,
  reapply: noop,
  registerState: noop,
  unregisterState: noop,
};

/**
 * @internal
 * The internal runtime configuration options for the StateManager; use `artis.states` for business code.
 */
export type StateManagerOptions = {
  readonly runtime?: StateTransitionRuntime;
  readonly gizmos?: GizmoRegistry;
  /**
   * Prepare external dependencies before writing to the registry and return the corresponding cleanup function.
   * @param state The preparation state
   */
  readonly prepareState?: (state: BaseState) => (() => void) | undefined;
}

/** A State and Gizmo factory that requires atomic registration and release. */
export type StateBundleRegistration = {
  /** The optional Gizmo registration ID should match the factory. */
  readonly gizmos?: readonly (readonly [GizmoRegistrationId, RegisteredGizmoFactory])[];
  /** The instance to register. */
  readonly states: readonly BaseState[];
}

/** The release handle returned after the state bundle registration succeeds. */
export type StateBundleHandle = {
  /** Do not release bundle state when the activity or suspend state exists. */
  dispose(): void;
}

/** Manage business status registration and state transitions. */
export class StateManager extends EventEmitter<StateManagerEventMap> implements StateNavigator {
  private readonly states = new Map<StateId, BaseState>();
  private readonly stateStack: BaseState[] = [];
  private readonly stateCleanups = new Map<BaseState, () => void>();
  private readonly runtime: StateTransitionRuntime;
  private readonly gizmos: GizmoRegistry | undefined;
  private readonly prepareState: StateManagerOptions['prepareState'];
  private _activeState: BaseState = new MoveState();
  private transitioning = false;

  /**
   * @internal
   * Create a state registry and a navigator.
   * @param options optional interaction runtime, Gizmo registry, and state preparation hooks
   * Create an instance of Artis; for business extensions, use `artis.states`.
   */
  constructor (options: StateManagerOptions = {}) {
    super();
    this.runtime = options.runtime ?? NOOP_RUNTIME;
    this.gizmos = options.gizmos;
    this.prepareState = options.prepareState;
  }

  /** Current activity state. */
  get activeState (): BaseState {
    return this._activeState;
  }

  /** Does the stack contain a recoverable state? */
  get hasSuspendedState (): boolean {
    return this.stateStack.length > 0;
  }

  /**
   * Query the registered status.
   * @param stateId Target state ID
   */
  get (stateId: StateId): BaseState | undefined {
    return this.states.get(stateId);
  }

  /** Return a snapshot of the state in the order of registration. */
  getAll (): readonly BaseState[] {
    return [...this.states.values()];
  }

  /**
   * Atomically register state and runtime dependencies; rollback runtime registration on prepare failure.
   * @param state Pending registration state
   */
  register (state: BaseState): void {
    if (this.states.has(state.id)) {
      throw new Error(`[StateManager] State "${state.id}" is already registered.`);
    }
    this.runtime.registerState(state);
    try {
      this.prepareAndStore(state);
    } catch (error) {
      this.runtime.unregisterState(state);
      throw error;
    }
    if (this._activeState.id === state.id) {
      this._activeState = state;
    }
    this.emitRegistryEvent('stateRegistered', state.id);
  }

  /**
   * Create an atomic registration of a Gizmo with a state, and return the handle to the entire bundle after it is released in reverse order.
   * @param registration The Gizmo factory and state instance within the bundle.
   */
  registerBundle (registration: StateBundleRegistration): StateBundleHandle {
    // 1. Validate dependencies, bundle duplicates, and global ID conflicts before introducing side effects.
    if (!this.gizmos && (registration.gizmos?.length ?? 0) > 0) {
      throw new Error('[StateManager] GizmoRegistry is required for bundle registration.');
    }
    const gizmoIds = registration.gizmos?.map(([id]) => id) ?? [];

    if (new Set(gizmoIds).size !== gizmoIds.length) {
      throw new Error('[StateManager] Bundle contains duplicate Gizmo IDs.');
    }
    const stateIds = registration.states.map(state => state.id);

    if (new Set(stateIds).size !== stateIds.length) {
      throw new Error('[StateManager] Bundle contains duplicate State IDs.');
    }
    for (const id of gizmoIds) {
      if (this.gizmos?.has(id) === true) {
        throw new Error(`[GizmoRegistry] Gizmo "${id}" is already registered.`);
      }
    }
    for (const id of stateIds) {
      if (this.states.has(id) || this._activeState.id === id) {
        throw new Error(`[StateManager] State "${id}" is already registered.`);
      }
    }

    // 2. Register Gizmo and state sequentially; rollback to the previous step in the order they were submitted on failure.
    const registeredGizmos: GizmoRegistrationId[] = [];
    const registeredStates: BaseState[] = [];

    try {
      for (const [id, factory] of registration.gizmos ?? []) {
        this.gizmos!.register(id, factory);
        registeredGizmos.push(id);
      }
      for (const state of registration.states) {
        this.register(state);
        registeredStates.push(state);
      }
    } catch (error) {
      for (const state of registeredStates.reverse()) {
        this.unregister(state.id);
      }
      for (const id of registeredGizmos.reverse()) {
        this.gizmos!.unregister(id);
      }
      throw error;
    }

    // 3. Return a handle that is idempotent and releases the bundle only if the bundle is not in an active or suspended state.
    let disposed = false;

    return {
      /** Unregister the state and Gizmo from the bundle. */
      dispose: () => {
        if (disposed) {
          return;
        }
        for (const state of registeredStates) {
          if (this._activeState === state || this.stateStack.includes(state)) {
            throw new Error(`[StateManager] State "${state.id}" must be inactive before bundle disposal.`);
          }
        }
        for (const state of [...registeredStates].reverse()) {
          this.unregister(state.id);
        }
        for (const id of [...registeredGizmos].reverse()) {
          this.gizmos!.unregister(id);
        }
        disposed = true;
      },
    };
  }

  /**
   * Create a new instance with the same ID and complete the lifecycle transition when the target activity is triggered.
   * @param state The instance of the replaced state.
   * @param source Pass the business source to the event that triggers the state change.
   */
  replace (state: BaseState, source?: Record<string, unknown>): void {
    const previous = this.states.get(state.id);

    if (!previous) {
      throw new Error(`[StateManager] State "${state.id}" is not registered.`);
    }
    if (this.stateStack.includes(previous)) {
      throw new Error(`[StateManager] Suspended State "${state.id}" cannot be replaced.`);
    }

    let cleanup: (() => void) | undefined;
    let shouldRestoreRuntime = false;

    try {
      this.runtime.registerState(state);
      cleanup = this.prepareState?.(state);
      if (this._activeState === previous) {
        this.beginTransition();
        shouldRestoreRuntime = true;
        this.runtime.apply(state);
        this.invoke(previous, 'exit');
        this.storeReplacement(state, cleanup);
        this._activeState = state;
        this.invoke(state, 'enter');
        this.invoke(state, 'ready');
        this.emitStateChange(previous, state, 'replace', source);
      } else {
        this.storeReplacement(state, cleanup);
      }
    } catch (error) {
      const rollbackErrors: unknown[] = [];

      if (shouldRestoreRuntime) {
        try {
          this.runtime.reapply(previous);
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      }
      try {
        cleanup?.();
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
      try {
        this.runtime.unregisterState(state);
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
      if (rollbackErrors.length > 0) {
        throw new AggregateError([error, ...rollbackErrors], `[StateManager] Failed to replace State "${state.id}" and roll back the candidate.`, { cause: error });
      }
      throw error;
    } finally {
      this.transitioning = false;
    }

    const previousCleanup = this.stateCleanups.get(previous);

    this.stateCleanups.delete(previous);
    try {
      previousCleanup?.();
    } catch (error) {
      this.reportTransitionError(error, previous.id, 'notify');
    }
    try {
      this.runtime.unregisterState(previous);
    } catch (error) {
      this.reportTransitionError(error, previous.id, 'notify');
    }
    this.emitRegistryEvent('stateReplaced', state.id);
  }

  /**
   * Dispose of inactive, suspended, and prepared resources.
   * @param stateId ID for the pending deletion state
   */
  unregister (stateId: StateId): boolean {
    const state = this.states.get(stateId);

    if (!state || this._activeState === state || this.stateStack.includes(state)) {
      return false;
    }
    this.removeStoredState(state);
    this.runtime.unregisterState(state);
    this.emitRegistryEvent('stateUnregistered', stateId);

    return true;
  }

  /**
   * Activate the target state and choose to switch directly, suspend, or restore based on the current state strategy.
   * @param stateId Target state ID
   * @param source The state parameter and event source; `shape` accepts primitives, `pen` accepts `mode` (create, edit, lasso).
   */
  activate (stateId: StateId, source?: Record<string, unknown>): void {
    const requested = this.states.get(stateId) ?? (this._activeState.id === stateId ? this._activeState : undefined);

    if (requested && this.runtime.prepareActivation) {
      this.beginTransition();
      try {
        if (this.runtime.prepareActivation(requested, source) === false) {
          return;
        }
      } finally {
        this.transitioning = false;
      }
    }
    if (this._activeState.id === stateId) {
      return;
    }
    if (this._activeState.shouldSuspendFor(stateId)) {
      this.push(stateId, source);

      return;
    }
    const suspended = this.stateStack.at(-1);

    if (suspended?.shouldResumeFor(stateId) === true) {
      this.pop(source);

      return;
    }
    const target = this.states.get(stateId);

    if (!target) {
      console.warn(`[StateManager] State "${stateId}" is not registered.`);

      return;
    }
    const previous = this._activeState;

    this.runTransition(target, () => {
      for (const suspended of this.stateStack.splice(0).reverse()) {
        this.invoke(suspended, 'exit');
      }
      this.invoke(previous, 'exit');
      this._activeState = target;
      this.invoke(target, 'enter');
    }, previous, 'set', source);
  }

  /**
   * Suspend the current state and enter the target state, which is not in the stack.
   * @param stateId Temporary goal state ID
   * @param source Pass the business source to the event that triggers the state change.
   */
  push (stateId: StateId, source?: Record<string, unknown>): void {
    const target = this.states.get(stateId);

    if (!target || this._activeState.id === stateId || this.stateStack.includes(target)) {
      return;
    }
    const previous = this._activeState;

    this.runTransition(target, () => {
      this.invoke(previous, 'suspend');
      this.stateStack.push(previous);
      this._activeState = target;
      this.invoke(target, 'enter');
    }, previous, 'push', source);
  }

  /**
   * Exit the current state and restore the top of the suspended stack.
   * @param source Pass the business source to the event that triggers the state change.
   */
  pop (source?: Record<string, unknown>): void {
    const target = this.stateStack.at(-1);

    if (!target) {
      return;
    }
    const previous = this._activeState;

    this.runTransition(target, () => {
      this.stateStack.pop();
      this.invoke(previous, 'exit');
      this._activeState = target;
      this.invoke(target, 'resume');
    }, previous, 'pop', source);
  }

  /** Reapply the interactive runtime with the current state and trigger the Tool readiness hook. */
  reapply (): void {
    this.runtime.reapply(this._activeState);
    this.invoke(this._activeState, 'ready');
  }

  /**
   * Apply runtime, commit state relationship, and emit change events within the retry boundary.
   * @param target Target state
   * @param updateState The callback is related to the relationship between the activity status and the suspended stack.
   * @param previous Switch the activity state before proceeding.
   * @param transition Switch type
   * @param source Pass the business source to the event that triggers the state change.
   */
  private runTransition (
    target: BaseState,
    updateState: () => void,
    previous: BaseState,
    transition: StateTransition,
    source?: Record<string, unknown>,
  ): void {
    this.beginTransition();
    const stackSnapshot = [...this.stateStack];

    try {
      this.runtime.apply(target);
      updateState();
      this.invoke(target, 'ready');
      this.emitStateChange(previous, target, transition, source);
    } catch (error) {
      this._activeState = previous;
      this.stateStack.splice(0, this.stateStack.length, ...stackSnapshot);
      try {
        this.runtime.reapply(previous);
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          `[StateManager] Failed to transition to State "${target.id}" and restore State "${previous.id}".`,
          { cause: rollbackError },
        );
      }
      throw error;
    } finally {
      this.transitioning = false;
    }
  }

  /** Enter the critical section and reject nested state transitions. */
  private beginTransition (): void {
    if (this.transitioning) {
      throw new Error('[StateManager] Nested State transitions are not allowed.');
    }
    this.transitioning = true;
  }

  /**
   * Call the specified lifecycle stage and convert business exceptions to `transitionError`.
   * @param state receive lifecycle call status
   * @param phase Lifecycle phase
   */
  private invoke (state: BaseState, phase: StateLifecyclePhase): void {
    try {
      switch (phase) {
        case 'exit': state.exit();

 break;
        case 'enter': state.enter();

 break;
        case 'suspend': state.suspend();

 break;
        case 'resume': state.resume();

 break;
        case 'ready': state.onGizmoToolReady();

 break;
        case 'notify': break;
      }
    } catch (error) {
      this.reportTransitionError(error, state.id, phase);
    }
  }

  /**
   * Emit an event to notify of a commit status change, ensuring that listeners are isolated from any exceptions.
   * @param previousState Switch to the previous state.
   * @param currentState Switch to the new state.
   * @param transition Switch type
   * @param source Business source
   */
  private emitStateChange (previousState: BaseState, currentState: BaseState, transition: StateTransition, source?: Record<string, unknown>): void {
    try {
      this.emit('stateChange', { previousState, currentState, transition, source });
    } catch (error) {
      this.reportTransitionError(error, currentState.id, 'notify');
    }
  }

  /**
   * Throw an error during the lifecycle, and prevent the error listener from interrupting the committed transition.
   * @param error Original exception
   * @param stateId The ID of the status that occurs an exception.
   * @param phase The lifecycle stage that occurs when an exception is thrown.
   */
  private reportTransitionError (error: unknown, stateId: StateId, phase: StateLifecyclePhase): void {
    try {
      this.emit('transitionError', error, stateId, phase);
    } catch {
      // Error reporting must not interrupt an already committed State transition.
    }
  }

  /**
   * Trigger a registration table change event and associate the listener with the notification phase.
   * @param event Register, replace, or unregister event names.
   * @param stateId ID of the changed status
   */
  private emitRegistryEvent (
    event: 'stateRegistered' | 'stateReplaced' | 'stateUnregistered',
    stateId: StateId,
  ): void {
    try {
      this.emit(event, stateId);
    } catch (error) {
      this.reportTransitionError(error, stateId, 'notify');
    }
  }

  /**
   * Prepare external dependencies and write them to the registry and clean table.
   * @param state Pending state
   */
  private prepareAndStore (state: BaseState): void {
    const cleanup = this.prepareState?.(state);

    this.states.set(state.id, state);
    if (cleanup) {
      this.stateCleanups.set(state, cleanup);
    }
  }

  /**
   * Submit a new state with its associated preparation resources for the same ID.
   * @param state New state
   * @param cleanup The cleanup function for the new state.
   */
  private storeReplacement (state: BaseState, cleanup?: () => void): void {
    this.states.set(state.id, state);
    if (cleanup) {
      this.stateCleanups.set(state, cleanup);
    }
  }

  /**
   * Release the state, prepare resources, and remove from the registry.
   * @param state Remove the pending state
   */
  private removeStoredState (state: BaseState): void {
    this.stateCleanups.get(state)?.();
    this.stateCleanups.delete(state);
    this.states.delete(state.id);
  }

  /** Dispose of all runtime states, release prepared resources, and restore an empty default activity state. */
  dispose (): void {
    for (const state of this.states.values()) {
      this.runtime.unregisterState(state);
      this.stateCleanups.get(state)?.();
    }
    this._activeState = new MoveState();
    this.stateStack.length = 0;
    this.stateCleanups.clear();
    this.states.clear();
  }
}
