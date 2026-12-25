import type { CardHTML, CardItemProperty, CardItemSchema } from '../types';
import { ArtisItemType } from './types';
import type { CardItemOptions } from './types';
import { BaseItem } from './base-item';
import { generateGUID } from '../../shared';
import { deepClone } from '../../utils/common-utils';

/** A card element driven by HTML content. */
export class CardItem extends BaseItem {
  /**
   * Element type
   */
  readonly type = ArtisItemType.CARD;

  /**
   * Element attribute (including cardType)
   */
  property: CardItemProperty;

  /**
   * Initialize the card's pixel geometry, card type, and optional HTML overlay configuration.
   * @param options Initial values for card element options and optional properties.
   */
  constructor (options: CardItemOptions) {
    super(options);

    this.property = {
      position: options.property?.position ?? [0, 0],
      rotation: options.property?.rotation ?? [0, 0, 0],
      width: options.property?.width ?? 0,
      height: options.property?.height ?? 0,
      scale: options.property?.scale ?? [1, 1],
      loadingTips: options.property?.loadingTips,
      errorText: options.property?.errorText,
      cardType: options.property?.cardType ?? 'character',
      autoHeight: options.property?.autoHeight,
      html: options.property?.html,
    };
  }

  /**
   * Card type
   */
  get cardType (): string {
    return this.property.cardType;
  }

  /**
   * Set the card type.
   * @param value Card type
   */
  set cardType (value: string) {
    this.property.cardType = value;
  }

  /**
   * HTML overlay configuration
   */
  get html (): CardHTML | undefined {
    return this.property.html;
  }

  /**
   * Set the HTML overlay configuration.
   * @param value HTML overlay configuration
   */
  set html (value: CardHTML | undefined) {
    this.property.html = value;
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
   * Convert to CardItemSchema
   * @param withParent Does the element have a parent node ID?
   * @returns CardItemSchema object
   */
  toSchema (withParent?: boolean): CardItemSchema {
    const property = deepClone(this.property);

    property.html = cloneCardHTML(this.html);

    return {
      ...this.getBaseSchema(withParent),
      type: ArtisItemType.CARD,
      property,
    };
  }

  /**
   * Clone an ArtisItem
   * @returns Create a new CardItem instance.
   */
  clone (): CardItem {
    const property = deepClone(this.property);

    property.html = cloneCardHTML(this.html);

    return new CardItem({
      id: generateGUID(),
      name: this.name,
      parentId: this.parentId,
      duration: this.duration,
      delay: this.delay,
      endBehavior: this.endBehavior,
      visible: this.visible,
      isLocked: this.isLocked,
      isCoreEditable: this.isCoreEditable,
      property,
      extension: this.getAllExtension(),
    });
  }
}

/**
 * Copy the card configuration data container, preserving the render, message, and cleanup callbacks provided by the host.
 * @param html Card overlay configuration
 */
function cloneCardHTML (html?: CardHTML): CardHTML | undefined {
  if (!html) {
    return undefined;
  }

  return {
    ...html,
    content: html.content.kind === 'document'
      ? { ...html.content, files: { ...html.content.files } }
      : { ...html.content },
    shell: html.shell ? { ...html.shell } : undefined,
    root: html.root ? { ...html.root, style: html.root.style ? { ...html.root.style } : undefined } : undefined,
  };
}

/**
 * Type guard: Check if the value is of type CardItem
 * @param obj Check object
 * @returns Whether this is a CardItem instance
 */
export function isCardItem (obj: unknown): obj is CardItem {
  return obj instanceof CardItem;
}
