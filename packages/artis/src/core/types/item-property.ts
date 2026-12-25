import type { Box2, Vector2, FrameLayoutMode, spec, LayoutInfo, AutoLayoutConfig } from '../../shared';
import type { CardItem } from '../item';
import type { SpriteColorAdjustment } from './color-adjustment';

/** @hidden */
export const DEFAULT_ITEM_ERROR_TEXT = '元素创建失败';

/** Registering card types and HTML rendering configuration. */
export type CardTypeConfig = {
  /** card type identifier */
  type: string;
  /** Display name of card type */
  label: string;
  /** ResizeSelectionGizmo's icon URL for the top-left corner icon. */
  iconUrl: string;
  /**
   * Dynamic cardType parsing for HTML rendering configuration without serializing data.
   * @param item Need to parse HTML rendering configuration for card elements.
   */
  html?: (item: CardItem) => CardHTML | undefined;
  /** Does the card height update based on the natural height of the HTML content? */
  autoHeight?: boolean;
  /** Auto height anchor, default to keep the top fixed. */
  autoHeightAnchor?: 'top' | 'center';
  /** HTML content follows card scaling by default, true. */
  autoScale?: boolean;
  /** Enable double-click editing mode by default, true. */
  editable?: boolean;
  /** Focus mode. */
  focusMode?: 'fit' | 'detail';
  /** Additional selectors that can respond to events without being in edit mode. */
  htmlInteractionSelectors?: string[];
}

/** Type of generator product. */
export enum GeneratorType {
  /** Sprite image generator. */
  IMAGE = 'image',
  /** Video generator. */
  VIDEO = 'video',
}

/** All Artis elements share geometric, hierarchy, and state properties. */
export type BaseItemProperty = {
  /** The position of the element relative to the parent container's coordinate system. */
  position: [number, number];
  /** The rotation angle of the element in the parent container's coordinate system. */
  rotation: [number, number, number];
  /** Element scaling ratio. */
  scale: [number, number];
  /** Element width. */
  width: number;
  /** Element height. */
  height: number;
  /** Display a message when an element is in a loading or missing resource state. */
  loadingTips?: LoadingTips;
  /** Display a message when an element fails to create or is in an error state. */
  errorText?: string;
}

/** The numeric enumeration for the layer sorting action. The `reorderType` parameter of the `item.reorder` command uses `ReorderType`. */
export enum ItemOrderAction {
  BringToFront,
  SendToBack,
  BringForward,
  SendBackward,
}

/** Layer's Sprite Sheet Component Playback Parameters */
export type SpriteFrameAnimation = spec.TextureSheetAnimation & {
  /** Duration of a single playback (in seconds), defaulting to 1 second. */
  duration?: number;
};

/** The persistent properties of the image element. */
export type SpriteItemProperty = BaseItemProperty & {
  /** null clears the frame animation and restores the full texture. */
  frameAnimation?: SpriteFrameAnimation | null;
  /** Image resource address or ID. */
  image: string;
  /** Legacy data may omit this field; runtime SpriteItem fills in four 0 values. */
  colorAdjustment?: SpriteColorAdjustment;
  /**
   * Size mode: 'auto' - scales with the resource dimensions (default placeholder size of 300x300) when no resource is available; 'fixed' - dimensions are fixed and remain unchanged even when a resource is available.
   * The default is 'fixed'. 'auto' → 'fixed' when the user explicitly sets the dimensions (item.transform is present).
   * When the width or height is changed, the gizmo will flip; the scale gizmo dragging will not flip the state. The state field itself does not enter the undo (the size change has already entered the undo).
   */
  sizeMode?: 'auto' | 'fixed';
}

/** Persisting group element attributes. */
export type GroupItemProperty = BaseItemProperty & {
  /** Group by direct child element IDs, matching the rendering order. */
  children: string[];
}

/** The persistent properties of text elements. */
export type TextItemProperty = BaseItemProperty & {
  /** Font family name. */
  fontFamily: string;
  /** Set the text color to an RGBA format. */
  color: [number, number, number, number];
  /** Font weight. */
  fontWeight: spec.TextWeight;
  /** Text content. */
  text: string;
  /** Horizontal alignment. */
  textAlign: spec.TextAlignment;
  /** Set the font size. */
  fontSize: number;
  /** Font styles. */
  fontStyle: spec.FontStyle;
  /** Line height. */
  lineHeight: number;
  /** Stroke color. */
  outlineColor?: spec.vec4;
  /** Stroke width. */
  outlineWidth?: number;
  /** Enable border. */
  outlineEnabled?: boolean;
  /** Character spacing. */
  letterSpacing?: number;
  /** Font resource address. */
  fontUrl?: string;
}

/** Rich text markup and global styles. width / height are logical dimensions of the layout box. */
export type RichTextItemProperty = BaseItemProperty & {
  text: string;
  fontSize: number;
  fontFamily: string;
  fontUrl?: string;
  color: spec.vec4;
  fontWeight?: spec.TextWeight;
  fontStyle?: spec.FontStyle;
  textAlign?: spec.TextAlignment;
  textVerticalAlign?: spec.TextVerticalAlign;
  textOverflow: spec.TextOverflow;
  lineHeight?: number;
  letterSpacing?: number;
  wrapEnabled: boolean;
  autoResize: spec.TextSizeMode;
  useLegacyRichText?: boolean;
  /** Enable underline for the entire document, and `<u>` tags within the document can override the global underline. */
  underline?: boolean;
  /** Default underscore style, with line color using RGB 0-255 and Alpha 0-1. */
  underlineStyle?: spec.RichTextUnderlineStyle;
}

/** The persistent properties of the video element. */
export type VideoItemProperty = BaseItemProperty & {
  /** Video resource address or resource ID. */
  video: string;
  /** Reference the video preview cover resource. */
  poster?: string;
  /** Is silent playback allowed? */
  muted?: boolean;
  /** Does the image contain an alpha channel? */
  transparent?: boolean;
  /** Playback rate. */
  playbackRate?: number;
  /** Increase the volume. */
  volume?: number;
  /**
   * Size mode: 'auto' - scales with the resource dimensions (400x300) by default. 'fixed' - dimensions are fixed and remain unchanged even when switching resources.
   * Omission means 'fixed'. Explicit user dimensions switch auto→fixed; changing scale through gizmo does not switch the mode.
   */
  sizeMode?: 'auto' | 'fixed';
}

/**
 * "Generator form attributes"
 */
export type GeneratorItemProperty = BaseItemProperty & {
  /** Generator type. */
  generatorType: GeneratorType;
}

/** Effects: Persistent properties of scene elements. */
export type EffectsItemProperty = BaseItemProperty & {
  /** Effects Scene resource address or resource ID. */
  effects: string;
  /** Opacity of the background color of the animation wrapper (RGBA, 0 to 1); alpha = 0 makes the background transparent, default is white. */
  backgroundColor?: spec.vec4;
  /** optional child element ID. */
  children?: string[];
  /**
   * Whether size adapts automatically; read-only after the initial value is locked during create, with no UI exposure or undo entry.
   * true: The element size changes to match the new resource's previewSize when loading or switching resources.
   * false: Ensures that the element size remains unchanged during loading or switching resources (set to a fixed value during the creation phase).
   */
  autoFit?: boolean;
}

/** Release a listener or external resource held by the card shell once. */
export type CardHTMLRenderCleanup = () => void

/**
 * Release resources bound to a specified container before the card content is unloaded.
 * @param container The host container of the content being uninstalled.
 */
export type CardHTMLContentCleanup = (container: HTMLElement) => void

/**
 * Mount card DOM content to the host-provided container.
 * @param container A content container held by an HTML card service.
 */
export type CardHTMLDOMRenderer = (container: HTMLElement) => void

/** Card HTML context for the callback used for incremental updates. */
export type CardHTMLPatchContext = {
  /** Card element ID. */
  id: string;
  /** Current card HTML configuration. */
  html: CardHTML;
  /** Current card content configuration. */
  content: CardHTMLContent;
  /** The current host container. */
  container?: HTMLElement;
  /** The content within the Window. */
  contentWindow?: Window | null;
  /** Request to re-render the content based on the current card configuration. */
  refresh: () => void;
}

/**
 * Try to apply incremental data to the content of mounted cards.
 * @param patch Incremental data provided by the business side.
 * @param context Current card, container, and refresh entry
 * @returns false indicates that the incremental operation is rejected; true or undefined are considered consumed by the caller.
 */
export type CardHTMLPatchHandler = (
  patch: unknown,
  context: CardHTMLPatchContext,
) => boolean | undefined

/** Forwarding of window events to the host from inline or DOM content. */
export type CardHTMLWindowEventMessage = {
  /** Message source marker. */
  source: 'artis-card-html-event';
  /** Event type. */
  type: string;
  /** Event details. */
  detail?: unknown;
  /** Event-driven business load. */
  payload?: unknown;
}

/** Insert HTML string into card content directly. */
export type CardHTMLInlineContent = {
  /** Content type discriminator field. */
  kind: 'inline';
  /** The HTML string to be inserted. */
  html: string;
  /** Enable sandbox for content. */
  sandbox?: boolean | string;
  /** Allow anchor navigation within the content. */
  allowAnchorNavigation?: boolean;
  /** Optional incremental update processor. */
  patch?: CardHTMLPatchHandler;
  /** The cleanup function is executed when the content is uninstalled. */
  cleanup?: CardHTMLContentCleanup;
}

/** Card contents rendered as DOM by the host callback. */
export type CardHTMLDOMRendererContent = {
  /** Content type discriminator field. */
  kind: 'dom';
  /** Mount the DOM target. */
  target?: 'host' | 'iframe';
  /** Render the content to the target container. */
  render: CardHTMLDOMRenderer;
  /** Optional incremental update processor. */
  patch?: CardHTMLPatchHandler;
  /** The cleanup function is executed when the content is uninstalled. */
  cleanup?: CardHTMLContentCleanup;
}

/** The document card sends messages to the host. */
export type CardHTMLDocumentMessage = {
  /** Message source marker. */
  source: 'artis-card-html';
  /** Business message type. */
  type: string;
  /** Business message payload. */
  payload?: unknown;
}

/** Load the card document content from the entry file and resource file collection. */
export type CardHTMLDocumentContent = {
  /** Content type discriminator field. */
  kind: 'document';
  /** The path to the document entry file. */
  entry: string;
  /** Mapping of document dependencies to file contents. */
  files: Record<string, string>;
  /** The base URL for file resources. */
  baseUrl?: string;
  /** Enable sandbox for the document. */
  sandbox?: boolean | string;
  /** Does the document allow anchor navigation? */
  allowAnchorNavigation?: boolean;
  /** Does the document allow communication through the host message channel. */
  allowHostMessaging?: boolean;
  /**
   * Receive card document data through the host message channel.
   * @param message Verify the source tag of the card document message.
   */
  onMessage?: (message: CardHTMLDocumentMessage) => void;
  /** Optional incremental update processor. */
  patch?: CardHTMLPatchHandler;
  /** The cleanup function is executed when the content is uninstalled. */
  cleanup?: CardHTMLContentCleanup;
}

/** The HTML content type supported by cards. */
export type CardHTMLContent = CardHTMLInlineContent | CardHTMLDOMRendererContent | CardHTMLDocumentContent

/** The return value of the card shell renderer. */
export type CardHTMLShellRendererResult = HTMLElement | {
  /** Mount the content to the container. */
  contentContainer: HTMLElement;
  /** The cleanup function to be executed when the shell is uninstalled. */
  cleanup?: CardHTMLRenderCleanup;
}

/** The context in which the card shell renderer is available. */
export type CardHTMLShellRendererContext = {
  /** Card content configuration for mounting. */
  content: CardHTMLContent;
}

/**
 * Create a card shell layer within an outer container, returning the content mount point and optional cleanup function.
 * @param container The outer container held by the HTML card service.
 * @param context Current card content configuration
 */
export type CardHTMLShellRenderer = (container: HTMLElement, context: CardHTMLShellRendererContext) => CardHTMLShellRendererResult

/** Configure the outer DOM shell layer of the card. */
export type CardHTMLShellContent = {
  /** Field for layer type classification. */
  kind: 'dom';
  /** Create an outer shell layer and return the content mount point. */
  render: CardHTMLShellRenderer;
}

/** Mapping of CSS properties for the root node of the card. */
export type CardHTMLRootStyle = Record<string, string | number | undefined>

/** Card root node class and style configuration. */
export type CardHTMLRootConfig = {
  /** The root node class name. */
  className?: string;
  /** Inline styles within the root node. */
  style?: CardHTMLRootStyle;
}

/** HTML content, shell, and root-node options for a card item. */
export type CardHTML = {
  /** Card main content. */
  content: CardHTMLContent;
  /** optional outer DOM container layer */
  shell?: CardHTMLShellContent;
  /** optional root node configuration. */
  root?: CardHTMLRootConfig;
}

/** The persistent properties of an HTML Card element. */
export type CardItemProperty = BaseItemProperty & {
  /** Register the card type ID. */
  cardType: string;
  /** Does the card adjust its height based on natural content. */
  autoHeight?: boolean;
  /** Current card HTML configuration. */
  html?: CardHTML;
}

/** Persistent properties of drawing board elements. */
export type FrameItemProperty = BaseItemProperty & {
  /** Drawing board layout mode. */
  layoutMode: FrameLayoutMode;
  /** Get the ID of the direct child element of the canvas. */
  children: string[];
  /** Automatic layout configuration. */
  autoLayoutConfig?: AutoLayoutConfig;
  /** Snapshot of the layout information for child elements. */
  layoutInfos?: Record<string, LayoutInfo>;
}

/** The width and height of the tooltip icon, in pixels, with the icon's dimensions scaled down to fit the available space if necessary. */
export type LoadingIconSize = { width: number; height: number };

/** Load the image format for the loading icon. SVG and GIF support animations. */
export type LoadingImageType = 'png' | 'jpg' | 'svg' | 'gif';

type LoadingTextTip = { type: 'text'; text: string };

type LoadingImageTip = {
  type: 'image';
  /** The image URL, created and released by Artis. */
  url: string;
  /** Specify the decoding method; automatically identify the decoding method if not specified. */
  imageType?: LoadingImageType;
  /** Display during or after image loading, or on failure. */
  fallbackText?: string;
  /** The display dimensions of the image. When creating the image, pass undefined or update it with undefined when the image dimensions change to adapt the loading area to the original aspect ratio. */
  iconSize?: LoadingIconSize | undefined;
};

/** Persistent text or image prompts. */
export type LoadingTips = LoadingTextTip | LoadingImageTip;

/** Loading layout; coordinates and areas are copied from the operation entry point. */
export type LoadingTipLayout = {
  /** Left top pixel offset of the visual image relative to the relative element's bounding box; default centered. */
  position?: Vector2;
  /** Initially, remove the selected state of the target element when displaying. */
  clearSelected?: boolean;
  /** Customize the loading area, ensuring that textures maintain their aspect ratio within the loading area. */
  loadingBox?: Box2;
};

/** Create a hint. Text may omit type; images must provide a URL. */
export type LoadingTipsOptions = LoadingTipLayout & (LoadingImageTip | (Partial<LoadingTextTip> & { iconSize?: never }));

/** Allow adjustments to the display size of the current image during the update. */
export type LoadingTipsUpdate = LoadingTipsOptions | (LoadingTipLayout & {
  type?: never;
  text?: never;
  iconSize?: LoadingIconSize | undefined;
});

/** Creating, editing nodes, and using selection modes with the pencil tool. */
export type PenEditingMode = 'create' | 'edit' | 'lasso';

/** Base shape; dimensions use the element's width/height (design pixels). */
export type ShapeDefinition =
  | {
    type: 'rect';
    /** Radius, in design pixels. */
    roundness?: number;
  }
  | { type: 'ellipse' }
  | { type: 'polygon'; pointCount: number; roundness?: number }
  | { type: 'star'; pointCount: number; innerRadiusRatio: number; innerRoundness?: number; outerRoundness?: number };

/** The path coordinates are in local design pixels, with the Y-axis pointing upwards. The handle is an offset from the anchor point. */
export type PenPath = {
  points: { x: number; y: number }[];
  easingIns: { x: number; y: number }[];
  easingOuts: { x: number; y: number }[];
  shapes: { close: boolean; indexes: { point: number; easingIn: number; easingOut: number }[] }[];
};

/** Solid fills and strokes, RGB values are 0 to 255, and alpha values are 0 to 1. */
export type GeometryStyle = {
  fill: [number, number, number, number] | null;
  stroke: [number, number, number, number] | null;
  /** Stroke width, in design pixels. */
  strokeWidth: number;
  /** Open the path endpoints and angles for drawing. */
  strokeCap?: spec.LineCap;
  strokeJoin?: spec.LineJoin;
  /** Set the stroke alignment to 0.5 for centering. */
  strokeAlignment?: number;
  /** The maximum ratio of the stroke width to the stroke offset. */
  strokeMiterLimit?: number;
};
/** @internal Initial size and solid-color styles shared by both vector item types; deep-copy during construction. */
export const DEFAULT_GEOMETRY_PROPERTY: BaseItemProperty & GeometryStyle = {
  position: [0, 0], rotation: [0, 0, 0], scale: [1, 1], width: 100, height: 100,
  fill: [82, 136, 255, 1], stroke: [36, 46, 66, 1], strokeWidth: 2,
};
/** Definition of shape, stroke, fill, and general transform properties for geometric figures. */
export type ShapeItemProperty = BaseItemProperty & GeometryStyle & { shape: ShapeDefinition };
/** Path, stroke, fill, and general transform attributes for pen elements. */
export type PenItemProperty = BaseItemProperty & GeometryStyle & { path: PenPath };
