import { generateGUID, spec } from '../../shared';
import type { RichTextComponent } from '../../shared';
import { deepClone } from '../../utils/common-utils';
import type { RichTextItemProperty, RichTextItemSchema } from '../types';
import { BaseItem } from './base-item';
import { ArtisItemType } from './types';
import type { RichTextItemOptions } from './types';

const DEFAULT_FONT_SIZE = 40;

/** Validate the rich text layout and font size. @internal */
export function assertRichTextLayout ({ width, height, fontSize }: Pick<RichTextItemProperty, 'width' | 'height' | 'fontSize'>): void {
  if (![width, height, fontSize].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Rich text dimensions and font size must be positive finite numbers.');
  }
}

/** Rich text element. Text and layout parameters are saved using a Schema. */
export class RichTextItem extends BaseItem {
  readonly type = ArtisItemType.RICH_TEXT;
  readonly property: RichTextItemProperty;

  constructor (options: RichTextItemOptions) {
    super(options);
    const property = deepClone(options.property ?? {});

    this.property = {
      ...property,
      text: property.text ?? '',
      position: property.position ?? [0, 0],
      rotation: property.rotation ?? [0, 0, 0],
      scale: property.scale ?? [1, 1],
      width: property.width ?? 300,
      height: property.height ?? 48,
      fontFamily: property.fontFamily ?? 'sans-serif',
      fontSize: property.fontSize ?? DEFAULT_FONT_SIZE,
      color: property.color ?? [0, 0, 0, 1],
      wrapEnabled: property.wrapEnabled ?? true,
      autoResize: property.autoResize ?? spec.TextSizeMode.autoHeight,
      textOverflow: property.textOverflow ?? spec.TextOverflow.clip,
    };
  }

  toSchema (withParent?: boolean): RichTextItemSchema {
    return { ...this.getBaseSchema(withParent), type: this.type, property: deepClone(this.property) };
  }

  clone (): RichTextItem {
    return new RichTextItem({ ...this.getBaseSchema(true), id: generateGUID(), name: this.name, property: this.property });
  }
}

export function isRichTextItem (item: unknown): item is RichTextItem {
  return item instanceof RichTextItem;
}

/** This coefficient is used to convert the logical pixel value of rich text into the un-scaled world dimensions. @internal */
export const RICH_TEXT_WORLD_UNIT = 0.11092565 ** 2;

/** The shared mapping of Artis attributes to GE layout and style fields. @internal */
export function getRichTextOptions (property: RichTextItemSchema['property']): spec.RichTextComponentData['options'] {
  return {
    text: property.text,
    fontFamily: property.fontFamily,
    fontSize: property.fontSize ?? DEFAULT_FONT_SIZE,
    textColor: property.color,
    fontWeight: property.fontWeight,
    fontStyle: property.fontStyle,
    textAlign: property.textAlign,
    textVerticalAlign: property.textVerticalAlign,
    textOverflow: property.textOverflow,
    autoResize: property.autoResize,
    wrapEnabled: property.wrapEnabled,
    maxTextWidth: property.width,
    maxTextHeight: property.height,
    lineHeight: property.lineHeight,
    letterSpace: property.letterSpacing,
    useLegacyRichText: property.useLegacyRichText,
    underline: property.underline,
    underlineStyle: property.underlineStyle,
  };
}

/** Read the layout box from the component, and update the font size and line spacing when the Gizmo is scaled. @internal */
export function readRichTextLayout (component: RichTextComponent): Partial<RichTextItemProperty> {
  const layout = component.textLayout;

  return {
    width: layout.frame?.width ?? layout.width,
    height: layout.frame?.height ?? layout.height,
    fontSize: component.textStyle.fontSize,
    lineHeight: layout.lineHeight,
    letterSpacing: layout.letterSpace,
    autoResize: layout.autoResize,
    wrapEnabled: layout.wrapEnabled,
  };
}

/** Construct data for the rich text component, suitable for runtime, export, and rollback. @internal */
export function createRichTextComponentData (
  id: string,
  itemId: string,
  property: RichTextItemProperty,
): spec.RichTextComponentData {
  return {
    id,
    item: { id: itemId },
    dataType: spec.DataType.RichTextComponent,
    options: getRichTextOptions(property),
    renderer: { renderMode: spec.RenderMode.MESH },
  };
}
