import type { SnapdomOptions } from '@zumer/snapdom';
import type {
  ArtisItem,
  BaseArtisEvents,
  CardHTML,
  CardHTMLRenderCleanup,
  CardItem,
  CardTypeConfig,
  ViewportFitShiftParam,
  ViewportRange,
} from '../../core';
import type { Box2, EventEmitter, Matrix3 } from '../../shared';
import type { AutoHeightFeedback } from './auto-height-layout';
import type { CardHTMLAutoHeightMeasurement, CardHTMLStreamRuntimePhase } from './auto-height-runtime';
import type { CardTypeRegistry } from './card-type-registry';
import type { HtmlElementSelectionPolicy } from './element-selection-policy';
import type {
  HtmlElementTargeting,
  HtmlElementTargetingEventName,
  HtmlElementTargetingEvents,
  HtmlElementTargetSelection,
} from './element-targeting-runtime';
/**
 * @internal
 * The callback for the automatic height of the card content when it runs.
 */
export type CardContentRuntimeOptions = {
  id: string;
  autoHeight: boolean;
  /** Update the automatic height measurement mode. @param mode The message or DOM measurement mode. */
  onAutoHeightMode: (mode: 'message' | 'measure') => void;
  /** Measure the content and layout identity. @param measurement Height, width, and content version. */
  onAutoHeight: (measurement: CardHTMLAutoHeightMeasurement) => void;
  /** Update the streaming content runtime phase. @param phase The current runtime phase. */
  onStreamRuntimePhase: (phase: CardHTMLStreamRuntimePhase) => void;
}

/**
 * @internal
 * The package is used to capture card screenshots with isolated targets and clean-up functions.
 */
export type CardCaptureTarget = {
  target: HTMLElement;
  cleanup: CardHTMLRenderCleanup;
}

/**
 * @internal
 * HTML Card rasterization options for internal service screenshot workflows only.
 */
export type CardRasterizeOptions = {
  width: number;
  height: number;
  pixelRatio?: number;
  captureStyle?: string;
  captureMode?: 'viewport';
  snapdomOptions?: SnapdomOptions;
}

/**
 * @internal
 * Package-internal port writing HTML Card layout changes to the host data layer.
 */
export type CardLayoutMutationPort = {
  /**
   * Update card height based on anchor and write mode.
   * @param id Card ID
   * @param height Target altitude
   * @param anchor Fixed anchor for height changes
   * @param mode "Write mode"
   */
  setHeight: (
    id: string,
    height: number,
    anchor: 'top' | 'center',
    mode: 'historical' | 'transient',
  ) => void;
}

/**
 * @internal
 * The HTML Card consolidates complex interactions into a single historical record within the package.
 */
export type CardHistoryBatchPort = {
  /** Start aggregating a group of historical changes. */
  begin: () => void;
  /**
   * End merging and commit command identifier.
   * @param commandId Aggregated Command ID
   */
  end: (commandId: string) => void;
}

/**
 * @internal
 * BaseArtis injects the package containing the host capabilities provided by the HTMLCardService when assembling.
 */
export type HTMLCardServiceOptions = {
  container: HTMLElement;
  emitter: EventEmitter<BaseArtisEvents>;
  registry: CardTypeRegistry;
  /** Initial viewport configuration for the HTML card when it enters the edit state, using the service default values. */
  cardFocusShiftParam?: ViewportFitShiftParam;
  /** Return the element from the current active data source. */
  getItems: () => ArtisItem[];
  /** Query the bounding box of an element. @param id Element ID */
  getViewBox: (id: string) => Box2;
  /** Query the full pixel bounding box to provide a full content view after focusing. @param id Element ID */
  getPixelBox?: (id: string) => Box2;
  /**
   * Calculate the pixel coordinates of the focused box based on the element's viewport configuration.
   * @param id Item ID
   * @param shiftParam Focus on the visual zone offset configuration.
   */
  getViewportFocusBox: (id: string, shiftParam: ViewportFitShiftParam) => Box2;
  /**
   * Calculate the viewport interaction range when entering the card editing state based on the complete content bounding box.
   * @param box Bounding box of the complete content in the normalized pixel coordinate system
   * @param scale Bounding box expansion ratio, default value is 1.
   * @param maxScaleOverride The maximum allowed viewport zoom level
   * @param minScaleOverride Minimum viewport scale factor for zooming, focusing mode.
   */
  getViewportRangeByBox?: (box: Box2, scale?: number, maxScaleOverride?: number, minScaleOverride?: number) => ViewportRange;
  /** Query the transformation of an element's local box to the viewport. @param id Element ID */
  getViewTransform: (id: string) => Matrix3 | undefined;
  /** Returns the current viewport state. */
  getViewport: () => {
    zoom: number;
    translation: [number, number];
  };
  /** Apply viewport state. @param viewport The new zoom and pan state. */
  setViewport: (viewport: { zoom: number; translation: [number, number] }) => void;
  /** Read the current viewport interaction range. */
  getViewportRange?: () => ViewportRange;
  /** Set the viewport interaction range. @param range Viewport zoom and pan boundary */
  setViewportRange?: (range: ViewportRange) => void;
  /**
   * Adapt to viewport.
   * @param box The bounding box that fully displays the pixels.
   * @param shiftParam Focus on the visual zone offset configuration.
   */
  viewportFit: (box: Box2, shiftParam: ViewportFitShiftParam) => void;
  /** Restore the card layout to the host data layer. */
  layoutMutation: CardLayoutMutationPort;
  /** Combine resize and final automatic height into one history entry. */
  historyBatch: CardHistoryBatchPort;
  /** Return the ID of the currently selected element. */
  getSelectedItemIds: () => string[];
  /** Select the zone. @param ids A list of ID values for the new selected elements. */
  setSelectedItemIds: (ids: string[]) => void;
  /** Return the ID of the currently selected element. */
  getPreSelectedItemId: () => string | undefined;
  /** Returns the selected border style. */
  getSelectionEdgeStyle: () => {
    color: number;
    alpha: number;
    width: number;
  };
  /** Return the selected border style. */
  getPreSelectionEdgeStyle: () => {
    color: number;
    alpha: number;
    width: number;
  };
  /** Return the canvas element handling forwarded card interactions. */
  getCanvasEventTarget?: () => HTMLElement | undefined;
}

/** @internal */
export type ContentInteractionZoneMode = 'self' | 'subtree'

/** @internal */
export type ContentInteractionZone = {
  element: HTMLElement;
  rect: DOMRect;
  zone: ContentInteractionZoneMode;
}

/** @internal */
export type ActiveContentInteraction = {
  id: string;
  element: HTMLElement;
  zone: ContentInteractionZoneMode;
}

/** @internal */
export type ViewportSnapshot = {
  zoom: number;
  translation: [number, number];
}

/** @internal */
export type EditingViewportFocus = {
  box: Box2;
  rangeBox: Box2;
  restoreViewport: ViewportSnapshot;
  restoreViewportRange?: ViewportRange;
  shiftParam: ViewportFitShiftParam;
}

/** @internal */
export type HTMLInteractionDecision = {
  kind: 'html';
  interaction: ActiveContentInteraction;
} | {
  kind: 'canvas';
  id?: string;
}

/** @internal */
export type AutoHeightSyncState = {
  contentRevision: number;
  requestId: number;
  requestWidth: number;
  finalMeasureFrame?: number;
}

/** @internal */
export type AutoHeightResizeHistory = {
  ids: Set<string>;
  finalRequestIds: Map<string, number>;
  pendingIds: Set<string>;
  finalizing: boolean;
  timeout?: ReturnType<typeof setTimeout>;
}

/** @internal */
export type HTMLOverlayState = {
  layer?: HTMLElement;
  selectionLayer?: HTMLElement;
  frameElements: Map<string, HTMLElement>;
  elements: Map<string, HTMLElement>;
  selectionElements: Map<string, HTMLElement>;
  contentScaleElements: Map<string, HTMLElement>;
  contentElements: Map<string, HTMLElement>;
  contentMountElements: Map<string, HTMLElement>;
  contentInteractionZones: Map<string, ContentInteractionZone[]>;
  /** Read the interaction area listener cleanup function.  */
  contentInteractionZoneCleanups: Map<string, () => void>;
  /** Read the observer for the interaction zone dimensions.  */
  contentInteractionResizeCleanups: Map<string, () => void>;
  contents: Map<string, CardHTML>;
  /** Read the content of the card and clean it.  */
  cleanups: Map<string, () => void>;
  /** Read the height measurement cleanup function.  */
  autoHeightCleanups: Map<string, () => void>;
  autoHeightFrames: Map<string, number>;
  autoHeightModes: Map<string, 'message' | 'measure'>;
  autoHeightInitialHeights: Map<string, number>;
  autoHeightFeedback: Map<string, AutoHeightFeedback>;
  autoHeightSyncStates: Map<string, AutoHeightSyncState>;
  autoHeightStreamPhases: Map<string, CardHTMLStreamRuntimePhase>;
  autoHeightResizeHistory?: AutoHeightResizeHistory;
  updateFrame?: number;
  editing?: {
    id: string;
    restoreViewport?: ViewportSnapshot;
    restoreViewportRange?: ViewportRange;
    ignoreViewportZoomChange: boolean;
  };
  elementTargeting?: {
    id: string;
    lockViewport?: boolean;
    restoreViewport?: ViewportSnapshot;
    restoreViewportRange?: ViewportRange;
    ignoreViewportZoomChange: boolean;
    session: HtmlElementTargeting;
    selectionKey?: string;
  };
  hoverShellInteractiveId?: string;
  activeContentInteraction?: ActiveContentInteraction;
}

/** The entry point for element hit detection operations and event subscription provided by HTMLCardService. */
export type HTMLCardElementTargetingApi = {
  /**
   * Enter the element hit mode for the specified card.
   * @param id Card ID
   * @param options optional root node and source file information
   */
  enter: (id: string, options?: HtmlElementSelectionPolicy & {
    /** Keep user navigation stationary while allowing programmatic focus/restore. */
    lockViewport?: boolean;
    selectableRoot?: string;
    sourceFile?: string;
    sourceRevision?: number;
  }) => boolean;
  /** Exit the current element's hit mode. */
  exit: () => void;
  /** Clear the current element selection. */
  clear: () => void;
  /** Return the current element that is hit. */
  getCurrentTarget: () => HtmlElementTargetSelection | null;
  /** Select the specified DOM node within the `selectableRoot` element. @param element The target DOM node. */
  select: (element: Element) => boolean;
  /**
   * Subscribe to the element hit state event.
   * @param name Event name
   * @param listener Event listener
   */
  on: <K extends HtmlElementTargetingEventName>(
    name: K,
    listener: (payload: HtmlElementTargetingEvents[K]) => void,
  ) => () => void;
}

/**
 * @internal
 * Host capabilities for CardAutoHeightController; share state only within the same card service.
 */
export type CardAutoHeightControllerHost = {
  state: HTMLOverlayState;
  options: HTMLCardServiceOptions;
  /** The entry point for host collaboration in the `renderImmediately` method. */
  renderImmediately (): void;
  /** The entry point for host collaboration in the `resolveTypeConfig` function. @param item The target element. */
  resolveTypeConfig (item: CardItem): CardTypeConfig | undefined;
}

/**
 * @internal
 * Host capabilities for CardInteractionController; share state only within the same card service.
 */
export type CardInteractionControllerHost = {
  state: HTMLOverlayState;
  options: HTMLCardServiceOptions;
  /** The entry point for host collaboration in the resolveHTML method. @param item The target element. */
  resolveHTML (item: CardItem): CardHTML | undefined;
  /** isEditableCard is the entry point for host collaboration. @param id The ID of the element. */
  isEditableCard (id: string): boolean;
  /** The entry point for host collaboration in the `resolveTypeConfig` function. @param item The target element. */
  resolveTypeConfig (item: CardItem): CardTypeConfig | undefined;
}

/**
 * @internal
 * Host capabilities for CardContentController; share state only within the same card service.
 */
export type CardContentControllerHost = {
  state: HTMLOverlayState;
  options: HTMLCardServiceOptions;
  /** The entry point for the host collaboration of the invalidateContentInteractionZones method. @param id The ID of the element. */
  invalidateContentInteractionZones (id?: string): void;
  /** isAutoHeightEnabled is the entry point for host collaboration. @param item The target element. */
  isAutoHeightEnabled (item: ArtisItem | undefined): boolean;
  /** The entry point for host collaboration in the `getWindow` method. @param id Element ID */
  getWindow (id: string): Window | null | undefined;
  /** The entry point for the host collaboration of the `invalidateCardHTML` function. @param id The ID of the element. */
  invalidateCardHTML (id: string): void;
  /** Host collaboration entry for scheduleRender. */
  scheduleRender (): void;
  /** This is the entry point for host collaboration for the `handleAutoHeightMeasurement` function. @param id - The ID of the element. @param measurement - A height measurement with version and width. */
  handleAutoHeightMeasurement (id: string, measurement: CardHTMLAutoHeightMeasurement): void;
  /** This is the entry point for host collaboration for the `setAutoHeightStreamPhase` method. @param id - The ID of the element. @param phase - The current lifecycle phase. */
  setAutoHeightStreamPhase (id: string, phase: CardHTMLStreamRuntimePhase): void;
  /** The entry point for host collaboration in the `exitElementTargeting` functionality. @param options The current operation configuration. */
  exitElementTargeting (options?: { restoreZoom?: boolean }): void;
  /** The entry point for host collaboration for the cleanupAutoHeight function. @param id The ID of the element. */
  cleanupAutoHeight (id: string): void;
}
