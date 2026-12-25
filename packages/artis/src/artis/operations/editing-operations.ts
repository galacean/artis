import type { LoadingTipsOptions, LoadingTipsUpdate } from '../../core/types';
import type { PenEditingMode } from '../../core/types/item-property';
import { maskConfig, PenEditMode, ShapeEditMode, TextEditMode } from '../../shared';
import type { ShapePrimitive, HandleMirrorMode, Box2, MaskConfig } from '../../shared';
import type { ArtisServicePorts } from '../types';
/** EditingOperations command and runtime behavior, assembled by the Operations facade. @internal */
export class EditingOperations {
  /** Bind the required host capabilities.
   * @param artis Domain-specific operations rely on.
   */
  constructor (private readonly artis: Pick<ArtisServicePorts, 'states' | 'command' | 'gizmoManager' | 'editor2D' | 'item' | 'selection' | 'loadingTips'>) {}

  /** Drag and drop on the canvas to create a two-dimensional shape. */
  openShapeGizmo (primitive?: ShapePrimitive): void {
    this.artis.command.execute('state.shape', { primitive });
    this.artis.editor2D.focus();
  }

  /** Start pen drawing, or edit the current selected path. */
  openPenGizmo (edit = false): void {
    this.artis.command.execute('state.pen', { mode: edit ? 'edit' : 'create' });
    this.artis.editor2D.focus();
  }
  setPenMode (mode: PenEditingMode): void {
    if (this.artis.editor2D.getActiveEditMode() instanceof PenEditMode) { this.artis.command.execute('state.pen', { mode }); }
    this.artis.editor2D.focus();
  }
  closeGeometryGizmo (): void {
    const mode = this.artis.editor2D.getActiveEditMode();

    if (mode instanceof ShapeEditMode || mode instanceof PenEditMode) { this.artis.states.activate('move'); }
  }
  setPenHandleMirrorMode (mode: HandleMirrorMode): void {
    const active = this.artis.editor2D.getActiveEditMode();

    if (active instanceof PenEditMode) { active.setHandleMirrorMode(mode); }
  }

  /**
   * Select the target by the status command and enter the text editing mode.
   * @param itemId Element ID to be edited
   * @param selectAll Do you want to select all text after entering the editing mode?
   */
  openTextGizmo (itemId: string, selectAll = false): void {
    this.artis.command.execute('state.textEdit', { itemId, selectAll });
  }

  /** Close the text editing state. */
  closeTextGizmo (): void {
    if (this.artis.editor2D.getActiveEditMode() instanceof TextEditMode) {
      this.artis.states.activate('move');
    }
  }

  /**
   * Select all text being edited by the TextGizmo and focus the text input box.
   * @returns TextGizmo is true when it is ready and there is text being edited.
   */
  selectAllText (): boolean {
    return this.artis.gizmoManager.get('text')?.selectAllText() ?? false;
  }

  /**
   * After applying the brush size, the mask Gizmo is enabled; the illegal dimensions revert to 1.
   * @param brushSize Initial brush pixel size
   */
  openMaskGizmo (brushSize: number): void {
    const size = Number.isFinite(brushSize) && brushSize > 0 ? brushSize : 1;

    if (!Number.isFinite(brushSize) || brushSize <= 0) {
      console.warn('[Artis.operations] openMaskGizmo：笔刷大小须为正有限数，已回退默认值。', brushSize);
    }
    this.artis.gizmoManager.configs.set(maskConfig, { brushSize: size });
    this.artis.states.activate('imageMask', { brushSize: size });
  }

  /** Close the mask Gizmo. */
  closeMaskGizmo (): void {
    this.artis.states.activate('move');
  }

  /**
   * Clear Mask: Remove all pen strokes of the mask that have been drawn.
   */
  clearMaskGizmo (): void {
    this.artis.gizmoManager.get('mask')?.clearMask();
  }

  /**
   * Set the mask Gizmo configuration (brush size / mask color / mask image etc.).
   *
   * @param config Mask configuration (brush size / mask color / mask image etc.)
   */
  setMaskGizmoConfig (config: Partial<MaskConfig>): void {
    this.artis.gizmoManager.configs.set(maskConfig, config);
  }

  /**
   * Set the Mask Gizmo mode.
   * @param mode Mask mode: brush paint / brush erase / marquee paint / marquee erase
   */
  setMaskGizmoMode (mode: 'paint' | 'erase' | 'box-paint' | 'box-erase'): void {
    this.artis.gizmoManager.get('mask')?.setMode(mode);
  }

  /** Open loading overlay (with ID set to `elementId`, internally referred to as `instanceId`). @param id Element ID @param options Current operation configuration */
  openLoadingGizmo (id: string, options?: LoadingTipsOptions): Promise<void> {
    return this.artis.loadingTips.open(id, options);
  }

  /** Update the `LoadingTip` property. @param id Element ID @param options Current operation configuration */
  updateLoadingGizmo (id: string, options: LoadingTipsUpdate): Promise<void> {
    return this.artis.loadingTips.update(id, options);
  }

  /**
   * Close the loading cover of the element.
   * @param id The ID of the element that is currently displaying "loading" is shown.
   */
  closeLoadingGizmo (id: string): void {
    this.artis.loadingTips.close(id);
  }

  /** Open the Image Cropper Gizmo. */
  openImageCutGizmo (): void {
    this.artis.states.activate('imageCut');
  }

  /**
   * Enable the lock on the aspect ratio of the cropping box for the image cutout Gizmo.
   * @param lock Is the aspect ratio locked?
   */
  setImageCutGizmoLockScale (lock: boolean): void {
    const itemId = this.artis.selection.getSelectedIds()[0];

    if (itemId) {
      this.artis.command.execute('imageCut.configure', { itemId: this.artis.item.toElementId(itemId), lockAspectRatio: lock });
    }
  }

  /**
   * Retrieve the current crop information (normalized crop box + element view box), delegate to `ImageCutGizmo.getCutInfo`.
   * @returns Crop information; Gadget is not ready / not selected / undefined on invalid result
   */
  getCutInfo (): { cutBox: Box2; itemBox: Box2 } | undefined {
    return this.artis.gizmoManager.get('image-cut')?.getCutInfo();
  }

  /**
   * Retrieve the normalized bounding box (min/max ∈ [0,1]), delegating to `ImageCutGizmo.getCutBox`.
   * @returns Normalize bounding box; return undefined when Gizmo is not ready.
   */
  getCutBox (): Box2 | undefined {
    return this.artis.gizmoManager.get('image-cut')?.getCutBox();
  }

  /**
   * Set normalized cropping bounds from normalized input coordinates, delegating to ImageCutGizmo.setCutBox.
   * @param normalizeBox Normalize bounding box
   */
  setCutBox (normalizeBox: Box2): void {
    const itemId = this.artis.selection.getSelectedIds()[0];

    if (itemId) {
      this.artis.command.execute('imageCut.configure', { itemId: this.artis.item.toElementId(itemId), box: { x: normalizeBox.min.x, y: normalizeBox.min.y, width: normalizeBox.max.x - normalizeBox.min.x, height: normalizeBox.max.y - normalizeBox.min.y } });
    }
  }

  /** Close the Image Cropping Gizmo. */
  closeImageCutGizmo (): void {
    this.artis.states.activate('move');
  }

  /**
   * Enable the Gadget to Lock the Aspect Ratio of the Image Padding.
   * @param lock Is the aspect ratio locked?
   */
  setImageExpandGizmoLockScale (lock: boolean): void {
    const itemId = this.artis.selection.getSelectedIds()[0];

    if (itemId) {
      this.artis.command.execute('imageExpand.configure', { itemId: this.artis.item.toElementId(itemId), lockAspectRatio: lock });
    }
  }

  /**
   * Get current expansion information (normalized expansion bounds + item view bounds), delegating to ImageExpandGizmo.getExpandInfo.
   * @returns Edge expansion information; Gizmo is not ready / not selected for a single element / undefined is returned when the result is invalid.
   */
  getExpandInfo (): { expandBox: Box2; itemBox: Box2 } | undefined {
    return this.artis.gizmoManager.get('image-expand')?.getExpandInfo();
  }

  /**
   * Get normalized expansion bounds relative to the item bounds, which may exceed [0,1], through ImageExpandGizmo.getExpandBox.
   * @returns Normalize padding; return undefined when Gizmo is not ready.
   */
  getExpandBox (): Box2 | undefined {
    return this.artis.gizmoManager.get('image-expand')?.getExpandBox();
  }

  /**
   * Set normalized expansion bounds from normalized input coordinates, delegating to ImageExpandGizmo.setExpandBox.
   * @param normalizeBox Normalize and pad the bounding box
   */
  setExpandBox (normalizeBox: Box2): void {
    const itemId = this.artis.selection.getSelectedIds()[0];

    if (itemId) {
      this.artis.command.execute('imageExpand.configure', { itemId: this.artis.item.toElementId(itemId), box: { x: normalizeBox.min.x, y: normalizeBox.min.y, width: normalizeBox.max.x - normalizeBox.min.x, height: normalizeBox.max.y - normalizeBox.min.y } });
    }
  }
}
