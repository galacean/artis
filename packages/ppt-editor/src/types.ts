/** Use SVG coordinates to represent position and size. */
export type PPTGeometry = { x: number; y: number; width: number; height: number };
/** the name of the text style that can be adjusted separately. */
export type PPTTextStyleKey =
  | 'fill'
  | 'font-size'
  | 'font-family'
  | 'font-weight'
  | 'letter-spacing'
  | 'text-anchor'
  | 'font-style'
  | 'text-decoration';
/** The acceptable settings for the text style field. */
export type PPTTextStyleValue = { value: string; mixed: boolean };
/** SVG element properties and their editable status. */
export type PPTAttributeValue = { name: string; value: string; editable: boolean; disabledReason?: string };

/** Collection of editable attributes read from SVG elements. */
export interface PPTElementValue {
  tagName: string;
  label: string;
  readOnlyReason?: string;
  geometry?: PPTGeometry;
  geometryDisabledReason?: string;
  resizeDisabledReason?: string;
  resizeUniform?: boolean;
  text?: string;
  textDisabledReason?: string;
  textStyles?: Record<PPTTextStyleKey, PPTTextStyleValue>;
  attributes: readonly PPTAttributeValue[];
}

/** Modify an attribute or content of an SVG element. */
export type PPTElementChange =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'resize'; width: number; height: number }
  | { kind: 'text'; value: string }
  | { kind: 'text-style'; name: PPTTextStyleKey; value: string | null }
  | { kind: 'attribute'; name: string; value: string | null };

/** Error is thrown when attempting to apply a change to the target element. */
export class PPTElementEditError extends TypeError {
  constructor(
    readonly code: 'TARGET' | 'ATTRIBUTE' | 'VALUE' | 'TEXT' | 'GEOMETRY',
    message: string,
  ) {
    super(message);
    this.name = 'PPTElementEditError';
  }
}
