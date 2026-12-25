// Artis generic configuration and runtime types
export type {
  PagePreferences,
  UserPreferences,
  ItemPreferences,
  RulerPreferences,
  FrameItemPreferences,
  CardItemPreferences,
  ScreenshotPreferences,
  SizeAdaptPreferences,
  AsyncLoadPreferences,
  ArtisBackgroundConfig,
  ColorBackground,
  ImageBackground,
  ChessBoardBackground,
  DotBoardBackground,
  Disposable,
  AssetLoadResult,
} from './artis-config';
export type { ResourceErrorDetails } from './resource-error';

// The Artis Public Event Contract.
export type { BaseArtisEvents, ArtisWarningEventInfo, FontLoadFailedEventInfo, ItemErrorCreateEventInfo } from './artis-events';

// Element properties
export type { LoadingIconSize, LoadingImageType, LoadingTipsOptions, LoadingTipsUpdate, LoadingTipLayout } from './item-property';
export { DEFAULT_ITEM_ERROR_TEXT } from './item-property';
export type { ShapeDefinition, PenPath, GeometryStyle, PenEditingMode, ShapeItemProperty, PenItemProperty, LoadingTips, CardTypeConfig, BaseItemProperty, SpriteFrameAnimation, SpriteItemProperty, GroupItemProperty, TextItemProperty, RichTextItemProperty, VideoItemProperty, GeneratorItemProperty, EffectsItemProperty, CardItemProperty, FrameItemProperty, CardHTML, CardHTMLContent, CardHTMLInlineContent, CardHTMLDOMRendererContent, CardHTMLDocumentContent, CardHTMLDocumentMessage, CardHTMLWindowEventMessage, CardHTMLShellContent, CardHTMLShellRenderer, CardHTMLShellRendererContext, CardHTMLShellRendererResult, CardHTMLRenderCleanup, CardHTMLContentCleanup, CardHTMLDOMRenderer, CardHTMLPatchContext, CardHTMLPatchHandler, CardHTMLRootConfig, CardHTMLRootStyle } from './item-property';
export { GeneratorType, ItemOrderAction } from './item-property';
export { DEFAULT_SPRITE_COLOR_ADJUSTMENT, normalizeSpriteColorAdjustment, isDefaultSpriteColorAdjustment } from './color-adjustment';
export type { SpriteColorAdjustment, SpriteColorAdjustmentPatch } from './color-adjustment';

// Element Schema
export type { ShapeItemSchema, PenItemSchema, BaseItemSchema, SpriteItemSchema, TextItemSchema, RichTextItemSchema, VideoItemSchema, GroupItemSchema, GeneratorItemSchema, EffectsItemSchema, FrameItemSchema, CardItemSchema, ItemSchema } from './item-schema';

// Setting element properties.
export { BaseItemPropertyKey } from './item-set-property';
export type { BaseItemPropertyValueMap, ItemPropertyMap, ItemPropertyPatch, SetSingleItemSinglePropertyParam, SetSingleItemMultiplePropertiesParam, SetItemPropertyParam } from './item-set-property';

// Page
export type { RulerSceneData, PageOptions, ArtisData, InitArtisData, PageAutoLayoutParam, ArtisPageConfig, PageProperty, ActiveData } from './page';

// View
export { SizeAdaptDirection } from './view';
export type { ViewportFitShiftParam, ViewportRange, PreviewSafeAreaParam, ViewParam, ViewProperty } from './view';

// "Generate a generator"
export type { GeneratorExtension, SpriteGeneratorResource, VideoGeneratorResource, GeneratorResource, GeneratorStyleConfig } from './generator';

// Place the element.
export type { ItemInitPositionNode, ItemInitPositionResult, ItemPlacementOptions, ItemPlacement, PlaceableItemSchema } from './item-placement';

// Import resources
export type {
  AssetSize,
  AssetImportKind,
  AssetImportSource,
  ArtisAssetImportProvider,
  ImageImportSchemaOverrides,
  VideoImportSchemaOverrides,
  EffectImportSchemaOverrides,
} from './asset-import';
