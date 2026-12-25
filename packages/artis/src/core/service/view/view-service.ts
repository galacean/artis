import { spec, Vector2, scaleBox, EventEmitter, Box2, getViewportTranslationRange } from '../../../shared';
import type { ViewportFitShiftParam, ViewportRange } from '../../types';
import type { ViewportState, ViewportRatios, ViewportSource, ViewServiceOptions, ViewServiceEventMap } from './types';

/** Manage viewport dimensions, zooming, panning, and content adaptation. */
export class ViewService extends EventEmitter<ViewServiceEventMap> {
  private _zoom: number;
  private _translation: Vector2;
  private _resizeTranslation: Vector2;
  private _size: Vector2;
  private _minZoom: number;
  private _maxZoom: number;
  private readonly defaultMinZoom: number;
  private readonly defaultMaxZoom: number;
  private minTranslation = new Vector2(-Infinity, -Infinity);
  private maxTranslation = new Vector2(Infinity, Infinity);
  private translationBounds?: Box2;
  private clipMode = spec.CameraClipMode.portrait;
  protected _widthRatio = 1;
  protected _heightRatio = 1;
  /** Maintain the aspect ratio of the scene to ensure that elements maintain their relative proportions when the container is resized. */
  private _keepViewRatio = false;
  /** Viewport pixels to real pixels ratio */
  private _pixelRatio = 1;
  private container: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;
  /**
   * The `emit('change')` event carries the source of the change by default. The source is 'view'. The `gizmo` entry point prepends 'gizmo' to the source.
   * emitChange is reset to 'view' immediately after being emitted to prevent pollution of non-gizmo writes.
   */
  private pendingSource: ViewportSource = 'view';

  /**
   * Initialize viewport state with optional container resize listener.
   * @param size Initial viewport size
   * @param options Initialize options.
   */
  constructor (size: Vector2, options: ViewServiceOptions = {}) {
    super();
    this._size = size;
    this._zoom = options.initialZoom ?? 1;
    this._translation = options.initialTranslation?.clone() ?? new Vector2();
    this._resizeTranslation = new Vector2();
    this._minZoom = options.minZoom ?? 0.05;
    this._maxZoom = options.maxZoom ?? 10;
    this.defaultMinZoom = this._minZoom;
    this.defaultMaxZoom = this._maxZoom;
    if (options.viewportRange) {
      this.setViewportRange(options.viewportRange);
    }

    if (options.container) {
      this.container = options.container;
      this.setupResizeObserver();
    }
  }

  /** Viewport dimensions (width and height) */
  get size (): Vector2 {
    return this._size;
  }

  /**
   * Set the viewport dimensions without triggering events.
   * @param value Viewport dimensions
   */
  set size (value: Vector2) {
    this._size = value;
  }

  /** The center point of the viewport (size / 2) */
  get center (): Vector2 {
    return this._size.clone().divide(2);
  }

  /** Current zoom value */
  get zoom (): number {
    return this._zoom;
  }

  /**
   * Set the constrained zoom value.
   * @param value Scale value
   */
  set zoom (value: number) {
    this.setZoom(value);
  }

  /** The minimum allowed zoom level. */
  get minZoom (): number {
    return this._minZoom;
  }

  /** Maximum allowed zoom level. */
  get maxZoom (): number {
    return this._maxZoom;
  }

  /** The current viewport range. */
  get viewportRange (): ViewportRange {
    const range: ViewportRange = {
      minScale: this._minZoom,
      maxScale: this._maxZoom,
    };

    if (this.translationBounds) {
      const bounds = getViewportTranslationRange(this.translationBounds, this._zoom, this._size);

      range.minTranslation = bounds.min.toArray();
      range.maxTranslation = bounds.max.toArray();
      range.translationBounds = { min: this.translationBounds.min.toArray(), max: this.translationBounds.max.toArray() };

      return range;
    }
    if (Number.isFinite(this.minTranslation.x) || Number.isFinite(this.minTranslation.y)) {
      range.minTranslation = this.minTranslation.toArray();
    }
    if (Number.isFinite(this.maxTranslation.x) || Number.isFinite(this.maxTranslation.y)) {
      range.maxTranslation = this.maxTranslation.toArray();
    }

    return range;
  }

  /**
   * Calculate the viewport translation range based on the bounding box.
   *
   * The bounding box expands according to the scale, and the viewing range changes with the zoom level. It allows browsing from one end of the content to the other.
   * @param box Bounding box of the reference pixel coordinate system
   * @param scale The bounding box expansion ratio must not be an illegal value; otherwise, it is set to 1.
   * @param maxScaleOverride The optional maximum zoom level to use for deriving the interaction range from the original focus result.
   * @param minScaleOverride The minimum allowable drop-off; passed to the card on focusin, prevents further drop-off.
   */
  getViewportRangeByBox (box: Box2, scale = 1, maxScaleOverride?: number, minScaleOverride?: number): ViewportRange {
    if (box.isEmpty()) {
      return {};
    }
    const expansionScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
    const expandedBox = scaleBox(box.clone(), expansionScale);
    const expandedSize = expandedBox.getSize();

    if (
      !Number.isFinite(expandedSize.x) || expandedSize.x <= 0 ||
      !Number.isFinite(expandedSize.y) || expandedSize.y <= 0
    ) {
      return {};
    }

    const validMinScaleOverride = typeof minScaleOverride === 'number'
      && Number.isFinite(minScaleOverride) && minScaleOverride > 0
      ? minScaleOverride
      : undefined;
    const minScale = Math.max(this.defaultMinZoom, validMinScaleOverride ?? this.defaultMinZoom);
    const fitScale = Math.min(this._size.x / expandedSize.x, this._size.y / expandedSize.y);
    const calculatedMaxScale = Number.isFinite(fitScale) && fitScale > 0 ? fitScale : minScale;
    const validMaxScaleOverride = typeof maxScaleOverride === 'number'
      && Number.isFinite(maxScaleOverride) && maxScaleOverride > 0
      ? maxScaleOverride
      : undefined;
    const maxScale = Math.max(
      minScale,
      validMaxScaleOverride ?? calculatedMaxScale,
    );
    const bounds = expandedBox.translate(this.center.multiply(-1));
    const translation = getViewportTranslationRange(bounds, this._zoom, this._size);

    return {
      minScale,
      maxScale,
      minTranslation: translation.min.toArray(),
      maxTranslation: translation.max.toArray(),
      translationBounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
    };
  }

  /** Current translation: The current translation. */
  get translation (): Vector2 {
    return new Vector2().subtractVectors(this._translation, this._resizeTranslation);
  }

  /**
   * Set the viewport translation.
   * @param value Translation offset
   */
  set translation (value: Vector2) {
    this.setTranslation(value);
  }

  /** Reset viewport translation. */
  get resizeTranslation (): Vector2 {
    return this._resizeTranslation.clone();
  }

  /** Whether to maintain the current view ratio when the container size changes. */
  get keepViewRatio (): boolean {
    return this._keepViewRatio;
  }

  /**
   * Set the container to maintain the aspect ratio when its size changes.
   * @param value "Whether to maintain the current aspect ratio of the view."
   */
  set keepViewRatio (value: boolean) {
    this._keepViewRatio = value;
  }

  /** Container scaling ratio (read-only, compensates for changes in element size due to container resize) */
  get contentRatio (): number {
    if (this.clipMode === spec.CameraClipMode.portrait) {
      return this._widthRatio;
    } else {
      return this._heightRatio;
    }
  }

  /** The compensation ratio of the container's width to the scene width. */
  get widthRatio (): number {
    return this._widthRatio;
  }

  /** The compensation ratio for the container's height relative to the scene height. */
  get heightRatio (): number {
    return this._heightRatio;
  }

  /** The scaling ratio from DOM pixels to scene pixels. */
  get pixelRatio (): number {
    return this._pixelRatio;
  }

  /** Current viewport snapshot (zoom / translation / contentRatio + source) */
  get state (): ViewportState {
    return {
      zoom: this._zoom,
      translation: this.translation.toArray(),
      contentRatio: this.contentRatio,
      source: this.pendingSource,
    };
  }

  /**
   * The unified `change` event emits a payload that contains the source of the change (`pendingSource`). After the event is emitted, the source is reset to 'view'.
   * All paths that write to the state should notify the external world by calling this method. This ensures that the source marker is not retained or contaminated by subsequent writes.
   */
  private emitChange (): void {
    const source = this.pendingSource;

    this.emit('change', { ...this.state, source });
    this.pendingSource = 'view';
  }

  /**
   * Set the zoom value.
   * @param zoom Target Scale Value
   * @param anchor Scale anchor [x, y] (relative to the container's coordinates), default center
   */
  setZoom (zoom: number, anchor: Vector2 = this.center.clone()): void {
    if (!Number.isFinite(zoom)) {
      return;
    }
    const resultZoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));

    if (resultZoom === this._zoom) {
      return;
    }

    // All movements are considered as center-of-screen movement values.
    const translationPoint = this.center.clone().add(this.translation);
    // The operation rule is `const shiftX = (translationPoint[0] - anchor[0]) / this._zoom * resultZoom`.
    const shift = translationPoint.subtract(anchor).multiply(resultZoom / this._zoom);
    const afterZoomTranslationPoint = anchor.clone().add(shift);

    const resultViewTranslation = afterZoomTranslationPoint.subtract(this.center);

    this._zoom = resultZoom;
    this._translation = this.clampTranslation(resultViewTranslation).add(this._resizeTranslation);
    this.emitChange();
  }

  /**
   * Set the viewport compensation ratio (widthRatio / heightRatio / pixelRatio) in batches.
   *
   * @param ratios The field for the percentage to be changed (all optional).
   */
  setRatios (ratios: ViewportRatios): void {
    const { widthRatio, heightRatio, pixelRatio } = ratios;
    let changed = false;

    if (widthRatio !== undefined && Number.isFinite(widthRatio) && widthRatio > 0 && widthRatio !== this._widthRatio) {
      this._widthRatio = widthRatio;
      changed = true;
    }
    if (heightRatio !== undefined && Number.isFinite(heightRatio) && heightRatio > 0 && heightRatio !== this._heightRatio) {
      this._heightRatio = heightRatio;
      changed = true;
    }
    if (pixelRatio !== undefined && Number.isFinite(pixelRatio) && pixelRatio > 0 && pixelRatio !== this._pixelRatio) {
      this._pixelRatio = pixelRatio;
      changed = true;
    }

    if (changed) {
      this.emitChange();
    }
  }

  /**
   * Set the camera cropping mode to determine the aspect ratio of the content axis.
   * @param clipMode The current cropping mode used by the camera.
   */
  setClipMode (clipMode: spec.CameraClipMode): void {
    if (clipMode === this.clipMode) {
      return;
    }
    this.clipMode = clipMode;
    this.emitChange();
  }

  /**
   * Set translation.
   * @param translation Target translation amount
   */
  setTranslation (translation: Vector2): void {
    const resultTranslation = this.clampTranslation(translation);

    if (this.translation.equals(resultTranslation)) {
      return;
    }
    this._translation = resultTranslation.add(this._resizeTranslation);
    this.emitChange();
  }

  /**
   * Set the viewport's zoom and pan ranges to immediately converge to the current viewport.
   * @param range viewport boundary; default zoom boundary retains the current value, default pan boundary represents no limit
   */
  setViewportRange (range: ViewportRange): void {
    const minScale = range.minScale ?? this._minZoom;
    const maxScale = range.maxScale ?? this._maxZoom;

    if (!Number.isFinite(minScale)
      || !Number.isFinite(maxScale)
      || minScale <= 0
      || maxScale <= 0
      || minScale > maxScale) {
      throw new RangeError('Viewport scale range must be finite, positive, and ordered.');
    }
    const minTranslation = range.minTranslation
      ? new Vector2(range.minTranslation[0], range.minTranslation[1])
      : new Vector2(-Infinity, -Infinity);
    const maxTranslation = range.maxTranslation
      ? new Vector2(range.maxTranslation[0], range.maxTranslation[1])
      : new Vector2(Infinity, Infinity);

    if (!this.isTranslationRangeValid(minTranslation, maxTranslation)) {
      throw new RangeError('Viewport translation range must be ordered and finite or infinite.');
    }

    const translationBounds = range.translationBounds
      ? new Box2(new Vector2(...range.translationBounds.min), new Vector2(...range.translationBounds.max))
      : undefined;

    if (translationBounds && (translationBounds.isEmpty()
      || !translationBounds.min.toArray().every(Number.isFinite)
      || !translationBounds.max.toArray().every(Number.isFinite))) {
      throw new RangeError('Viewport content bounds must be finite and ordered.');
    }
    this.translationBounds = translationBounds;
    this._minZoom = minScale;
    this._maxZoom = maxScale;
    this.minTranslation = minTranslation;
    this.maxTranslation = maxTranslation;

    const nextZoom = Math.max(this._minZoom, Math.min(this._maxZoom, this._zoom));

    this._zoom = nextZoom;
    const nextTranslation = this.clampTranslation(this.translation);

    this._translation = nextTranslation.add(this._resizeTranslation);
    this.emitChange();
  }

  /** Restore the zoom range and pan to infinity during the restore operation. */
  resetViewportRange (): void {
    this.translationBounds = undefined;
    this._minZoom = this.defaultMinZoom;
    this._maxZoom = this.defaultMaxZoom;
    this.minTranslation = new Vector2(-Infinity, -Infinity);
    this.maxTranslation = new Vector2(Infinity, Infinity);
    const nextZoom = Math.max(this._minZoom, Math.min(this._maxZoom, this._zoom));

    this._zoom = nextZoom;
    const nextTranslation = this.clampTranslation(this.translation);

    this._translation = nextTranslation.add(this._resizeTranslation);
    this.emitChange();
  }

  /**
   * Record the viewport state that Gizmo has applied and notify subscribers.
   * @param zoom zoom derived from gizmo camera scale, equal to camera scale / contentRatio
   * @param translation gizmo view snapshot translation (view-size variant)
   */
  applyGizmoViewport (zoom: number, translation: Vector2): void {
    // gizmo does not recompute the final translation (unless explicitly specified with `anchor='gizmo'`).
    this.applyViewport(zoom, translation, undefined, 'gizmo');
  }

  /**
   * @internal
   * A pure entry point to set both `zoom` and `translation` atomically, triggering a single `change` event.
   * Unify fitToBox (view source, requires apply) and applyGizmoViewport (gizmo source, no apply) behavior—
   * Both require updating zoom+translation together and notifying once, rather than separate setTranslation+setZoom emit calls.
   * @param zoom Target zoom to [minZoom, maxZoom]; notify even if value does not change.
   * @param translation Target translation (anchor before transformation)
   * @param anchor Scale anchor (relative to container coordinates); by default, use the provided translation without recalculating (gizmo path).
   * @param source Change source, determining whether wiring calls applyViewportToPlayer
   * By viewport commands and runtime wiring calls.
   */
  applyViewport (zoom: number, translation: Vector2, anchor: Vector2 | undefined, source: ViewportSource): void {
    if (!Number.isFinite(zoom)) {
      return;
    }
    const resultZoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    const nextTranslation = translation.clone();

    if (anchor) {
      // Replicate setZoom anchor transforms: derive post-zoom translation from the supplied translation and current _zoom while preserving the anchor's screen position.
      const translationPoint = this.center.clone().add(nextTranslation);
      const shift = translationPoint.subtract(anchor).multiply(resultZoom / this._zoom);

      nextTranslation.copyFrom(anchor.clone().add(shift).subtract(this.center));
    }
    this.pendingSource = source;
    this._zoom = resultZoom;
    const resultTranslation = this.clampTranslation(nextTranslation);

    this._translation = resultTranslation.add(this._resizeTranslation);
    this.emitChange();
  }

  /**
   * Relative translation by adding delta to the current translation.
   *
   * @param delta Translation increment (screen coordinate system)
   */
  pan (delta: Vector2): void {
    const nextTranslation = this.clampTranslation(this.translation.clone().add(delta));

    this._translation = nextTranslation.add(this._resizeTranslation);
    this.emitChange();
  }

  /** Reset the viewport: zoom to 1, reset translation, and trigger the change event. */
  reset (): void {
    this._zoom = Math.max(this.minZoom, Math.min(this.maxZoom, 1));
    this._translation = this.clampTranslation(new Vector2()).add(this._resizeTranslation);
    this.emitChange();
  }

  /**
   * Adapt to viewport: Ensure that the input bounding box is fully displayed within the container.
   *
   * @param box The target content box (in pixel coordinates) is used; an empty box resets the viewport.
   * @param shiftParam The left, right, top, and bottom padding offsets (in pixels) with default values of 0.
   */
  fitToBox (box: Box2, shiftParam?: ViewportFitShiftParam): void {
    if (box.isEmpty()) {
      // box is empty: reset viewport (emit change on reset to notify external components)
      this.reset();
    } else {
      shiftParam ??= {
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        scale: 1.1,
      };
      const { left = 0, top = 0, right = 0, bottom = 0, scale = 1.1 } = shiftParam;
      const fitScale = Number.isFinite(scale) && scale > 0 ? scale : 1.1;
      const fitArea = scaleBox(box.clone(), fitScale);
      const { x: offsetWidth, y: offsetHeight } = this._size;
      const contentCenter = fitArea.getCenter();
      const size = fitArea.getSize();
      const width = offsetWidth - left - right;
      const height = offsetHeight - top - bottom;

      if (
        !Number.isFinite(width) || width <= 0 ||
        !Number.isFinite(height) || height <= 0 ||
        !Number.isFinite(size.x) || size.x < 0 ||
        !Number.isFinite(size.y) || size.y < 0
      ) {
        return;
      }
      const viewportCenter = new Vector2(offsetWidth / 2 + left / 2 - right / 2, offsetHeight / 2 + top / 2 - bottom / 2);

      const availableZoom = Math.min(
        size.x === 0 ? this.maxZoom : width / size.x,
        size.y === 0 ? this.maxZoom : height / size.y,
      );
      const resultZoom = Math.max(this.minZoom, Math.min(this.maxZoom, availableZoom));
      const containerCenter = this.center;
      const resultTranslation = viewportCenter.clone()
        .subtract(containerCenter)
        .subtract(contentCenter.clone().subtract(containerCenter).multiply(resultZoom));

      // The box belongs to the base pixel space and is directly written with absolute zoom/translation to ensure reproducibility.
      this.applyViewport(resultZoom, resultTranslation, undefined, 'view');
    }
  }

  /**
   * Destroy and disconnect ResizeObserver
   *
   * Boundary: Repeated calls are safe, and they return immediately when the object is destroyed.
   */
  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    for (const listener of this.getListeners('change')) {
      this.off('change', listener);
    }
    for (const listener of this.getListeners('resize')) {
      this.off('resize', listener);
    }
  }

  /**
   * Create and start a container with ResizeObserver for monitoring.
   */
  protected setupResizeObserver (): void {
    if (!this.container) {
      return;
    }
    this.resizeObserver = new ResizeObserver(() => {
      this.handleResize();
    });
    this.resizeObserver.observe(this.container);
  }

  /**
   * Handle container resize: update dimensions, translation, and contentRatio, and trigger `resize` and `change` events.
   */
  protected handleResize (): void {
    if (this.disposed || !this.container) {
      return;
    }

    const width = this.container.offsetWidth;
    const height = this.container.offsetHeight;

    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      console.warn(`[ViewService] resize 忽略无效容器尺寸：${width}×${height}`);

      return;
    }

    const oldSize = this._size.clone();

    this._size = new Vector2(width, height);

    if (!this.keepViewRatio) {
      const shift = this._size.clone().subtract(oldSize).divide(2);

      this._resizeTranslation.add(shift);
    }

    const oldW = oldSize.x;
    const oldH = oldSize.y;

    if (!oldW || !oldH || !width || !height || !Number.isFinite(width) || !Number.isFinite(height)) {
      console.warn(
        `[ViewService] resize 跳过比例更新（防 NaN 中毒）：oldSize=${oldW}×${oldH}, newSize=${width}×${height}`,
      );
    } else {
      this._widthRatio /= width / oldW;
      this._heightRatio /= height / oldH;
    }

    this.emit('resize', [width, height]);
    this.emitChange();
  }

  /**
   * Limit the target translation to the content boundary or the explicit translation range corresponding to the current zoom.
   * @param translation The maximum allowed viewport translation (screen pixels).
   */
  private clampTranslation (translation: Vector2): Vector2 {
    const bounds = this.translationBounds
      ? getViewportTranslationRange(this.translationBounds, this._zoom, this._size)
      : undefined;
    const min = bounds?.min ?? this.minTranslation;
    const max = bounds?.max ?? this.maxTranslation;

    return new Vector2(
      Math.max(min.x, Math.min(max.x, translation.x)),
      Math.max(min.y, Math.min(max.y, translation.y)),
    );
  }

  /**
   * Check that the axes of translation are not NaN and that the lower limit is not greater than the upper limit, allowing infinite boundaries.
   * @param minTranslation Lower limits for X and Y direction translations.
   * @param maxTranslation Maximum translation in X and Y directions.
   */
  private isTranslationRangeValid (minTranslation: Vector2, maxTranslation: Vector2): boolean {
    return !Number.isNaN(minTranslation.x)
      && !Number.isNaN(minTranslation.y)
      && !Number.isNaN(maxTranslation.x)
      && !Number.isNaN(maxTranslation.y)
      && minTranslation.x <= maxTranslation.x
      && minTranslation.y <= maxTranslation.y;
  }
}

