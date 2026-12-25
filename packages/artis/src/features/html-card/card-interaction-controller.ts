import { isCardItem } from '../../core';
import { isPointInCardOverlayBox } from './overlay-transform';
import type {
  ActiveContentInteraction,
  CardInteractionControllerHost,
  ContentInteractionZone,
  ContentInteractionZoneMode,
  HTMLInteractionDecision,
} from './types';
const SHELL_INTERACTIVE_SELECTOR = '[data-artis-html-shell-interactive="true"]';

const EDITING_INTERACTIVE_SELECTOR = '[data-artis-html-editing-interactive="true"]';

const CONTENT_INTERACTIVE_SELECTOR = [
  '[data-artis-html-interaction-zone="self"]',
  '[data-artis-html-interaction-zone="subtree"]',
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  'summary',
  'video[controls]',
  'audio[controls]',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]',
  '[role="link"]',
  '[role="textbox"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const CONTENT_INTERACTION_NONE_SELECTOR = '[data-artis-html-interaction-zone="none"]';

/**
 * Check if the mouse client coordinates are within the closed interval of a given rectangle.
 * @param event Mouse event
 * @param rect Client coordinate system rectangle
 */
function isMouseEventInsideRect (event: MouseEvent, rect: DOMRect | DOMRectReadOnly): boolean {
  return event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
}
/** Manage hit, mouseover, and geometry cache invalidation in the HTML interaction area. @internal */
export class CardInteractionController {
  private pendingContentInteractionEvent?: MouseEvent;
  private contentInteractionFrame?: number;
  /** Inject shared state and cross-domain ports.
   * @param host Host dependencies
   */
  constructor (private readonly host: CardInteractionControllerHost) {}
  /**
   * When the main button hits the HTML interactive area, make the corresponding card the selected item.
   * @param event The container captures mouse events.
   */
  selectHTMLInteractionCard (event: MouseEvent): void {
    const decision = this.resolveHTMLInteractionTarget(event);

    if (decision.kind === 'html') {
      this.host.options.setSelectedItemIds([decision.interaction.id]);
    }
  }

  /**
   * Check if the target of the mouseleave event is still within the container, handling cross-document node anomalies.
   * @param event Mouse-leave event
   */
  isMouseLeaveWithinContainer (event: MouseEvent): boolean {
    const relatedTarget = event.relatedTarget;

    if (!relatedTarget) {
      return false;
    }
    try {
      return this.host.options.container.contains(relatedTarget as Node);
    } catch {
      return false;
    }
  }

  /**
   * Check if the event target is declared by HTML content to handle context menus.
   * @param event context menu event
   */
  isHTMLContextMenuEvent (event: MouseEvent): boolean {
    if (typeof Element !== 'function' || !(event.target instanceof Element)) {
      return false;
    }

    return !!event.target.closest('[data-interaction-contextmenu="self"], [data-artis-html-contextmenu="self"]');
  }

  /**
   * Revert to the topmost clickable card by querying the event hit point.
   * @param event Mouse event
   * @returns The ID of the card that matches the search, or `undefined` if no match is found.
   */
  getHTMLCardIdByEvent (event: MouseEvent): string | undefined {
    const layer = this.host.state.layer;

    if (!layer) {
      return undefined;
    }

    const point = this.getLayerPoint(event);
    const items = this.host.options.getItems();

    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];

      if (!isCardItem(item) || !item.visible || this.host.resolveHTML(item) === undefined) {
        continue;
      }

      const box = this.host.options.getViewBox(item.id);

      if (!box.isEmpty() && isPointInCardOverlayBox(box, this.host.options.getViewTransform(item.id), point)) {
        return item.id;
      }
    }

    return undefined;
  }

  /**
   * Check if the event is within the interactive elements of the shell layer, and return the corresponding card ID.
   * @param event Mouse event
   * @returns The ID of the card that matches the search, or `undefined` if no match is found.
   */
  getHoverShellInteractiveIdByEvent (event: MouseEvent): string | undefined {
    const layer = this.host.state.layer;

    if (!layer) {
      return undefined;
    }

    const point = this.getLayerPoint(event);
    const items = this.host.options.getItems();

    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];

      if (!isCardItem(item) || !item.visible || this.host.resolveHTML(item) === undefined) {
        continue;
      }

      const box = this.host.options.getViewBox(item.id);

      if (box.isEmpty() || !isPointInCardOverlayBox(box, this.host.options.getViewTransform(item.id), point)) {
        continue;
      }

      const contentOverlay = this.host.state.contentElements.get(item.id);
      const interactiveElements = contentOverlay
        ? Array.from(contentOverlay.querySelectorAll<HTMLElement>(SHELL_INTERACTIVE_SELECTOR))
        : [];
      const isHoveringShellInteractive = interactiveElements.some(element => {
        const rect = element.getBoundingClientRect();

        return event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom;
      });

      return isHoveringShellInteractive ? item.id : undefined;
    }

    return undefined;
  }

  /**
   * Switch the active HTML interaction area to the latest pointer position, while preserving the active element that still has focus.
   * @param event "Latest mouse move event"
   */
  syncActiveContentInteraction (event: MouseEvent): void {
    const decision = this.resolveHTMLInteractionTarget(event);

    if (decision.kind === 'canvas' && this.shouldKeepActiveContentInteractionForFocusedElement()) {
      return;
    }
    this.setActiveContentInteraction(decision.kind === 'html' ? decision.interaction : undefined);
  }

  /**
   * Coalesce frequent pointer moves into the next animation frame, processing only its last received event.
   * @param event The pending mouse move event.
   */
  scheduleActiveContentInteractionSync (event: MouseEvent): void {
    if (this.host.state.elementTargeting) {
      this.pendingContentInteractionEvent = undefined;
      if (this.contentInteractionFrame !== undefined) {
        cancelAnimationFrame(this.contentInteractionFrame);
        this.contentInteractionFrame = undefined;
      }
      this.setActiveContentInteraction(undefined);

      return;
    }

    if (typeof requestAnimationFrame !== 'function') {
      this.syncActiveContentInteraction(event);

      return;
    }
    this.pendingContentInteractionEvent = event;
    if (this.contentInteractionFrame !== undefined) {
      return;
    }
    this.contentInteractionFrame = requestAnimationFrame(() => {
      this.contentInteractionFrame = undefined;
      const pendingEvent = this.pendingContentInteractionEvent;

      this.pendingContentInteractionEvent = undefined;
      if (pendingEvent) {
        this.syncActiveContentInteraction(pendingEvent);
      }
    });
  }

  /**
   * Update the HTML interaction area to recompute the pointer states of old cards and new cards.
   * @param interaction The new activity interaction zone; pass undefined to return the canvas.
   */
  setActiveContentInteraction (interaction: ActiveContentInteraction | undefined): void {
    const previous = this.host.state.activeContentInteraction;

    if (
      previous?.id === interaction?.id &&
      previous?.element === interaction?.element &&
      previous?.zone === interaction?.zone
    ) {
      return;
    }

    this.host.state.activeContentInteraction = interaction;
    const changedIds = new Set<string>();

    if (previous) {
      changedIds.add(previous.id);
    }
    if (interaction) {
      changedIds.add(interaction.id);
    }
    changedIds.forEach(id => {
      this.syncContentInteraction(id);
    });
  }

  /** Check whether focus remains inside the active interactive element so moving the pointer away cannot interrupt input. */
  shouldKeepActiveContentInteractionForFocusedElement (): boolean {
    const activeInteraction = this.host.state.activeContentInteraction;

    if (!activeInteraction || typeof document === 'undefined') {
      return false;
    }
    const activeElement = document.activeElement;

    if (!activeElement || activeElement === document.body) {
      return false;
    }

    return activeInteraction.element === activeElement || activeInteraction.element.contains(activeElement);
  }

  /**
   * Determine HTML versus canvas event ownership from the top-level card, editing policy, and interaction-region hit results.
   * @param event Mouse event whose ownership is being determined
   */
  resolveHTMLInteractionTarget (event: MouseEvent): HTMLInteractionDecision {
    const id = this.getHTMLCardIdByEvent(event);

    if (id == null || id === '' || this.host.isEditableCard(id)) {
      return { kind: 'canvas', id };
    }
    const contentOverlay = this.host.state.contentElements.get(id);

    if (!contentOverlay) {
      return { kind: 'canvas', id };
    }

    const activeSubtree = this.getActiveSubtreeInteractionAtEvent(id, event);

    if (activeSubtree) {
      return { kind: 'html', interaction: activeSubtree };
    }
    const matchedZones = this.getContentInteractionZones(id, contentOverlay)
      .filter(zone => isMouseEventInsideRect(event, zone.rect));
    const zone = this.resolveContentInteractionZone(matchedZones);

    return zone
      ? { kind: 'html', interaction: { id, element: zone.element, zone: zone.zone } }
      : { kind: 'canvas', id };
  }

  /**
   * Reuse the interaction when the pointer is still within the boundary of the activated subtree, maintaining continuity of operations within the subtree.
   * @param id The ID of the card that is currently hit.
   * @param event Event at the pending check position
   */
  getActiveSubtreeInteractionAtEvent (id: string, event: MouseEvent): ActiveContentInteraction | undefined {
    const interaction = this.host.state.activeContentInteraction;

    if (interaction?.id !== id || interaction.zone !== 'subtree') {
      return undefined;
    }

    return isMouseEventInsideRect(event, interaction.element.getBoundingClientRect()) ? interaction : undefined;
  }

  /**
   * Prioritize the subtree region from the overlapping hit zone that contains other hit elements.
   * @param zones Intersecting interaction zone at the same pointer position.
   */
  resolveContentInteractionZone (zones: ContentInteractionZone[]): ContentInteractionZone | undefined {
    if (zones.length <= 1) {
      return zones[0];
    }

    return zones.find(candidate =>
      candidate.zone === 'subtree' &&
      zones.some(zone => zone.element !== candidate.element && candidate.element.contains(zone.element)),
    ) ?? zones[0];
  }

  /**
   * Get an interaction-region geometry snapshot; cache after the first calculation and observe size invalidation.
   * @param id Card ID
   * @param contentOverlay Content container
   */
  getContentInteractionZones (id: string, contentOverlay: HTMLElement): ContentInteractionZone[] {
    const cached = this.host.state.contentInteractionZones.get(id);

    if (cached) {
      return cached;
    }
    const zones = Array.from(contentOverlay.querySelectorAll<HTMLElement>(this.getContentInteractiveSelector(id)))
      .filter(element => !this.isContentInteractionDisabled(element))
      .map(element => ({
        element,
        rect: element.getBoundingClientRect(),
        zone: this.getContentInteractionZoneMode(element),
      }));

    this.host.state.contentInteractionZones.set(id, zones);
    this.observeContentInteractionZoneResizes(id, zones);

    return zones;
  }

  /**
   * Merge the built-in interactive selector with the extended selector for card types.
   * @param id Card ID
   */
  getContentInteractiveSelector (id: string): string {
    const item = this.host.options.getItems().find(item => item.id === id);
    const selectors = isCardItem(item)
      ? this.host.resolveTypeConfig(item)?.htmlInteractionSelectors?.filter(Boolean) ?? []
      : [];

    return selectors.length ? [CONTENT_INTERACTIVE_SELECTOR, ...selectors].join(', ') : CONTENT_INTERACTIVE_SELECTOR;
  }

  /**
   * Determine if an element is within the explicit DOM subtree that is subject to HTML interaction.
   * @param element Check the pending element.
   */
  isContentInteractionDisabled (element: HTMLElement): boolean {
    return !!element.closest(CONTENT_INTERACTION_NONE_SELECTOR);
  }

  /**
   * Read the interaction range of the element declaration. Handle the subtree by itself when the subtree is not declared.
   * @param element Interact with UI elements.
   */
  getContentInteractionZoneMode (element: HTMLElement): ContentInteractionZoneMode {
    return element.dataset.artisHtmlInteractionZone === 'subtree' ? 'subtree' : 'self';
  }

  /**
   * Invalidate one card's or all interaction-region geometry caches, removing their size observers synchronously.
   * @param id Specify the card ID; clear all cache if not specified.
   */
  invalidateContentInteractionZones (id?: string): void {
    if (id != null && id !== '') {
      this.host.state.contentInteractionZones.delete(id);
      this.host.state.contentInteractionResizeCleanups.get(id)?.();
      this.host.state.contentInteractionResizeCleanups.delete(id);

      return;
    }
    this.host.state.contentInteractionZones.clear();
    this.host.state.contentInteractionResizeCleanups.forEach(cleanup => {
      cleanup();
    });
    this.host.state.contentInteractionResizeCleanups.clear();
  }

  /**
   * Listen for changes in the interaction area dimensions, causing corresponding cache to expire upon geometric boundary changes.
   * @param id Card ID
   * @param zones The current interactive zone has been parsed.
   */
  observeContentInteractionZoneResizes (id: string, zones: ContentInteractionZone[]): void {
    this.host.state.contentInteractionResizeCleanups.get(id)?.();
    this.host.state.contentInteractionResizeCleanups.delete(id);
    if (zones.length === 0 || typeof ResizeObserver !== 'function') {
      return;
    }
    const observer = new ResizeObserver(() => {
      this.invalidateContentInteractionZones(id);
    });

    zones.forEach(zone => {
      observer.observe(zone.element);
    });
    this.host.state.contentInteractionResizeCleanups.set(id, () => {
      observer.disconnect();
    });
  }

  /**
   * Convert client coordinates to layer-relative coordinates.
   * @param event Mouse event
   * @returns Layer local coordinates
   */
  getLayerPoint (event: MouseEvent): { x: number; y: number } {
    const rect = this.host.options.container.getBoundingClientRect();

    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  /**
   * Switch between layers and interactive elements based on edit mode and hover mode.
   * @param id Card ID
   */
  syncContentInteraction (id: string) {
    // 1. Summarize the edit state and the interaction zone to determine if the current content is receivable.
    const isEditing = this.host.state.editing?.id === id;
    const isTargeting = this.host.state.elementTargeting?.id === id;
    const activeInteraction = this.host.state.activeContentInteraction?.id === id
      ? this.host.state.activeContentInteraction
      : undefined;
    const overlay = this.host.state.elements.get(id);
    const scaleOverlay = this.host.state.contentScaleElements.get(id);
    const contentOverlay = this.host.state.contentElements.get(id);
    const contentMount = this.host.state.contentMountElements.get(id);
    const isInteractive = isEditing || isTargeting || !!activeInteraction;

    // 2. Incorporate pointer interception ranges for the outer container, iframe, and declarative interaction zone.
    if (overlay) {
      overlay.dataset.editing = isEditing ? 'true' : 'false';
      overlay.style.pointerEvents = 'none';
    }
    if (scaleOverlay) {
      scaleOverlay.dataset.editing = isEditing ? 'true' : 'false';
      scaleOverlay.style.pointerEvents = 'none';
    }
    if (contentOverlay) {
      contentOverlay.dataset.editing = isEditing ? 'true' : 'false';
      contentOverlay.style.pointerEvents = isInteractive ? 'auto' : 'none';
      contentOverlay.querySelectorAll('iframe').forEach(iframe => {
        const isActiveIframe = isEditing || isTargeting || activeInteraction?.element === iframe;

        iframe.style.pointerEvents = isActiveIframe ? 'auto' : 'none';
        iframe.tabIndex = isActiveIframe ? 0 : -1;
      });
      this.syncShellInteraction(id, contentOverlay, isInteractive);
      this.syncContentInteractionZones(id, contentOverlay, activeInteraction, isEditing, isTargeting, isInteractive);
    }
    // 3. Finally synchronize inert/accessibility on the actual mounted root so hidden content cannot retain focus.
    if (contentMount) {
      contentMount.dataset.editing = isEditing ? 'true' : 'false';
      contentMount.style.pointerEvents = isInteractive ? 'auto' : 'none';
      contentMount.inert = !isInteractive;
      if (isInteractive) {
        contentMount.removeAttribute('aria-hidden');
      } else {
        contentMount.setAttribute('aria-hidden', 'true');
      }
    }
  }

  /**
   * Synchronize the pointer states of content elements based on the activity area mode, with subtree child elements inheriting the scope of the parent area.
   * @param id Card ID
   * @param contentOverlay Content container
   * @param activeInteraction The interactive area of the current card.
   * @param isEditing Whether the card is in editing mode
   * @param isTargeting The card is in element selection mode.
   * @param isInteractive Is the card content currently taking over input?
   */
  syncContentInteractionZones (
    id: string,
    contentOverlay: HTMLElement,
    activeInteraction: ActiveContentInteraction | undefined,
    isEditing: boolean,
    isTargeting: boolean,
    isInteractive: boolean,
  ): void {
    const activeElement = activeInteraction?.element;

    contentOverlay.querySelectorAll<HTMLElement>(this.getContentInteractiveSelector(id)).forEach(element => {
      if (
        activeInteraction?.zone === 'subtree' &&
        activeElement &&
        element !== activeElement &&
        activeElement.contains(element)
      ) {
        this.clearContentInteractionState(element);

        return;
      }
      if (!isInteractive) {
        this.clearContentInteractionState(element);

        return;
      }
      if (this.isContentInteractionDisabled(element)) {
        element.dataset.artisHtmlInteractionActive = 'false';
        element.style.pointerEvents = 'none';

        return;
      }
      const elementInteractive = isEditing || isTargeting || activeElement === element || (
        activeInteraction?.zone === 'subtree' && activeElement != null && activeElement.contains(element)
      );

      element.dataset.artisHtmlInteractionActive = elementInteractive ? 'true' : 'false';
      element.style.pointerEvents = elementInteractive ? 'auto' : 'none';
    });
  }

  /**
   * Remove the interaction activity markers written by the service, so that the element restores its declared style.
   * @param element Restore the elements that are pending restoration.
   */
  clearContentInteractionState (element: HTMLElement): void {
    delete element.dataset.artisHtmlInteractionActive;
    element.style.pointerEvents = '';
  }

  /**
   * Listen to pointer events and data properties on the dedicated elements for the sync shell layer hover and editing.
   * @param id Card ID
   * @param contentOverlay Content container
   * @param isInteractive Is the card content currently taking over input?
   */
  syncShellInteraction (id: string, contentOverlay: HTMLElement, isInteractive: boolean) {
    const isHoveringShellInteractive = this.host.state.hoverShellInteractiveId === id;
    const isShellInteractiveActive = isInteractive || isHoveringShellInteractive;

    contentOverlay.querySelectorAll<HTMLElement>(SHELL_INTERACTIVE_SELECTOR).forEach(element => {
      element.dataset.artisHtmlShellInteractiveHover = isHoveringShellInteractive ? 'true' : 'false';
      element.dataset.artisHtmlShellInteractiveActive = isShellInteractiveActive ? 'true' : 'false';
      element.style.pointerEvents = isShellInteractiveActive ? 'auto' : 'none';
    });
    contentOverlay.querySelectorAll<HTMLElement>(EDITING_INTERACTIVE_SELECTOR).forEach(element => {
      element.style.pointerEvents = isInteractive ? 'auto' : 'none';
    });
  }

  /**
   * Check if the event target is within the specified card overlay.
   * @param id Card ID
   * @param event Mouse event
   * @returns Is within the overlay layer.
   */
  isEventInsideOverlay (id: string, event: MouseEvent): boolean {
    const overlay = this.host.state.elements.get(id);

    return !!overlay && event.target instanceof Node && overlay.contains(event.target);
  }
  /** Disable delayed hit detection to prevent re-entry after content unload. */
  dispose (): void {
    if (this.contentInteractionFrame !== undefined) {
      cancelAnimationFrame(this.contentInteractionFrame);
    }
    this.contentInteractionFrame = undefined;
    this.pendingContentInteractionEvent = undefined;
  }

}
