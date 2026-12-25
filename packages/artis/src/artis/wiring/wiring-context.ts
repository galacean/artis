import type {
  Renderer,
  ItemService,
  ViewService,
  AssetManager,
  PluginSystem,
  StateManager,
  CommandService,
  HistoryManager,
  BaseArtisEvents,
  StateChangeEvent,
  AssetImportService,
  InteractionService,
  UserPreferencesManager,
  BaseStore,
} from '../../core';
import type { StateGizmoController } from '../../core/gizmo/internal';
import type { Editor2D } from '../../shared';

/**
 * @internal
 * The core services and event exports required during the Artis assembly phase.
 */
export type WiringContext = {
  readonly disposed: boolean;
  /** The variant provides data ownership verification for asynchronous results upon command startup. */
  readonly commandPersistence?: { target(): unknown; sync(): void };
  readonly preferences: UserPreferencesManager;
  readonly command: CommandService;
  readonly history: HistoryManager;
  readonly plugins: PluginSystem;
  readonly assets: AssetManager;
  readonly renderer: Renderer;
  readonly store: BaseStore;
  readonly view: ViewService;
  readonly states: StateManager;
  readonly stateGizmos: StateGizmoController;
  readonly item: ItemService;
  readonly interaction: InteractionService;
  readonly assetImport: AssetImportService;
  readonly editor2D: Editor2D;
  /** Receive the signal of lost renderer context and freeze the mutable operation. */
  handleRendererContextLost(): void;
  /** Accepts a signal to restore the rendering context and initiates lightweight runtime synchronization. */
  handleRendererContextRestored(): void;
  /**
   * Pass the state changes of StateManager to the host for adaptability.
   * @param event Status before and after the transition, as well as the source of the trigger.
   */
  handleStateChange(event: StateChangeEvent): void;
  /**
   * Subscribe to host public events and return the corresponding cancellation function.
   * @param event The name of the host to subscribe to public events.
   * @param listener The listener for the event that receives the event handler parameters.
   */
  on<K extends keyof BaseArtisEvents> (
    event: K,
    listener: (...args: BaseArtisEvents[K]) => void,
  ): () => void;
  /**
   * Forward `wiring` layer events to the host's event bus.
   * @param event Public event name
   * @param args Parameters of the event handler's parameter list.
   */
  emit<K extends keyof BaseArtisEvents> (event: K, ...args: BaseArtisEvents[K]): void;
}
