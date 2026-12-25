import { EventEmitter } from '../../shared';
import type { StateGizmoBinding } from '../gizmo/gizmo-registry';
import type {
  StateId,
  BaseStateEventMap,
  StateGizmoToolConstructor,
  StateInteractionDefinition,
} from './types';

/** Provide a public implementation for binding to the business state of GizmoTool. */
export class BaseState extends EventEmitter<BaseStateEventMap> {
  /** Unique ID for the status. */
  readonly id: StateId;
  /** Display the name of the user-facing state. */
  readonly name: string;
  /** When the current State does not provide a Tool type, an ordered registration graph is not available. */
  readonly gizmos: readonly StateGizmoBinding[];
  /** The current State holds the type of Tool. */
  readonly tool: StateGizmoToolConstructor | undefined;
  /** Is exclusive; exclusive state prevents other states from interrupting interactions. */
  isolated = false;

  /**
   * Create a business status and associate it with its direct owned GizmoTool or registered image.
   * @param id Unique ID for the status
   * @param name The name of the user's state.
   * @param toolOrInteraction Use the Tool constructor or Gizmo registration graph to access the state.
   */
  constructor (
    id: StateId,
    name: string,
    toolOrInteraction: StateGizmoToolConstructor | StateInteractionDefinition = { gizmos: [] },
  ) {
    super();
    const interaction = typeof toolOrInteraction === 'function'
      ? { gizmos: [] }
      : toolOrInteraction;

    this.id = id;
    this.name = name;
    this.tool = typeof toolOrInteraction === 'function' ? toolOrInteraction : undefined;
    this.gizmos = interaction.gizmos;
  }

  /** Trigger an enter event and execute the state enter hook. */
  enter (): void {
    this.emit('enter');
    this.onEnter();
  }

  /** Trigger an exit event and execute the state exit hook. */
  exit (): void {
    this.emit('exit');
    this.onExit();
  }

  /** emit the `done` event and execute the temporary hook. */
  suspend (): void {
    this.emit('suspend');
    this.onSuspend();
  }

  /** Trigger an event to execute a suspended recovery hook. */
  resume (): void {
    this.emit('resume');
    this.onResume();
  }

  /** A business hook that is overridden by subclasses when entering a state. */
  onEnter (): void {
    // The business state can be covered as needed.
  }

  /** A business hook that is overridden by subclasses when the state is being exited. */
  onExit (): void {
    // The business state can be covered as needed.
  }

  /** A business hook that is overridden by subclasses when the state is temporarily overwritten. */
  onSuspend (): void {
    // Temporary coverage of the State can be overridden as needed.
  }

  /** The business hook is overridden by subclasses when the state transitions from the pending coverage. */
  onResume (): void {
    // The State can be overwritten as needed.
  }

  /**
   * Determine whether to suspend the current state instead of exiting when navigating to the target state.
   * @param _nextStateId The ID of the activated state.
   */
  shouldSuspendFor (_nextStateId: StateId): boolean {
    return false;
  }

  /**
   * Determine whether a navigation request should restore the current state from the suspended stack.
   * @param _requestedStateId The ID for the request to activate.
   */
  shouldResumeFor (_requestedStateId: StateId): boolean {
    return false;
  }

  /** Start the session that depends on the Tool after the GizmoTool is activated in the current state. */
  onGizmoToolReady (): void {
    // The `State` method will be called when the GizmoTool is activated, overriding this method.
  }
}
