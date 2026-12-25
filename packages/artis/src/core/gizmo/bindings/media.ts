import type { MaskLine } from '../../command/commands/media/mask-commit-command';
import { Box2, Vector2, getBoxByNormalizeBox } from '../../../shared';
import type { MaskGizmo, ImageCutGizmo, ImageExpandGizmo } from '../../../shared';
import { MaskCommitCommand, ImageCutCommitCommand, ImageExpandCommitCommand } from '../../command';
import type { NormalizedBox } from '../../command';
import type { CommandActionBinding, CommandBindingContext, CommandBindingFactory, GizmoCommandBinder } from '../gizmo-command-binder';

/**
 * Assemble commands and events for variants supporting image-specific editing.
 * @param binder Gizmo command binder
 * @param emit Export the image event for the current variant.
 * @internal
 */
export function registerImageCommandBindings (
  binder: GizmoCommandBinder,
  emit: (event: 'image-cut.change' | 'image-expand.change', info: { box: Box2 }) => void,
): void {
  binder.register('mask', createMaskCommandBinding);
  binder.register('image-cut', context => createImageCutCommandBinding(context, info => emit('image-cut.change', info)));
  binder.register('image-expand', context => createImageExpandCommandBinding(context, info => emit('image-expand.change', info)));
}

/**
 * @internal
 * Register a Command binding for MaskGizmo: create MaskCommitCommand on actioncommit only when strokes changed.
 * @param context Bind context for the command.
 * @returns Long-lived Action processors; snapshots are discarded by WeakMap as source is discarded.
 */
export const createMaskCommandBinding: CommandBindingFactory = context => {
  const oldLinesBySource = new WeakMap<MaskGizmo, MaskLine[]>();
  /**
   * Deep-copy current Mask strokes to isolate subsequent in-place Gizmo changes.
   * @param maskGizmo Read the Mask Gizmo
   * @returns Available for undoable strokes.
   */
  const snapshot = (maskGizmo: MaskGizmo): MaskLine[] => maskGizmo.result.lines.map(line => ({
    points: line.points.map(point => [point.x, point.y] as [number, number]),
    brushSize: line.brushSize,
    isEraser: line.type === 'erase',
    shape: line.shape ?? 'stroke',
  }));
  /**
   * Restore the command snapshot to the Vector2 stroke structure used by Gizmo.
   * @param maskGizmo Restore the Mask Gizmo
   * @param lines save command pen stroke snapshot
   */
  const apply = (maskGizmo: MaskGizmo, lines: MaskLine[]): void => {
    maskGizmo.result.lines = lines.map(line => ({
      type: line.isEraser ? 'erase' as const : 'paint' as const,
      shape: line.shape ?? 'stroke',
      brushSize: line.brushSize,
      points: line.points.map(([x, y]) => new Vector2(x, y)),
    }));
  };

  return {
    /**
     * Capture the old stroke when the interaction starts.
     * @param event The actionstart event of the Mask Gizmo.
     */
    actionstart: event => {
      const maskGizmo = event.source as MaskGizmo;

      oldLinesBySource.set(maskGizmo, snapshot(maskGizmo));
    },
    /**
     * Compare old/new strokes and record a Mask commit command only for actual changes.
     * @param event The actioncommit event of the Mask Gizmo.
     */
    actioncommit: event => {
      const maskGizmo = event.source as MaskGizmo;
      const oldLines = oldLinesBySource.get(maskGizmo);

      if (!oldLines) {
        return;
      }
      const newLines = snapshot(maskGizmo);

      oldLinesBySource.delete(maskGizmo);
      if (JSON.stringify(newLines) === JSON.stringify(oldLines)) {
        return;
      }
      context.commandService.record(new MaskCommitCommand({
        newLines,
        oldLines,
        newTextureSnapshot: '',
        oldTextureSnapshot: '',
        /**
         * Apply the history strokes snapshot to the source of the current event.
         * @param lines Restore the strokes that were lost.
         */
        applyMask: lines => {
          apply(maskGizmo, lines);
        },
      }));
    },
  };
};

/**
 * Convert the selected image's normalized editing box to pixel coordinates.
 * @param context Translate the current Selection, ID translation, and pixel box query.
 * @param normalizeBox Gizmo maintains the normalized editing box.
 * @returns Returns the bounding box in pixel coordinates if the input is invalid; otherwise, returns an empty box.
 */
const getSelectedImagePixelBox = (context: CommandBindingContext, normalizeBox?: Box2): Box2 => {
  const selectedId = context.editor2D.getSelection().getSelectedIds()[0];

  if (!normalizeBox || selectedId === undefined) {
    return new Box2();
  }

  const pixelBox = context.itemService.getPixelBox(context.itemService.toElementId(selectedId));

  return pixelBox.isEmpty() ? new Box2() : getBoxByNormalizeBox(pixelBox, normalizeBox);
};

/**
 * @internal
 * Create an image cropping event binding for each Gizmo instance, generating undoable commands from snapshots of the old bounding box.
 * @param context The Artis service context is required for the command binding.
 * @param onChange Publish the pixel range corresponding to the current crop area.
 * @returns Image cropping lifecycle event handler
 */
export const createImageCutCommandBinding = (context: CommandBindingContext, onChange: (info: { box: Box2 }) => void): CommandActionBinding => {
  const oldBoxBySource = new WeakMap<ImageCutGizmo, NormalizedBox>();
  /**
   * Read the current crop box and convert it to a serializable snapshot.
   * @param imageCutGizmo Read the cropped Gizmo.
   * @returns Normalize and clip the bounding box; return undefined when the Gizmo has no frame.
   */
  const snapshot = (imageCutGizmo: ImageCutGizmo): NormalizedBox | undefined => {
    const box = imageCutGizmo.getCutBox();

    if (!box) {
      return undefined;
    }

    return { x: box.min.x, y: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y };
  };
  /**
   * Restore a normalized snapshot to the Box2 structure used by Gizmo.
   * @param imageCutGizmo Restore the cropped Gizmo
   * @param box save command for normalized bounding box
   */
  const apply = (imageCutGizmo: ImageCutGizmo, box: NormalizedBox): void => {
    imageCutGizmo.setCutBox(new Box2(
      new Vector2(box.x, box.y),
      new Vector2(box.x + box.width, box.y + box.height),
    ));
  };

  return {
    /**
     * Save the old frame when the clipping interaction starts.
     * @param event The `actionstart` event for image cropping.
     */
    actionstart: event => {
      const source = event.source as ImageCutGizmo;
      const oldBox = snapshot(source);

      if (oldBox) {
        oldBoxBySource.set(source, oldBox);
      }
    },
    /**
     * Notify the pixel range of the image corresponding to the current crop box.
     * @param event The image cropping actionupdate event.
     */
    actionupdate: event => {
      const normalizeBox = (event.source as ImageCutGizmo).getCutBox();

      onChange({ box: getSelectedImagePixelBox(context, normalizeBox) });
    },
    /**
     * Record an undoable crop commit using snapshots from before and after the interaction.
     * @param event The actioncommit event for image cropping.
     */
    actioncommit: event => {
      const source = event.source as ImageCutGizmo;
      const oldBox = oldBoxBySource.get(source);
      const newBox = snapshot(source);

      oldBoxBySource.delete(source);
      if (!oldBox || !newBox) {
        return;
      }
      context.commandService.record(new ImageCutCommitCommand({
        newBox,
        oldBox,
        /**
         * Restore the historical clipping box to the source of the current event.
         * @param box Restore the normalized clip rectangle.
         */
        applyBox: box => {
          apply(source, box);
        },
      }));
    },
  };
};

/**
 * @internal
 * Create an image border event binding for each Gizmo instance, generating undoable commands from snapshots of the old bounding box.
 * @param context The Artis service context is required for the command binding.
 * @param onChange Publish the pixel range corresponding to the current border.
 * @returns Image border expansion lifecycle event handler
 */
export const createImageExpandCommandBinding = (context: CommandBindingContext, onChange: (info: { box: Box2 }) => void): CommandActionBinding => {
  const oldBoxBySource = new WeakMap<ImageExpandGizmo, NormalizedBox>();
  /**
   * Read the current border and convert it to a serializable snapshot.
   * @param imageExpandGizmo Read the expanded Gizmo.
   * @returns Normalize and expand the border; return undefined when the Gizmo has no frame.
   */
  const snapshot = (imageExpandGizmo: ImageExpandGizmo): NormalizedBox | undefined => {
    const box = imageExpandGizmo.getExpandBox();

    if (!box) {
      return undefined;
    }

    return { x: box.min.x, y: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y };
  };
  /**
   * Restore a normalized snapshot to the Box2 structure used by Gizmo.
   * @param source Restore the expanded Gizmo
   * @param box save normalized padding border command
   */
  const apply = (source: ImageExpandGizmo, box: NormalizedBox): void => {
    source.setExpandBox(new Box2(
      new Vector2(box.x, box.y),
      new Vector2(box.x + box.width, box.y + box.height),
    ));
  };

  return {
    /**
     * Save the old bounding box when the Gizmo instance is saved on the interaction start.
     * @param event Image expansion actionstart event
     */
    actionstart: event => {
      const source = event.source as ImageExpandGizmo;
      const oldBox = snapshot(source);

      if (oldBox) {
        oldBoxBySource.set(source, oldBox);
      }
    },
    /**
     * Notify the current pixel range of the image corresponding to the expanded border.
     * @param event The image padding actionupdate event.
     */
    actionupdate: event => {
      const normalizeBox = (event.source as ImageExpandGizmo).getExpandBox();

      onChange({ box: getSelectedImagePixelBox(context, normalizeBox) });
    },
    /**
     * Use interactive snapshots to record undoable edge additions.
     * @param event The actioncommit event for image expansion.
     */
    actioncommit: event => {
      const source = event.source as ImageExpandGizmo;
      const oldBox = oldBoxBySource.get(source);
      const newBox = snapshot(source);

      oldBoxBySource.delete(source);
      if (!oldBox || !newBox) {
        return;
      }
      context.commandService.record(new ImageExpandCommitCommand({
        newBox,
        oldBox,
        /**
         * Apply the historical stroke to the source of the current event.
         * @param box Restore the normalized padding.
         */
        applyBox: box => {
          apply(source, box);
        },
      }));
    },
  };
};
