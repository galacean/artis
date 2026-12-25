import { GizmoType } from '../../../shared';
import type { GizmoCommandBinder, CommandBindingFactory } from '../gizmo-command-binder';
import { createItemCreateCommandBinding, createGeometryCommandBinding } from './create';
import { registerSelectionGizmoCommandBinding } from './selection';
import {
  registerMoveSelectionCommandBinding,
  registerCornerRotationCommandBinding,
  registerResizeSelectionCommandBinding,
} from './transform';

const builtinCommandBindingFactories: Readonly<Record<string, CommandBindingFactory>> = {
  [GizmoType.CORNER_ROTATION]: registerCornerRotationCommandBinding,
  [GizmoType.RESIZE_SELECTION]: registerResizeSelectionCommandBinding,
  [GizmoType.CHANGE_SELECTION]: registerSelectionGizmoCommandBinding,
  [GizmoType.MOVE_SELECTION]: registerMoveSelectionCommandBinding,
  [GizmoType.BOX_SELECTION]: registerSelectionGizmoCommandBinding,
};

/**
 * @internal
 * Bind the factory to the Binder to associate the shared Gizmo type with the corresponding Command.
 * @param binder Gizmo Command Binder accepting built-in type mappings
 * Editor variants supporting drawing and image-specific editing append those bindings.
 */
export function registerBuiltinCommandBindings (binder: GizmoCommandBinder): void {
  for (const [type, factory] of Object.entries(builtinCommandBindingFactories)) {
    binder.register(type, factory);
  }
}

/** Bind the command to the drawing and element creation tool. @param binder Gizmo The command binder.  */
export function registerEditingCommandBindings (binder: GizmoCommandBinder): void {
  binder.register(GizmoType.ITEM_CREATE, createItemCreateCommandBinding);
}

/** Shapes and pens are bound to the creation and editing of geometric structures. */
export function registerGeometryCommandBindings (binder: GizmoCommandBinder): void {
  binder.register(GizmoType.SHAPE_MODEL, createGeometryCommandBinding);
  binder.register(GizmoType.PEN, createGeometryCommandBinding);
}

/** @internal */
export { createItemCreateCommandBinding } from './create';
/** @internal */
export {
  createImageCutCommandBinding,
  createImageExpandCommandBinding,
  createMaskCommandBinding,
} from './media';
/** @internal */
export { registerSelectionGizmoCommandBinding } from './selection';
/** @internal */
export {
  registerCornerRotationCommandBinding,
  registerMoveSelectionCommandBinding,
  registerResizeSelectionCommandBinding,
} from './transform';
