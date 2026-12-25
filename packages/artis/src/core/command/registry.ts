/**
 * An extendable mapping from command type ID to factory parameters and return types.
 */
import type {
  RulerUpdateCommand, RulerUpdateCommandInput,
  AssetImportCommand, AssetImportCommandInput,
  FrameLayoutCommand, FrameAutoLayoutCommandInput,
  FrameLayoutModeCommand, FrameLayoutModeCommandInput,
  FrameMoveInCommand, FrameMoveInCommandInput,
  FrameMoveOutCommand, FrameMoveOutCommandInput,
  GeneratorCreateCommand, GeneratorCreateCommandInput,
  ImageBoxConfigureCommand, ImageCutConfigureCommandInput, ImageExpandConfigureCommandInput,
  ItemAlignCommand, ItemAlignCommandInput,
  ItemCreateCommand, ItemCreateCommandInput,
  ItemCreatePlacedCommand, ItemCreatePlacedCommandInput,
  ItemDeleteCommand, ItemDeleteCommandInput,
  ItemDistributeCommand, ItemDistributeCommandInput,
  ItemDuplicateCommand, ItemDuplicateCommandInput,
  ItemGroupCommand, ItemGroupCommandInput,
  ItemReorderCommand, ItemReorderCommandInput,
  ItemReplaceSourceCommand, ItemReplaceSourceCommandInput,
  ItemSetFontFamilyCommand, ItemSetFontFamilyCommandInput,
  ItemSetGeneratorResourceCommand, ItemSetGeneratorResourceCommandInput,
  ItemSetVisibilityCommand, ItemSetVisibilityCommandInput,
  ItemTransformCommand, ItemTransformCommandInput,
  ItemUngroupCommand, ItemUngroupCommandInput,
  ItemUpdateExtensionCommand, ItemUpdateExtensionCommandInput,
  ItemUpdatePropertyBySchemaCommand, ItemUpdatePropertyBySchemaCommandInput,
  ItemUpdatePropertyCommand, ItemUpdatePropertyCommandInput,
  MaskSetConfigureCommand, MaskSetConfigureCommandInput,
  MediaPlaybackCommand, MediaPlaybackCommandInput,
  PageAutoLayoutCommand, PageAutoLayoutCommandInput,
  SceneSwitchCommand, SceneSwitchCommandInput,
  SelectionSetCommand, SelectionSetCommandInput,
  SpriteCreateFromCutCommand, SpriteCreateFromCutCommandInput,
  SpriteSetSourceCommand, SpriteSetSourceCommandInput,
  StateHandCommand, StateHandCommandInput,
  StateImageCutCommand, StateImageCutCommandInput,
  StateImageExpandCommand, StateImageExpandCommandInput,
  StateImageMaskCommand, StateImageMaskCommandInput,
  StateImageTextEditCommand, StateImageTextEditCommandInput,
  StateItemCreateCommand, StateItemCreateCommandInput,
  StateItemCreateSessionCommand, StateItemCreateSessionCommandInput,
  StateMoveCommand, StateMoveCommandInput,
  StateTextEditCommand, StateTextEditCommandInput,
  StateSwitchCommand, StateShapeCommandInput, StatePenCommandInput,
  TransformMoveCommand, TransformMoveCommandInput,
  VideoSetSourceCommand, VideoSetSourceCommandInput,
  ViewportFitToBoxCommand, ViewportFitToBoxCommandInput,
  ViewportFitToItemsCommand, ViewportFitToItemsCommandInput,
  ViewportMoveCommand, ViewportMoveCommandInput,
  ViewportSetZoomCommand, ViewportSetZoomCommandInput,
  ViewportZoomCommand, ViewportZoomCommandInput,
} from './commands';

/**
 * Mapping of built-in command IDs to parameters and command instances.
 *
 * Applications typically use these contracts via `CommandService.execute()`. Business extensions can use the `execute()` method.
 * Add command IDs with business prefixes to the declaration merging.
 */
export type CommandRegistry = {
  /** Enter shape drawing, reusing the current primitive or using the specified type. */
  'state.shape': {
    args: StateShapeCommandInput;
    result: StateSwitchCommand;
  };
  /** Enter Pen Drawing, Node Editing, or Lasso Mode. */
  'state.pen': {
    args: StatePenCommandInput;
    result: StateSwitchCommand;
  };
  'ruler.update': {
    args: RulerUpdateCommandInput;
    result: RulerUpdateCommand;
  };
  /** Create one or more elements. */
  'item.create': {
    /** Command-line arguments. */
    args: ItemCreateCommandInput;
    /** Print the command execution result. */
    result: ItemCreateCommand;
  };
  /** Create an element that has already been placed. */
  'item.createPlaced': {
    /** Command-line arguments. */
    args: ItemCreatePlacedCommandInput;
    /** Print the command execution result. */
    result: ItemCreatePlacedCommand;
  };
  /** Remove elements. */
  'item.delete': {
    /** Command-line arguments. */
    args: ItemDeleteCommandInput;
    /** Print the command execution result. */
    result: ItemDeleteCommand;
  };
  /** Update element extension data. */
  'item.updateExtension': {
    /** Command-line arguments. */
    args: ItemUpdateExtensionCommandInput;
    /** Print the command execution result. */
    result: ItemUpdateExtensionCommand;
  };
  /** Update element transformations. */
  'item.transform': {
    /** Command-line arguments. */
    args: ItemTransformCommandInput;
    /** Print the command execution result. */
    result: ItemTransformCommand;
  };
  /** Move the element. */
  'transform.move': {
    /** Command-line arguments. */
    args: TransformMoveCommandInput;
    /** Print the command execution result. */
    result: TransformMoveCommand;
  };
  /** Update the element properties. */
  'item.updateProperty': {
    /** Command-line arguments. */
    args: ItemUpdatePropertyCommandInput;
    /** Print the command execution result. */
    result: ItemUpdatePropertyCommand;
  };
  /** Adjust the order of elements. */
  'item.reorder': {
    /** Command-line arguments. */
    args: ItemReorderCommandInput;
    /** Print the command execution result. */
    result: ItemReorderCommand;
  };
  /** Group elements. */
  'item.group': {
    /** Command-line arguments. */
    args: ItemGroupCommandInput;
    /** Print the command execution result. */
    result: ItemGroupCommand;
  };
  /** Remove grouping of elements. */
  'item.ungroup': {
    /** Command-line arguments. */
    args: ItemUngroupCommandInput;
    /** Print the command execution result. */
    result: ItemUngroupCommand;
  };
  /** Align the elements. */
  'item.align': {
    /** Command-line arguments. */
    args: ItemAlignCommandInput;
    /** Print the command execution result. */
    result: ItemAlignCommand;
  };
  /** Distribute elements. */
  'item.distribute': {
    /** Command-line arguments. */
    args: ItemDistributeCommandInput;
    /** Print the command execution result. */
    result: ItemDistributeCommand;
  };
  /** Update the element according to the Schema. */
  'item.updatePropertyBySchema': {
    /** Command-line arguments. */
    args: ItemUpdatePropertyBySchemaCommandInput;
    /** Print the command execution result. */
    result: ItemUpdatePropertyBySchemaCommand;
  };
  /** Set the font of the text element. */
  'item.setFontFamily': {
    /** Command-line arguments. */
    args: ItemSetFontFamilyCommandInput;
    /** Print the command execution result. */
    result: ItemSetFontFamilyCommand;
  };
  /** Set up the generator resource. */
  'item.setGeneratorResource': {
    /** Command-line arguments. */
    args: ItemSetGeneratorResourceCommandInput;
    /** Print the command execution result. */
    result: ItemSetGeneratorResourceCommand;
  };
  /** Set the visibility of the element. */
  'item.setVisibility': {
    /** Command-line arguments. */
    args: ItemSetVisibilityCommandInput;
    /** Print the command execution result. */
    result: ItemSetVisibilityCommand;
  };
  /** Copy elements. */
  'item.duplicate': {
    /** Command-line arguments. */
    args: ItemDuplicateCommandInput;
    /** Print the command execution result. */
    result: ItemDuplicateCommand;
  };

  /** Set the image resource. */
  'sprite.setSource': {
    /** Command-line arguments. */
    args: SpriteSetSourceCommandInput;
    /** Print the command execution result. */
    result: SpriteSetSourceCommand;
  };
  /** Create an image element from the cropped result. */
  'sprite.createFromCut': {
    /** Command-line arguments. */
    args: SpriteCreateFromCutCommandInput;
    /** Print the command execution result. */
    result: SpriteCreateFromCutCommand;
  };
  /** Set the video resource. */
  'video.setSource': {
    /** Command-line arguments. */
    args: VideoSetSourceCommandInput;
    /** Print the command execution result. */
    result: VideoSetSourceCommand;
  };
  /** Replace element resources. */
  'item.replaceSource': {
    /** Command-line arguments. */
    args: ItemReplaceSourceCommandInput;
    /** Print the command execution result. */
    result: ItemReplaceSourceCommand;
  };
  /** Import resources. */
  'asset.import': {
    /** Command-line arguments. */
    args: AssetImportCommandInput;
    /** Print the command execution result. */
    result: AssetImportCommand;
  };
  /** Create a generator element. */
  'generator.create': {
    /** Command-line arguments. */
    args: GeneratorCreateCommandInput;
    /** Print the command execution result. */
    result: GeneratorCreateCommand;
  };
  /** Update the mask editing configuration. */
  'mask.setConfigure': {
    /** Command-line arguments. */
    args: MaskSetConfigureCommandInput;
    /** Print the command execution result. */
    result: MaskSetConfigureCommand;
  };
  /** Configure the image cropping tool. */
  'imageCut.configure': {
    /** Command-line arguments. */
    args: ImageCutConfigureCommandInput;
    /** Print the command execution result. */
    result: ImageBoxConfigureCommand;
  };
  /** Configure the image expansion tool. */
  'imageExpand.configure': {
    /** Command-line arguments. */
    args: ImageExpandConfigureCommandInput;
    /** Print the command execution result. */
    result: ImageBoxConfigureCommand;
  };
  /** Control media playback. */
  'media.playback': {
    /** Command-line arguments. */
    args: MediaPlaybackCommandInput;
    /** Print the command execution result. */
    result: MediaPlaybackCommand;
  };

  /** Switch to the mobile state. */
  'state.move': {
    /** Command-line arguments. */
    args: StateMoveCommandInput;
    /** Print the command execution result. */
    result: StateMoveCommand;
  };
  /** Switch to the hand position. */
  'state.hand': {
    /** Command-line arguments. */
    args: StateHandCommandInput;
    /** Print the command execution result. */
    result: StateHandCommand;
  };
  /** Switch to the image cropping state. */
  'state.imageCut': {
    /** Command-line arguments. */
    args: StateImageCutCommandInput;
    /** Print the command execution result. */
    result: StateImageCutCommand;
  };
  /** Switch to the image expand state. */
  'state.imageExpand': {
    /** Command-line arguments. */
    args: StateImageExpandCommandInput;
    /** Print the command execution result. */
    result: StateImageExpandCommand;
  };
  /** Switch to the image mask state. */
  'state.imageMask': {
    /** Command-line arguments. */
    args: StateImageMaskCommandInput;
    /** Print the command execution result. */
    result: StateImageMaskCommand;
  };
  /** Switch to the image-to-text editing mode. */
  'state.imageTextEdit': {
    /** Command-line arguments. */
    args: StateImageTextEditCommandInput;
    /** Print the command execution result. */
    result: StateImageTextEditCommand;
  };
  /** Switch to the text editing mode. */
  'state.textEdit': {
    /** Command-line arguments. */
    args: StateTextEditCommandInput;
    /** Print the command execution result. */
    result: StateTextEditCommand;
  };
  /** Switch to the element creation state. */
  'state.itemCreate': {
    /** Command-line arguments. */
    args: StateItemCreateCommandInput;
    /** Print the command execution result. */
    result: StateItemCreateCommand;
  };
  /** Start an interactive session. */
  'state.itemCreateSession': {
    /** Command-line arguments. */
    args: StateItemCreateSessionCommandInput;
    /** Print the command execution result. */
    result: StateItemCreateSessionCommand;
  };

  /** Move the element into the canvas. */
  'frame.moveIn': {
    /** Command-line arguments. */
    args: FrameMoveInCommandInput;
    /** Print the command execution result. */
    result: FrameMoveInCommand;
  };
  /** Remove the element from the canvas. */
  'frame.moveOut': {
    /** Command-line arguments. */
    args: FrameMoveOutCommandInput;
    /** Print the command execution result. */
    result: FrameMoveOutCommand;
  };
  /** Perform auto-layout on the canvas element. */
  'frame.autoLayout': {
    /** Command-line arguments. */
    args: FrameAutoLayoutCommandInput;
    /** Print the command execution result. */
    result: FrameLayoutCommand;
  };
  /** Switch the layout mode of the drawing board. */
  'frame.layoutMode': {
    /** Command-line arguments. */
    args: FrameLayoutModeCommandInput;
    /** Print the command execution result. */
    result: FrameLayoutModeCommand;
  };

  /** Set the current selection. */
  'selection.set': {
    /** Command-line arguments. */
    args: SelectionSetCommandInput;
    /** Print the command execution result. */
    result: SelectionSetCommand;
  };
  /** Perform automatic layout on the page. */
  'page.autoLayout': {
    /** Command-line arguments. */
    args: PageAutoLayoutCommandInput;
    /** Print the command execution result. */
    result: PageAutoLayoutCommand;
  };

  /** Incrementally adjust viewport scaling. */
  'viewport.zoom': {
    /** Command-line arguments. */
    args: ViewportZoomCommandInput;
    /** Print the command execution result. */
    result: ViewportZoomCommand;
  };
  /** Set the viewport to absolute zoom. */
  'viewport.setZoom': {
    /** Command-line arguments. */
    args: ViewportSetZoomCommandInput;
    /** Print the command execution result. */
    result: ViewportSetZoomCommand;
  };
  /** Translate the viewport. */
  'viewport.move': {
    /** Command-line arguments. */
    args: ViewportMoveCommandInput;
    /** Print the command execution result. */
    result: ViewportMoveCommand;
  };
  /** Make the viewport adapt to the bounding box. */
  'viewport.fitToBox': {
    /** Command-line arguments. */
    args: ViewportFitToBoxCommandInput;
    /** Print the command execution result. */
    result: ViewportFitToBoxCommand;
  };
  /** Make the viewport adapt to a specified element. */
  'viewport.fitToItems': {
    /** Command-line arguments. */
    args: ViewportFitToItemsCommandInput;
    /** Print the command execution result. */
    result: ViewportFitToItemsCommand;
  };

  /** Switch to SceneArtis to change the current scene. */
  'scene.switch': {
    /** Command-line arguments. */
    args: SceneSwitchCommandInput;
    /** Print the command execution result. */
    result: SceneSwitchCommand;
  };
}
