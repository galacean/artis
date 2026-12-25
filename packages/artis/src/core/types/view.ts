/** Adapt to the aspect ratio of the scene. */
export enum SizeAdaptDirection {
  X = 'x',
  Y = 'y',
}

/** Focus on the offset parameter. */
export type ViewportFitShiftParam = {
  /** Left offset */
  left?: number;
  /** Right shift */
  right?: number;
  /** Top offset */
  top?: number;
  /** Lower offset */
  bottom?: number;
  /** Scale the bounding box as a whole. */
  scale?: number;
}

/** Viewport scaling and translation boundaries. The translation boundaries for the unspecified direction are unbounded. */
export type ViewportRange = {
  /** Minimum zoom level. */
  minScale?: number;
  /** Maximum zoom level. */
  maxScale?: number;
  /** Minimum displacement boundary. */
  minTranslation?: [number, number];
  /** Maximum displacement boundary. */
  maxTranslation?: [number, number];
  /** Content boundary relative to the viewport center, with zoom=1. Provide the content boundary by recalculating it dynamically based on the current zoom. */
  translationBounds?: {
    /** The minimum allowed value. */
    min: [number, number];
    /** Maximum allowed value. */
    max: [number, number];
  };
}

/** Configuration for the display of the preview box in the safety zone. */
export type PreviewSafeAreaParam = {
  /** Rectangle representing the safe zone, formatted as `[x, y, width, height]`. */
  box: [number, number, number, number];
  /** Set the color of the overlay layer in RGBA format. */
  color?: [number, number, number, number];
  /** Optional security zone description or resource address. */
  url?: string;
  /** Display whether this security zone is shown. */
  visible?: boolean;
}

/** View created with input parameters. */
export type ViewParam = {
  /** View size; use host size if not specified. */
  size?: [number, number];
  /** Viewport safety zone, formatted as `[x, y, width, height]`. */
  safeArea?: [number, number, number, number];
  /** Size adaptation direction. */
  adaptionDirection?: SizeAdaptDirection;
  /** Display a preview pane for the safe zone. */
  previewSafeAreas?: PreviewSafeAreaParam[];
}

/** Snapshot of the View's runtime properties. */
export type ViewProperty = {
  /** The numeric ID of the View. */
  id: number;
  /** Current view dimensions. */
  size: [number, number];
  /** Current security zone. */
  safeArea: [number, number, number, number];
  /** Current preview area. */
  previewSafeAreas: PreviewSafeAreaParam[];
  /** View associates with the original scene data. */
  scene: unknown;
  /** Do not ignore user interactions. */
  ignoreInteraction: boolean;
}
