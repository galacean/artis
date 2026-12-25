import type { ItemSchema } from './item-schema';

/** The elements involved in the initial positioning calculation and their sizes; public interface uses pixel dimensions, internal use Vector2. */
export type ItemInitPositionNode<TSize = { width: number; height: number }> = {
  /** Unique identifier. */
  id: string;
  /** Element size. */
  nodeSize: TSize;
}

/** The initial position result is in the same order as the input elements. */
export type ItemInitPositionResult = {
  /** Unique identifier. */
  id: string;
  /** Position. */
  position: [number, number];
}

/** Calculate the parameters for automatic positioning. */
export type ItemPlacementOptions = {
  /** Arrange the pattern. */
  layout?: 'free' | 'row';
  /** Use line breaks. */
  wrapMode?: 'wrap' | 'nowrap';
  /** Line break threshold. */
  wrapThreshold?: number;
  /** List of IDs for elements not participating in layout. */
  excludeIds?: string[];
  /** Set the row anchor value. */
  rowAnchor?: [number, number];
  /** Set the `rowScale` value. */
  rowScale?: [number, number];
  /** Position offset. */
  shift?: number;
}

/** Create elements with explicit positioning or have Artis auto-align them. */
export type ItemPlacement =
  | {
    /** Work mode. */
    mode: 'preserve'; }
  | {
    /** Work mode. */
    mode: 'auto';
    /** Configuration options. */
    options?: ItemPlacementOptions; }

/**
 * Used only to generate concrete ItemSchema unions that allow position omission.
 */
type OptionalPosition<T extends ItemSchema> = T extends ItemSchema
  ? Omit<T, 'property'> & {
    /** Element properties; the `position` attribute can be omitted and calculated by the positioning strategy. */
    property: Omit<T['property'], 'position'> & {
      position?: [number, number];
    };
  }
  : never

/** Allow position to be omitted, and have ItemSchema automatically position the Command. */
export type PlaceableItemSchema = OptionalPosition<ItemSchema>
