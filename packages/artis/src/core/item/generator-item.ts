import { GeneratorType } from '../types';
import type { VideoItemSchema, SpriteItemSchema, GeneratorItemSchema, GeneratorItemProperty } from '../types';
import type { GeneratorItemOptions } from './types';
import { ArtisItemType } from './types';
import { BaseItem } from './base-item';
import { deepClone } from '../../utils/common-utils';
import { generateGUID } from '../../shared';

/**
 * @internal
 * Convert the generator placeholder element name to the specific media element name.
 * @param name Name of the generator element.
 * @returns Remove the "Generator" suffix from the name.
 */
export function resolveGeneratorMediaName (name: string): string {
  return ['图片生成器', '视频生成器', '生成器'].includes(name) ? name.replace('生成器', '') : name;
}

/** A generator element representing a resource that is waiting to be parsed into a specific media type. */
export class GeneratorItem extends BaseItem {
  /**
   * Element type (independent type, not part of spec.ItemType)
   */
  readonly type = ArtisItemType.GENERATOR;

  /**
   * Element properties (including generatorType)
   */
  property: GeneratorItemProperty;

  /**
   * Initialize the placeholder element's pixel geometry for the target resource type.
   * @param options Initial values for generator element options and optional properties.
   */
  constructor (options: GeneratorItemOptions) {
    super(options);

    this.property = {
      position: options.property?.position ?? [0, 0],
      rotation: options.property?.rotation ?? [0, 0, 0],
      width: options.property?.width ?? 0,
      height: options.property?.height ?? 0,
      scale: options.property?.scale ?? [1, 1],
      loadingTips: options.property?.loadingTips,
      errorText: options.property?.errorText,
      generatorType: options.property?.generatorType ?? GeneratorType.VIDEO,
    };
  }

  /**
   * "Generator type"
   */
  get generatorType (): GeneratorType {
    return this.property.generatorType;
  }

  /**
   * Set the generator type.
   * @param value "Generator type"
   */
  set generatorType (value: GeneratorType) {
    this.property.generatorType = value;
  }

  /**
   * The image URL (generator returns an empty string).
   */
  get image (): string {
    return '';
  }

  /**
   * Ignore the image address written by the generator.
   * @param _value Unused image URLs
   */
  set image (_value: string) {
    // "Generator does not set the image."
  }

  /**
   * Position
   */
  get position (): [number, number] {
    return this.property.position;
  }

  /**
   * Set the position.
   * @param value The position coordinates [x, y].
   */
  set position (value: [number, number]) {
    this.property.position = value;
  }

  /**
   * width
   */
  get width (): number {
    return this.property.width;
  }

  /**
   * Set the width.
   * @param value width
   */
  set width (value: number) {
    this.property.width = value;
  }

  /**
   * height
   */
  get height (): number {
    return this.property.height;
  }

  /**
   * Set the height.
   * @param value height
   */
  set height (value: number) {
    this.property.height = value;
  }

  /**
   * Rotate (2D rotation angle)
   */
  get rotation (): number {
    return this.property.rotation[2];
  }

  /**
   * Set the rotation angle (2D).
   * @param value Rotate the angle.
   */
  set rotation (value: number) {
    this.property.rotation[2] = value;
  }

  /**
   * Convert to GeneratorItemSchema
   * @param withParent Does the element have a parent node ID?
   * @returns The GeneratorItemSchema object.
   */
  toSchema (withParent?: boolean): GeneratorItemSchema {
    return {
      ...this.getBaseSchema(withParent),
      type: ArtisItemType.GENERATOR,
      property: deepClone(this.property),
    };
  }

  /**
   * Convert to VideoItemSchema (for converting to video element)
   * @param videoUrl The URL of the video resource.
   * @param withParent Does the element have a parent node ID?
   * @returns VideoItemSchema object
   */
  toVideoSchema (videoUrl: string, withParent?: boolean): VideoItemSchema {
    // Do not need generatorType when converting to video element.
    // And convert to video resources adaptively: no generator placeholder for width/height, derived from createItemCore for auto (default placeholder → original size).
    const { generatorType: _generatorType, width: _width, height: _height, ...property } = deepClone(this.property);

    return {
      ...this.getBaseSchema(withParent),
      type: ArtisItemType.VIDEO,
      id: this.id,  // Reuse the same ID
      name: resolveGeneratorMediaName(this.name),
      property: {
        video: videoUrl,
        ...property,
      },
    };
  }

  /**
   * Convert to SpriteItemSchema (for converting to image element)
   * @param imageUrl Image resource address
   * @param withParent Does the element have a parent node ID?
   * @returns The SpriteItemSchema object.
   */
  toSpriteSchema (imageUrl: string, withParent?: boolean): SpriteItemSchema {
    // Do not need generatorType when converting to an image element.
    // And convert to images with adaptive dimensions: no generator placeholder for `width/height`, use `createItemCore` to derive `auto` (default placeholder → original size).
    const { generatorType: _generatorType, width: _width, height: _height, ...property } = deepClone(this.property);

    return {
      ...this.getBaseSchema(withParent),
      type: ArtisItemType.SPRITE,
      id: this.id,  // Reuse the same ID
      name: resolveGeneratorMediaName(this.name),
      property: {
        image: imageUrl,
        ...property,
      },
    };
  }

  /**
   * Clone an ArtisItem
   * @returns Create a new GeneratorItem instance.
   */
  clone (): GeneratorItem {
    return new GeneratorItem({
      id: generateGUID(),
      name: this.name,
      parentId: this.parentId,
      duration: this.duration,
      delay: this.delay,
      endBehavior: this.endBehavior,
      visible: this.visible,
      isLocked: this.isLocked,
      isCoreEditable: this.isCoreEditable,
      property: deepClone(this.property),
      extension: this.getAllExtension(),
    });
  }
}

/**
 * Type guard: Check if the value is of type GeneratorItem
 * @param obj Check object
 * @returns Is an instance of GeneratorItem?
 */
export function isGeneratorItem (obj: unknown): obj is GeneratorItem {
  return obj instanceof GeneratorItem;
}
