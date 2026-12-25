/** Artis provides both general configuration and runtime types. */
import type { spec } from '../../shared';
import type { ResourceErrorDetails } from './resource-error';

/**
 * Configure page functionality.
 */
export type PagePreferences = {
  /** Enable the preview feature for static content. */
  staticPreview: boolean;
  /** Static preview view name */
  staticPreviewName: string;
  /** The name of the element to be filtered. */
  filterItemNames: string[];
  /** Ignore the element names for interactions (render visible; unselectable/modifiable/non-counted in the exported JSON). */
  ignoredInteractionNames: string[];
  /** Group elements to show or hide them. */
  groupVisible: boolean;
  /** Maximum scale value */
  maxZoom: number;
  /** Set the minimum scale value. */
  minZoom: number;
}

/**
 * Display and interaction preferences
 */
export type RulerPreferences = {
  /** Enable the ruler. */
  enabled: boolean;
  /** Display grid lines and enable hit-to-attach functionality. */
  linesVisible: boolean;
}

/** Partitioned by functionality module for user preferences. */
export type UserPreferences = {
  /** Configure page functionality. */
  page: PagePreferences;
  /** The ruler display and interaction preferences are not part of the scene data. */
  ruler: RulerPreferences;
  /** Element configuration */
  item: ItemPreferences;
  /** Configuration for screenshot functionality. */
  screenshot: ScreenshotPreferences;
  /** Configure the adaptive dimension feature. */
  sizeAdapt: SizeAdaptPreferences;
  /** Configure asynchronous loading functionality. */
  asyncLoad: AsyncLoadPreferences;
}

/**
 * Element configuration
 */
export type ItemPreferences = {
  /** Configure the canvas. */
  frame: FrameItemPreferences;
  /** Card configuration */
  card: CardItemPreferences;
}

/**
 * Configure the board elements.
 */
export type FrameItemPreferences = {
  /** Set the padding of the drawing board to a value greater than or equal to 0, and negative values are undefined. */
  layoutPadding: number;
  /** Set the spacing between layout elements (≥0, negative values are undefined). */
  layoutGap: number;
  /** The default width of the new canvas (greater than 0, negative values generate invalid canvas). */
  defaultWidth: number;
  /** The default height of the new canvas (greater than 0, negative values generate invalid canvas). */
  defaultHeight: number;
  /** Set the background color of the free layout canvas. */
  freeLayoutBackgroundColor: spec.vec4;
  /** Set the background color of the drawing board to automatic layout. */
  autoLayoutBackgroundColor: spec.vec4;
}

/**
 * Card element configuration
 */
export type CardItemPreferences = {
  /** Set the background color of the card element to [r, g, b, a]. */
  backgroundColor: [number, number, number, number];
}

/**
 * Configuration for screenshot functionality.
 */
export type ScreenshotPreferences = {
  /** Enable screenshot functionality */
  enabled: boolean;
  /** Set the default background color to [r, g, b, a]. */
  defaultBackgroundColor: [number, number, number, number];
}

/**
 * Configure the adaptive dimension feature.
 */
export type SizeAdaptPreferences = {
  /** Enable adaptive sizing */
  enabled: boolean;
}

/**
 * Configure asynchronous loading functionality.
 */
export type AsyncLoadPreferences = {
  /** Enable asynchronous loading */
  enabled: boolean;
  /** URL of the transition texture during asynchronous loading */
  loadingTextureUrl: string;
}

/**
 * Background configuration (using union types to distinguish specific patterns)
 */
export type ArtisBackgroundConfig =
  | ColorBackground
  | ImageBackground
  | ChessBoardBackground
  | DotBoardBackground

/**
 * Use a solid background color.
 */
export type ColorBackground = {
  /** Type identifier. */
  type: 'color';
  /** CSS color values, such as '#ffffff' and 'rgba(0,0,0,0.5)'. */
  color: string;
}

/**
 * Background image
 */
export type ImageBackground = {
  /** Type identifier. */
  type: 'image';
  /** The URL of the image. */
  url: string;
  /** Background color (for images loading before or for transparent areas) */
  fallbackColor?: string;
}

/**
 * Set the background to a chessboard pattern.
 */
export type ChessBoardBackground = {
  /** Type identifier. */
  type: 'chess-board';
  /** Grid size (in pixels), default 16 */
  gridSize?: number;
  /** The color of the cell A is '#FFFFFF'. */
  colorA?: string;
  /** The cell color B is default '#CCCCCC'. */
  colorB?: string;
}

/**
 * Background with dots
 */
export type DotBoardBackground = {
  /** Type identifier. */
  type: 'dot-board';
  /** The background color is default '#F5F5F5'. */
  backgroundColor?: string;
  /** Set the default point color to '#BBBBBB'. */
  dotColor?: string;
  /** Spacing between points (pixels), default 16 */
  spacing?: number;
  /** Radius (in pixels), default 1 */
  dotRadius?: number;
}

/**
 * The Disposable interface.
 */
export type Disposable = {
  /** Release the instance's listeners, DOM, or runtime resources. */
  dispose (): void;
}

/**
 * The resource loading result; the failure load and resource error context are kept consistent (unique source) with the contract (unique source) of ResourceErrorDetails.
 */
export type AssetLoadResult = ResourceErrorDetails & {
  /** Is the load successful? */
  success: boolean;
  /** Load resource ID after the resource loading is successful. */
  assetId?: string;
  /** Error message when loading fails. */
  error?: Error;
}
