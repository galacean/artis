import { Vector2 } from '../../shared';
import type { Box2 } from '../../shared';
import type { ArtisServicePorts } from '../types';
import type { ViewportRange } from '../../core';
import type { ViewportFitParam } from './types';
/** ViewportOperations command and runtime behavior, assembled by the Operations facade. @internal */
export class ViewportOperations {
  /** Bind the required host capabilities.
   * @param artis Domain-specific operations rely on.
   */
  constructor (private readonly artis: Pick<ArtisServicePorts, 'view' | 'command' | 'interaction' | 'preferences'>) {}

  /**
   * Set the view's absolute zoom value.
   * @param zoom Target Zoom Level
   * @param center The optional center pixel coordinates for zooming.
   */
  setPageZoom (zoom: number, center?: [number, number]): void {
    const command = this.artis.command.execute('viewport.setZoom', { zoom, center });
    const fallbackCommandId = (command as { commandId?: string } | undefined)?.commandId;

    if (fallbackCommandId == null || fallbackCommandId === '') {
      this.artis.view.setZoom(zoom, center ? new Vector2(center[0], center[1]) : undefined);
    }
  }

  /**
   * Set the canvas's absolute translation amount.
   * @param targetTranslation Target X and Y translation offsets
   */
  setPageMove (targetTranslation: [number, number]): void {
    this.artis.view.setTranslation(new Vector2(targetTranslation[0], targetTranslation[1]));
  }

  /** Set the viewport zoom and pan range. @param range Viewport zoom and pan boundary. */
  setViewportRange (range: ViewportRange): void {
    this.artis.view.setViewportRange(range);
  }

  /** Restore the default viewport range. */
  resetViewportRange (): void {
    this.artis.view.resetViewportRange();
  }

  /**
   * Calculate the viewport scaling boundary and the range of translation that changes with scaling based on the bounding box and the expansion ratio.
   * @param box Bounding box of the reference pixel coordinate system
   * @param scale Bounding box expansion ratio, default or invalid value returns 1.
   * @param maxScaleOverride The maximum supported zoom level, with no default, is calculated to adapt to the viewport using the expanded bounding box.
   * @param minScaleOverride The minimum allowable zoom level, with the default value using the default minimum zoom level.
   */
  getViewportRangeByBox (box: Box2, scale = 1, maxScaleOverride?: number, minScaleOverride?: number): ViewportRange {
    return maxScaleOverride === undefined && minScaleOverride === undefined
      ? this.artis.view.getViewportRangeByBox(box, scale)
      : this.artis.view.getViewportRangeByBox(box, scale, maxScaleOverride, minScaleOverride);
  }

  /**
   * Incrementally scale the view using the command.
   * @param shift Increment relative to the current zoom value
   * @param center The optional center pixel coordinates for zooming.
   */
  pageZoom (shift: number, center?: [number, number]): void {
    this.artis.command.execute('viewport.zoom', { zoomDelta: shift, center: center ? new Vector2(center[0], center[1]) : undefined });
  }

  /**
   * Incrementally translate the view by command.
   * @param shift Translation increments in the X and Y directions
   */
  pageMove (shift: [number, number]): void {
    this.artis.command.execute('viewport.move', { deltaX: shift[0], deltaY: shift[1] });
  }

  /**
   * Match the viewport to the bounding box or element set.
   * @param param Adaptation to target and offset configuration
   */
  viewportFit (param?: ViewportFitParam): void {
    param ??= { type: 'items' };

    const { shift, type, target } = param;

    if (type === 'box') {
      this.artis.command.execute('viewport.fitToBox', { box: target, shiftParam: shift });
    } else {
      this.artis.command.execute('viewport.fitToItems', { itemIds: target, shiftParam: shift });
    }
  }

  /**
   * Convert the bounding box of the pixel coordinate system to the viewport coordinate system.
   * @param box Bounding box in pixel coordinate system
   */
  getViewBoxByPixelBox (box: Box2): Box2 {
    return this.artis.interaction.getViewBoxByPixelBox(box);
  }

  /**
   * Convert the viewport coordinate system bounding box to pixel coordinates.
   * @param box Viewport bounding box
   */
  getPixelBoxByViewBox (box: Box2): Box2 {
    return this.artis.interaction.getPixelBoxByViewBox(box);
  }

  /**
   * Convert viewport coordinates to canvas pixel coordinates.
   * @param viewPosition Viewport coordinate point
   */
  getPixelPositionByViewPosition (viewPosition: Vector2): Vector2 {
    return this.artis.interaction.getPixelPositionByViewPoint(viewPosition);
  }

  /** Retrieve page configuration. */
  getPageConfig (): {
    safeAreaPreview: boolean;
    zoom: number;
    adsorption: boolean;
    asyncMode: boolean;
    translation: [number, number];
    } {
    const page = this.artis.preferences.page as { safeAreaPreview?: boolean; adsorption?: boolean; asyncMode?: boolean };

    return {
      safeAreaPreview: page.safeAreaPreview ?? false,
      adsorption: page.adsorption ?? true,
      asyncMode: page.asyncMode ?? false,
      zoom: this.artis.view.zoom,
      translation: [this.artis.view.translation.x, this.artis.view.translation.y],
    };
  }

  /**
   * Set the page configuration. Scale the content to fit the viewport and disable the rest of the switches.
   * @param pageConfig Page switch and optional zoom factor
   */
  setPageConfig (pageConfig: {
    safeAreaPreview?: boolean;
    zoom?: number;
    adsorption?: boolean;
    asyncMode?: boolean;
  }): void {
    const { zoom, ...pagePreferences } = pageConfig;

    if (Object.keys(pagePreferences).length > 0) {
      this.artis.preferences.setPage(pagePreferences as never);
    }
    if (zoom !== undefined) {
      const command = this.artis.command.execute('viewport.setZoom', { zoom });
      const fallbackCommandId = (command as { commandId?: string } | undefined)?.commandId;

      if (fallbackCommandId == null || fallbackCommandId === '') {
        this.artis.view.setZoom(zoom);
      }
    }
  }
}
