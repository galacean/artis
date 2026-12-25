import { isPenItem } from '../item';
import type { ItemService } from '../service';
import type { PenPath } from '../types';
import { deepClone } from '../../utils/common-utils';

import type { BaseState, StateManager } from '../state';
import { OfficialStateId } from '../state/types';
import type { StateTransitionRuntime } from '../state/types';
import type { GizmoRegistry} from './gizmo-registry';
import { BuiltinGizmoId } from './gizmo-registry';
import {
  Matrix4,
  Vector2,
  Vector3,
  ShapeComponent,
  GizmoTool,
  HandGizmo,
  IconGizmo,
  MaskGizmo,
  LoadingGizmo,
  ImageCutGizmo,
  ItemCreateType,
  ItemCreateGizmo,
  ImageExpandGizmo,
  CornerRotationGizmo,
  ItemCreateGizmoTool,
  SpriteTextEditGizmo,
  ResizeSelectionGizmo,
  ViewportOverlayGizmo,
  createSelectionInteractionGizmo,
  MoveGizmoTool,
  ShapeEditMode,
  PenEditMode,
  TextEditMode,
  RichTextEditMode,
  createTextEditMode,
  RichTextComponent,
  TextComponent,
  spec,
} from '../../shared';
import type { VFXItem, GeometryGizmoHost, ShapePrimitive, Editor2D } from '../../shared';

/** Define an abstract tool for the Gizmo group of the business status. */
class StateGizmoTool extends GizmoTool {
  /**
   * Create a runtime tool that is bound to a State-ordered Gizmo.
   * @param owner The gesture processor for the tool.
   * @param registry Registry for instantiating Gizmo.
   * @param state The State projected by this tool.
   */
  constructor (
    owner: Editor2D,
    private readonly registry: GizmoRegistry,
    private readonly state: BaseState,
  ) {
    super(owner);
  }

  /** Instantiate the Gizmo collection for the State configuration. */
  override createGizmos () {
    return this.registry.createSet(this.state.gizmos.filter(id => ![BuiltinGizmoId.HAND, BuiltinGizmoId.ICON, BuiltinGizmoId.LOADING].includes(id as BuiltinGizmoId)), this.owner, this.state);
  }
}

/**
 * @internal
 * Project the current business state into a sorted GizmoTool runtime.
 */
export class StateGizmoController implements StateTransitionRuntime {
  private _itemCreateType = ItemCreateType.FRAME;
  private geometryHost?: GeometryGizmoHost;
  private shapePrimitive: ShapePrimitive = 'rect';
  private states?: StateManager;
  private syncingEditMode = false;

  /**
   * Create a runtime adapter from State to Gizmo and register the built-in factory.
   * @param editor2D The owner must be the same as the host of the activity tool.
   * @param registry State Gizmo uses the registry for registration.
   * @param createGeometryHost Delay the binding of the geometry service required by the geometric tool.
   * @param resolveTextItem Parse editable text targets
   */
  constructor (
    private readonly editor2D: Editor2D,
    readonly registry: GizmoRegistry,
    private readonly createGeometryHost?: () => GeometryGizmoHost,
    private readonly resolveTextItem?: (id: string) => VFXItem | undefined,
  ) {
    this.registerBuiltins();
  }

  /** Replace the data provider for subsequent geometric sessions, with existing drafts still being completed by the original host. */
  setGeometryHost (host?: GeometryGizmoHost): void {
    this.geometryHost = host;
  }

  /** The explicit tool entry is responsible for creating or ending a Mode; temporary translations and reapplication preserve the session. */
  prepareActivation (state: BaseState, source?: Record<string, unknown>): boolean | void {
    if (this.syncingEditMode) {
      return;
    }
    if (state.id === OfficialStateId.TEXT_EDIT) {
      if (this.editor2D.ignoreInteraction) {
        return false;
      }
      const selected = this.editor2D.getSelection().getSelectedPlayerItems();
      const itemId = source?.itemId ?? (selected.length === 1 ? selected[0].getInstanceId() : undefined);
      const target = typeof itemId === 'string' ? this.resolveTextItem?.(itemId) : undefined;

      if (!target || (target.type !== spec.ItemType.text && target.type !== spec.ItemType.richtext)
        || (target.type === spec.ItemType.text ? target.getComponent(TextComponent) == null
          : target.getComponent(RichTextComponent)?.textLayout.useLegacyRichText !== false)) {
        return false;
      }
      const active = this.editor2D.getActiveEditMode();

      if ((active instanceof TextEditMode || active instanceof RichTextEditMode) && active.editingItem === target) {
        if (source?.selectAll === true) {
          const gizmo = this.editor2D.getGizmoManager().get(active instanceof RichTextEditMode ? 'rich-text' : 'text');

          gizmo?.selectAllText();
        }
      } else {
        this.editor2D.setActiveEditMode(createTextEditMode(this.editor2D, target, source?.selectAll === true ? 'select' : 'focus'));
      }

      return;
    }
    if (state.id === OfficialStateId.SHAPE || state.id === OfficialStateId.PEN) {
      if (this.editor2D.ignoreInteraction) {
        return false;
      }
      const host = this.geometryHost ??= this.createGeometryHost?.();

      if (!this.states?.get(OfficialStateId.MOVE) || !host) {
        throw new Error('[StateGizmoController] Geometry states require a registered move state and a geometry host.');
      }
      const active = this.editor2D.getActiveEditMode();

      if (state.id === OfficialStateId.SHAPE) {
        const primitive = source?.primitive ?? this.shapePrimitive;

        if (primitive !== 'rect' && primitive !== 'ellipse' && primitive !== 'polygon' && primitive !== 'star') {
          throw new Error(`[StateGizmoController] Unknown shape primitive: ${String(primitive)}`);
        }
        this.shapePrimitive = primitive;
        if (active instanceof ShapeEditMode) {
          active.setPrimitive(primitive);
        } else {
          this.editor2D.resetEditMode();
          this.editor2D.getSelection().setSelectedItems([]);
          this.editor2D.setActiveEditMode(new ShapeEditMode(this.editor2D, host, primitive));
        }
      } else {
        const stage = source?.mode ?? 'create';

        if (stage !== 'create' && stage !== 'edit' && stage !== 'lasso') {
          throw new Error(`[StateGizmoController] Unknown pen mode: ${String(stage)}`);
        }
        let mode: PenEditMode;

        if (active instanceof PenEditMode) {
          mode = active;
          if (stage === 'create') {
            mode.enterCreate(true);
          } else {
            mode.enterEdit();
          }
        } else {
          const target = stage === 'create' ? undefined : host.readPath();

          if (stage !== 'create' && (!target || !host.canEdit(target.itemId))) {
            return false;
          }
          this.editor2D.resetEditMode();
          if (stage === 'create') {
            this.editor2D.getSelection().setSelectedItems([]);
          }
          mode = new PenEditMode(this.editor2D, host, stage === 'create' ? 'create' : 'edit');
          this.editor2D.setActiveEditMode(mode);
        }
        mode.setLassoMode(stage === 'lasso');
      }

      return;
    }
    if (state.id === OfficialStateId.MOVE || state.id === OfficialStateId.HAND) {
      this.editor2D.resetEditMode();
    }
  }

  /** Synchronize runtime-session entry/exit after the current state transition finishes to avoid reentrancy. */
  bindEditMode (states: StateManager): () => void {
    this.states = states;
    let disposed = false;
    let queued = false;
    const sync = (): void => {
      if (queued || disposed) { return; }
      queued = true;
      queueMicrotask(() => {
        queued = false;
        if (disposed || (states.activeState.id === OfficialStateId.HAND && states.hasSuspendedState)) { return; }
        const mode = this.editor2D.getActiveEditMode();
        const current = states.activeState.id;
        const target = mode instanceof ShapeEditMode ? OfficialStateId.SHAPE
          : mode instanceof PenEditMode ? OfficialStateId.PEN
            : (mode instanceof TextEditMode || mode instanceof RichTextEditMode) ? OfficialStateId.TEXT_EDIT
              : current === OfficialStateId.SHAPE || current === OfficialStateId.PEN || current === OfficialStateId.TEXT_EDIT ? OfficialStateId.MOVE : undefined;

        if (target === undefined || target === current) { return; }
        if (!states.get(target)) {
          if (target !== OfficialStateId.MOVE) { this.editor2D.resetEditMode(); }

          return;
        }
        this.syncingEditMode = true;
        try { states.activate(target); } finally { this.syncingEditMode = false; }
      });
    };
    const modeOff = this.editor2D.on('editmodechange', sync);
    const stateOff = states.on('stateChange', event => {
      if (event.transition === 'pop') { sync(); }
    });

    return () => {
      disposed = true;
      modeOff();
      stateOff();
      this.states = undefined;
    };
  }

  /** The type of the created element. */
  get itemCreateType (): ItemCreateType {
    return this._itemCreateType;
  }

  /**
   * Set the type used by the subsequent element creation tool.
   * @param value Create type of an element
   */
  set itemCreateType (value: ItemCreateType) {
    this._itemCreateType = value;
  }

  /**
   * Project the `State` into the `Gizmo` tool and activate it.
   * @param state Entering the runtime state
   */
  apply (state: BaseState): void {
    this.editor2D.setActiveTool(this.createGizmoTool(state));
  }

  /**
   * Create and activate Gizmo projection for the changed State.
   * @param state The State changes when the projection is updated.
   */
  reapply (state: BaseState): void {
    this.apply(state);
  }

  /**
   * @internal
   * Register the Gizmo ID for the specified State.
   * The state registration process in StateManager is invoked.
   * @param state Entering the state of the navigation registry.
   */
  registerState (state: BaseState): void {
    this.registry.registerState(state);
  }

  /**
   * @internal
   * Release the Gizmo registration ID associated with the specified State.
   * The state registration process in StateManager is invoked.
   * @param state Leaving the State registry of the navigator.
   */
  unregisterState (state: BaseState): void {
    this.registry.unregisterState(state);
  }

  /**
   * Create custom tools or registries to support state for custom tools.
   * @param state activating the State
   */
  private createGizmoTool (state: BaseState): GizmoTool {
    // Reuses the registered Move Tool extension during the session edit.
    const editing = state.id === OfficialStateId.SHAPE || state.id === OfficialStateId.PEN || state.id === OfficialStateId.TEXT_EDIT;
    const moveTool = this.states?.get(OfficialStateId.MOVE)?.tool;
    const Tool = editing && state.tool === MoveGizmoTool && moveTool
      && (moveTool === MoveGizmoTool || moveTool.prototype instanceof MoveGizmoTool) ? moveTool : state.tool;
    const gizmoTool = Tool
      ? new Tool(this.editor2D)
      : new StateGizmoTool(this.editor2D, this.registry, state);

    if (gizmoTool instanceof ItemCreateGizmoTool) {
      gizmoTool.createType = this._itemCreateType;
    }

    return gizmoTool;
  }

  /** Register factories for all built-in Gizmo IDs. */
  private registerBuiltins (): void {
    this.registry.register(BuiltinGizmoId.HAND, ({ owner }) => new HandGizmo(owner));
    this.registry.register(BuiltinGizmoId.ICON, ({ owner }) => new IconGizmo(owner));
    this.registry.register(BuiltinGizmoId.LOADING, ({ owner }) => new LoadingGizmo(owner));
    this.registry.register(BuiltinGizmoId.VIEWPORT_OVERLAY, ({ owner }) => new ViewportOverlayGizmo(owner));
    this.registry.register(BuiltinGizmoId.READONLY_SELECTION, ({ owner }) => {
      const resize = new ResizeSelectionGizmo(owner);

      return [
        new CornerRotationGizmo(owner, resize),
        resize,
        createSelectionInteractionGizmo(owner),
      ];
    });
    this.registry.register(BuiltinGizmoId.IMAGE_CUT, ({ owner }) => new ImageCutGizmo(owner));
    this.registry.register(BuiltinGizmoId.IMAGE_EXPAND, ({ owner }) => new ImageExpandGizmo(owner));
    this.registry.register(BuiltinGizmoId.SPRITE_TEXT_EDIT, ({ owner }) => new SpriteTextEditGizmo(owner));
    this.registry.register(BuiltinGizmoId.MASK, ({ owner }) => new MaskGizmo(owner));
    this.registry.register(BuiltinGizmoId.ITEM_CREATE, ({ owner }) => {
      const gizmo = new ItemCreateGizmo(owner);

      gizmo.createType = this._itemCreateType;

      return gizmo;
    });
  }
}

type GeometryHostContext = { editor2D: Editor2D; itemService: ItemService };

/** @internal The mode-specific coordinates and data are adapted; the tool state is held by the mode. */
export function createGeometryGizmoHost (ctx: GeometryHostContext): GeometryGizmoHost {
  const { itemService, editor2D } = ctx;
  const { interactionService } = itemService;
  const target = (id?: string) => id !== undefined && id !== '' ? itemService.findPlayerItemById(itemService.toElementId(id)) : undefined;

  return {
    canEdit: id => {
      if (editor2D.ignoreInteraction) { return false; }
      if (id === undefined || id === '') { return true; }
      const item = itemService.getArtisItem(itemService.toElementId(id));

      return isPenItem(item) && !item.isLocked && editor2D.getSelection().getSelectedIds().includes(item.vfxItemId);
    },
    readPath: () => {
      const ids = editor2D.getSelection().getSelectedIds();

      if (ids.length !== 1) { return; }
      const id = ids[0];
      const item = itemService.getArtisItem(itemService.toElementId(id));
      const playerItem = target(id);

      if (!isPenItem(item) || !playerItem) { return; }
      const component = playerItem.getComponent(ShapeComponent);

      return { itemId: id, component, kind: 'custom', path: deepClone(component.shape) as unknown as PenPath };
    },
    viewToLocal: (point, id) => {
      const playerItem = target(id);

      interactionService.initInteractionPlane(playerItem?.transform.getWorldPosition() ?? new Vector3());
      const world = interactionService.getWorldPositionByViewPosition(point);

      if (!world) { return; }
      if (playerItem) { world.applyMatrix(new Matrix4().copyFrom(playerItem.transform.getWorldMatrix()).invert()); }

      return new Vector2(world.x, world.y);
    },
    localToView: (point, id) => {
      const playerItem = target(id);
      const world = new Vector3(point.x, point.y, 0);

      if (playerItem) { world.applyMatrix(playerItem.transform.getWorldMatrix()); }

      return interactionService.projectPoint(world) ?? new Vector2();
    },
    contextKey: () => editor2D.getSelection().getSelectedIds().join(','),
    deleteBehavior: 'split', appendSubpaths: true,
  };
}
