/** Assembly of built-in keyboard shortcuts and Commands. */
import type { Editor2D } from '../../shared';
import { PenEditMode, rulerConfig } from '../../shared';
import {
  AlignType,
  ReorderType,
  DistributeType,
  KeyBindingController,
  LocalStorageKeyBindingStore,
} from '../../core';
import type {
  BaseStore,
  KeyCombo,
  ItemService,
  ViewService,
  CommandService,
  HistoryManager,
  KeyBindingScope,
  StateManager,
} from '../../core';
import type { WiringContext } from './wiring-context';

/** Services supplied when a custom editor overrides registerKeyBindings; access items lazily through getItemService during construction. */
export type KeyBindingWiringContext = {
  editor2D: Editor2D;
  states: StateManager;
  commandService: CommandService;
  /** Delay the service registration of elements that are completed during the assembly process. */
  getItemService: () => ItemService;
  store: BaseStore;
  viewService: ViewService;
  history: HistoryManager;
}

/**
 * Convert the current selection's instance ID to an element ID list for the command.
 * @param ctx When executing the shortcut, use the service context.
 */
function selectedElementIds (ctx: KeyBindingWiringContext): string[] {
  const itemService = ctx.getItemService();

  return ctx.editor2D.getSelection().getSelectedIds().map(id => itemService.toElementId(id));
}

type BuiltinDef = {
  id: string;
  combo: KeyCombo;
  scope?: KeyBindingScope;
  label: string;
  /**
   * Route through CommandService; the standard Artis shortcut path takes priority over handler.
   * On a match, delegate to commandService.execute, following the same path as a left-toolbar click.
  */
  commandId?: string;
  /**
   * Non-command bypass: Read real-time context on key press and execute operations (exclusive to commandId).
   * @param ctx When executing the shortcut, use the service context.
   */
  handler?: (ctx: KeyBindingWiringContext) => void;
}

const ZOOM_FACTOR = 1.25;

const GEOMETRY_DEFS: BuiltinDef[] = [
  {
    id: 'tool.shape', combo: { key: 's' }, scope: 'global', label: '造型工具',
    commandId: 'state.shape',
  },
  {
    id: 'tool.pen', combo: { key: 'p' }, scope: 'global', label: '钢笔工具',
    commandId: 'state.pen',
  },
  {
    id: 'tool.penLasso', combo: { key: 'q' }, scope: 'global', label: '钢笔套索 / 节点编辑',
    handler: ctx => {
      const mode = ctx.editor2D.getActiveEditMode();

      if (mode instanceof PenEditMode) {
        ctx.commandService.execute('state.pen', { mode: mode.lassoMode ? 'edit' : 'lasso' });
      }
    },
  },
];

const BASE_DEFS: BuiltinDef[] = [
  {
    id: 'viewport.toggleRuler', combo: { key: 'r', shift: true }, scope: 'global', label: '显示或隐藏标尺',
    handler: ctx => {
      const configs = ctx.editor2D.getConfigManager();

      configs.set(rulerConfig, { enabled: !configs.get(rulerConfig).enabled });
    },
  },
  // Switch Tool: Consistent with the 'Select' and 'Hand' entries in the left toolbar, use the `state.move` and `state.hand` commands.
  {
    id: 'tool.move', combo: { key: 'v' }, scope: 'global', label: '选择工具',
    commandId: 'state.move',
  },
  {
    id: 'tool.hand', combo: { key: 'h' }, scope: 'global', label: '抓手工具',
    commandId: 'state.hand',
  },
  // Historical
  {
    id: 'edit.undo', combo: { key: 'z', ctrl: true }, label: '撤销',
    /**
     * Undo the most recent history command.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      ctx.history.undo();
    },
  },
  {
    id: 'edit.redo', combo: { key: 'z', ctrl: true, shift: true }, label: '重做',
    /**
     * Redo the next history command.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      ctx.history.redo();
    },
  },

  // Element
  {
    id: 'item.delete', combo: { key: 'delete' }, label: '删除',
    /**
     * Delete the current selection and aggregate multiple selections into a single historical entry.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      const ids = selectedElementIds(ctx);

      if (ids.length === 0) {
        return;
      }
      ctx.commandService.execute('item.delete', { itemIds: ids });
    },
  },
  {
    id: 'item.group', combo: { key: 'g', ctrl: true }, label: '成组',
    /**
     * Group the current selection.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      const ids = selectedElementIds(ctx);

      if (ids.length === 0) {
        return;
      }
      ctx.commandService.execute('item.group', { childrenIds: ids });
    },
  },
  {
    id: 'item.ungroup', combo: { key: 'g', ctrl: true, shift: true }, label: '解组',
    /**
     * Iterate through the current selection, ungroup each item, and aggregate the operations into a single historical entry.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      const ids = selectedElementIds(ctx);

      if (ids.length === 0) {
        return;
      }
      // ItemUngroupCommand accepts one groupId; ungroup multiple selections individually. execute catches non-group ID errors and logs console.error.
      const { commandService } = ctx;

      commandService.beginBatch();
      try {
        ids.forEach(id => commandService.execute('item.ungroup', { groupId: id }));
      } finally {
        commandService.endBatch('item.ungroup');
      }
    },
  },

  // Align
  alignDef('align.left', AlignType.LEFT, '左对齐'),
  alignDef('align.right', AlignType.RIGHT, '右对齐'),
  alignDef('align.centerH', AlignType.HORIZONTAL_CENTER, '水平居中', { key: 'e', ctrl: true, shift: true }),
  alignDef('align.top', AlignType.TOP, '顶对齐'),
  alignDef('align.bottom', AlignType.BOTTOM, '底对齐'),
  alignDef('align.centerV', AlignType.VERTICAL_CENTER, '垂直居中'),
  // Distribute
  distributeDef('distribute.h', DistributeType.HORIZONTAL_SPACING, '水平分布', { key: 'h', ctrl: true, shift: true }),
  distributeDef('distribute.v', DistributeType.VERTICAL_SPACING, '垂直分布', { key: 'v', ctrl: true, shift: true, alt: true }),

  // Layer
  reorderDef('order.bringFront', ReorderType.BRING_TO_FRONT, '置顶', { key: ']', ctrl: true, shift: true }),
  reorderDef('order.sendBack', ReorderType.SEND_TO_BACK, '置底', { key: '[', ctrl: true, shift: true }),
  reorderDef('order.forward', ReorderType.MOVE_UP, '上移一层', { key: ']', ctrl: true }),
  reorderDef('order.backward', ReorderType.MOVE_DOWN, '下移一层', { key: '[', ctrl: true }),

  // Selecting based on the state
  {
    id: 'selection.all', combo: { key: 'a', ctrl: true }, label: '全选',
    /**
     * Select elements on the page that are not locked.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      ctx.commandService.execute('selection.set', { newSelectedIds: ctx.store.items.filter(item => !item.isLocked).map(item => item.id) });
    },
  },
  {
    id: 'state.exitToMove', combo: { key: 'escape' }, scope: 'global', label: '退出当前 State 至移动',
    // In non-text editing mode, `move` (select) tool is returned to its default state, consistent with `BaseArtis`'s initialization; the state transitions are handled by `state.move`.
    commandId: 'state.move',
  },
  {
    id: 'text.exit', combo: { key: 'escape' }, scope: 'editing', label: '退出文本编辑',
    commandId: 'state.move',
  },

  // Viewport
  {
    id: 'viewport.zoomIn', combo: { key: '=', ctrl: true }, label: '放大',
    /**
     * Zoom in the current viewport by a fixed factor.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      ctx.viewService.setZoom(ctx.viewService.zoom * ZOOM_FACTOR);
    },
  },
  {
    id: 'viewport.zoomOut', combo: { key: '-', ctrl: true }, label: '缩小',
    /**
     * Shrink the current viewport by a fixed factor.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      ctx.viewService.setZoom(ctx.viewService.zoom / ZOOM_FACTOR);
    },
  },
  {
    id: 'viewport.resetZoom', combo: { key: '0', ctrl: true }, label: '重置缩放',
    /**
     * Reset the current viewport transformation.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      ctx.viewService.reset();
    },
  },
  {
    id: 'viewport.fit', combo: { key: '0', ctrl: true, shift: true }, label: '适应视口',
    /**
     * Viewport should be adapted to all non-empty elements; reset the viewport when the page is empty.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      ctx.commandService.execute('viewport.fitToItems', {
        itemIds: undefined,
        shiftParam: undefined,
      });
    },
  },
];

/**
 * Create item-alignment keyboard shortcut definitions, reading the current selection when executed.
 * @param id **Key binding definition ID**
 * @param alignType Alignment method
 * @param label User-friendly name
 * @param combo The optional key combination; by default, reads the built-in combination by ID.
 */
function alignDef (id: string, alignType: AlignType, label: string, combo?: KeyCombo): BuiltinDef {
  const defaultCombos: Record<string, KeyCombo> = {
    'align.left': { key: 'l', ctrl: true, shift: true },
    'align.right': { key: 'r', ctrl: true, shift: true },
    'align.top': { key: 't', ctrl: true, shift: true },
    'align.bottom': { key: 'b', ctrl: true, shift: true },
    'align.centerV': { key: 'v', ctrl: true, shift: true },
  };

  return {
    id,
    combo: combo ?? defaultCombos[id] ?? { key: 'l', ctrl: true, shift: true },
    label,
    /**
     * Align the currently selected element.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      const ids = selectedElementIds(ctx);

      if (ids.length === 0) {
        return;
      }
      ctx.commandService.execute('item.align', { alignType, itemIds: ids });
    },
  };
}

/**
 * Create shortcut keys for element distribution and read the current selection when executed.
 * @param id **Key binding definition ID**
 * @param distributeType Distribution method
 * @param label User-friendly name
 * @param combo Key combination
 */
function distributeDef (id: string, distributeType: DistributeType, label: string, combo: KeyCombo): BuiltinDef {
  return {
    id,
    combo,
    label,
    /**
     * Execute a distribution command on the currently selected items.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      const ids = selectedElementIds(ctx);

      if (ids.length === 0) {
        return;
      }
      ctx.commandService.execute('item.distribute', { distributeType, itemIds: ids });
    },
  };
}

/**
 * Create a shortcut definition for adjusting a single-element hierarchy.
 * @param id **Key binding definition ID**
 * @param reorderType Adjustment method for hierarchical structure.
 * @param label User-friendly name
 * @param combo Key combination
 */
function reorderDef (id: string, reorderType: ReorderType, label: string, combo: KeyCombo): BuiltinDef {
  return {
    id,
    combo,
    label,
    /**
     * Only execute the stacking command when a single element is selected.
     * @param ctx When executing the shortcut, use the service context.
     */
    handler: ctx => {
      const ids = selectedElementIds(ctx);

      if (ids.length !== 1) {
        return;
      }
      ctx.commandService.execute('item.reorder', { itemId: ids[0], reorderType });
    },
  };
}

/**
 * @internal
 * Attach built-in hotkeys and return the controller.
 * @param wiringCtx The context required for the shortcut keys.
 * @param register The entry point for registering shortcut keys in the current editor.
 */
export function setupKeyBindings (
  wiringCtx: WiringContext,
  register: (controller: KeyBindingController, context: KeyBindingWiringContext) => void,
): KeyBindingController {
  const ctx: KeyBindingWiringContext = {
    editor2D: wiringCtx.editor2D,
    states: wiringCtx.states,
    commandService: wiringCtx.command,
    /** Delay reading of completed assembly elements. */
    getItemService: () => wiringCtx.item,
    store: wiringCtx.store,
    viewService: wiringCtx.view,
    history: wiringCtx.history,
  };
  const controller = new KeyBindingController({
    commandService: wiringCtx.command,
    store: new LocalStorageKeyBindingStore(),
    editor2D: wiringCtx.editor2D,
  });

  register(controller, ctx);

  return controller;
}

/** Register shared-operation keyboard shortcuts. @param controller Keyboard shortcut controller @param ctx Keyboard shortcut context @internal */
export function registerBaseKeyBindings (controller: KeyBindingController, ctx: KeyBindingWiringContext): void {
  registerDefinitions(controller, ctx, BASE_DEFS);
}

/** Register shortcut keys for the drawing tool. @param controller Shortcut key controller @param ctx Context for shortcut keys  */
export function registerGeometryKeyBindings (controller: KeyBindingController, ctx: KeyBindingWiringContext): void {
  registerDefinitions(controller, ctx, GEOMETRY_DEFS);
}

/** Define and delay read runtime dependencies. @param controller Keybinding controller @param ctx Keybinding context @param definitions Definitions to register */
function registerDefinitions (controller: KeyBindingController, ctx: KeyBindingWiringContext, definitions: BuiltinDef[]): void {
  for (const def of definitions) {
    controller.register({
      id: def.id,
      combo: def.combo,
      scope: def.scope,
      builtin: true,
      label: def.label,
      ...(def.commandId != null && def.commandId !== ''
        ? { commandId: def.commandId }
        : {
          /** Non-command bypass: Execute the built-in definition and read the latest runtime context. */
          handler: () => def.handler?.(ctx),
        }),
    });
  }
}
