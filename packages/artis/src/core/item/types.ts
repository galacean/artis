import type { ShapeItemProperty, PenItemProperty } from '../types/item-property';
import type { CardItemProperty, RichTextItemProperty, TextItemProperty, FrameItemProperty, GroupItemProperty, VideoItemProperty, SpriteItemProperty, EffectsItemProperty, GeneratorItemProperty } from '../types';
import type { spec } from '../../shared';
import type { SpriteItem } from './sprite-item';
import type { GroupItem } from './group-item';
import type { TextItem } from './text-item';
import type { RichTextItem } from './rich-text-item';
import type { VideoItem } from './video-item';
import type { GeneratorItem } from './generator-item';
import type { EffectsItem } from './effects-item';
import type { FrameItem } from './frame-item';
import type { CardItem } from './card-item';
import type { ShapeItem } from './shape-item';
import type { PenItem } from './pen-item';

/** Element type to model mapping; external modules can extend the declaration to add new types. */
export interface ArtisItemMap {
  shape: ShapeItem;
  pen: PenItem;
  sprite: SpriteItem;
  text: TextItem;
  richtext: RichTextItem;
  video: VideoItem;
  group: GroupItem;
  generator: GeneratorItem;
  effects: EffectsItem;
  frame: FrameItem;
  card: CardItem;
}

/** The current declared element model. */
export type ArtisItem = ArtisItemMap[keyof ArtisItemMap];

/**
 * The ArtisItem interface represents the base options for an item.
 * Support for extending properties, allowing the addition of any additional properties.
 */
export type ArtisItemOptions = {
  /**
   * The element ID.
   */
  id: string;
  /**
   * Player dimension VFXItem ID (runtime GUID, not on disk).
   * When omitted, the constructor falls back to id for the assembler import path; createXxx / loadEffectsAsset
   * Create VFXItem and set its getInstanceId() to ArtisItem.vfxItemId.
   */
  vfxItemId?: string;
  /**
   * Element name
   */
  name: string;
  /**
   * Parent node ID
   */
  parentId?: string;
  /**
   * List of child element IDs.
   */
  children?: string[];
  /**
   * Element lifecycle
   */
  duration?: number;
  /**
   * Delay element lifecycle
   */
  delay?: number;
  /**
   * Visible state
   */
  visible?: boolean;
  /**
   * Element end behavior
   */
  endBehavior?: spec.EndBehavior;
  /**
   * Is the object locked?
   */
  isLocked?: boolean;
  /**
   * Are the key properties editable?
   */
  isCoreEditable?: boolean;
  /**
   * Store extended properties (property name -> property value).
   */
  extension?: Record<string, unknown>;
  /** Business extension properties. */
  [extraProp: string]: unknown;
}

/**
 * Set the ArtisItem option.
 */
export type SpriteItemOptions = ArtisItemOptions & {
  /**
   * Element properties
   */
  property?: Partial<SpriteItemProperty>;
}

/**
 * Text ArtisItem option
 */
export type TextItemOptions = ArtisItemOptions & {
  /**
   * Element properties
   */
  property?: Partial<TextItemProperty>;
}

/** Rich text element options. */
export type RichTextItemOptions = ArtisItemOptions & {
  property?: Partial<RichTextItemProperty>;
}

/** Video element options. */
export type VideoItemOptions = ArtisItemOptions & {
  /**
   * Element properties
   */
  property?: Partial<VideoItemProperty>;
}

/**
 * Group ArtisItem option (empty node/group)
 */
export type GroupItemOptions = ArtisItemOptions & {
  /**
   * Element properties
   */
  property?: Partial<GroupItemProperty>;
}

/**
 * Options for the ArtisItem resource generator
 * Supports image and video generator types.
 * Use `GeneratorItemProperty` to include `generatorType`.
 */
export type GeneratorItemOptions = ArtisItemOptions & {
  /**
   * Element properties (including generatorType)
   */
  property?: Partial<GeneratorItemProperty>;
}

/**
 * Effect ArtisItem effect product
 */
export type EffectsItemOptions = ArtisItemOptions & {
  /** Property data. */
  property?: Partial<EffectsItemProperty>;
}

/**
 * The ArtisItem element is a drawing board element.
 */
export type FrameItemOptions = ArtisItemOptions & {
  /**
   * Element properties
   */
  property?: Partial<FrameItemProperty>;
}

/**
 * The ArtisItem type is independent of spec.ItemType.
 * Include all element types across SDK layers, including virtual types such as generators.
 */
export enum ArtisItemType {
  SPRITE = 'sprite',
  TEXT = 'text',
  RICH_TEXT = 'richtext',
  VIDEO = 'video',
  GROUP = 'group',
  GENERATOR = 'generator',
  EFFECTS = 'effects',
  FRAME = 'frame',
  SHAPE = 'shape',
  PEN = 'pen',
  CARD = 'card'
}

/**
 * Card element for ArtisItem component.
 * Render the Player in SpriteItem format.
 */
export type CardItemOptions = ArtisItemOptions & {
  /**
   * Element attribute (including cardType)
   */
  property?: Partial<CardItemProperty>;
}

/** Create geometric shapes with specified properties and styles. */
export type ShapeItemOptions = ArtisItemOptions & { property?: Partial<ShapeItemProperty> };
/** When creating a new pen element, you can specify a path and style options. */
export type PenItemOptions = ArtisItemOptions & { property?: Partial<PenItemProperty> };
