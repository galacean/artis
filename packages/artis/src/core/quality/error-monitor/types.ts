import type { RulerSceneData } from '../../types/page';

import type { spec } from '../../../shared';
import type { SceneEntrySnapshot } from '../../store';
import type { ResourceErrorDetails } from '../../types/resource-error';

/**
 * Element snapshot with a JSON-safe subset of the ItemSchema, serialized to JSON using toSchema.
 */
export type ItemSnapshot = Record<string, unknown>

/**
 * The stage at which an error occurs.
 */
export type ErrorPhase =
  | 'gizmo-init'       // Gizmo initialization (setup phase)
  | 'gizmo-actionstart'  // Mouse down: mousedown → onMouseDown
  | 'gizmo-actionupdate' // mousemove → onMouseMove (for high frequency events)
  | 'gizmo-actioncommit' // Mouse up: onMouseUp
  | 'gizmo-key'        // onKeyDown event for keyboard interaction
  | 'gizmo-draw'       // GizmoControl draws every frame (gizmo.draw).
  | 'command-execute'  // "CommandService.execute" and "beginInteraction" are called.
  | 'command-undo'     // "Undo the command or history."
  | 'command-redo'     // Redo the command/History
  | 'method'           // Public methods of the Artis facade layer.
  | 'renderer'         // Player / Renderer rendering error
  | 'item-create'      // ItemService.createItemCore creation path, including caught coordinate-calculation exceptions.
  | 'resource-load'    // The element resource loading failed (loadItemAsset / loadEffectsAsset).
  | 'interaction'      // InteractionService is called with invalid geometry input or NaN. The caller's catch block handles the exception.

/** Recent command error diagnostic snapshot; sorted by reverse trace time, traceIndex represents the distance from the latest record. */
export type CommandSnapshot = {
  /** Command ID. */
  commandId: string;
  /** Diagnose the trajectory position: the latest value is 0, and it increments by 1 for each subsequent value. */
  traceIndex: number;
  /** The command declaration's key parameters; an empty object is used when the trajectory is not captured. */
  params: Record<string, unknown>;
  /** Collecting serialized business parameters that are already fixed. */
  args: Record<string, unknown>;
  /** Does the code include replayable parameters. */
  replayable: boolean;
}

/** Error diagnosis reading the read-only port from the latest command; implemented by the diagnostic command trajectory. */
export type CommandSnapshotReader = {
  /**
   * Return the most recent command projection sorted by diagnostic trace time in descending order.
   * @param limit Read the number of records to be read.
   */
  getRecentCommands (limit: number): readonly CommandSnapshot[];
}

/**
 * @internal
 * The minimum port for reporting errors from the CommandService and HistoryManager; ErrorMonitor is compatible.
 */
export type CommandErrorReporter = {
  /**
   * Report an abnormal command path.
   * @param error Original exception
   * @param phase Command phase in which the exception occurred
   * @param ctx Error context
   * @param capturedInfo The payload of the error captured by the caller.
   */
  report (
    error: unknown,
    phase: ErrorPhase,
    ctx: { gizmoType?: string; commandId?: string; methodName?: string },
    capturedInfo?: AnyArtisErrorInfo,
  ): void;
}

/**
 * The snapshot contains only the core data, excluding real-time rendering/GPU data.
 * Shared by BaseArtis / Artis / SceneArtis; item data such as items / selectedItems belongs in
 * This is specific to the subclasses of {@link ArtisSnapshot} and {@link SceneArtisSnapshot}.
 */
export type SceneSnapshotBase = {
  /** The view size (the dimensions of the content area within the view, provided by the ViewService.size). */
  sceneSize: {
    /** width */
    width: number;
    /** height. */
    height: number; };
  /** View parameters (zoom / translate / content scale ratio). The contentRatio is provided by ViewService, which is overridden by subclasses. */
  viewport: {
    /** Scale value. */
    zoom: number;
    /** Shift. */
    translation: [number, number];
    /** Size. */
    size: [number, number];
    /** Content ratio. */
    contentRatio: number; };
  /**
   * Optional initial interaction-state snapshot. The monitor does not generate it through undo/redo; include it only when the caller already has a side-effect-free snapshot.
   */
  preItems?: ItemSnapshot[];
}

/**
 * The incremental fields (hook payload) relative to the shared part of the data-driven Artis.
 * The Artis.captureErrorSnapshot produces; the complete {@link ArtisSnapshot} is obtained by merging the SceneSnapshotBase with the ErrorMonitor.
 */
export type ArtisSnapshotExtras = {
  ruler?: RulerSceneData;
  /** The complete data for all elements in the scene (ItemSchema, toSchema serialization, without GPU/texture objects) */
  items: ItemSnapshot[];
  /** List of selected element IDs (activated data = selected elements) */
  selectedItems: string[];
}

/**
 * The Artis (Data-Driven Editor) complete scenario snapshot equals the common part plus Artis Increment.
 * The consumer is narrowed to ArtisErrorInfo after binding to the `variant: 'Artis'` tag.
 * including sceneSize/viewport/preItems/items, without another intersection with SceneSnapshotBase).
 */
export type ArtisSnapshot = SceneSnapshotBase & ArtisSnapshotExtras

/** Variants of the SceneArtis error snapshot. */
export type SceneArtisSnapshotExtras = {
  /**
   * Clone the array of JSONScene objects for use as backup data when no structured field is available.
   */
  scenes?: spec.JSONScene[];
  /**
   * All view structures as SceneEntrySnapshot[], with fields such as source, adapt, originScene, readonly, and id.
   * This code snippet is designed to facilitate reproducibility by using `SceneArtis.reproduce` to reconstruct the scene. It is intended to coexist with `scenes`, which serve as backup data.
   */
  sceneEntries?: SceneEntrySnapshot[];
  /** The current activated Scene ID is used for reproducing the scene restoration. */
  activeSceneId?: string;
  /** List of selected element IDs. */
  selectedItems: string[];
  /** View parameter: width axis zoom ratio (for reproducing refreshContentScale restoration). */
  widthRatio: number;
  /** View parameter: horizontal scale factor (for reproducing refreshContentScale restoration). */
  heightRatio: number;
  /** Play the cursor when an error occurs, so that the user can reproduce the page's goto functionality. */
  sceneTime?: number;
  /** Error handling with playback state for re-creation of the page to revert to playback or stop state. */
  scenePlaying?: boolean;
  /** The origin is read-only (standard product display), allowing the page to revert to read-only mode. */
  standardProduct?: boolean;
}

/**
 * SceneArtis (multi-scene playback) complete scene snapshot = common part + SceneArtis incremental.
 * Bind to the `variant: 'SceneArtis'` tag.
 */
export type SceneArtisSnapshot = SceneSnapshotBase & SceneArtisSnapshotExtras

/** Data error during snapshot of variant-specific signature bundle. */
export type VariantErrorSnapshot =
  | {
    /** Variant identifier of the error snapshot. */
    variant: 'Artis';
    /** Variant-specific snapshot. */
    snapshot: ArtisSnapshotExtras; }
  | {
    /** Variant identifier of the error snapshot. */
    variant: 'SceneArtis';
    /** Variant-specific snapshot. */
    snapshot: SceneArtisSnapshotExtras; }

/**
 * The error reporting information consists of parts (BaseArtis / Artis / SceneArtis shared).
 * artisVariant falls on the shared layer for consumers to distinguish between Artis and SceneArtis paths.
 */
export type ArtisErrorInfoBase = ResourceErrorDetails & {
  /** Current stage. */
  phase: ErrorPhase;
  /** Incorrect object. */
  error: Error;
  /** Gizmo type. */
  gizmoType?: string;
  /** Command ID. */
  commandId?: string;
  /** Method name. */
  methodName?: string;
  /** The variant run when an error occurs, by default handling as Artis. */
  artisVariant?: 'BaseArtis' | 'Artis' | 'SceneArtis';
  /** The last 5 commands executed, including their summary of arguments. */
  recentCommands: CommandSnapshot[];
  /** Top-level alias to facilitate reproducible page interaction by accessing the initial state of the interactive element. */
  preItems?: ItemSnapshot[];
  /** Timestamp. */
  timestamp: number;
}

/**
 * The Artis (Editor Data) error report states that the snapshot is an ArtisSnapshot that contains both shared and items/selectedItems.
 */
export type ArtisErrorInfo = ArtisErrorInfoBase & {
  /** The Artis variant name. */
  artisVariant?: 'Artis';
  /** Variant-specific snapshot. */
  snapshot: ArtisSnapshot;
}

/**
 * The error message reported when SceneArtis (multi-scene playback) is launched: snapshot is a complete SceneArtisSnapshot.
 * (contains shared + scenes/entries/activated scene/selectedItems/view ratios etc.)
 */
export type SceneArtisErrorInfo = ArtisErrorInfoBase & {
  /** The Artis variant name. */
  artisVariant: 'SceneArtis';
  /** Variant-specific snapshot. */
  snapshot: SceneArtisSnapshot;
}

/**
 * Complete error-report discriminated union; consumers narrow by artisVariant to access subclass-specific fields.
 */
export type AnyArtisErrorInfo = ArtisErrorInfo | SceneArtisErrorInfo

/**
 * Receive a complete error message callback. Narrow snapshots by artisVariant.
 * @param info This error is determined by the combined load.
 */
export type ErrorMonitorCallback = (info: AnyArtisErrorInfo) => void

/**
 * @internal
 * The ErrorMonitor is injected via dependency injection (via Artis, read-only reference).
 * The getter is provided by the base class; the variant tag and the exclusive snapshot extension are unified by the `getArtisErrorSnapshot` method to produce the snapshot once.
 * (Injected by Artis / SceneArtis, the tag and snapshot morphologies are bound to {@link VariantErrorSnapshot}.)
 */
export type ErrorMonitorDeps = {
  /**
   * Read the most recent command projection; injected by the implementation of the `CommandSnapshotReader` port.
   * @param count "Read the number of commands to be executed."
   * @returns Sort the command snapshots by descending diagnostic timeline.
   */
  getRecentCommands: CommandSnapshotReader['getRecentCommands'];
  /**
   * Read the dimensions of the current scene.
   * @returns Current scene content size
   */
  getSceneSize: () => { width: number; height: number };
  /**
   * Read the viewport transformation, container dimensions, and content scaling ratio.
   * @returns Current viewport state
   */
  getViewport: () => { zoom: number; translation: [number, number]; size: [number, number]; contentRatio: number };
  /**
   * Retrieve variant-specific error snapshot (variant tag + corresponding form snapshot), injected by Artis and SceneArtis separately.
   * The base class injects nothing (returns undefined); the snapshot contains shared fields only and artisVariant defaults to 'Artis'.
   * Return `undefined` or throw an error when `undefined`.
   */
  getArtisErrorSnapshot?: () => VariantErrorSnapshot | undefined;
}
