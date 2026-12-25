import type { LoadingTipController } from '../core/gizmo/loading-tip-controller';
import type { RulerSceneData } from '../core/types/page';
import type {
  ArtisAssetImportProvider,
  ArtisBackgroundConfig,
  ArtisItem,
  AssetImportService,
  AssetManager,
  BaseArtisEvents,
  BaseState,
  CommandService,
  ErrorMonitorFacade,
  GizmoConfigOverride,
  HistoryManager,
  InteractionService,
  ItemSchema,
  ItemService,
  KeyBindingController,
  PerfMonitor,
  PerfMonitorFacade,
  PluginSystem,
  Renderer,
  ResourceResolver,
  StabilityMonitorFacade,
  ElementsSnapshot,
  StateLifecyclePhase,
  StateManager,
  BaseStore,
  UserPreferences,
  UserPreferencesManager,
  VariantErrorSnapshot,
  ViewportFitShiftParam,
  ViewService,
} from '../core';
import type { CommandTraceBuffer, StatsReportService } from '../features/diagnostics';
import type { GizmoBootstrap, GizmoCommandBinder, StateGizmoController } from '../core/gizmo/internal';
import type { HTMLCardService, ScreenshotService } from '../features';
import type { Box2, Composition, FrameManager, Editor2D, GeometryGizmoHost, GizmoManager, Player, Selection, VFXItem } from '../shared';
import type { BaseArtis } from './base-artis';
import type { Operations } from './operations/operations';

/**
 *
 * Restore captured data on a new instance by capturing data before it was destroyed on an existing instance.
 * @param next Instance of a new instance for receiving recovery data
 */
export type ArtisRecreationInitializer = (next: BaseArtis) => Promise<void>

/** Scene switch result. Business failure is returned through the result to avoid host dependency anomaly text judgment for reasons. */
export type SceneSwitchResult =
  | {
    /** Whether the operation succeeded. */
    ok: true;
    /** Target Scenario ID. */
    sceneId: string; }
  | {
    /** Whether the operation succeeded. */
    ok: false;
    /** Target Scenario ID. */
    sceneId: string;
    /** Reason for Failure. */
    reason: 'not-found' | 'loading-failed' | 'rejected' | 'disposed';
    /** Incorrect object. */
    error?: unknown; }

/** Artis Editor State Exclusive Event; not part of the public contract of BaseArtis or SceneArtis. */
export type ArtisStateEvents = {
  /** Any state switch; `source` represents the business input parameter that triggers the switch. */
  'state.change': [previousState: BaseState | undefined, currentState: BaseState, source: Record<string, unknown> | undefined];
  /** Image cropping box changes. */
  'image-cut.change': [info: { box: Box2 }];
  /** Image zoom box change. */
  'image-expand.change': [info: { box: Box2 }];
}

/** Complete event table: BaseArtis, which combines public events and exclusive events for editing state. */
export type ArtisEvents = BaseArtisEvents & ArtisStateEvents

/**
 * Context lost recovery configuration (lightly synchronous at the instance level, not full instance recreation).
 */
export type ContextRecoveryOptions = {
  /**
   * Context lost notifies the host; during recovery, the instance intercepts writes.
   * @param self context lost but the Artis instance referenced remains unchanged.
   */
  onLost?: (self: BaseArtis) => void;
  /**
   * Resume after notification to the host; references to the original instance and subscription for monitoring remain valid.
   * @param self Completed lightweight synchronization instance of Artis.
   */
  onRecovered?: (self: BaseArtis) => void;
}

/** Arts initialization options. */
export type ArtisOptions = {
  /** Each instance is used once before loading the data. For adapter recreation during rebuild, use a new instance. */
  setupExtensions?: (editor: Pick<BaseArtis, 'assets' | 'item' | 'player' | 'editor2D'>) => void | Promise<void>;
  /**
   * Loading resources and synchronously parsing host references is enabled by default, using the original address. Nodes retain the original reference.
   * Suitable for importing probes, media and font loading, screenshot and export; image preview conversion is executed after this.
   */
  resourceResolver?: ResourceResolver;
  /** Convert the real resource URL of the image to a URL suitable for editor preview and GPU texture loading.
   * @param url The real image resource address.
   */
  previewResourceResolver?: (url: string) => string | Promise<string>;
  /** Background Configuration */
  background?: ArtisBackgroundConfig;
  /** Is history recording enabled? Default is true. */
  enableHistory?: boolean;
  /** History record maximum length, a positive integer (≥1), defaulting to 100; invalid values will throw a `RangeError` at construction time. */
  maxHistoryLength?: number;
  /** Custom State instance appended at initialization; retain internally defined state within, and IDs must not be duplicated. */
  states?: readonly BaseState[];
  /** Initial state ID, default is 'move' */
  defaultState?: string;
  /** Preference settings preconfigured (end user personal preferences: page/ruler/item/screenshot etc.). */
  preferences?: Partial<UserPreferences>;
  /** Gizmo configuration initialization overrides the platform/product-level defaults; the ruler switch is based on `preferences.ruler`. */
  gizmoConfigs?: readonly GizmoConfigOverride[];
  /** Is performance monitoring enabled (constructed and wired during assembly, measuring the duration of the INIT segment and the full READY total)? Default is false. It can also be enabled via the `enablePerfMonitor` flag during runtime. */
  perf?: boolean;
  /** Fallback dimensions for items with nonpositive sizes; defaults to [1024, 1024]. */
  fallbackSize?: [number, number];
  /** Maximum number of attempts for font loading (inclusive of the initial attempt), a positive integer with a minimum value of 1, defaulting to 3. */
  fontLoadMaxAttempts?: number;
  /** Are we to continue playing after editing and refreshing? Default is true. */
  editGotoPlaying?: boolean;
  /** HTML Card viewport configuration when entering edit state; default padding of 48 on all sides, scaling of the bounding box by a factor of 1.2. */
  cardFocusShiftParam?: ViewportFitShiftParam;
  /** Host-injected resources upload and Effect pre-processing capabilities. */
  assetImportProvider?: ArtisAssetImportProvider;
  /** WebGL Context Auto Recovery Configuration. */
  contextRecovery?: ContextRecoveryOptions;
}
/** Artis runs the input. */
export type ArtisRunInput = {
  ruler?: RulerSceneData;
  /** Initial Element Data */
  items?: ItemSchema[];
}

/**
 * @internal
 * The ArtisRecoveryController accesses the host via an explicit port and retains the variant override hook.
 */
export type ArtisRecoveryControllerHost = {
  state: ArtisLifecycleState;
  instance: BaseArtis;
  /** `emitBase` dependency. @param event Event name @param args Parameters consistent with the entry contract */
  emitBase: <K extends keyof BaseArtisEvents>(event: K, ...args: BaseArtisEvents[K]) => void;
  /** `captureRecreationInitializer` dependency. */
  captureRecreationInitializer: () => Promise<ArtisRecreationInitializer>;
  /** optionsSnapshot depends. */
  readonly optionsSnapshot?: ArtisOptions | undefined;
  /** createInstance dependencies. @param container Canvas container @param options Current operation options */
  createInstance: (container: HTMLElement, options: ArtisOptions) => BaseArtis;
}

/**
 * @internal
 * `ArtisLifecycleController` explicitly accesses the host through an explicit port and retains variant override hooks.
 */
export type ArtisLifecycleControllerHost = {
  resources: ArtisOwnedResources;
  instance: Pick<ArtisServicePorts, 'loadingTips' | 'screenshot' | 'htmlCard' | 'item' | 'plugins' | 'assetImport' | 'assets' | 'history' | 'command' | 'store' | 'states' | 'view' | 'renderer'>;
  state: ArtisLifecycleState;
  /** `emitBase` dependency. @param event Event name @param args Parameters consistent with the entry contract */
  emitBase: <K extends keyof BaseArtisEvents>(event: K, ...args: BaseArtisEvents[K]) => void;
  /** disposeVariantResources Disposes resources. */
  disposeVariantResources: () => void | Promise<void>;
}

/**
 * @internal
 * The `ArtisPreferencesController` explicitly accesses the host through a port and retains variant override hooks.
 */
export type ArtisPreferencesControllerHost = Pick<ArtisServicePorts, 'renderer' | 'preferences' | 'selection'>

/**
 * @internal
 * The ArtisMonitoringController explicitly accesses the host through an explicit port and retains the variant override hooks.
 */
export type ArtisMonitoringControllerHost = {
  resources: ArtisOwnedResources;
  instance: BaseArtis;
  /** `captureErrorSnapshot` Dependency. */
  captureErrorSnapshot: () => VariantErrorSnapshot | undefined;
  /** Manual collection/shared element data export used by manual snapshots and automatic snapshots; variants can override to provide scenario-specific elements. */
  captureStatsElements: () => ElementsSnapshot;
}

/**
 * @internal
 * "createEditorFeatures" Port for Assembly.
 */
export type CreateEditorFeaturesHost = {
  instance: BaseArtis;
  /** getActiveItems Dependency assembly. */
  getActiveItems: () => ArtisItem[];
  /** emitBase assembly dependencies. @param event Event name @param args Parameters matching the entry-point contract */
  emitBase: <K extends keyof BaseArtisEvents>(event: K, ...args: BaseArtisEvents[K]) => void;
  /** Bind the Gizmo command for the current variant and its exclusive events. */
  registerGizmoBindings: (binder: GizmoCommandBinder) => void;
}

/**
 * @internal
 * Run, Recover, and Release the Shared Lifecycle State of Instances.
 */
export type ArtisLifecycleState = {
  _disposed: boolean;
  runAttempted: boolean;
  runInProgress: boolean;
  lifecycleGeneration: number;
  pluginSetupCompletion: Promise<void>;
  disposalPromise?: Promise<void>;
  rebuilding: boolean;
  restoring: boolean;
  contextLost: boolean;
  contextRecoveryOptions?: ContextRecoveryOptions;
}

/**
 * @internal
 * Business service assembly created service.
 */
export type CreateEditorServicesHost = Pick<ArtisServicePorts, 'renderer' | 'view' | 'assets' | 'preferences' | 'interaction' | 'editor2D' | 'command' | 'history' | 'store' | 'frameManager'>
/**
 * @internal
 * Business service for callback ports for monitoring and events.
 */
export type CreateEditorServicesHooks = {
  perfMonitor: PerfMonitor | undefined;
  emitBase: <K extends keyof BaseArtisEvents>(event: K, ...args: BaseArtisEvents[K]) => void;
  captureErrorSnapshot: NonNullable<Parameters<ItemService['setEventEmitter']>[1]>;
}
/**
 * @internal
 * State assembly for historical preparations and error exits.
 */
export type CreateEditorStateHooks = {
  /** Delay the creation of the domain service adapter for the geometric tool. */
  createGeometryHost?: () => GeometryGizmoHost;
  commandService: CommandService;
  historyManager: HistoryManager;
  /** Parse the target for text editing. @param id Element or runtime ID */
  resolveTextItem?: (id: string) => VFXItem | undefined;
  /** Transfer state lifecycle exceptions to interaction error monitoring. @param error Original exception @param stateId State ID @param phase Current lifecycle phase */
  onTransitionError: (error: unknown, stateId: string, phase: StateLifecyclePhase) => void;
}

/**
 * @internal
 * Handles that are held during the lifecycle. References are removed after the controller is cleaned up to prevent holding onto expired services indefinitely.
 */
export type ArtisOwnedResources = {
  /** @internal Subsystem Gizmo collaborator (holds manager/binder, registers Command bindings) */
  gizmoBootstrap?: GizmoBootstrap;

  /** operations Operation facade (lazy initialization; getter created via the `createOperations` factory when called). */
  operations?: Operations;
  /** @internal Keyboard shortcut controller, constructed by setupKeyBindings during assembly and injected into Editor2D as a resolver. */
  keybinding?: KeyBindingController;

  /** @internal Error-monitoring facade collaborator, assembled after enableErrorMonitor; absent if it has not been called. */
  errorFacade?: ErrorMonitorFacade;

  /** @internal Performance-monitoring facade collaborator, assembled after enablePerfMonitor or options.perf; absent if neither is triggered. */
  perfFacade?: PerfMonitorFacade;

  /** @internal Stability-monitoring facade collaborator, assembled after enableStabilityMonitor; absent if not called, and private because subclasses do not consume it. */
  stabilityFacade?: StabilityMonitorFacade;

  /** @internal FPS monitoring and error snapshot diagnosis service (error snapshot collection is enabled based on the stability monitoring option). */
  statsReportService?: StatsReportService;

  /** @internal Diagnostic command trace buffer (periodic assembly and subscription during lifecycle, released when the instance is disposed) */
  commandTraceBuffer?: CommandTraceBuffer;

  /** @internal Release the synthesized tree of content for release interaction controls. */
  gizmoComposition?: Composition;
  /** Unsubscribe all public event subscriptions. */
  publicEventsOff?: () => void;
  /** Unbind core service event forwarding. */
  coreEventBindingsOff?: () => void;
  /** Selection event's unified unbinding function. */
  selectionBindingsOff?: () => void;
  /** Function to unbind state runtime event listeners listeners. */
  stateRuntimeOff?: () => void;
}

/**
 * @internal
 * Read-only service references for internal modules; modules may invoke services but cannot replace the host-held instances.
 * Do not reference member names that were stripped by the `stripInternal` in the published declaration.
 */
export type ArtisServicePorts = {
  readonly assetImport: AssetImportService;
  readonly assets: AssetManager;
  readonly command: CommandService;
  readonly disposed: boolean;
  readonly frameManager: FrameManager;
  readonly editor2D: Editor2D;
  readonly gizmoManager: GizmoManager;
  readonly history: HistoryManager;
  readonly htmlCard: HTMLCardService;
  readonly interaction: InteractionService;
  readonly item: ItemService;
  readonly loadingTips: LoadingTipController;
  readonly player: Player;
  readonly plugins: PluginSystem;
  readonly preferences: UserPreferencesManager;
  readonly renderer: Renderer;
  readonly screenshot: ScreenshotService;
  readonly selection: Selection;
  readonly stateGizmos: StateGizmoController;
  readonly states: StateManager;
  readonly store: BaseStore;
  readonly view: ViewService;
}
