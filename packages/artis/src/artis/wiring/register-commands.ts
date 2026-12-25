import { Box2, Vector2, maskConfig } from '../../shared';
import type { Selection, GizmoManager, ItemCreateType } from '../../shared';
import type {
  BaseArtisEvents,
  BaseStore,
  ItemService,
  ViewService,
  StateManager,
  CommandService,
  AssetImportService,
  ItemPlacementOptions,
  ItemInitPositionNode,
  ItemInitPositionResult,
  ItemCreatePlacedCommandInput,
  StateItemCreateSessionCommandArgs,
  StateItemCreateSessionCommandInput,
} from '../../core';
import {
  encodeSpriteCut,
  ItemAlignCommand,
  ItemGroupCommand,
  StateHandCommand,
  StateMoveCommand,
  StateSwitchCommand,
  ItemCreateCommand,
  ItemDeleteCommand,
  RulerUpdateCommand,
  AssetImportCommand,
  FrameLayoutCommand,
  FrameMoveInCommand,
  ItemReorderCommand,
  ItemUngroupCommand,
  FrameMoveOutCommand,
  SelectionSetCommand,
  ViewportMoveCommand,
  ViewportZoomCommand,
  ItemTransformCommand,
  StateImageCutCommand,
  TransformMoveCommand,
  ItemDistributeCommand,
  PageAutoLayoutCommand,
  StateImageMaskCommand,
  VideoSetSourceCommand,
  FrameLayoutModeCommand,
  GeneratorCreateCommand,
  SpriteSetSourceCommand,
  StateItemCreateCommand,
  ItemCreatePlacedCommand,
  MaskSetConfigureCommand,
  StateImageExpandCommand,
  ViewportFitToBoxCommand,
  ItemReplaceSourceCommand,
  ItemSetFontFamilyCommand,
  ItemUpdatePropertyCommand,
  StateImageTextEditCommand,
  ViewportFitToItemsCommand,
  ItemUpdateExtensionCommand,
  SpriteCreateFromCutCommand,
  StateItemCreateSessionCommand,
  ItemSetGeneratorResourceCommand,
  ItemSetVisibilityCommand,
  ItemDuplicateCommand,
  ImageBoxConfigureCommand,
  MediaPlaybackCommand,
  StateTextEditCommand,
  ViewportSetZoomCommand,
  ItemUpdatePropertyBySchemaCommand,
} from '../../core';

/**
 * Command parameter runtime validation tool: Throws clear errors with the command name when missing or types do not match.
 * @param commandId Command ID for error message localization
 * @param arg Parameters to be Verified
 * @param name Parameter field name
 */
function requireStringArray (commandId: string, arg: unknown, name: string): string[] {
  if (!Array.isArray(arg) || !arg.every(item => typeof item === 'string')) {
    throw new Error(`[Artis] 命令 "${commandId}" 参数 ${name} 必须为 string[]，收到 ${arg === undefined ? 'undefined' : typeof arg}`);
  }

  return [...arg];
}

/**
 * Reads the limited numerical parameters of the command. Throws an error with command context if the type or numerical value is invalid.
 * @param commandId Command ID for error message localization
 * @param arg Parameters to be Verified
 * @param name Parameter field name
 */
function requireFiniteNumber (commandId: string, arg: unknown, name: string): number {
  if (typeof arg !== 'number' || !Number.isFinite(arg)) {
    throw new Error(`[Artis] 命令 "${commandId}" 参数 ${name} 必须为有限数值，收到 ${arg === undefined ? 'undefined' : typeof arg}`);
  }

  return arg;
}

/**
 * Read the string parameters of the command. Throw an error with command context if the type is invalid.
 * @param commandId Command ID for error message localization
 * @param arg Parameters to be Verified
 * @param name Parameter field name
 */
function requireString (commandId: string, arg: unknown, name: string): string {
  if (typeof arg !== 'string') {
    throw new Error(`[Artis] 命令 "${commandId}" 参数 ${name} 必须为 string，收到 ${arg === undefined ? 'undefined' : typeof arg}`);
  }

  return arg;
}

/**
 * Extract a single string ID from the specified fields of the command object parameters.
 * @param args Command Parameter Object
 * @param key The field name for the parameter that contains the target ID.
 */
const pickId = (args: unknown, key: string): string[] | undefined => {
  const v = (args as Record<string, unknown> | undefined)?.[key];

  return typeof v === 'string' ? [v] : undefined;
};

/**
 * Extract a list of string IDs from the specified fields of the command object parameters, and discard non-string members.
 * @param args Command Parameter Object
 * @param key Field name for the parameter that contains a list of target ID columns
 */
const pickIds = (args: unknown, key: string): string[] | undefined => {
  const v = (args as Record<string, unknown> | undefined)?.[key];

  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined;
};

/**
 * Merge the list of element IDs in the canvas move command with the optional canvas ID to ignore all targets under the interaction guard checks.
 * @param args "Canvas enters or exits command parameters"
 */
const frameMoveIds = (args: unknown): string[] | undefined => {
  const itemIds = (Array.isArray((args as Record<string, unknown>)?.itemIds))
    ? ((args as Record<string, unknown>).itemIds as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];
  const frameId = typeof (args as Record<string, unknown>)?.frameId === 'string' ? [(args as Record<string, unknown>).frameId as string] : [];
  const all = [...itemIds, ...frameId];

  return all.length > 0 ? all : undefined;
};

/**
 * @internal
 * Mapping from Command type to the ID extractor for the target element.
 */
export const COMMAND_TARGET_ID_EXTRACTORS: Partial<Record<string, (args: unknown) => string[] | undefined>> = {
  /**
   * Extract the IDs of the elements to be deleted.
   * @param a The `item.delete` command parameters.
   */
  'item.delete': a => pickIds(a, 'itemIds') ?? pickId(a, 'itemId'),
  /**
   * Extract the target elements for the batch move operation.
   * @param a `transform.move` command parameters.
   */
  'transform.move': a => pickIds(a, 'itemIds'),
  /**
   * Extract extension and update target.
   * @param a The `item.updateExtension` command parameters.
   */
  'item.updateExtension': a => pickId(a, 'itemId'),
  /**
   * Extract the source Sprite used for generating a new cropped element.
   * @param a `sprite.createFromCut` command parameters.
   */
  'sprite.createFromCut': a => pickId(a, 'sourceItemId'),
  /**
   * Extract the IDs of the elements to be transformed.
   * @param a `item.transform` command parameters
   */
  'item.transform': a => pickId(a, 'itemId'),
  /**
   * Extract the IDs of the elements to be updated.
   * @param a item.updateProperty command parameters
   */
  'item.updateProperty': a => pickId(a, 'itemId'),
  /**
   * Extract the IDs of the elements to be extracted at the current level.
   * @param a `item.reorder` command parameters
   */
  'item.reorder': a => pickId(a, 'itemId'),
  /**
   * Extract the IDs of the elements to be set as the font.
   * @param a `item.setFontFamily` command parameter
   */
  'item.setFontFamily': a => pickId(a, 'itemId'),
  /**
   * Extract the IDs of the elements to be generated.
   * @param a item.setGeneratorResource command parameters
   */
  'item.setGeneratorResource': a => pickId(a, 'itemId'),
  /** Extract the target element for the visibility command.
   * @param a Command Parameters
   */
  'item.setVisibility': a => pickIds(a, 'itemIds'),
  /** Extract the source element of the copy command.
   * @param a Command Parameters
   */
  'item.duplicate': a => pickIds(a, 'itemIds'),
  /** Extract the target element for the command to extract and crop configuration.
   * @param a Command Parameters
   */
  'imageCut.configure': a => pickId(a, 'itemId'),
  /** Extract the target element for the command to expand the edge configuration.
   * @param a Command Parameters
   */
  'imageExpand.configure': a => pickId(a, 'itemId'),
  /** Extract the target element for the media playback command.
   * @param a Command Parameters
   */
  'media.playback': a => pickId(a, 'itemId'),
  /** Extract the target element for the text editing command.
   * @param a Command Parameters
   */
  'state.textEdit': a => pickId(a, 'itemId'),
  /**
   * Extract the IDs of the elements to be replaced.
   * @param a sprite.setSource command parameters
   */
  'sprite.setSource': a => pickId(a, 'itemId'),
  /**
   * Extract the IDs of the elements to be replaced with the new video.
   * @param a `video.setSource` command parameters
   */
  'video.setSource': a => pickId(a, 'itemId'),
  /**
   * Extract the IDs of the elements to be replaced.
   * @param a `item.replaceSource` command parameter
   */
  'item.replaceSource': a => pickId(a, 'itemId'),
  /**
   * Extract the artboard ID whose layout mode will change.
   * @param a `frame.layoutMode` command parameter
   */
  'frame.layoutMode': a => pickId(a, 'frameId'),
  /**
   * Extract the ID of the canvas to be automatically laid out.
   * @param a `frame.autoLayout` command parameter
   */
  'frame.autoLayout': a => pickId(a, 'frameId'),
  /**
   * Extract the Group ID that needs to be ungrouped.
   * @param a `item.ungroup` command parameter
   */
  'item.ungroup': a => pickId(a, 'groupId'),
  /**
   * Extract the set of element IDs involved in the group formation.
   * @param a `item.group` command parameter
   */
  'item.group': a => pickIds(a, 'childrenIds'),
  /**
   * Extract the set of element IDs involved in the alignment.
   * @param a `item.align` command parameter
   */
  'item.align': a => pickIds(a, 'itemIds'),
  /**
   * Extract the set of element IDs that participate in the distribution.
   * @param a item.distribute command parameters
   */
  'item.distribute': a => pickIds(a, 'itemIds'),
  /**
   * Extract the collection of element IDs that will become the new electorates.
   * @param a selection.set command parameters
   */
  'selection.set': a => pickIds(a, 'newSelectedIds'),
  'frame.moveIn': frameMoveIds,
  'frame.moveOut': frameMoveIds,
};

/** Custom service received when overriding the `registerCommands` in a custom editor. The hook executes during the base class constructor. */
export type RegisterCommandsContext = {
  /** Command Registration Target */
  commandService: CommandService;
  /** Use a getter to delay retrieval, ensuring that `itemService` is available after initialization. */
  getItemService: () => ItemService;
  /** Edit data store */
  store: BaseStore;
  /** Selected state true source getter: `Selection`, which exists after being assembled by GizmoManager, and the command factory executes with the required values after assembly. */
  getSelection: () => Selection;
  /** Delay fetching GizmoManager for commands that are not for non-historical tool configurations. */
  getGizmoManager: () => GizmoManager;
  /** Viewport Service */
  viewService: ViewService;
  /** Interactable state manager getter: Used for commands like `item.createInteractive`, etc., after `editor2D` is ready. */
  getStateManager: () => StateManager;
  /** Read the element creation type currently used by the interactive creation of Gizmo. */
  getItemCreateType: () => ItemCreateType;
  /**
   * Update the element creation type used by the Gizmo created for interaction updates.
   * @param value New Element Creation Type
   */
  setItemCreateType: (value: ItemCreateType) => void;
  /**
   * Subscribe to interaction completion event.
   * @param listener Receive listener for the created element type and ID.
   */
  subscribeItemCreated: (
    listener: (info: Pick<BaseArtisEvents['item.create'][0], 'type' | 'id'>) => void,
  ) => () => void;
  /**
   * Subscribe to the instance destruction event of the Artis instance.
   * @param listener Cleanup callback executed when an instance is destroyed.
   */
  subscribeDispose: (listener: () => void) => () => void;
  /** Instance-scoped cancellable resource service. @internal */
  assetImportService: AssetImportService;
}

/**
 * Provide a set of elements and selection dependencies for direct creation and interaction with the created landing.
 * @param context Command Registration Context
 * @internal
 */
function createItemPlacement (context: RegisterCommandsContext) {
  const { getItemService, getSelection } = context;

  /** Batch convert element dimensions and row layout vectors, forward initial docking calculations. @param nodes A list of element IDs and dimensions. @param options Docking layout options. */
  const getInitPosition = (
    nodes: ItemInitPositionNode[],
    options?: ItemPlacementOptions,
  ): ItemInitPositionResult[] => {
    const { rowAnchor, rowScale, ...rest } = options ?? {};

    return getItemService().getInitPosition(nodes.map(({ id, nodeSize }) => ({
      id,
      nodeSize: new Vector2(nodeSize.width, nodeSize.height),
    })), {
      ...rest,
      rowAnchor: rowAnchor === undefined ? undefined : new Vector2(...rowAnchor),
      rowScale: rowScale === undefined ? undefined : new Vector2(...rowScale),
    });
  };
  /** Read a copy of current selected IDs so creation commands can save a selection snapshot. */
  const getSelectedIds = (): string[] => [...getSelection().getSelectedIds()];
  /**
   * Apply the specified runtime element ID to the current selection.
   * @param ids List of selected runtime element IDs.
   */
  const applySelection = (ids: string[]): void => {
    getSelection().setSelectedItems(ids);
  };
  /**
   * Convert the business element ID to the runtime ID used for the selection.
   * @param itemId Business Element ID to be converted.
   */
  const toSelectionId = (itemId: string): string => getItemService().toVfxItemId(itemId);
  /**
   * Assemble element service, placement and selection capabilities, construct direct create command.
   * @param input Element Schema, Placement Method, and Selected Options.
   */
  const createPlaced = (input: ItemCreatePlacedCommandInput): ItemCreatePlacedCommand =>
    new ItemCreatePlacedCommand({
      ...input,
      itemService: getItemService(),
      getInitPosition,
      getSelectedIds,
      applySelection,
      toSelectionId,
    });

  return { getInitPosition, getSelectedIds, applySelection, toSelectionId, createPlaced };
}

/**
 * @internal
 * Register the fundamental interaction and shared data commands.
 * @param context Command Registration Context
 */
export function registerBaseCommands (context: RegisterCommandsContext): void {
  const {
    commandService,
    getItemService,
    store,
    getSelection,
    viewService,
    getStateManager,
    assetImportService,
  } = context;

  const { getInitPosition, getSelectedIds, applySelection, toSelectionId, createPlaced } = createItemPlacement(context);

  commandService.registerCommand('ruler.update', ({ data }) => new RulerUpdateCommand(store, data));

  // Element creation, transformation, attribute, and resource commands
  commandService.registerCommand('item.create', ({ schemas }) => {
    return new ItemCreateCommand({
      schemas,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.createPlaced', createPlaced);

  commandService.registerCommand('item.delete', args => {
    const hasItemId = typeof args.itemId === 'string';
    const hasItemIds = Array.isArray(args.itemIds);

    if (hasItemId === hasItemIds) {
      throw new Error('[Artis] 命令 "item.delete" 必须且只能提供 itemId 或 itemIds');
    }
    const itemIds = hasItemIds
      ? requireStringArray('item.delete', args.itemIds, 'itemIds')
      : [requireString('item.delete', args.itemId, 'itemId')];

    return new ItemDeleteCommand({
      itemIds,
      itemService: getItemService(),
      store,
    });
  });

  commandService.registerCommand('transform.move', args => {
    const itemService = getItemService();

    return new TransformMoveCommand({
      itemIds: requireStringArray('transform.move', args.itemIds, 'itemIds')
        .map(id => itemService.toElementId(id)),
      deltaPosition: args.deltaPosition,
      itemService,
      store,
    });
  });

  commandService.registerCommand('item.updateExtension', args => {
    return new ItemUpdateExtensionCommand({ ...args, store, itemService: getItemService() });
  });

  commandService.registerCommand('item.transform', ({ itemId, newTransform }) => {
    return new ItemTransformCommand({
      itemId,
      newTransform,
      itemService: getItemService(),
      store,
    });
  });

  commandService.registerCommand('item.updateProperty', args => {
    return new ItemUpdatePropertyCommand({
      ...args,
      store,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.reorder', ({ itemId, reorderType }) => {
    return new ItemReorderCommand({
      itemId,
      reorderType,
      store,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.group', ({ childrenIds, name }) => {
    return new ItemGroupCommand({
      childrenIds,
      name,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.ungroup', ({ groupId }) => {
    return new ItemUngroupCommand({
      groupId,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.align', ({ alignType, itemIds }) => {
    return new ItemAlignCommand({
      alignType,
      itemIds,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.distribute', ({ distributeType, itemIds }) => {
    return new ItemDistributeCommand({
      distributeType,
      itemIds,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.updatePropertyBySchema', ({ schema }) => {
    return new ItemUpdatePropertyBySchemaCommand({
      schema,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.setFontFamily', ({ itemId, fontFamily, fontUrl }) => {
    return new ItemSetFontFamilyCommand({
      itemId,
      fontFamily,
      fontUrl,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.setGeneratorResource', ({ itemId, resourceUrl, mediaOverrides }) => {
    return new ItemSetGeneratorResourceCommand({
      itemId,
      resourceUrl,
      mediaOverrides,
      itemService: getItemService(),
    });
  });

  commandService.registerCommand('item.setVisibility', ({ itemIds, visible }) => {
    const itemService = getItemService();

    return new ItemSetVisibilityCommand({ itemIds: itemIds.map(id => itemService.toElementId(id)), visible, itemService });
  });

  commandService.registerCommand('item.duplicate', args => {
    const itemService = getItemService();

    return new ItemDuplicateCommand({
      ...args,
      itemIds: args.itemIds?.map(id => itemService.toElementId(id)),
      itemService,
      getSelectedIds,
      applySelection,
      toSelectionId,
    });
  });

  commandService.registerCommand('sprite.setSource', ({ itemId, newImageUrl, clearColorAdjustment }) => {
    return new SpriteSetSourceCommand({
      itemId,
      newImageUrl,
      clearColorAdjustment,
      itemService: getItemService(),
      store,
    });
  });

  commandService.registerCommand('video.setSource', ({ itemId, newVideoUrl }) => {
    return new VideoSetSourceCommand({
      itemId,
      newVideoUrl,
      itemService: getItemService(),
      store,
    });
  });

  commandService.registerCommand('asset.import', args => {
    return new AssetImportCommand({
      ...args,
      itemService: getItemService(),
      assetImportService,
      getInitPosition,
      getSelectedIds,
      applySelection,
      toSelectionId,
    });
  });

  commandService.registerCommand('sprite.createFromCut', args => {
    return new SpriteCreateFromCutCommand({
      ...args,
      itemService: getItemService(),
      assetImportService,
      encodeCut: encodeSpriteCut,
      getSelectedIds,
      applySelection,
      toSelectionId,
    });
  });

  commandService.registerCommand('media.playback', args => new MediaPlaybackCommand({
    ...args,
    /** Dispatch the play action to the unified media service.
     * @param input Playback Control Parameters
     */
    applyPlayback: input => {
      getItemService().applyMediaPlayback(input);
    },
  }));

  // Interacting state commands do not enter History; the business logic switches to the public tool state via `state.*` commands.
  commandService.registerCommand('state.move', () => new StateMoveCommand({ states: getStateManager() }));
  commandService.registerCommand('state.hand', () => new StateHandCommand({ states: getStateManager() }));

  // Resource replacement and canvas level command
  commandService.registerCommand('item.replaceSource', ({ itemId, newUrl }) => {
    return new ItemReplaceSourceCommand({
      itemId,
      newUrl,
      itemService: getItemService(),
      store,
    });
  });

  commandService.registerCommand('frame.moveIn', args => {
    const itemService = getItemService();
    const itemIds = requireStringArray('frame.moveIn', args.itemIds, 'itemIds');
    const frameId = requireString('frame.moveIn', args.frameId, 'frameId');

    // Public inputs are item IDs, and commands operate on store by item ID; normalize idempotently at the entry point (SceneArtis returns identity, Artis falls back to reverse lookup).
    return new FrameMoveInCommand({
      itemIds: itemIds.map(id => itemService.toElementId(id)),
      frameId: itemService.toElementId(frameId),
      itemService,
      store,
    });
  });

  commandService.registerCommand('frame.moveOut', args => {
    const itemService = getItemService();
    const itemIds = requireStringArray('frame.moveOut', args.itemIds, 'itemIds');
    const frameIdArg = args.frameId;

    return new FrameMoveOutCommand({
      itemIds: itemIds.map(id => itemService.toElementId(id)),
      frameId: frameIdArg === undefined ? undefined : itemService.toElementId(frameIdArg),
      itemService,
      store,
    });
  });

  commandService.registerCommand('frame.autoLayout', ({ frameId, newLayoutInfos }) => {
    return new FrameLayoutCommand({
      frameId,
      newLayoutInfos,
      itemService: getItemService(),
      store,
    });
  });

  commandService.registerCommand('frame.layoutMode', ({ frameId, targetMode }) => {
    return new FrameLayoutModeCommand({
      frameId,
      targetMode,
      itemService: getItemService(),
      store,
    });
  });

  // Selection and Layout Commands
  commandService.registerCommand('selection.set', args => {
    const newSelectedIds = requireStringArray('selection.set', args.newSelectedIds, 'newSelectedIds');

    return new SelectionSetCommand({
      // Public inputs use item IDs, while selection uses instanceId internally; convert inputs to instanceId
      // to match oldSelectedIds (getSelectedIds already returns instanceId) and keep the undo/redo chain consistent.
      newSelectedIds: newSelectedIds.map(id => getItemService().toVfxItemId(id)),
      oldSelectedIds: getSelection().getSelectedIds(),
      /**
       * Write the selected instance ID of the command back into the selection.
       * @param ids New list of instance IDs
       */
      applySelection: (ids: string[]) => {
        getSelection().setSelectedItems(ids);
      },
    });
  });

  commandService.registerCommand('page.autoLayout', ({ param }) => {
    return new PageAutoLayoutCommand({
      param,
      itemService: getItemService(),
      store,
    });
  });

  // Viewport scaling, translation, and content adaptation command
  commandService.registerCommand('viewport.zoom', args => {
    return new ViewportZoomCommand({
      zoomDelta: requireFiniteNumber('viewport.zoom', args.zoomDelta, 'zoomDelta'),
      center: args.center ?? new Vector2(),
      /**
       * Apply scaling increment to the current viewport.
       * @param zoomDelta Increment relative to the current scaling value.
       * @param center Scale center pixel coordinate
       */
      applyZoom: (zoomDelta: number, center: Vector2) => {
        viewService.setZoom(viewService.zoom + zoomDelta, center);
      },
    });
  });

  commandService.registerCommand('viewport.setZoom', args => new ViewportSetZoomCommand({
    ...args,
    /** Apply absolute viewport scaling value.
     * @param zoom Target Scale Value
     * @param center Scale center
     */
    applyZoom: (zoom, center) => {
      viewService.setZoom(zoom, center);
    },
  }));

  commandService.registerCommand('viewport.move', args => {
    return new ViewportMoveCommand({
      deltaX: requireFiniteNumber('viewport.move', args.deltaX, 'deltaX'),
      deltaY: requireFiniteNumber('viewport.move', args.deltaY, 'deltaY'),
      /**
       * Apply the translation delta to the current viewport.
       * @param dx X Direction Pixel Increment
       * @param dy Y Direction Pixel Increment
       */
      applyMove: (dx: number, dy: number) => {
        viewService.pan(new Vector2(dx, dy));
      },
    });
  });

  commandService.registerCommand('viewport.fitToBox', args => {
    const itemService = getItemService();

    return new ViewportFitToBoxCommand({
      box: args.box,
      shiftParam: args.shiftParam,
      /**
       * Adapt the viewport to the specified bounding box; otherwise, merge all root elements.
       * @param box Optional Optional Pixel Bounding Box
       * @param shiftParam Viewport offset added after adaptation
       */
      applyFitToBox: (box, shiftParam) => {
        const resultBox = box ?? new Box2();

        if (box === undefined) {
          for (const item of store.items) {
            if (item.parentId != null && item.parentId !== '') {
              continue;
            }
            const itemBox = itemService.getPixelBox(item.id);

            if (!itemBox.isEmpty()) {
              resultBox.union(itemBox);
            }
          }
        }

        viewService.fitToBox(resultBox, shiftParam);
      },
    });
  });

  commandService.registerCommand('viewport.fitToItems', args => {
    const itemService = getItemService();
    const itemIds = args.itemIds;

    return new ViewportFitToItemsCommand({
      itemIds,
      shiftParam: args.shiftParam,
      /**
       * Merge the pixel bounding boxes of the specified elements and adapt to the viewport; an empty list represents all elements.
       * @param ids Optional list of target element IDs
       * @param shiftParam Viewport offset added after adaptation
       */
      applyFitToItems: (ids, shiftParam) => {
        const targetIds = ids && ids.length > 0 ? ids : store.items.map(item => item.id);
        const resultBox = new Box2();

        for (const id of targetIds) {
          const itemBox = itemService.getPixelBox(id);

          if (!itemBox.isEmpty()) {
            resultBox.union(itemBox);
          }
        }
        viewService.fitToBox(resultBox, shiftParam);
      },
    });
  });
}

/**
 * @internal
 * Enable the variant assembly tool command for the geometry editing variant.
 */
export function registerGeometryCommands ({ commandService, getStateManager }: RegisterCommandsContext): void {
  commandService.registerCommand('state.shape', args => new StateSwitchCommand({
    commandId: 'state.shape', stateId: 'shape', states: getStateManager(), source: args,
  }));
  commandService.registerCommand('state.pen', args => new StateSwitchCommand({
    commandId: 'state.pen', stateId: 'pen', states: getStateManager(), source: args,
  }));
}

/**
 * @internal
 * Register Artis and SceneArtis shared text editing and interaction creation commands.
 * @param context Command Registration Context
 */
export function registerEditingCommands (context: RegisterCommandsContext): void {
  const { commandService, getStateManager, getItemCreateType, setItemCreateType, subscribeItemCreated, subscribeDispose } = context;
  const itemCreateSessionScope: StateItemCreateSessionCommandArgs['scope'] = {};
  const { createPlaced } = createItemPlacement(context);

  /**
   * Assemble event subscription and state switching capabilities to construct interactive session creation.
   * @param input Item type to create during this interaction.
   */
  const createSession = (input: StateItemCreateSessionCommandInput): StateItemCreateSessionCommand =>
    new StateItemCreateSessionCommand({
      ...input,
      scope: itemCreateSessionScope,
      subscribeItemCreated,
      /**
       * Subscribe to changes in interaction state and forward the current state ID. Return the cancellation function.
       * @param listener Listen to the listener for the ID of the state after switching.
       */
      subscribeStateChange: listener => getStateManager().on(
        'stateChange',
        event => {
          listener(event.currentState.id);
        },
      ),
      subscribeDispose,
      createStateCommand: new StateItemCreateCommand({
        createType: input.createType,
        states: getStateManager(),
        getCreateType: getItemCreateType,
        setCreateType: setItemCreateType,
      }),
      moveStateCommand: new StateMoveCommand({ states: getStateManager() }),
    });

  commandService.registerCommand('state.textEdit', args => new StateTextEditCommand({ ...args, states: getStateManager() }));
  commandService.registerCommand('state.itemCreate', ({ createType }) => {
    return new StateItemCreateCommand({
      createType,
      states: getStateManager(),
      getCreateType: getItemCreateType,
      setCreateType: setItemCreateType,
    });
  });

  commandService.registerCommand('state.itemCreateSession', createSession);

  commandService.registerCommand('generator.create', args => {
    return new GeneratorCreateCommand({ ...args, createPlaced, createSession });
  });
}

/**
 * Register Artis image-specific state and Gizmo configuration commands.
 * @param context Command Registration Context
 * @internal
 */
export function registerImageCommands (context: RegisterCommandsContext): void {
  const { commandService, getStateManager, getGizmoManager } = context;

  commandService.registerCommand('mask.setConfigure', args => {
    return new MaskSetConfigureCommand({
      ...args,
      /**
       * Write the mask configuration to the current GizmoManager.
       * @param config The updated mask configuration item is needed.
       */
      applyConfig: config => {
        getGizmoManager().configs.set(maskConfig, config);
      },
      /** Activate the image mask state and pass the specified brush size as the current command. */
      openMask: () => {
        getStateManager().activate('imageMask', {
          brushSize: args.config?.brushSize,
        });
      },
      /** Clear the pen strokes drawn on the current mask Gizmo. */
      clearMask: () => getGizmoManager().get('mask')?.clearMask(),
      /** Go back to the moving state and exit the mask editing. */
      closeMask: () => {
        getStateManager().activate('move');
      },
      /**
       * Switch the drawing or erasing mode of the current mask Gizmo.
       * @param mode Target Mask Operation Mode.
       */
      setMode: mode => getGizmoManager().get('mask')?.setMode(mode),
    });
  });

  commandService.registerCommand('imageCut.configure', args => new ImageBoxConfigureCommand('imageCut.configure', {
    ...args,
    /** Apply the crop box to the ImageCut Gizmo.
     * @param box The target cut-out area
     */
    applyBox: box => getGizmoManager().get('image-cut')?.setCutBox(box),
    /** Update the aspect ratio lock of the ImageCut Gizmo.
     * @param lock Is the aspect ratio locked?
     */
    applyLock: lock => {
      const gizmo = getGizmoManager().get('image-cut');

      if (gizmo) {
        gizmo.isLockScale = lock;
      }
    },
  }));

  commandService.registerCommand('imageExpand.configure', args => new ImageBoxConfigureCommand('imageExpand.configure', {
    ...args,
    /** Apply the border to the ImageExpand Gizmo.
     * @param box The goal is to expand the border.
     */
    applyBox: box => getGizmoManager().get('image-expand')?.setExpandBox(box),
    /** Update the ImageExpand Gizmo's aspect ratio lock.
     * @param lock Is the aspect ratio locked?
     */
    applyLock: lock => {
      const gizmo = getGizmoManager().get('image-expand');

      if (gizmo) {
        gizmo.isLockScale = lock;
      }
    },
  }));

  commandService.registerCommand('state.imageCut', () => new StateImageCutCommand({ states: getStateManager() }));
  commandService.registerCommand('state.imageExpand', () => new StateImageExpandCommand({ states: getStateManager() }));
  commandService.registerCommand('state.imageMask', () => new StateImageMaskCommand({ states: getStateManager() }));
  commandService.registerCommand('state.imageTextEdit', () => new StateImageTextEditCommand({ states: getStateManager() }));
}
