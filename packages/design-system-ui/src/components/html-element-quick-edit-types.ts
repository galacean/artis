import type { ElementEditorControlSchema } from '@galacean/design-system/element-editor';

/** Determine which edit fields are applicable to the target category of the currently selected element. */
export type HtmlTargetKind = 'generic' | 'image' | 'text';

/** Quickly edit the values of each field in the current panel. */
export type HtmlQuickEditValues = {
  alt: string;
  aspectRatio: string;
  backgroundColor: string;
  borderColor: string;
  borderRadius: string;
  borderTopLeftRadius?: string;
  borderTopRightRadius?: string;
  borderBottomRightRadius?: string;
  borderBottomLeftRadius?: string;
  borderStyle: string;
  borderWidth: string;
  boxShadow: string;
  color: string;
  display: string;
  alignItems: string;
  flexDirection: string;
  flexWrap: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  gap: string;
  gridTemplateColumns: string;
  height: string;
  imageSrc: string;
  justifyContent: string;
  bottom: string;
  left: string;
  letterSpacing: string;
  lineHeight: string;
  margin: string;
  marginBottom: string;
  marginLeft: string;
  marginRight: string;
  marginTop: string;
  maxHeight: string;
  maxWidth: string;
  minHeight: string;
  minWidth: string;
  objectFit: string;
  objectPosition: string;
  opacity: number | null;
  outlineColor: string;
  outlineStyle: string;
  outlineWidth: string;
  overflow: string;
  padding: string;
  paddingBottom: string;
  paddingLeft: string;
  paddingRight: string;
  paddingTop: string;
  position: string;
  right: string;
  text: string;
  textAlign: string;
  top: string;
  width: string;
  zIndex: string;
};

/** Quickly edit the field keys for read and write operations. */
export type HtmlQuickEditValueKey = keyof HtmlQuickEditValues;

/** Describe the control and binding style for a single style field. */
export type HtmlStyleFieldSchema<Key extends string = HtmlQuickEditValueKey> = ElementEditorControlSchema<Key> & {
  property: string;
  accessibleLabel?: string;
  visibleWhen?: (values: HtmlQuickEditValues) => boolean;
};

/** Organize related style fields into a configuration that displays a block. */
export type HtmlStyleSectionSchema = {
  boxModels?: ('margin' | 'padding')[];
  composites?: ('border' | 'outline')[];
  defaultCollapsed?: boolean;
  fields: HtmlStyleFieldSchema[];
  title: string;
};

/** A style class that represents multiple CSS properties. */
export type HtmlCompositeStyleKind = 'border' | 'outline';

/** The control for combining style fields that need to be read and written simultaneously. */
export type HtmlCompositeStyleValues = {
  color: string;
  style: string;
  width: string;
};
