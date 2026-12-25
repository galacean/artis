import type { TextItemSchema, TextItemProperty } from '../types';
import { spec, generateGUID } from '../../shared';
import { ArtisItemType } from './types';
import type { TextItemOptions } from './types';
import { BaseItem } from './base-item';
import { deepClone } from '../../utils/common-utils';

/** Represents a text element that contains both text content and layout properties. */
export class TextItem extends BaseItem {
  /**
   * Element type
   */
  readonly type = ArtisItemType.TEXT;

  /**
   * Element properties
   */
  property: TextItemProperty;

  /**
   * Set default values for the text element's pixel geometry, content, and complete layout styles.
   * @param options Initial values for text element options and optional properties.
   */
  constructor (options: TextItemOptions) {
    super(options);

    this.property = {
      position: options.property?.position ?? [0, 0],
      rotation: options.property?.rotation ?? [0, 0, 0],
      width: options.property?.width ?? 0,
      height: options.property?.height ?? 0,
      scale: options.property?.scale ?? [1, 1],
      loadingTips: options.property?.loadingTips,
      errorText: options.property?.errorText,
      fontFamily: options.property?.fontFamily ?? '',
      color: options.property?.color ?? [0, 0, 0, 1],
      fontWeight: options.property?.fontWeight ?? spec.TextWeight.normal,
      text: options.property?.text ?? '',
      textAlign: options.property?.textAlign ?? spec.TextAlignment.left,
      fontSize: options.property?.fontSize ?? 24,
      fontStyle: options.property?.fontStyle ?? spec.FontStyle.normal,
      lineHeight: options.property?.lineHeight ?? 24,
      outlineColor: options.property?.outlineColor,
      outlineWidth: options.property?.outlineWidth,
      outlineEnabled: options.property?.outlineEnabled ?? false,
      fontUrl: options.property?.fontUrl,
      letterSpacing: options.property?.letterSpacing ?? 0,
    };
  }

  /**
   * Text content
   */
  get text (): string {
    return this.property.text;
  }

  /**
   * Set the text content.
   * @param value Text content
   */
  set text (value: string) {
    this.property.text = value;
  }

  /**
   * "font name"
   */
  get fontFamily (): string {
    return this.property.fontFamily;
  }

  /**
   * Set the font name.
   * @param value "font name"
   */
  set fontFamily (value: string) {
    this.property.fontFamily = value;
  }

  /**
   * Set the font size.
   */
  get fontSize (): number {
    return this.property.fontSize;
  }

  /**
   * Set the font size.
   * @param value Set the font size.
   */
  set fontSize (value: number) {
    this.property.fontSize = value;
  }

  /**
   * Font weight
   */
  get fontWeight (): spec.TextWeight {
    return this.property.fontWeight;
  }

  /**
   * Set the font weight.
   * @param value Font weight
   */
  set fontWeight (value: spec.TextWeight) {
    this.property.fontWeight = value;
  }

  /**
   * Set the font style.
   */
  get fontStyle (): spec.FontStyle {
    return this.property.fontStyle;
  }

  /**
   * Set the font style.
   * @param value Set the font style.
   */
  set fontStyle (value: spec.FontStyle) {
    this.property.fontStyle = value;
  }

  /**
   * Text alignment method
   */
  get textAlign (): spec.TextAlignment {
    return this.property.textAlign;
  }

  /**
   * Set the text alignment.
   * @param value Text alignment method
   */
  set textAlign (value: spec.TextAlignment) {
    this.property.textAlign = value;
  }

  /**
   * text color [r, g, b, a]
   */
  get color (): [number, number, number, number] {
    return this.property.color;
  }

  /**
   * Set the text color.
   * @param value The color [r, g, b, a]
   */
  set color (value: [number, number, number, number]) {
    this.property.color = value;
  }

  /**
   * Set the text width.
   */
  get width (): number {
    return this.property.width;
  }

  /**
   * Set the text width.
   * @param value width
   */
  set width (value: number) {
    this.property.width = value;
  }

  /**
   * Set the line height.
   */
  get lineHeight (): number {
    return this.property.lineHeight;
  }

  /**
   * Set the line height.
   * @param value Set the line height.
   */
  set lineHeight (value: number) {
    this.property.lineHeight = value;
  }

  /**
   * set the text height
   */
  get height (): number {
    return this.property.height;
  }

  /**
   * Set the text height.
   * @param value height
   */
  set height (value: number) {
    this.property.height = value;
  }

  /**
   * Stroke color
   */
  get outlineColor (): spec.vec4 | undefined {
    return this.property.outlineColor;
  }

  /**
   * Set the stroke color.
   * @param value Stroke color
   */
  set outlineColor (value: spec.vec4 | undefined) {
    this.property.outlineColor = value;
  }

  /**
   * Stroke width
   */
  get outlineWidth (): number | undefined {
    return this.property.outlineWidth;
  }

  /**
   * Set the stroke width.
   * @param value Stroke width
   */
  set outlineWidth (value: number | undefined) {
    this.property.outlineWidth = value;
  }

  /**
   * Enable/disable stroke.
   */
  get outlineEnabled (): boolean {
    return this.property.outlineEnabled ?? false;
  }

  /**
   * Enable the stroke switch.
   * @param value Enable border enable border
   */
  set outlineEnabled (value: boolean) {
    this.property.outlineEnabled = value;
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
   * Convert to TextItemSchema
   * @param withParent Does the element have a parent node ID?
   * @returns TextItemSchema object
   */
  toSchema (withParent?: boolean): TextItemSchema {
    return {
      ...this.getBaseSchema(withParent),
      type: ArtisItemType.TEXT,
      property: deepClone(this.property),
    };
  }

  /**
   * Clone an ArtisItem
   * @returns Create a new TextItem instance.
   */
  clone (): TextItem {
    return new TextItem({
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
 * Type guard: Check if it is a TextItem
 * @param obj Check object
 * @returns Whether this is a TextItem instance
 */
export function isTextItem (obj: unknown): obj is TextItem {
  return obj instanceof TextItem;
}
