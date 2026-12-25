import type { CardHTML, CardHTMLContent, CardHTMLPatchContext, CardHTMLRenderCleanup } from '../../core';
import { renderCardContent } from './card-content-runtime';
import { mountHTMLShell } from './shell-runtime';
import type { CardContentControllerHost } from './types';
/** Manages card content mounting, incremental updates, root node configuration, and resource unloading. @internal */
export class CardContentController {
  private htmlRootConfigCleanups = new WeakMap<HTMLElement, () => void>();
  /** Inject shared state and cross-domain ports.
   * @param host Host dependencies
   */
  constructor (private readonly host: CardContentControllerHost) { }
  /**
   * Reset the overlay content and mount the shell and content. Register the cleanup function.
   * @param id Card ID
   * @param overlay Card overlay
   * @param html "Card HTML description"
   */
  renderOverlayHTML (id: string, overlay: HTMLElement, html: CardHTML) {
    this.cleanupOverlayContent(id);
    this.host.invalidateContentInteractionZones(id);
    overlay.innerHTML = '';

    const shell = mountHTMLShell(overlay, html.content, html.shell);
    const autoHeightMeasureElement = shell.contentContainer.isConnected ? shell.contentContainer : overlay;

    this.host.state.contentMountElements.set(id, autoHeightMeasureElement);
    const item = this.host.options.getItems().find(item => item.id === id);
    const contentCleanup = this.renderOverlayContent(shell.contentContainer, html.content, {
      id,
      autoHeight: this.host.isAutoHeightEnabled(item),
    });

    this.observeContentInteractionZones(id, shell.contentContainer);
    this.host.state.cleanups.set(id, () => {
      contentCleanup?.();
      shell.cleanup?.();
    });
    this.host.state.contents.set(id, html);
  }

  /**
   * Listen for changes in DOM structure and properties to invalidate the declarative interaction zone.
   * @param id Card ID
   * @param contentContainer Mount the actual content to the container.
   */
  observeContentInteractionZones (id: string, contentContainer: HTMLElement): void {
    this.host.state.contentInteractionZoneCleanups.get(id)?.();
    this.host.state.contentInteractionZoneCleanups.delete(id);
    if (typeof MutationObserver !== 'function') {
      return;
    }
    const observer = new MutationObserver(() => {
      this.host.invalidateContentInteractionZones(id);
    });

    observer.observe(contentContainer, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    this.host.state.contentInteractionZoneCleanups.set(id, () => {
      observer.disconnect();
    });
  }

  /**
   * Build a content patch handler runtime context referring only to the currently mounted instance.
   * @param id Card ID
   * @param html Current HTML description is mounted.
   */
  createPatchContext (id: string, html: CardHTML): CardHTMLPatchContext {
    return {
      id,
      html,
      content: html.content,
      container: this.host.state.contentMountElements.get(id),
      contentWindow: this.host.getWindow(id),
      /** Invalidate the current content instance and remount on the next frame. */
      refresh: () => {
        this.host.invalidateCardHTML(id);
        this.host.scheduleRender();
      },
    };
  }

  /**
   * In the root node, apply the class name to the HTML description attribute and register a cleanup function to remove these fields.
   * @param root Content or selection covers the root node.
   * @param html "Card HTML description"
   */
  applyHTMLRootConfig (root: HTMLElement, html: CardHTML): void {
    this.htmlRootConfigCleanups.get(root)?.();
    this.htmlRootConfigCleanups.delete(root);
    const config = html.root;

    if (!config) {
      return;
    }

    const classNames = config.className?.split(/\s+/).filter(Boolean) ?? [];
    const styleProperties: string[] = [];

    classNames.forEach(className => {
      root.classList.add(className);
    });
    Object.entries(config.style ?? {}).forEach(([property, value]) => {
      if (value === undefined) {
        return;
      }
      styleProperties.push(property);
      if (property.startsWith('--') || property.includes('-')) {
        root.style.setProperty(property, String(value));
      } else {
        ; (root.style as CSSStyleDeclaration & Record<string, string>)[property] = String(value);
      }
    });
    this.htmlRootConfigCleanups.set(root, () => {
      classNames.forEach(className => {
        root.classList.remove(className);
      });
      styleProperties.forEach(property => {
        if (property.startsWith('--') || property.includes('-')) {
          root.style.removeProperty(property);

          return;
        }
        ; (root.style as CSSStyleDeclaration & Record<string, string>)[property] = '';
      });
    });
  }

  /**
   * Keep the selection stroke layer transparent so root settings cannot obscure separately rendered card content.
   * @param selectionOverlay Select independent edge elements
   */
  makeSelectionOverlayTransparent (selectionOverlay: HTMLElement): void {
    selectionOverlay.style.background = 'transparent';
    selectionOverlay.style.backgroundColor = 'transparent';
  }

  /**
   * Distribute rendering to inline, DOM, or document mode based on content type.
   * @param overlay Content container
   * @param content Content of the card HTML element.
   * @param options Automatic height-related parameters
   * @returns Render cleanup function or undefined
   */
  renderOverlayContent (
    overlay: HTMLElement,
    content: CardHTMLContent,
    options?: {
      id: string;
      autoHeight: boolean;
    },
  ): CardHTMLRenderCleanup | undefined {
    return renderCardContent(overlay, content, options ? {
      ...options,
      /** Record the automatic height mode. @param mode The feedback mode used by the current card. */
      onAutoHeightMode: mode => {
        this.host.state.autoHeightModes.set(options.id, mode);
      },
      /** Set the height of the submitted content. @param measurement The height of the content and its layout identity. */
      onAutoHeight: measurement => {
        this.host.handleAutoHeightMeasurement(options.id, measurement);
      },
      /** Synchronous streaming phase. @param phase Streaming document phase */
      onStreamRuntimePhase: phase => {
        this.host.setAutoHeightStreamPhase(options.id, phase);
      },
    } : undefined);
  }

  /**
   * Clear the content of a specified card, handle auto-height listening, and manage related states.
   * @param id Card ID
   */
  cleanupOverlayContent (id: string) {
    const cleanup = this.host.state.cleanups.get(id);

    if (cleanup) {
      cleanup();
      this.host.state.cleanups.delete(id);
    }
    this.host.state.contents.delete(id);
    this.host.state.contentMountElements.delete(id);
    this.host.state.autoHeightModes.delete(id);
    this.host.state.autoHeightStreamPhases.delete(id);
    this.host.state.contentInteractionZoneCleanups.get(id)?.();
    this.host.state.contentInteractionZoneCleanups.delete(id);
    this.host.invalidateContentInteractionZones(id);
    if (this.host.state.activeContentInteraction?.id === id) {
      this.host.state.activeContentInteraction = undefined;
    }
    if (this.host.state.elementTargeting?.id === id) {
      this.host.exitElementTargeting();
    }
    this.host.cleanupAutoHeight(id);
  }

  /**
   * Remove the card cover layer and its content, as well as clear the cache.
   * @param id Card ID
   */
  removeOverlay (id: string) {
    this.cleanupOverlayContent(id);
    this.host.state.autoHeightInitialHeights.delete(id);
    this.host.state.elements.get(id)?.remove();
    this.host.state.selectionElements.get(id)?.remove();
    this.host.state.elements.delete(id);
    this.host.state.selectionElements.delete(id);
    this.host.state.contentScaleElements.delete(id);
    this.host.state.contentElements.delete(id);
  }
}
