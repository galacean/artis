import type { Vector2, Vector3, Editor2D, GizmoActionEvent, ResizeSelectionBehavior, GizmoPlacementChangeEvent, GizmoFrameRefreshChildrenEvent } from '../../shared';
import type { CommandService } from '../command';
import type { ItemService } from '../service';
import type { BaseStore } from '../store';
import type { BaseArtisEvents } from '../types/artis-events';

/**
 * @package
 * The command-side Gizmo operation processor provides services.
 */
export type CommandBindingContext = {
  editor2D: Editor2D;
  interactionService: {
    getWorldSizeByPixelSize: (size: Vector2) => Vector3;
    projectPoint: (point: Vector3) => Vector2;
    getPixelPositionByViewPoint: (point: Vector2) => Vector2;
  };
  commandService: CommandService;
  itemService: ItemService;
  store: BaseStore;
  /**
   * Use overall scaling or layout dimensions to parse the elements.
   * @param itemId Element ID
   */
  resolveResizeBehavior: (itemId: string) => ResizeSelectionBehavior;
  /**
   * Forward Gizmo events to the Artis event system.
   * @param event Event name.
   * @param args The tuple of event parameters.
   */
  emit: <K extends GizmoBridgeEvent>(event: K, ...args: GizmoBridgeEventArgs<K>) => void;
  /**
   * Once the binding layer creates the item, dispatch only the completion event to SDK consumers.
   * @param info Event listener for created elements.
   */
  notifyItemCreated: (info: BaseArtisEvents['item.create'][0]) => void;
  /** After creating the text / frame, revert to the default selection tool. */
  enterMoveState: () => void;
  /** Text creates a mode where the current single-line text is editable after submission. */
  beginCreatedTextEditing: () => void;
}

/** @package */
export type GizmoBridgeEvent =
  | 'item.create'
  | 'item.geometryCreate'
  | 'item.dragstart'
  | 'item.drag'
  | 'item.dragend'
  | 'item.propertychange'
  | 'loading.change'
  | 'spritetext.click'
  | 'text.input'
  | 'video.play'
  | 'scene.datachange';

/** @package */
export type GizmoBridgeEventArgs<K extends GizmoBridgeEvent> = BaseArtisEvents[K]

/**
 * @package
 * The command behavior for a single Gizmo type within the unified Editor2D operation flow.
 */
export type CommandActionBinding = {
  /**
   * Handle the Gizmo operation start event.
   * @param event Gizmo event handling.
   */
  actionstart?: (event: GizmoActionEvent) => void;
  /**
   * Handle the update event for the Gizmo operation.
   * @param event Gizmo event handling.
   */
  actionupdate?: (event: GizmoActionEvent) => void;
  /**
   * Handle the submission event for the Gizmo operation.
   * @param event Gizmo event handling.
   */
  actioncommit?: (event: GizmoActionEvent) => void;
  /**
   * Handle the container placement change for selected elements.
   * @param event Gizmo placement change event.
   */
  placementchange?: (event: GizmoPlacementChangeEvent) => void;
  /**
   * Handle frame element refresh requests.
   * @param event Frame element refresh event.
   */
  framerefreshchildren?: (event: GizmoFrameRefreshChildrenEvent) => void;
  /** Release the held temporary state. */
  dispose?: () => void;
}

/**
 * @package
 * Create a command processor for a Gizmo type with a long lifecycle.
 * @param context Open the service bound to the command.
 */
export type CommandBindingFactory = (context: CommandBindingContext) => CommandActionBinding

/**
 *
 * Route gesture actions to command handlers according to Gizmo type.
 */
export class GizmoCommandBinder {
  private readonly bindings = new Map<string, CommandActionBinding>();
  private readonly offs: (() => void)[] = [];
  private disposed = false;

  /**
   * Subscribe to the Editor2D event stream and route events by Gizmo type.
   * @param editor2D Unified Gizmo Event Source
   * @param contextProvider The function that creates the current command context is bound to the context.
   */
  constructor (
    editor2D: Editor2D,
    private readonly contextProvider: () => CommandBindingContext,
  ) {
    // 1. Construct an event router to parse the current bindings by type, which is a Gizmo.
    /**
     * Route the operation start event to the corresponding binding.
     * @param event Gizmo event handling operation
     */
    const actionstart = (event: GizmoActionEvent): void => {
      this.bindings.get(event.source.type)?.actionstart?.(event);
    };
    /**
     * Route the operation update event to the corresponding binding of the type.
     * @param event Gizmo event handling operation
     */
    const actionupdate = (event: GizmoActionEvent): void => {
      this.bindings.get(event.source.type)?.actionupdate?.(event);
    };
    /**
     * Route the operation submit event to the corresponding binding of the type.
     * @param event Gizmo event handling operation
     */
    const actioncommit = (event: GizmoActionEvent): void => {
      this.bindings.get(event.source.type)?.actioncommit?.(event);
    };
    /**
     * Route the placement change event to the corresponding binding.
     * @param event Gizmo placement change event
     */
    const placementchange = (event: GizmoPlacementChangeEvent): void => {
      this.bindings.get(event.source.type)?.placementchange?.(event);
    };
    /**
     * Route the `Frame` sub-element refresh event to the corresponding binding.
     * @param event The event that triggers when a child element of a frame is refreshed.
     */
    const framerefreshchildren = (event: GizmoFrameRefreshChildrenEvent): void => {
      this.bindings.get(event.source.type)?.framerefreshchildren?.(event);
    };

    // 2. Subscribe all routers to the unified Editor2D event stream.
    try {
      editor2D.on('actionstart', actionstart);
      this.offs.push(() => {
        editor2D.off('actionstart', actionstart);
      });
      editor2D.on('actionupdate', actionupdate);
      this.offs.push(() => {
        editor2D.off('actionupdate', actionupdate);
      });
      editor2D.on('actioncommit', actioncommit);
      this.offs.push(() => {
        editor2D.off('actioncommit', actioncommit);
      });
      editor2D.on('placementchange', placementchange);
      this.offs.push(() => {
        editor2D.off('placementchange', placementchange);
      });
      editor2D.on('framerefreshchildren', framerefreshchildren);
      this.offs.push(() => {
        editor2D.off('framerefreshchildren', framerefreshchildren);
      });
    } catch (error) {
      const cleanupErrors = this.drainOffs();

      if (cleanupErrors.length > 0) {
        throw new AggregateError(
          [error, ...cleanupErrors],
          '[GizmoCommandBinder] Subscription failed and rollback was incomplete.',
          { cause: error },
        );
      }
      throw error;
    }
  }

  /**
   * Replace a semantic Gizmo command binding.
   * @param type semanticize Gizmo type
   * @param factory New long-lived binding factory
   */
  register (type: string, factory: CommandBindingFactory): void {
    if (this.disposed) {
      throw new Error('[GizmoCommandBinder] Cannot register a binding after the binder is disposed.');
    }
    const next = factory(this.contextProvider());
    const previous = this.bindings.get(type);

    this.bindings.set(type, next);
    previous?.dispose?.();
  }

  /** Unsubscribe from all event bridges and release all registered bindings. */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    const errors = this.drainOffs();
    const bindings = [...this.bindings.values()];

    this.bindings.clear();
    for (const binding of bindings) {
      try {
        binding.dispose?.();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 1) {
      throw errors[0];
    }
    if (errors.length > 1) {
      throw new AggregateError(errors, '[GizmoCommandBinder] Multiple resources failed to dispose.');
    }
  }

  /**
   * Reverse the cancellation of all event subscriptions and collect and clean up any exceptions.
   * @returns Catch any exceptions during the cleanup process.
   */
  private drainOffs (): unknown[] {
    const errors: unknown[] = [];
    const offs = this.offs.splice(0).reverse();

    for (const off of offs) {
      try {
        off();
      } catch (error) {
        errors.push(error);
      }
    }

    return errors;
  }
}
