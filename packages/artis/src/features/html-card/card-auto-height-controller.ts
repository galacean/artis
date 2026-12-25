import { isCardItem } from '../../core';
import type { ArtisItem } from '../../core';
import { clampCardAutoHeight, trackAutoHeightFeedback } from './auto-height-layout';
import type { AutoHeightLayoutIdentity } from './auto-height-layout';
import { requestCardHTMLAutoHeight } from './auto-height-runtime';
import type { CardHTMLAutoHeightMeasurement, CardHTMLStreamRuntimePhase } from './auto-height-runtime';
import type { AutoHeightSyncState, CardAutoHeightControllerHost } from './types';
const AUTO_HEIGHT_EPSILON = 0.5;

const AUTO_HEIGHT_SHRINK_EPSILON = 1;

const AUTO_HEIGHT_WIDTH_EPSILON = 1;

const AUTO_HEIGHT_RESIZE_FINALIZE_TIMEOUT = 1000;

/** Has height measurement, feedback suppression, drag history merging, and dimension observer. @internal */
export class CardAutoHeightController {

  /** Inject shared state and cross-domain ports.
   * @param host Host dependencies
   */
  constructor (private readonly host: CardAutoHeightControllerHost) {}
  /**
   * Get or initialize the automatic height synchronization state for a specified card.
   * @param id Card ID
   * @returns Automatic height requests and content version status
   */
  getAutoHeightSyncState (id: string): AutoHeightSyncState {
    let sync = this.host.state.autoHeightSyncStates.get(id);

    if (!sync) {
      sync = { contentRevision: 0, requestId: 0, requestWidth: 0 };
      this.host.state.autoHeightSyncStates.set(id, sync);
    }

    return sync;
  }

  /**
   * Filter cards that are enabled to automatically adjust their height.
   * @returns List of card IDs
   */
  getSelectedAutoHeightIds (): string[] {
    return this.host.options.getSelectedItemIds().filter(id => {
      const item = this.host.options.getItems().find(candidate => candidate.id === id);

      return this.isAutoHeightEnabled(item);
    });
  }

  /**
   * Create an automatic height history batch when the dimension drag starts.
   * @param type Gizmo interaction type
   */
  handleTransformDragStart (type: string): void {
    if (type !== 'resize-selection') {
      return;
    }
    const ids = this.getSelectedAutoHeightIds();

    if (ids.length === 0) {
      return;
    }
    this.finishAutoHeightResizeHistory();
    this.host.options.historyBatch.begin();
    this.host.state.autoHeightResizeHistory = {
      ids: new Set(ids),
      finalRequestIds: new Map(),
      pendingIds: new Set(),
      finalizing: false,
    };
  }

  /**
   * Synchronize HTML width immediately on the drag hot path so the overlay does not consistently trail Gizmo by one frame.
   * @param type Gizmo interaction type
   */
  handleTransformDrag (type: string): void {
    const ids = this.getSelectedAutoHeightIds();

    if (type !== 'resize-selection' || ids.length === 0) {
      return;
    }

    const widthChanged = ids.some(id => {
      const item = this.host.options.getItems().find(candidate => candidate.id === id);
      const scaleOverlay = this.host.state.contentScaleElements.get(id);

      return isCardItem(item) && Number.parseFloat(scaleOverlay?.style.width ?? '') !== item.property.width;
    });

    if (widthChanged) {
      this.host.renderImmediately();
    }
  }

  /**
   * End the transformation by synchronously setting the final width and, in the next frame, measure the final height again.
   * @param type Gizmo interaction type
   */
  handleTransformDragEnd (type: string): void {
    const history = this.host.state.autoHeightResizeHistory;

    if (type !== 'resize-selection' || !history) {
      return;
    }
    const ids = [...history.ids];

    history.finalizing = true;
    history.pendingIds = new Set(ids);
    this.host.renderImmediately();
    history.timeout = setTimeout(() => {
      this.finishAutoHeightResizeHistory();
    }, AUTO_HEIGHT_RESIZE_FINALIZE_TIMEOUT);
    ids.forEach(id => {
      this.scheduleFinalAutoHeightMeasure(id);
    });
    if (ids.length === 0) {
      this.finishAutoHeightResizeHistory();
    }
  }

  /**
   * Measure the final height of the specified card on the next frame request or execution.
   * @param id Card ID
   */
  scheduleFinalAutoHeightMeasure (id: string): void {
    const sync = this.getAutoHeightSyncState(id);

    if (sync.finalMeasureFrame !== undefined) {
      cancelAnimationFrame(sync.finalMeasureFrame);
    }

    sync.finalMeasureFrame = requestAnimationFrame(() => {
      sync.finalMeasureFrame = undefined;
      this.host.state.autoHeightFeedback.delete(id);

      const item = this.host.options.getItems().find(candidate => candidate.id === id);

      if (!this.isAutoHeightEnabled(item)) {
        this.settleAutoHeightResizeHistory(id);

        return;
      }
      const contentOverlay = this.host.state.contentElements.get(id);

      if (this.host.state.autoHeightModes.get(id) === 'message' && contentOverlay) {
        const requestId = this.requestAutoHeightFromIframes(id, contentOverlay);
        const history = this.host.state.autoHeightResizeHistory;

        if (requestId !== undefined && history != null && history.pendingIds.has(id)) {
          history.finalRequestIds.set(id, requestId);
        } else {
          this.measureAutoHeight(id);
          this.settleAutoHeightResizeHistory(id);
        }

        return;
      }
      this.measureAutoHeight(id);
      this.settleAutoHeightResizeHistory(id);
    });
  }

  /**
   * Mark the final height measurement of the specified card and close the history once all cards are completed.
   * @param id Card ID
   */
  settleAutoHeightResizeHistory (id: string): void {
    const history = this.host.state.autoHeightResizeHistory;

    if (history?.finalizing !== true) {
      return;
    }
    history.pendingIds.delete(id);
    history.finalRequestIds.delete(id);
    if (history.pendingIds.size === 0) {
      this.finishAutoHeightResizeHistory();
    }
  }

  /** End the automatic height dimension history batch and clean up the expired tasks. */
  finishAutoHeightResizeHistory (): void {
    const history = this.host.state.autoHeightResizeHistory;

    if (!history) {
      return;
    }
    if (history.timeout !== undefined) {
      clearTimeout(history.timeout);
    }
    this.host.state.autoHeightResizeHistory = undefined;
    this.host.options.historyBatch.end('card.resizeAutoHeight');
  }

  /**
   * Report the latest natural height of a specified card to the content zone for all iframe requests.
   * @param id Card ID
   * @param contentOverlay Content container
   */
  requestAutoHeightFromIframes (id: string, contentOverlay: HTMLElement): number | undefined {
    const iframes = Array.from(contentOverlay.querySelectorAll('iframe'));
    const item = this.host.options.getItems().find(candidate => candidate.id === id);

    if (!isCardItem(item) || iframes.length === 0) {
      return undefined;
    }

    const sync = this.getAutoHeightSyncState(id);

    sync.requestId += 1;
    sync.requestWidth = item.property.width;
    iframes.forEach(iframe => {
      requestCardHTMLAutoHeight(iframe, id, {
        requestId: sync.requestId,
        expectedWidth: item.property.width,
      });
    });

    return sync.requestId;
  }

  /**
   * Accept only iframe heights matching the current card width and latest explicit request.
   * @param id Card ID
   * @param measurement Measure the height of an iframe.
   */
  handleAutoHeightMeasurement (id: string, measurement: CardHTMLAutoHeightMeasurement): void {
    const item = this.host.options.getItems().find(candidate => candidate.id === id);

    if (!isCardItem(item) || Math.abs(measurement.measuredWidth - item.property.width) > AUTO_HEIGHT_WIDTH_EPSILON) {
      return;
    }

    if (measurement.requestId !== undefined) {
      const sync = this.host.state.autoHeightSyncStates.get(id);

      if (measurement.requestId !== sync?.requestId ||
          Math.abs((sync?.requestWidth ?? 0) - item.property.width) > AUTO_HEIGHT_WIDTH_EPSILON) {
        return;
      }
    }

    this.applyAutoHeight(id, measurement.height, {
      contentRevision: measurement.contentRevision,
      width: measurement.measuredWidth,
    });
    const history = this.host.state.autoHeightResizeHistory;

    if (measurement.requestId !== undefined && history?.finalRequestIds.get(id) === measurement.requestId) {
      this.settleAutoHeightResizeHistory(id);
    }
  }

  /**
   * Synchronize the automatic height listening state and disable it by cleaning up.
   * @param id Card ID
   * @param enabled Enable automatic height adjustment
   */
  syncAutoHeight (id: string, enabled: boolean) {
    if (!enabled) {
      this.cleanupAutoHeight(id);

      return;
    }

    this.ensureAutoHeightMode(id);
    if (this.host.state.autoHeightModes.get(id) === 'message') {
      const cleanup = this.host.state.autoHeightCleanups.get(id);

      cleanup?.();
      this.host.state.autoHeightCleanups.delete(id);

      return;
    }
    if (!this.host.state.autoHeightCleanups.has(id)) {
      this.host.state.autoHeightCleanups.set(id, this.createAutoHeightObserver(id));
    }

    this.scheduleAutoHeightMeasure(id);
  }

  /**
   * Initialize the automatic height channel by content type: document content uses messages, host DOM uses measurements.
   * @param id Card ID
   */
  ensureAutoHeightMode (id: string): void {
    if (this.host.state.autoHeightModes.has(id)) {
      return;
    }

    const content = this.host.state.contents.get(id)?.content;

    if (!content) {
      return;
    }

    this.host.state.autoHeightModes.set(id, content.kind === 'inline' || content.kind === 'document' ? 'message' : 'measure');
  }

  /**
   * Attach Resize/Mutation observer to the card, returning a cleanup function.
   * @param id Card ID
   * @returns Clean up the observer and listener functions.
   */
  createAutoHeightObserver (id: string): () => void {
    if (this.host.state.autoHeightModes.get(id) === 'message') {
      return () => undefined;
    }

    const cleanupFns: (() => void)[] = [];
    const sync = this.getAutoHeightSyncState(id);

    // 1. Listen to both geometric and content changes on the same document element simultaneously and register corresponding cleanup functions.
    /**
     * Install size and DOM-change observers on accessible elements.
     * @param element observe the element; skip if empty
     */
    const observeElement = (element?: Element | null) => {
      if (!element) {
        return;
      }

      const resizeObserver = new ResizeObserver(() => {
        this.scheduleAutoHeightMeasure(id);
      });

      resizeObserver.observe(element);
      cleanupFns.push(() => {
        resizeObserver.disconnect();
      });

      const mutationObserver = new MutationObserver(() => {
        sync.contentRevision += 1;
        this.scheduleAutoHeightMeasure(id);
      });

      mutationObserver.observe(element, {
        attributes: true,
        childList: true,
        subtree: true,
        characterData: true,
      });
      cleanupFns.push(() => {
        mutationObserver.disconnect();
      });
    };

    // 2. Observe the host's mount point and establish synchronous loading and origin document observation for each iframe.
    const mount = this.host.state.contentMountElements.get(id);

    observeElement(mount);
    mount?.querySelectorAll('iframe').forEach(iframe => {
      /**
       * Wait for the iframe to be ready across the same origin.
       */
      const syncIframeDocument = () => {
        let doc: Document | null = null;

        try {
          doc = iframe.contentDocument;
        } catch {
          doc = null;
        }
        if (!doc) {
          return;
        }

        observeElement(doc.documentElement);
        observeElement(doc.body);
        this.scheduleAutoHeightMeasure(id);
      };

      iframe.addEventListener('load', syncIframeDocument);
      cleanupFns.push(() => {
        iframe.removeEventListener('load', syncIframeDocument);
      });
      syncIframeDocument();
    });

    // 3. Return a unified release entry that ensures observables are cleaned up along with their content.
    return () => {
      cleanupFns.forEach(cleanup => {
        cleanup();
      });
    };
  }

  /**
   * Measure the height after a frame, skipping if in the queue.
   * @param id Card ID
   */
  scheduleAutoHeightMeasure (id: string) {
    if (this.host.state.autoHeightFrames.has(id)) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      this.host.state.autoHeightFrames.delete(id);
      this.measureAutoHeight(id);
    });

    this.host.state.autoHeightFrames.set(id, frame);
  }

  /**
   * Measure the natural height of the card and apply it. Clean up when not enabled or not mounted.
   * @param id Card ID
   */
  measureAutoHeight (id: string) {
    const item = this.host.options.getItems().find(candidate => candidate.id === id);

    if (!this.isAutoHeightEnabled(item)) {
      this.cleanupAutoHeight(id);

      return;
    }

    if (this.host.state.autoHeightModes.get(id) === 'message') {
      const contentOverlay = this.host.state.contentElements.get(id);

      if (contentOverlay) {
        this.requestAutoHeightFromIframes(id, contentOverlay);
      }

      return;
    }

    const mount = this.host.state.contentMountElements.get(id);

    if (!mount) {
      return;
    }

    const height = this.getNaturalContentHeight(mount);

    this.applyAutoHeight(id, height);
  }

  /**
   * Calculate the natural height of the content container, prioritizing the height of the iframe and its child elements.
   * @param element Mount the content to the element.
   * @returns Natural content height
   */
  getNaturalContentHeight (element: HTMLElement): number {
    const iframeHeights = Array.from(element.querySelectorAll('iframe'))
      .map(iframe => this.getIframeNaturalContentHeight(iframe))
      .filter((height): height is number => typeof height === 'number' && Number.isFinite(height) && height > 0);

    const childHeight = this.getChildrenNaturalHeight(element, {
      includeIframes: iframeHeights.length === 0,
    });
    const naturalHeight = Math.max(childHeight, ...iframeHeights);

    return naturalHeight > 0 ? naturalHeight : element.scrollHeight;
  }

  /**
   * Calculate the natural height of the document within an iframe.
   * @param iframe The iframe element.
   * @returns height or undefined
   */
  getIframeNaturalContentHeight (iframe: HTMLIFrameElement): number | undefined {
    const doc = iframe.contentDocument;

    if (!doc) {
      return undefined;
    }

    const body = doc.body;
    const documentElement = doc.documentElement;

    if (documentElement == null) {
      return undefined;
    }
    const childHeight = body != null ? this.getChildrenNaturalHeight(body) : 0;

    if (childHeight > 0) {
      return childHeight;
    }

    return Math.max(documentElement.scrollHeight, body?.scrollHeight ?? 0);
  }

  /**
   * Take the maximum vertical offset of the direct child elements as the height.
   * @param element Container element
   * @param options Whether to include iframe as a direct child element in measurements.
   * @returns Maximum bottom offset of child elements
   */
  getChildrenNaturalHeight (element: Element, options?: { includeIframes?: boolean }): number {
    const includeIframes = options?.includeIframes ?? true;

    return Array.from(element.childNodes).reduce((height, child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const childElement = child as HTMLElement;

        if (!includeIframes && childElement.tagName === 'IFRAME') {
          return height;
        }
        if (globalThis.getComputedStyle(childElement).position === 'fixed') {
          return height;
        }

        return Math.max(height, childElement.offsetTop + childElement.offsetHeight);
      }

      if (child.nodeType === Node.TEXT_NODE && child.textContent != null && child.textContent.trim() !== '') {
        const range = element.ownerDocument.createRange();

        range.selectNodeContents(child);
        const rects = Array.from(range.getClientRects());

        range.detach();

        return rects.reduce(
          (textHeight, rect) => Math.max(textHeight, rect.bottom - element.getBoundingClientRect().top),
          height,
        );
      }

      return height;
    }, 0);
  }

  /**
   * Clean up automatic height observation and pending measurement frames.
   * @param id Card ID
   */
  cleanupAutoHeight (id: string) {
    const cleanup = this.host.state.autoHeightCleanups.get(id);

    if (cleanup) {
      cleanup();
      this.host.state.autoHeightCleanups.delete(id);
    }

    const frame = this.host.state.autoHeightFrames.get(id);

    if (frame !== undefined) {
      cancelAnimationFrame(frame);
      this.host.state.autoHeightFrames.delete(id);
    }
    this.host.state.autoHeightFeedback.delete(id);
    this.host.state.autoHeightStreamPhases.delete(id);
    const sync = this.host.state.autoHeightSyncStates.get(id);

    if (sync?.finalMeasureFrame !== undefined) {
      cancelAnimationFrame(sync.finalMeasureFrame);
    }
    this.host.state.autoHeightSyncStates.delete(id);
  }

  /**
   * Apply natural height to card items, ignoring non-enabled items, invalid, or minor changes.
   * @param id Card ID
   * @param height measured height
   * @param layout Measure the content version and layout width.
   */
  applyAutoHeight (id: string, height: number, layout?: AutoHeightLayoutIdentity) {
    // 1. Validate the card while maintaining the automatic height and rejecting invalid measurements.
    const item = this.host.options.getItems().find(candidate => candidate.id === id);

    if (!isCardItem(item) || !this.isAutoHeightEnabled(item)) {
      return;
    }

    if (!Number.isFinite(height) || height <= 0) {
      return;
    }

    // 2. The HTML value is the natural height within the current logical width, converging to the initial height limit.
    const initialHeight = this.host.state.autoHeightInitialHeights.get(id) ?? item.property.height;

    this.host.state.autoHeightInitialHeights.set(id, initialHeight);
    const nextHeight = clampCardAutoHeight(height, initialHeight);

    if (this.isAutoHeightStreamActive(id) && nextHeight < item.property.height) {
      return;
    }
    if (nextHeight < item.property.height && item.property.height - nextHeight <= AUTO_HEIGHT_SHRINK_EPSILON) {
      return;
    }
    if (Math.abs(nextHeight - item.property.height) <= AUTO_HEIGHT_EPSILON) {
      return;
    }

    // 3. Detect feedback only within the same content version and layout width, without blocking streamed growth or normal wrapping.
    const measuredLayout = layout ?? {
      contentRevision: this.getAutoHeightSyncState(id).contentRevision,
      width: item.property.width,
    };
    const tracked = trackAutoHeightFeedback(
      this.host.state.autoHeightFeedback.get(id),
      item.property.height,
      nextHeight,
      measuredLayout,
    );

    if (tracked.feedback) {
      this.host.state.autoHeightFeedback.set(id, tracked.feedback);
    } else {
      this.host.state.autoHeightFeedback.delete(id);
    }
    if (tracked.loopDetected) {
      return;
    }

    const resizeHistory = this.host.state.autoHeightResizeHistory;
    // The automatic height is for rendering results: only transient synchronization during initialization, streaming content, and asynchronous resource loading.
    // Add only the final measurement after user resize to the current batch, creating one undoable history entry.
    const mode = resizeHistory?.finalizing === true && resizeHistory.ids.has(id)
      ? 'historical'
      : 'transient';

    this.host.options.layoutMutation.setHeight(
      id,
      nextHeight,
      this.host.resolveTypeConfig(item)?.autoHeightAnchor ?? 'top',
      mode,
    );
    this.host.renderImmediately();
  }

  /**
   * Record the growing phase, remove growth protection for other phases.
   * @param id Card ID
   * @param phase Content flow phase
   */
  setAutoHeightStreamPhase (id: string, phase: CardHTMLStreamRuntimePhase): void {
    if (phase === 'parsing' || phase === 'draining' || phase === 'finalizing') {
      this.host.state.autoHeightStreamPhases.set(id, phase);

      return;
    }

    this.host.state.autoHeightStreamPhases.delete(id);
  }

  /**
   * Check if the card is still in the stage where it is only allowed to grow in height.
   * @param id Card ID
   */
  isAutoHeightStreamActive (id: string): boolean {
    return this.host.state.autoHeightStreamPhases.has(id);
  }

  /**
   * Check if the height of the card instance or its type configuration is enabled for auto-height.
   * @param item Check the pending canvas item.
   */
  isAutoHeightEnabled (item: ArtisItem | undefined): boolean {
    return isCardItem(item) && (
      this.host.resolveTypeConfig(item)?.autoHeight === true ||
      item.property.autoHeight === true
    );
  }
}
