import type { spec } from '../../shared';
import type { ArtisItemMap } from '../item';
import type { TextItemProperty, FrameItemProperty, GeneratorItemProperty } from './item-property';
import type { SpriteColorAdjustmentPatch } from './color-adjustment';

/** The property name of the base element that can be updated by `setItemProperty`. */
export enum BaseItemPropertyKey {
  /** Element name. */
  NAME = 'name',
  /** Element duration. */
  DURATION = 'duration',
  /** Start the element with a delay. */
  DELAY = 'delay',
  /** End element behavior. */
  END_BEHAVIOR = 'endBehavior',
  /** Is the element visible. */
  VISIBLE = 'visible',
  /** Is the element locked. */
  IS_LOCKED = 'isLocked',
  /** Element's parent node ID. */
  PARENT_ID = 'parentId',
}

/** Mapping of base element attribute names to value types. */
export type BaseItemPropertyValueMap = {
  /** Name. */
  name: string;
  /** duration */
  duration: number;
  /** Start the delay. */
  delay: number;
  /** Element end playback behavior. */
  endBehavior: spec.EndBehavior;
  /** Is visible. */
  visible: boolean;
  /** Is locked. */
  isLocked: boolean;
  /** Parent element ID. */
  parentId?: string;
}

/** Mapping of element types to their attribute types. */
export type ItemPropertyMap = { [K in keyof ArtisItemMap]: ArtisItemMap[K]['property'] };

/** The input format for attribute commands may differ from the internal storage format of the element. */
type ItemPropertyInputOverrides = {
  rotation: number;
  fontFamily: string | Pick<TextItemProperty, 'fontFamily' | 'fontUrl'>;
  colorAdjustment: SpriteColorAdjustmentPatch;
  layoutMode: `${FrameItemProperty['layoutMode']}`;
  generatorType: `${GeneratorItemProperty['generatorType']}`;
}

/** Store the element's attribute mapping to the input type of the attribute command, preserving optional fields. */
type ItemPropertyInputValues<Properties> = {
  [Key in keyof Properties]: Key extends keyof ItemPropertyInputOverrides
    ? ItemPropertyInputOverrides[Key]
    : Properties[Key];
}

/** Mapping of base properties to specified element types. */
type ItemPropertyValueMap<T extends keyof ItemPropertyMap> = ItemPropertyInputValues<BaseItemPropertyValueMap & ItemPropertyMap[T]>

/**
 * The `item.updateProperty` method accepts property patches.
 * The command accepts only item IDs, so suggest all item properties; setItemProperty provides item-type-specific constraints.
 */
type PropertyUnion = { [K in keyof ItemPropertyMap]: ItemPropertyValueMap<K> }[keyof ItemPropertyMap];
type PropertyKeys<T> = T extends unknown ? keyof T : never;
type PropertyValue<T, K> = T extends unknown ? K extends keyof T ? T[K] : never : never;
/** Provide an array of elements' properties, where each property's value is based on the corresponding element's type. */
export type ItemPropertyPatch = { [K in PropertyKeys<PropertyUnion>]?: PropertyValue<PropertyUnion, K> };

/** Associate the value type of a single attribute update by element type and attribute name. */
export type SetSingleItemSinglePropertyParam<T extends keyof ItemPropertyMap = keyof ItemPropertyMap> = {
  [Type in T]: {
    [Key in keyof ItemPropertyValueMap<Type>]-?: {
      /** The ID of the element to be updated. */
      itemId: string;
      /** Element type. */
      type: Type;
      /** The new property name. */
      propertyName: Key;
      /** The new value of the property. */
      propertyValue: ItemPropertyValueMap<Type>[Key];
    }
  }[keyof ItemPropertyValueMap<Type>]
}[T]

/** Perform type-specific field validation for multi-field updates, allowing partial updates. */
export type SetSingleItemMultiplePropertiesParam<T extends keyof ItemPropertyMap = keyof ItemPropertyMap> = {
  [Type in T]: {
    /** The ID of the element to be updated. */
    itemId: string;
    /** Element type. */
    type: Type;
    /** Update the attribute patch. */
    property: Partial<ItemPropertyValueMap<Type>>;
  }
}[T]

/**
 * Update parameters for setting a single property or multiple properties in the `ItemService.setItemProperty()` method.
 *
 * When `type` is provided, TypeScript will validate attribute names and values based on the element type. When the generic type is omitted.
 * Use the `Artis` element type union contract.
 * @typeParam T The type of the element to be updated.
 */
export type SetItemPropertyParam<T extends keyof ItemPropertyMap = keyof ItemPropertyMap> =
  | SetSingleItemSinglePropertyParam<T>
  | SetSingleItemMultiplePropertiesParam<T>
