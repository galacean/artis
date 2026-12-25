import { isCardItem, isFrameItem } from '../../core';
import type {
  ArtisItem,
  BaseArtisEvents,
  CardHTML,
  CardItem,
  CardTypeConfig,
  ViewportFitShiftParam,
} from '../../core';
import { getTransformedBoxCorners } from '../../shared';
import type { Box2 } from '../../shared';
import { CardAutoHeightController } from './card-auto-height-controller';
import { captureCardAsPng } from './card-capture';
import { CardContentController } from './card-content-controller';
import { CardInteractionController } from './card-interaction-controller';
import { createOverlayState } from './create-overlay-state';
import type { HtmlElementSelectionPolicy } from './element-selection-policy';
import { syncElementStackOrder } from './dom-order';
import { HtmlElementTargeting } from './element-targeting-runtime';
import type { HtmlElementTargetingEventName, HtmlElementTargetingEvents } from './element-targeting-runtime';
import { getCardOverlayBoxStyle } from './overlay-transform';
import type {
  CardRasterizeOptions,
  EditingViewportFocus,
  HTMLCardElementTargetingApi,
  HTMLCardServiceOptions,
  HTMLOverlayState,
} from './types';
const EDITING_VIEWPORT_PADDING = 48;
const EDITING_VIEWPORT_BOX_SCALE = 1.2;
const DEFAULT_CARD_FOCUS_SHIFT_PARAM: Required<ViewportFitShiftParam> = {
  left: EDITING_VIEWPORT_PADDING,
  right: EDITING_VIEWPORT_PADDING,
  top: EDITING_VIEWPORT_PADDING,
  bottom: EDITING_VIEWPORT_PADDING,
  scale: EDITING_VIEWPORT_BOX_SCALE,
};
const CARD_HTML_EVENT_MESSAGE_SOURCE = 'artis-card-html-event';

/** Manage HTML card content, layer interactions, and gridization. */
export class HTMLCardService {
  private _autoHeight?: CardAutoHeightController;

  private _interaction?: CardInteractionController;

  private _content?: CardContentController;

  private cardFocusShiftParam: Required<ViewportFitShiftParam>;

  /** attach is used to temporarily modify the original inline value of the host's position when positioning the overlay layer. */
  private containerPositionBeforeAttach?: string;

  private adjustedContainerPosition = false;

  private interactionOutline?: SVGSVGElement;

  private eventCleanups: (() => void)[] = [];
  private readonly interactionListeners = new Set<(itemId: string | undefined) => void>();
  private elementTargetingListeners = new Map<
    HtmlElementTargetingEventName,
    Set<(payload: HtmlElementTargetingEvents[HtmlElementTargetingEventName]) => void>
  >();

  private state: HTMLOverlayState = createOverlayState();

  /** The HTML card elements handle hover/select/activate/clear/exit capabilities, not bearing the semantic of upper-layer editing. */
  readonly elementTargeting: HTMLCardElementTargetingApi = {
    /**
     * Enter the element hit mode for the specified card.
     * @param id Card ID
     * @param options optional root node and source file information
     */
    enter: (id, options) => this.enterElementTargeting(id, options),
    /** Exit the current element's hit mode. */
    exit: () => {
      this.exitElementTargeting();
    },
    /** Clear the current element selection. */
    clear: () => {
      this.clearElementTargeting();
    },
    /** Return the current element that is hit. */
    getCurrentTarget: () => this.state.elementTargeting?.session.getSelection() ?? null,
    /** Select the specified element within the current card. @param element The target DOM node. */
    select: element => this.state.elementTargeting?.session.selectElement(element) ?? false,
    /**
     * Subscribe to the element hit state event.
     * @param name Event name
     * @param listener Event listener
     */
    on: (name, listener) => {
      const bucket = this.elementTargetingListeners.get(name) ?? new Set();

      bucket.add(listener as (payload: HtmlElementTargetingEvents[HtmlElementTargetingEventName]) => void);
      this.elementTargetingListeners.set(name, bucket);

      return () => {
        bucket.delete(listener as (payload: HtmlElementTargetingEvents[HtmlElementTargetingEventName]) => void);
      };
    },
  };

  /** Delay the assembly of CardAutoHeightController and use cross-domain callbacks to read the current service. */
  private get autoHeight (): CardAutoHeightController {
    return this._autoHeight ??= new CardAutoHeightController({
      state: this.state, options: this.options,
      /** Synchronous rendering of the current overlay layout. @param args Consistent parameters with the entry contract. */
      renderImmediately: (...args) => {
        this.renderImmediately(...args);
      },
      /** Read the card type from the registration configuration in this instance. @param args Consistent parameters with the entry contract. */
      resolveTypeConfig: (...args) => this.resolveTypeConfig(...args),
    });
  }
  /** Delay the assembly of CardInteractionController for cross-domain callback to read the current service. */
  private get interaction (): CardInteractionController {
    return this._interaction ??= new CardInteractionController({
      state: this.state, options: this.options,
      /** Parse the HTML content of the current card. @param args Consistent parameters with the entry contract. */
      resolveHTML: (...args) => this.resolveHTML(...args),
      /** Check if the card type is allowed to enter content editing. @param args Consistent parameters with the entry contract. */
      isEditableCard: (...args) => this.isEditableCard(...args),
      /** Read the card type from the registration configuration in this instance. @param args Consistent parameters with the entry contract. */
      resolveTypeConfig: (...args) => this.resolveTypeConfig(...args),
    });
  }
  /** Defer CardContentController assembly; cross-domain callbacks read the current service. */
  private get content (): CardContentController {
    return this._content ??= new CardContentController({
      state: this.state, options: this.options,
      /** Clear the cache of the interactive area and release the corresponding observer. @param args Consistent parameters with the entry contract. */
      invalidateContentInteractionZones: (...args) => {
        this.interaction.invalidateContentInteractionZones(...args);
      },
      /** Determine the height based on the element type and card type configuration. @param args Consistent with the entry contract parameters. */
      isAutoHeightEnabled: (...args) => this.autoHeight.isAutoHeightEnabled(...args),
      /** Read the content of the specified card belonging to the Window. @param args Consistent parameters with the entry contract. */
      getWindow: (...args) => this.getWindow(...args),
      /** Make the card content expire and schedule a reparse. @param args Consistent with the entry contract parameters. */
      invalidateCardHTML: (...args) => {
        this.invalidateCardHTML(...args);
      },
      /** Merge the request and schedule the next frame coverage layer render. @param args Consistent parameters with the entry contract. */
      scheduleRender: (...args) => {
        this.scheduleRender(...args);
      },
      /** Verify the card height by checking the measurement version and width. @param args Consistent parameters with the entry contract. */
      handleAutoHeightMeasurement: (...args) => {
        this.autoHeight.handleAutoHeightMeasurement(...args);
      },
      /** Record the stage of the streaming HTML to control the height according to the entry contract. @param args Consistent parameters with the entry contract. */
      setAutoHeightStreamPhase: (...args) => {
        this.autoHeight.setAutoHeightStreamPhase(...args);
      },
      /** Exit elements within the card when the session ends. @param args Consistent parameters with the entry contract. */
      exitElementTargeting: (...args) => {
        this.exitElementTargeting(...args);
      },
      /** Cancel the height measurement task and release the dimension observer. @param args Consistent parameters with the entry contract. */
      cleanupAutoHeight: (...args) => {
        this.autoHeight.cleanupAutoHeight(...args);
      },
    });
  }

  /**
   * Construct an HTML card service.
   * @param options Host-provided container, event bus, and various callbacks.
   * @internal Assembled by BaseArtis.
   */
  constructor (private readonly options: HTMLCardServiceOptions) {
    this.cardFocusShiftParam = this.mergeCardFocusShiftParam(
      DEFAULT_CARD_FOCUS_SHIFT_PARAM,
      options.cardFocusShiftParam,
    );
  }

  /**
   * Merge viewport parameters used for focusing on the next update card.
   * @param param Cover the offset with the bounding box scaling field.
   */
  setFocusShiftParam (param: ViewportFitShiftParam): void {
    this.cardFocusShiftParam = this.mergeCardFocusShiftParam(this.cardFocusShiftParam, param);
  }

  /** Exit the current HTML Card interaction state and return whether the exit was actually performed. */
  exitInteraction (): boolean {
    if (!this.state.editing) {
      return false;
    }
    this.exitEditing();
    (this.options.getCanvasEventTarget?.() ?? this.options.container).focus({ preventScroll: true });

    return true;
  }

  /** The ID of the HTML card currently interacting with the user; the interaction state does not enter the document or history. */
  get interactionItemId (): string | undefined {
    return this.state.editing?.id;
  }

  /**
   * Subscribes to card entering or exiting interaction mode, used for host presentation of state and exit entry.
   * @param listener The current card ID; undefined when the card ID is not set.
   * @returns Unsubscribe function.
   */
  onInteractionChange (listener: (itemId: string | undefined) => void): () => void {
    this.interactionListeners.add(listener);

    return () => { this.interactionListeners.delete(listener); };
  }

  /** Registering, querying, and unregistering of HTML Card type registration table with registration, query, and unregistration capabilities. */
  get registry () {
    return this.options.registry;
  }

  /** Get the root element of an HTML card. */
  get layerElement (): HTMLElement {
    if (!this.state.layer) {
      throw new Error('[HTMLCardService] 尚未 attach，无法获取根层。');
    }

    return this.state.layer;
  }

  /**
   * Prioritize the registration type dynamic parser and fall back to the card's built-in HTML description.
   * @param item Parse the card item.
   */
  resolveHTML (item: CardItem): CardHTML | undefined {
    return this.resolveTypeConfig(item)?.html?.(item) ?? item.html;
  }

  /**
   * Search for configuration by card type from the current service instance's registry.
   * @param item Query type configuration card item
   */
  resolveTypeConfig (item: CardItem): CardTypeConfig | undefined {
    return this.registry.get(item.cardType);
  }

  /**
   * Make the specified card's mounted content invalid and schedule a frame reflow.
   * @param id Card ID
   */
  refresh (id: string): boolean {
    const item = this.options.getItems().find(item => item.id === id);

    if (!isCardItem(item) || !this.resolveHTML(item)) {
      return false;
    }
    this.invalidateCardHTML(id);
    this.scheduleRender();

    return true;
  }

  /**
   * Dispatch incremental data to the mounted content's patch handler, passing the result.
   * @param id Card ID
   * @param patch Pass the content to implement the incremental data.
   */
  patch (id: string, patch: unknown): boolean {
    const html = this.state.contents.get(id);
    const patchHandler = html?.content.patch;

    if (!html || !patchHandler) {
      return false;
    }

    return patchHandler(patch, this.content.createPatchContext(id, html)) !== false;
  }

  /**
   * Get the window reference of the first iframe within a specified card area.
   * @param id Card ID
   */
  getWindow (id: string): Window | null | undefined {
    return this.getIframeElement(id)?.contentWindow;
  }

  /**
   * Send a cross-document event to a specified iframe by adhering to a message structure; the receiving end must validate the source of the message.
   * @param id Card ID
   * @param type Event type
   * @param detail The payload of the event consumed by the iframe.
   */
  dispatchEvent (id: string, type: string, detail?: unknown): boolean {
    const targetWindow = this.getWindow(id);

    try {
      if (!targetWindow || typeof targetWindow.postMessage !== 'function') {
        return false;
      }
      targetWindow.postMessage({
        detail,
        payload: detail,
        source: CARD_HTML_EVENT_MESSAGE_SOURCE,
        type,
      }, '*');

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Create an element for the specified card and adjust the viewport and interaction state.
   * @param id Card ID
   * @param options optional root node and source file information
   * @returns Is the element hit mode successful?
   */
  private enterElementTargeting (
    id: string,
    options: HtmlElementSelectionPolicy & {
      lockViewport?: boolean;
      selectableRoot?: string;
      sourceFile?: string;
      sourceRevision?: number;
    } = {},
  ): boolean {
    const selectionKey = JSON.stringify([options.namespace ?? 'all', options.selectableRoot ?? 'body', options.includeSelector ?? '', options.excludeSelector ?? '', options.lockViewport === true]);

    if (this.state.elementTargeting?.id === id && this.state.elementTargeting.selectionKey === selectionKey) {
      return true;
    }
    const item = this.options.getItems().find(item => item.id === id);

    if (!isCardItem(item) || !this.resolveHTML(item)) {
      return false;
    }
    const shiftParam = { ...this.cardFocusShiftParam };
    const box = this.getViewportFocusBox(id, shiftParam, options.lockViewport === true);

    if (box.isEmpty()) {
      return false;
    }
    this.flushScheduledRender();
    const iframe = this.getIframeElement(id);

    if (!iframe) {
      return false;
    }
    this.exitElementTargeting({ restoreZoom: false });
    const viewportFocus = this.prepareEditingViewportFocus(box, shiftParam, this.options.getPixelBox?.(id));
    const session = new HtmlElementTargeting(iframe, {
      namespace: options.namespace,
      includeSelector: options.includeSelector,
      excludeSelector: options.excludeSelector,
      getWheelEventTarget: this.options.getCanvasEventTarget,
      /** Apply the scroll offset of an iframe to the canvas viewport. @param payload Wheel event data. */
      onWheel: payload => {
        this.panElementTargetingViewport(payload);
      },
      selectableRoot: options.selectableRoot ?? 'body',
      sourceFile: options.sourceFile ?? `${item.name || id}.html`,
      sourceRevision: options.sourceRevision,
    });

    this.state.elementTargeting = {
      id,
      lockViewport: options.lockViewport,
      selectionKey,
      ignoreViewportZoomChange: true,
      restoreViewport: viewportFocus?.restoreViewport,
      restoreViewportRange: viewportFocus?.restoreViewportRange,
      session,
    };
    session.on('hoverchange', selection => {
      this.emitElementTargeting('hoverchange', selection);
    });
    session.on('activate', selection => {
      this.emitElementTargeting('activate', selection);
    });
    session.on('selectionchange', selection => {
      this.emitElementTargeting('selectionchange', selection);
    });
    session.on('ready', document => {
      this.emitElementTargeting('ready', document);
    });
    this.interaction.syncContentInteraction(id);
    session.attach();
    iframe.style.pointerEvents = 'auto';
    iframe.tabIndex = 0;
    this.applyEditingViewportFocus(viewportFocus, options.lockViewport === true);
    const targeting = this.state.elementTargeting;

    if (targeting?.id === id) {
      targeting.ignoreViewportZoomChange = false;
    }
    this.scheduleRender();

    return true;
  }

  /**
   * Convert iframe wheel input to canvas translation without relying on synthetic events browsers may ignore.
   * @param payload Serializes the wheel data when the iframe is running.
   */
  private panElementTargetingViewport (payload: {
    deltaMode: number;
    deltaX: number;
    deltaY: number;
  }): void {
    if (this.state.elementTargeting?.lockViewport) {
      return;
    }
    const lineHeight = 16;
    const pageSize = Math.max(this.options.container.clientHeight, 1);
    const factor = payload.deltaMode === 1
      ? lineHeight
      : payload.deltaMode === 2
        ? pageSize
        : 1;
    const viewport = this.options.getViewport();

    this.options.setViewport({
      ...viewport,
      translation: [
        viewport.translation[0] - payload.deltaX * factor,
        viewport.translation[1] - payload.deltaY * factor,
      ],
    });
  }

  /**
   * Destroy the current element's session and restore the viewport as needed.
   * @param options Exit behavior configuration
   */
  private exitElementTargeting (options?: { restoreZoom?: boolean }): void {
    const targeting = this.state.elementTargeting;

    if (!targeting) {
      return;
    }
    this.state.elementTargeting = undefined;
    targeting.session.destroy();
    this.emitElementTargeting('selectionchange', null);
    this.emitElementTargeting('hoverchange', null);
    this.interaction.syncContentInteraction(targeting.id);
    if (options?.restoreZoom !== false) {
      if (targeting.restoreViewportRange && this.options.setViewportRange) {
        this.options.setViewportRange(targeting.restoreViewportRange);
      }
      if (targeting.restoreViewport) {
        this.options.setViewport(targeting.restoreViewport);
      }
    }
    this.scheduleRender();
  }

  /** Clear the selection in the current element's session. */
  private clearElementTargeting (): void {
    this.state.elementTargeting?.session.clearSelection();
  }

  /**
   * Dispatch events to listeners of the HTML Card item-hit API.
   * @param name Event name
   * @param payload Corresponding event payload
   */
  private emitElementTargeting<K extends HtmlElementTargetingEventName> (
    name: K,
    payload: HtmlElementTargetingEvents[K],
  ): void {
    const bucket = this.elementTargetingListeners.get(name);

    if (!bucket) {
      return;
    }
    bucket.forEach(listener => {
      listener(payload);
    });
  }

  /**
   * Query the current content of the specified card.
   * @param id Card ID
   * @returns Return null when the iframe is not yet mounted.
   */
  private getIframeElement (id: string): HTMLIFrameElement | null {
    return this.state.contentElements.get(id)?.querySelector<HTMLIFrameElement>('iframe') ?? null;
  }

  /**
   * Mount the overlay to the container, initialize DOM and events, and trigger the first frame render.
   * @internal
   */
  attach () {
    const { container } = this.options;
    const layer = document.createElement('div');

    if (getComputedStyle(container).position === 'static') {
      this.containerPositionBeforeAttach = container.style.position;
      this.adjustedContainerPosition = true;
      container.style.position = 'relative';
    }

    layer.className = 'artis-card-html-overlay-layer';
    layer.style.position = 'absolute';
    layer.style.inset = '0';
    layer.style.pointerEvents = 'none';

    container.appendChild(layer);
    this.state.layer = layer;
    this.initDOMEvents();
    this.initEvents();
    this.scheduleRender();
  }

  /**
   * Release the overlay, clear the render frame, clear the function, remove event listeners, and clean up DOM nodes.
   * @internal
   */
  dispose () {
    this.exitEditing({ restoreZoom: false });
    this.interactionListeners.clear();
    // 1. Cancel the rendering and interaction tasks in the schedule, preventing writes to the state during cleanup.
    this.autoHeight.finishAutoHeightResizeHistory();
    if (this.state.updateFrame !== undefined) {
      cancelAnimationFrame(this.state.updateFrame);
      this.state.updateFrame = undefined;
    }
    this._interaction?.dispose();
    this.exitElementTargeting({ restoreZoom: false });

    // 2. Release card content, interaction observers, and auto-height resources, then clear the corresponding index.
    this.state.cleanups.forEach(cleanup => {
      cleanup();
    });
    this.state.frameElements.clear();
    this.state.elements.clear();
    this.state.selectionElements.clear();
    this.state.contentScaleElements.clear();
    this.state.contentElements.clear();
    this.state.contentMountElements.clear();
    this.state.contentInteractionZones.clear();
    this.state.contentInteractionZoneCleanups.forEach(cleanup => {
      cleanup();
    });
    this.state.contentInteractionZoneCleanups.clear();
    this.state.contentInteractionResizeCleanups.forEach(cleanup => {
      cleanup();
    });
    this.state.contentInteractionResizeCleanups.clear();
    this.state.contents.clear();
    this.state.cleanups.clear();
    this.state.autoHeightCleanups.forEach(cleanup => {
      cleanup();
    });
    this.state.autoHeightCleanups.clear();
    this.state.autoHeightFrames.forEach(frame => {
      cancelAnimationFrame(frame);
    });
    this.state.autoHeightFrames.clear();
    this.state.autoHeightModes.clear();
    this.state.autoHeightInitialHeights.clear();
    this.state.autoHeightFeedback.clear();
    this.state.autoHeightStreamPhases.clear();
    this.state.autoHeightSyncStates.forEach(sync => {
      if (sync.finalMeasureFrame !== undefined) {
        cancelAnimationFrame(sync.finalMeasureFrame);
      }
    });
    this.state.autoHeightSyncStates.clear();
    this.eventCleanups.forEach(cleanup => {
      cleanup();
    });
    this.eventCleanups = [];

    // 3. Finally, remove shared DOM and container-level listeners, disconnect from the service and host document.
    this.state.layer?.remove();
    this.state.layer = undefined;
    this.state.selectionLayer = undefined;
    this.interactionOutline = undefined;
    this.options.container.removeEventListener('dblclick', this.handleContainerDoubleClick, true);
    this.options.container.removeEventListener('mousedown', this.handleContainerMouseDown, true);
    this.options.container.removeEventListener('pointerdown', this.handleContainerPointerDown, true);
    this.options.container.removeEventListener('mousemove', this.handleContainerMouseMove, true);
    this.options.container.removeEventListener('mouseleave', this.handleContainerMouseLeave, true);
    this.options.container.removeEventListener('contextmenu', this.handleContainerContextMenu, true);
    this.options.container.removeEventListener('wheel', this.handleContainerWheel);
    this.setViewportGestureListeners(false);
    window.removeEventListener('message', this.handleEditingMessage);
    if (this.adjustedContainerPosition && this.options.container.style.position === 'relative') {
      this.options.container.style.position = this.containerPositionBeforeAttach ?? '';
    }
    this.containerPositionBeforeAttach = undefined;
    this.adjustedContainerPosition = false;
  }

  /**
   * Schedule the next frame to render, repeating with the last value.
   * @internal
   */
  scheduleRender () {
    if (this.state.updateFrame !== undefined) {
      cancelAnimationFrame(this.state.updateFrame);
    }

    this.state.updateFrame = requestAnimationFrame(() => {
      this.state.updateFrame = undefined;
      this.render();
    });
  }

  /** Cancel the pending frame and immediately refresh the overlay with the current model. */
  private renderImmediately (): void {
    if (this.state.updateFrame !== undefined) {
      cancelAnimationFrame(this.state.updateFrame);
      this.state.updateFrame = undefined;
    }
    this.render();
  }

  /** Cancel the rendering frame for the queue and immediately refresh the overlay. */
  private flushScheduledRender (): void {
    if (this.state.updateFrame === undefined) {
      return;
    }
    cancelAnimationFrame(this.state.updateFrame);
    this.state.updateFrame = undefined;
    this.render();
  }

  /**
   * Clear the mounted content of a specified card so that it is recreated on the next render when the content is dynamically loaded.
   * @param id Card ID
   */
  private invalidateCardHTML (id: string) {
    this.content.cleanupOverlayContent(id);
  }

  /**
   * Convert a specified card to a PNG data URL.
   * @param id Card item ID
   * @param options Render dimensions, pixel ratio, and snapdom options.
   * @returns Returns the data URL on success, or undefined on failure or when the target is invalid.
   * @internal
   */
  async rasterize (id: string, options: CardRasterizeOptions): Promise<string | undefined> {
    if (this.state.updateFrame !== undefined) {
      cancelAnimationFrame(this.state.updateFrame);
      this.state.updateFrame = undefined;
    }
    this.render();

    const contentOverlay = this.state.contentElements.get(id);

    if (!contentOverlay || options.width <= 0 || options.height <= 0) {
      return undefined;
    }

    try {
      return await captureCardAsPng(contentOverlay, this.state.contents.get(id), options);
    } catch (error) {
      console.warn(`Failed to rasterize card ${id}.`, error);

      return undefined;
    }
  }

  /**
   * Subscribe to host events and return a list of cleanup functions.
   */
  private initEvents () {
    const events: (keyof BaseArtisEvents)[] = [
      'scene.datachange',
      'selection.change',
      'selection.preselectchange',
      'view.transform',
    ];

    const renderCleanups = events.map(event => {
      return this.options.emitter.on(event, () => {
        if (event === 'view.transform') {
          this.handleViewportTransform();
          this.interaction.invalidateContentInteractionZones();
          this.renderImmediately();

          return;
        }
        this.interaction.invalidateContentInteractionZones();
        this.scheduleRender();
      });
    });

    this.eventCleanups = [
      ...renderCleanups,
      this.options.emitter.on('item.propertychange', info => {
        this.interaction.invalidateContentInteractionZones();
        if (info.propertyKeys.includes('extension') && this.refresh(info.id)) {
          return;
        }
        this.scheduleRender();
      }),
      this.options.emitter.on('item.dragstart', type => {
        this.autoHeight.handleTransformDragStart(type);
      }),
      this.options.emitter.on('item.drag', type => {
        this.autoHeight.handleTransformDrag(type);
      }),
      this.options.emitter.on('item.dragend', type => {
        this.autoHeight.handleTransformDragEnd(type);
      }),
    ];
  }

  /**
   * Bind mouse events to the container, using capture phase.
   */
  private initDOMEvents () {
    this.setViewportGestureListeners(true);
    this.options.container.addEventListener('dblclick', this.handleContainerDoubleClick, true);
    this.options.container.addEventListener('mousedown', this.handleContainerMouseDown, true);
    this.options.container.addEventListener('pointerdown', this.handleContainerPointerDown, true);
    this.options.container.addEventListener('mousemove', this.handleContainerMouseMove, true);
    this.options.container.addEventListener('mouseleave', this.handleContainerMouseLeave, true);
    this.options.container.addEventListener('contextmenu', this.handleContainerContextMenu, true);
    // Inner DOM controls get the first chance to consume wheel (e.g. model zoom).
    this.options.container.addEventListener('wheel', this.handleContainerWheel, { passive: false });
    window.addEventListener('message', this.handleEditingMessage);
  }

  /** Capture user gestures before canvas tools; iframe element editing has its own document. */
  private setViewportGestureListeners (enabled: boolean): void {
    for (const type of ['pointerdown', 'mousedown', 'touchstart', 'wheel', 'keydown']) {
      if (enabled) {
        this.options.container.addEventListener(type, this.handleLockedViewportGesture, { capture: true, passive: false });
      } else {
        this.options.container.removeEventListener(type, this.handleLockedViewportGesture, true);
      }
    }
  }

  private handleLockedViewportGesture = (event: Event): void => {
    if (!this.state.elementTargeting?.lockViewport) {
      return;
    }
    const target = event.target;

    if (target instanceof Element && target.closest('[data-artis-element-targeting-ui]')) {
      return;
    }
    if (event instanceof KeyboardEvent && (event.code !== 'Space' ||
      (target instanceof Element && target.closest('input, textarea, [contenteditable="true"]')))) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private handleEditingMessage = (event: MessageEvent<unknown>): void => {
    const editingId = this.state.editing?.id;

    if (!editingId || !event.data || typeof event.data !== 'object') {
      return;
    }
    const message = event.data as Record<string, unknown>;

    if (message.source !== 'artis-card-html-interaction' || message.type !== 'escape') {
      return;
    }
    const iframes = this.state.contentElements.get(editingId)?.querySelectorAll('iframe');

    if (!iframes || !Array.from(iframes).some(iframe => iframe.contentWindow !== null && iframe.contentWindow === event.source)) {
      return;
    }
    const target = this.options.getCanvasEventTarget?.() ?? this.options.container;

    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  };

  /**
   * The HTML overlay will cover the canvas wheel listener, forwarding navigation input to the canvas.
   * @param event The container captures the wheel event.
   */
  private handleContainerWheel = (event: WheelEvent) => {
    const canvas = this.options.getCanvasEventTarget?.();

    if (event.defaultPrevented || !canvas || !(event.target instanceof Node) || this.state.layer?.contains(event.target) !== true) {
      return;
    }
    // When not focused, the content should continue to scroll independently. Pinching should always be handled by the viewport.
    if (!this.state.editing && !this.state.elementTargeting && !event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    canvas.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      clientX: event.clientX,
      clientY: event.clientY,
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      deltaZ: event.deltaZ,
      deltaMode: event.deltaMode,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
    }));
  };

  /**
   * Double-click to enter card editing mode, ignoring the operation when the cursor is inside the target card.
   * @param event Mouse event
   */
  private handleContainerDoubleClick = (event: MouseEvent) => {
    const editingId = this.state.editing?.id;

    if (editingId != null && editingId !== '' && this.interaction.isEventInsideOverlay(editingId, event)) {
      return;
    }

    const targetId = this.interaction.getHTMLCardIdByEvent(event);

    if (targetId == null || targetId === '') {
      if (editingId != null && editingId !== '') {
        this.exitEditing();
      }

      return;
    }
    if (!this.isEditableCard(targetId)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this.enterEditing(targetId);
  };

  /**
   * Pressing the mouse while not in edit mode exits the edit state.
   * @param event Mouse event
   */
  private handleContainerMouseDown = (event: MouseEvent) => {
    if (event.button === 0) {
      this.interaction.selectHTMLInteractionCard(event);
    }
    this.handleContainerPointerDown(event);
  };

  /** The canvas may not support mouse events, so handling the exit event should be done in the pointerdown capture phase. */
  private handleContainerPointerDown = (event: MouseEvent) => {
    const editingId = this.state.editing?.id;

    if (editingId == null || editingId === '' || this.interaction.isEventInsideOverlay(editingId, event)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this.exitInteraction();
  };

  /**
   * When transitioning to the hover state, synchronize pointer events on interactive elements.
   * @param event Mouse event
   */
  private handleContainerMouseMove = (event: MouseEvent) => {
    this.interaction.scheduleActiveContentInteractionSync(event);

    const hoverShellInteractiveId = this.interaction.getHoverShellInteractiveIdByEvent(event);

    if (this.state.hoverShellInteractiveId === hoverShellInteractiveId) {
      return;
    }

    const previousId = this.state.hoverShellInteractiveId;

    this.state.hoverShellInteractiveId = hoverShellInteractiveId;
    if (previousId != null && previousId !== '') {
      this.interaction.syncContentInteraction(previousId);
    }
    if (hoverShellInteractiveId != null && hoverShellInteractiveId !== '') {
      this.interaction.syncContentInteraction(hoverShellInteractiveId);
    }
  };

  /**
   * When the mouse leaves the DOM subtree of the container, remove the hover and content interaction states.
   * @param event The container captures the mouse leaving event.
   */
  private handleContainerMouseLeave = (event: MouseEvent) => {
    if (this.interaction.isMouseLeaveWithinContainer(event)) {
      return;
    }
    this._interaction?.dispose();
    this.interaction.setActiveContentInteraction(undefined);

    const previousId = this.state.hoverShellInteractiveId;

    if (previousId == null || previousId === '') {
      return;
    }

    this.state.hoverShellInteractiveId = undefined;
    this.interaction.syncContentInteraction(previousId);
  };

  /**
   * Forward the context menu events of the interactive area of the HTML document to the canvas, except for the area explicitly handled.
   * @param event The context menu event is triggered on the container.
   */
  private handleContainerContextMenu = (event: MouseEvent) => {
    const activeInteraction = this.state.activeContentInteraction;

    if (!activeInteraction || !this.interaction.isEventInsideOverlay(activeInteraction.id, event) || this.interaction.isHTMLContextMenuEvent(event)) {
      return;
    }
    const canvas = this.options.getCanvasEventTarget?.();

    if (!canvas) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this.interaction.setActiveContentInteraction(undefined);
    canvas.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: event.clientX,
      clientY: event.clientY,
      screenX: event.screenX,
      screenY: event.screenY,
      button: event.button,
      buttons: event.buttons,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
    }));
  };

  /**
   * The viewport is reset when it is changed externally.
   */
  private handleViewportTransform () {
    const editing = this.state.editing;
    const targeting = this.state.elementTargeting;

    if (editing?.restoreViewport && !editing.ignoreViewportZoomChange) {
      const viewport = this.options.getViewport();

      if (
        viewport.zoom !== editing.restoreViewport.zoom ||
        viewport.translation[0] !== editing.restoreViewport.translation[0] ||
        viewport.translation[1] !== editing.restoreViewport.translation[1]
      ) {
        editing.restoreViewport = undefined;
      }
    }

    if (targeting?.restoreViewport && !targeting.ignoreViewportZoomChange && !targeting.lockViewport) {
      const viewport = this.options.getViewport();

      if (
        viewport.zoom !== targeting.restoreViewport.zoom ||
        viewport.translation[0] !== targeting.restoreViewport.translation[0] ||
        viewport.translation[1] !== targeting.restoreViewport.translation[1]
      ) {
        targeting.restoreViewport = undefined;
      }
    }
  }

  /**
   * Main rendering flow: refresh frame/card overlays, remove invisible items, and synchronize stacking order.
   */
  private render () {
    const { layer, elements } = this.state;

    if (!layer) {
      return;
    }

    // 1. First, blend the frame overlay and the independent selection layer to establish the parent relationship needed for card mounting.
    const items = this.options.getItems();
    const frameByChildId = this.renderFrameOverlays(items, layer);
    const selectionLayer = this.getOrCreateSelectionLayer(layer);
    const visibleCardIds = new Set<string>();
    let editingVisible = false;

    // 2. Update the geometry, content, and interaction state of each visible card.
    items.forEach(item => {
      if (!isCardItem(item) || !item.visible || this.resolveHTML(item) === undefined) {
        return;
      }

      const itemBox = this.options.getViewBox(item.id);
      const itemTransform = this.options.getViewTransform(item.id);

      if (itemBox.isEmpty() || !itemTransform) {
        return;
      }
      visibleCardIds.add(item.id);
      editingVisible ||= this.state.editing?.id === item.id;
      const frameId = frameByChildId.get(item.id);
      const frameOverlay = frameId != null && frameId !== '' ? this.state.frameElements.get(frameId) : undefined;
      const parentOverlay = frameOverlay ?? layer;
      const frameBox = frameId != null && frameId !== '' ? this.options.getViewBox(frameId) : undefined;
      const overlay = this.getOrCreateOverlay(item.id, parentOverlay, elements);
      const contentOverlay = this.getOrCreateContentOverlay(item.id, overlay);
      const selectionOverlay = this.getOrCreateSelectionOverlay(item.id, selectionLayer);

      const html = this.resolveHTML(item);
      const offsetX = frameBox && !frameBox.isEmpty() ? frameBox.min.x : 0;
      const offsetY = frameBox && !frameBox.isEmpty() ? frameBox.min.y : 0;
      const boxStyle = getCardOverlayBoxStyle(
        itemBox,
        itemTransform,
        item.property.width,
        item.property.height,
        offsetX,
        offsetY,
      );

      overlay.style.left = boxStyle.left;
      overlay.style.top = boxStyle.top;
      overlay.style.width = boxStyle.width;
      overlay.style.height = boxStyle.height;
      overlay.style.transform = boxStyle.transform;
      overlay.style.transformOrigin = '0 0';
      const selectionBoxStyle = getCardOverlayBoxStyle(
        itemBox,
        itemTransform,
        item.property.width,
        item.property.height,
        0,
        0,
      );

      selectionOverlay.style.left = selectionBoxStyle.left;
      selectionOverlay.style.top = selectionBoxStyle.top;
      selectionOverlay.style.width = selectionBoxStyle.width;
      selectionOverlay.style.height = selectionBoxStyle.height;
      selectionOverlay.style.transform = selectionBoxStyle.transform;
      selectionOverlay.style.transformOrigin = '0 0';
      if (html) {
        this.content.applyHTMLRootConfig(overlay, html);
        this.content.applyHTMLRootConfig(selectionOverlay, html);
      }
      this.content.makeSelectionOverlayTransparent(selectionOverlay);
      this.syncOverlaySelection(item.id, overlay, selectionOverlay);
      this.syncContentScale(item.id, boxStyle.contentWidth, boxStyle.contentHeight);
      if (html && !this.state.contents.has(item.id)) {
        this.content.renderOverlayHTML(item.id, contentOverlay, html);
      }
      this.autoHeight.syncAutoHeight(item.id, this.resolveTypeConfig(item)?.autoHeight === true || item.property.autoHeight === true);
      this.interaction.syncContentInteraction(item.id);
    });

    // 3. Remove content invisible in this pass, exit invalid editing states, then restore DOM stacking order together.
    elements.forEach((_overlay, id) => {
      if (visibleCardIds.has(id)) {
        return;
      }
      this.content.removeOverlay(id);
    });

    if (this.state.editing && !editingVisible) {
      this.exitEditing();
    }

    this.syncInteractionOutline(selectionLayer);
    this.syncOverlayOrder(items, frameByChildId, visibleCardIds);
  }

  /**
   * Synchronize stacking order of root items and children within each frame in sequence.
   * @param items All canvas items
   * @param frameByChildId Card belongs to the frame mapping.
   * @param visibleCardIds Current visible card collection
   */
  private syncOverlayOrder (items: ArtisItem[], frameByChildId: Map<string, string>, visibleCardIds: Set<string>): void {
    const { layer } = this.state;

    if (!layer) {
      return;
    }

    // 1. Arrange root frames and card layers in order by canvas item, ensuring that independent selection layers are always above others.
    const rootElements: HTMLElement[] = [];

    for (const item of items) {
      if (isFrameItem(item) && item.visible) {
        const frameOverlay = this.state.frameElements.get(item.id);

        if (frameOverlay) {
          rootElements.push(frameOverlay);
        }
        continue;
      }

      if (!isCardItem(item) || !visibleCardIds.has(item.id) || frameByChildId.has(item.id)) {
        continue;
      }

      const overlay = this.state.elements.get(item.id);

      if (overlay) {
        rootElements.push(overlay);
      }
    }

    syncElementStackOrder(rootElements);
    if (this.state.selectionLayer) {
      this.state.selectionLayer.style.zIndex = `${rootElements.length + 1}`;
    }

    // 2. Reorder the visible subcards within the clipping boundaries of each frame in the same canvas order.
    this.state.frameElements.forEach((frameOverlay, frameId) => {
      const frameElements: HTMLElement[] = [];

      for (const item of items) {
        if (!isCardItem(item) || !visibleCardIds.has(item.id) || frameByChildId.get(item.id) !== frameId) {
          continue;
        }

        const overlay = this.state.elements.get(item.id);

        if (overlay) {
          frameElements.push(overlay);
        }
      }

      syncElementStackOrder(frameElements);
    });
  }

  /**
   * Get the selection outline layer independent of the frame cropping layer, ensuring it belongs to the current coverage layer root node.
   * @param layer Covering layer root node
   */
  private getOrCreateSelectionLayer (layer: HTMLElement): HTMLElement {
    if (this.state.selectionLayer) {
      if (this.state.selectionLayer.parentElement !== layer) {
        layer.appendChild(this.state.selectionLayer);
      }

      return this.state.selectionLayer;
    }

    const selectionLayer = layer.ownerDocument.createElement('div');

    selectionLayer.className = 'artis-card-html-overlay-selection-layer';
    selectionLayer.style.position = 'absolute';
    selectionLayer.style.inset = '0';
    selectionLayer.style.pointerEvents = 'none';
    selectionLayer.style.outline = 'none';
    selectionLayer.style.zIndex = '1';
    layer.appendChild(selectionLayer);
    this.state.selectionLayer = selectionLayer;

    return selectionLayer;
  }

  /**
   * Render the visible layer and clean up the disappeared frames. Return the mapping from sub-cards to their respective frames.
   * @param items All canvas items
   * @param layer Covering layer root node
   * @returns Mapping of sub-card IDs to frame IDs.
   */
  private renderFrameOverlays (items: ArtisItem[], layer: HTMLElement): Map<string, string> {
    const visibleFrameIds = new Set<string>();
    const frameByChildId = new Map<string, string>();

    items.forEach(item => {
      if (!isFrameItem(item) || !item.visible) {
        return;
      }

      const frameBox = this.options.getViewBox(item.id);

      if (frameBox == null || frameBox.isEmpty()) {
        return;
      }

      visibleFrameIds.add(item.id);
      item.children.forEach(childId => {
        frameByChildId.set(childId, item.id);
      });

      const frameOverlay = this.getOrCreateFrameOverlay(item.id, layer);

      frameOverlay.style.left = `${frameBox.min.x}px`;
      frameOverlay.style.top = `${frameBox.min.y}px`;
      frameOverlay.style.width = `${frameBox.max.x - frameBox.min.x}px`;
      frameOverlay.style.height = `${frameBox.max.y - frameBox.min.y}px`;
    });

    this.state.frameElements.forEach((frameOverlay, id) => {
      if (visibleFrameIds.has(id)) {
        return;
      }
      frameOverlay.remove();
      this.state.frameElements.delete(id);
    });

    return frameByChildId;
  }

  /**
   * Get or create a frame overlay element.
   * @param id Frame ID
   * @param layer Covering layer root node
   * @returns Frame layer DOM
   */
  private getOrCreateFrameOverlay (id: string, layer: HTMLElement): HTMLElement {
    let frameOverlay = this.state.frameElements.get(id);

    if (frameOverlay) {
      return frameOverlay;
    }

    frameOverlay = document.createElement('div');
    frameOverlay.className = 'artis-frame-html-overlay';
    frameOverlay.dataset.itemId = id;
    frameOverlay.style.position = 'absolute';
    frameOverlay.style.overflow = 'hidden';
    frameOverlay.style.pointerEvents = 'none';
    layer.appendChild(frameOverlay);
    this.state.frameElements.set(id, frameOverlay);

    return frameOverlay;
  }

  /**
   * Create or get a card overlay element. If necessary, migrate the parent node.
   * @param id Card ID
   * @param parent Parent node
   * @param elements Element cache table
   * @returns Card overlay DOM
   */
  private getOrCreateOverlay (id: string, parent: HTMLElement, elements: Map<string, HTMLElement>): HTMLElement {
    let overlay = elements.get(id);

    if (overlay) {
      if (overlay.parentElement !== parent) {
        parent.appendChild(overlay);
      }

      return overlay;
    }

    overlay = document.createElement('div');
    overlay.className = 'artis-card-html-overlay';
    overlay.dataset.itemId = id;
    overlay.style.position = 'absolute';
    overlay.style.overflow = 'hidden';
    overlay.style.pointerEvents = 'none';
    parent.appendChild(overlay);
    elements.set(id, overlay);

    return overlay;
  }

  /**
   * Get the selection border element of the card, and move it to an independent selection layer if necessary to avoid frame clipping.
   * @param id Card ID
   * @param parent Independently select layer nodes
   */
  private getOrCreateSelectionOverlay (id: string, parent: HTMLElement): HTMLElement {
    let overlay = this.state.selectionElements.get(id);

    if (overlay) {
      if (overlay.parentElement !== parent) {
        parent.appendChild(overlay);
      }

      return overlay;
    }

    overlay = document.createElement('div');
    overlay.className = 'artis-card-html-overlay-selection';
    overlay.dataset.itemId = id;
    overlay.style.position = 'absolute';
    overlay.style.pointerEvents = 'none';
    overlay.style.zIndex = '1';
    parent.appendChild(overlay);
    this.state.selectionElements.set(id, overlay);

    return overlay;
  }

  /**
   * Synchronize host selection/preselection state to the content overlay and separate stroke layer.
   * @param id Card ID
   * @param overlay Content overlay layer
   * @param selectionOverlay Select independent edge elements
   */
  private syncOverlaySelection (id: string, overlay: HTMLElement, selectionOverlay: HTMLElement): void {
    const isSelected = this.options.getSelectedItemIds().includes(id);
    const isPreSelected = !isSelected && this.options.getPreSelectedItemId() === id;
    const isInteracting = this.state.editing?.id === id;

    selectionOverlay.dataset.editing = isInteracting ? 'true' : 'false';
    overlay.dataset.selected = isSelected ? 'true' : 'false';
    overlay.dataset.preSelected = isPreSelected ? 'true' : 'false';
    selectionOverlay.dataset.selected = isSelected ? 'true' : 'false';
    selectionOverlay.dataset.preSelected = isPreSelected ? 'true' : 'false';
    selectionOverlay.style.boxShadow = isInteracting
      ? ''
      : isSelected
        ? this.getSelectionBoxShadow()
        : isPreSelected
          ? this.getPreSelectionBoxShadow()
          : '';
  }

  /**
   * Draw interaction borders in view coordinates so card scaling does not thicken strokes or halos.
   * @param parent Independent selection layer that does not follow the card changes.
   */
  private syncInteractionOutline (parent: HTMLElement): void {
    const id = this.state.editing?.id;
    const transform = id === undefined ? undefined : this.options.getViewTransform(id);

    if (!transform) {
      this.interactionOutline?.remove();
      this.interactionOutline = undefined;

      return;
    }
    const namespace = 'http://www.w3.org/2000/svg';

    if (!this.interactionOutline) {
      const svg = document.createElementNS(namespace, 'svg');

      svg.classList.add('artis-card-html-interaction-outline');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:2';
      const style = document.createElementNS(namespace, 'style');

      style.textContent = `
        @keyframes artis-card-interaction-breathe { 0%, 100% { opacity: .08; } 50% { opacity: 1; } }
        .artis-card-html-interaction-glow { filter: blur(3px); animation: artis-card-interaction-breathe 2.8s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .artis-card-html-interaction-glow { animation: none; opacity: .6; } }
      `;
      svg.appendChild(style);
      for (const width of [12, 1.5]) {
        const path = document.createElementNS(namespace, 'path');

        if (width === 12) {
          path.classList.add('artis-card-html-interaction-glow');
        }
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke-width', String(width));
        path.setAttribute('stroke-linejoin', 'round');
        svg.appendChild(path);
      }
      parent.appendChild(svg);
      this.interactionOutline = svg;
    }
    const points = getTransformedBoxCorners(transform);
    const pathData = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${formatCssNumber(point.x)} ${formatCssNumber(point.y)}`).join(' ') + ' Z';
    const edge = this.options.getSelectionEdgeStyle();

    this.interactionOutline.dataset.itemId = id;
    this.interactionOutline.querySelectorAll('path').forEach((path, index) => {
      path.setAttribute('d', pathData);
      path.setAttribute('stroke', formatCssColor(edge.color, edge.alpha * (index === 0 ? 0.6 : 1)));
    });
  }

  /** Build an inset stroke from the host selection style without consuming layout space. */
  private getSelectionBoxShadow (): string {
    const { color, alpha, width } = this.options.getSelectionEdgeStyle();

    return `inset 0 0 0 ${formatCssNumber(width)}px ${formatCssColor(color, alpha)}`;
  }

  /** Build an inset stroke from the host preselection style without consuming layout space. */
  private getPreSelectionBoxShadow (): string {
    const { color, alpha, width } = this.options.getPreSelectionEdgeStyle();

    return `inset 0 0 0 ${formatCssNumber(width)}px ${formatCssColor(color, alpha)}`;
  }

  /**
   * Get or create content container and scaling container while maintaining parent-child relationship.
   * @param id Card ID
   * @param overlay Card overlay
   * @returns Content container DOM
   */
  private getOrCreateContentOverlay (id: string, overlay: HTMLElement): HTMLElement {
    let contentOverlay = this.state.contentElements.get(id);
    let scaleOverlay = this.state.contentScaleElements.get(id);

    if (contentOverlay) {
      if (!scaleOverlay) {
        scaleOverlay = this.createContentScaleOverlay(id);
        scaleOverlay.appendChild(contentOverlay);
        this.state.contentScaleElements.set(id, scaleOverlay);
      }

      if (scaleOverlay.parentElement !== overlay) {
        overlay.appendChild(scaleOverlay);
      }

      if (contentOverlay.parentElement !== scaleOverlay) {
        scaleOverlay.appendChild(contentOverlay);
      }

      return contentOverlay;
    }

    scaleOverlay = this.createContentScaleOverlay(id);

    contentOverlay = document.createElement('div');
    contentOverlay.className = 'artis-card-html-overlay-content';
    contentOverlay.dataset.itemId = id;
    contentOverlay.style.position = 'absolute';
    contentOverlay.style.left = '0';
    contentOverlay.style.top = '0';
    contentOverlay.style.overflow = 'hidden';
    contentOverlay.style.pointerEvents = 'none';

    scaleOverlay.appendChild(contentOverlay);
    overlay.appendChild(scaleOverlay);
    this.state.contentScaleElements.set(id, scaleOverlay);
    this.state.contentElements.set(id, contentOverlay);

    return contentOverlay;
  }

  /**
   * Create a DOM container for content scaling.
   * @param id Card ID
   * @returns Scale the DOM container.
   */
  private createContentScaleOverlay (id: string): HTMLElement {
    const scaleOverlay = document.createElement('div');

    scaleOverlay.className = 'artis-card-html-overlay-content-scale';
    scaleOverlay.dataset.itemId = id;
    scaleOverlay.style.position = 'absolute';
    scaleOverlay.style.left = '0';
    scaleOverlay.style.top = '0';
    scaleOverlay.style.transformOrigin = '0 0';
    scaleOverlay.style.pointerEvents = 'none';

    return scaleOverlay;
  }

  /**
   * Scale the card dimensions to match the content container dimensions, skipping invalid dimensions.
   * @param id Card ID
   * @param width Set the card width.
   * @param height Set the height of the card.
   */
  private syncContentScale (id: string, width: number, height: number) {
    const scaleOverlay = this.state.contentScaleElements.get(id);
    const contentOverlay = this.state.contentElements.get(id);

    if (!scaleOverlay || !contentOverlay || width <= 0 || height <= 0) {
      return;
    }

    const nextWidth = `${width}px`;
    const nextHeight = `${height}px`;
    const sizeChanged = scaleOverlay.style.width !== nextWidth || scaleOverlay.style.height !== nextHeight;

    scaleOverlay.style.width = nextWidth;
    scaleOverlay.style.height = nextHeight;
    scaleOverlay.style.transform = 'none';
    contentOverlay.style.width = nextWidth;
    contentOverlay.style.height = nextHeight;
    if (sizeChanged && this.state.autoHeightModes.get(id) === 'message') {
      this.autoHeight.requestAutoHeightFromIframes(id, contentOverlay);
    }
    if (sizeChanged) {
      this.interaction.invalidateContentInteractionZones(id);
    }
  }

  /**
   * Enter the specified card editing state, adjusting the viewport as necessary and recording the restoration information.
   * @param id Card ID
   */
  private enterEditing (id: string) {
    if (this.state.editing?.id === id) {
      return;
    }
    if (!this.isEditableCard(id)) {
      return;
    }

    const shiftParam = { ...this.cardFocusShiftParam };
    const box = this.getViewportFocusBox(id, shiftParam);

    if (box.isEmpty()) {
      return;
    }

    this.exitEditing({ restoreZoom: false });
    const viewportFocus = this.prepareEditingViewportFocus(box, shiftParam, this.options.getPixelBox?.(id));

    this.state.editing = {
      id,
      restoreViewport: viewportFocus?.restoreViewport,
      restoreViewportRange: viewportFocus?.restoreViewportRange,
      ignoreViewportZoomChange: true,
    };
    this.interaction.syncContentInteraction(id);
    this.applyEditingViewportFocus(viewportFocus);
    const editing = this.state.editing;

    if (editing?.id === id) {
      editing.ignoreViewportZoomChange = false;
      this.interactionListeners.forEach(listener => listener(id));
    }
    this.scheduleRender();
  }

  /**
   * Determine if card types allow entering the HTML editing state; default allow when not explicitly closed.
   * @param id Card ID
   */
  private isEditableCard (id: string): boolean {
    const item = this.options.getItems().find(item => item.id === id);

    return isCardItem(item) && this.resolveTypeConfig(item)?.editable !== false;
  }

  /**
   * Get the pixel bounding box that corresponds to the current focus rule on the host.
   * @param id Card ID
   * @param shiftParam This focuses on the snapshot of the used viewport parameters.
   * @param useFullBox Whether to use the full card bounds
   */
  private getViewportFocusBox (id: string, shiftParam: ViewportFitShiftParam, useFullBox = false): Box2 {
    const item = this.options.getItems().find(item => item.id === id);

    if (useFullBox || (isCardItem(item) && this.resolveTypeConfig(item)?.focusMode === 'fit')) {
      const box = this.options.getPixelBox?.(id);

      if (box && !box.isEmpty()) {
        return box;
      }
    }

    return this.options.getViewportFocusBox(id, shiftParam);
  }

  /**
   * Calculate the viewport box that needs focus when entering edit mode and the snapshot restore.
   * @param box The current bounding box of the card.
   * @param rangeBox for browsing the entire content with a full-pixel bounding box
   * @param shiftParam This focuses on the snapshot of the used viewport parameters.
   * @returns return undefined;
   */
  private prepareEditingViewportFocus (
    box: Box2,
    shiftParam: ViewportFitShiftParam,
    rangeBox?: Box2,
  ): EditingViewportFocus {
    const currentViewport = this.options.getViewport();

    return {
      box,
      rangeBox: rangeBox && !rangeBox.isEmpty() ? rangeBox : box,
      shiftParam,
      restoreViewportRange: this.options.getViewportRange?.(),
      restoreViewport: {
        zoom: currentViewport.zoom,
        translation: [...currentViewport.translation],
      },
    };
  }

  /**
   * Calculate the viewport focus before the application enters the edit state.
   * @param focus Viewport Focus Information
   */
  private applyEditingViewportFocus (focus: EditingViewportFocus | undefined, lockViewport = false): void {
    if (focus) {
      // Run the original focus flow first so temporary bounds cannot alter the focus calculation's result.
      this.options.viewportFit(focus.box, focus.shiftParam);
      // Locks the session to maintain the existing zoom and pan boundaries, restoring the viewport to its state before the session ends.
      if (lockViewport) {return;}
      const scale = focus.shiftParam.scale ?? 1.2;
      const viewportRange = this.options.getViewportRangeByBox?.(
        focus.rangeBox,
        scale,
        // Allow to zoom out by the ratio to remove focus padding, with initial focus calculation unchanged.
        this.options.getViewport().zoom * Math.max(1, scale),
        // The focus should be on the completion ratio, which is the new minimum ratio, and it should not allow the focus to shrink.
        this.options.getViewport().zoom,
      );

      if (viewportRange && this.options.setViewportRange) {
        this.options.setViewportRange(viewportRange);
      }
    }
  }

  /**
   * Exit the current editing state and control whether the viewport is restored.
   * @param options Set restoreZoom to false to skip viewport restoration
   */
  private exitEditing (options?: { restoreZoom?: boolean }) {
    const editing = this.state.editing;

    if (!editing) {
      return;
    }

    const activeElement = document.activeElement;

    if (activeElement instanceof HTMLElement && this.state.contentElements.get(editing.id)?.contains(activeElement)) {
      activeElement.blur();
    }
    this.state.editing = undefined;
    this.interactionListeners.forEach(listener => listener(undefined));
    this.interaction.syncContentInteraction(editing.id);

    if (options?.restoreZoom === false) {
      this.scheduleRender();

      return;
    }

    if (editing.restoreViewportRange && this.options.setViewportRange) {
      this.options.setViewportRange(editing.restoreViewportRange);
    }
    if (editing.restoreViewport) {
      this.options.setViewport(editing.restoreViewport);
    }
    this.scheduleRender();
  }

  /**
   * Merge optional fields into a complete card focus configuration object and return an independent object.
   * @param base Current complete configuration
   * @param override Cover the fields
   */
  private mergeCardFocusShiftParam (
    base: Required<ViewportFitShiftParam>,
    override?: ViewportFitShiftParam,
  ): Required<ViewportFitShiftParam> {
    return {
      left: override?.left ?? base.left,
      right: override?.right ?? base.right,
      top: override?.top ?? base.top,
      bottom: override?.bottom ?? base.bottom,
      scale: override?.scale ?? base.scale,
    };
  }

}

/**
 * Convert numerical colors to writable DOM style rgba strings.
 * @param color Hexadecimal RGB values
 * @param alpha Transparency
 */
function formatCssColor (color: number, alpha: number): string {
  const normalizedColor = Math.max(0, Math.min(0xFFFFFF, Math.round(color)));
  const red = normalizedColor >> 16 & 0xFF;
  const green = normalizedColor >> 8 & 0xFF;
  const blue = normalizedColor & 0xFF;

  return `rgba(${red}, ${green}, ${blue}, ${formatCssNumber(alpha)})`;
}

/**
 * Round the finite numbers to a maximum of six decimal places. Return zero for non-finite values.
 * @param value The formatted value to be processed.
 */
function formatCssNumber (value: number): string {
  const normalized = Number.isFinite(value) ? value : 0;

  return Number(normalized.toFixed(6)).toString();
}
