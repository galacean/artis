/** Used to filter font styles. */
export type FontCategory =
  | 'sans-serif'
  | 'serif'
  | 'display'
  | 'handwriting'
  | 'monospace';
/** The font used in the layout serves its text purpose. */
export type FontRole = 'body' | 'heading' | 'label' | 'display' | 'mono';
/** The font family supports the same glyph styles. */
export type FontStyle = 'normal' | 'italic';
/** Tagging visual features of annotated fonts. */
export type FontTag = {
  name: string;
  weight: number;
}
/** Information about font families and their available weights, styles, etc., in the font directory. */
export type FontFamily = {
  family: string;
  category: FontCategory;
  subsets: readonly string[];
  weights: readonly number[];
  styles: readonly FontStyle[];
  popularity: number | null;
  tags: readonly FontTag[];
  roles: readonly FontRole[];
}
/** @hidden */
export type FontCatalogSnapshot = {
  schemaVersion: number;
  generatedAt: string;
  source: string;
  tagsAvailable: boolean;
  sourceFontCount?: number;
  fonts: readonly Omit<FontFamily, 'roles'>[];
}
/** Source and version information for the font directory. */
export type FontCatalogInfo = {
  schemaVersion: number;
  generatedAt: string;
  source: string;
  tagsAvailable: boolean;
  fontCount: number;
  sourceFontCount: number;
}
/** Filter the font conditions by role, category, and feature. */
export type FontQuery = {
  search?: string;
  language?: string;
  role?: FontRole;
  preferredRole?: FontRole;
  requiredWeights?: readonly number[];
  preferredWeights?: readonly number[];
  categories?: readonly FontCategory[];
  tags?: readonly string[];
  limit?: number;
}
/** Query candidates and matching information for hit font. */
export type FontMatch = {
  font: FontFamily;
  score: number;
  matched: readonly string[];
}
/** The font family and weight selection for loading or validating. */
export type FontSelection = {
  family: string;
  role: FontRole;
  language?: string;
  weights?: readonly number[];
  styles?: readonly FontStyle[];
}
/** The reason for the font verification failure that can be distinguished by the program. */
export type FontValidationErrorCode =
  | 'FONT_NOT_FOUND'
  | 'LANGUAGE_NOT_SUPPORTED'
  | 'ROLE_NOT_SUPPORTED'
  | 'WEIGHT_NOT_SUPPORTED'
  | 'STYLE_NOT_SUPPORTED';
/** Indicate invalid fonts or styles in the font selection. */
export type FontValidationError = {
  code: FontValidationErrorCode;
  message: string;
  family: string;
  selectionIndex: number;
}
/** Verification conclusion and issue details for font selection. */
export type FontValidationResult = {
  valid: boolean;
  errors: readonly FontValidationError[];
}
/** Need to load the same typeface family and its variants together. */
export type WebFontLoadFamily = {
  family: string;
  weights: readonly number[];
  styles: readonly FontStyle[];
}
/** Load the necessary web fonts and style sheets for the page. */
export type WebFontLoadPlan = {
  families: readonly WebFontLoadFamily[];
}
/** Configure the fallback font and output mode for the font stack. */
export type FontStackOptions = {
  family: string;
  language?: string;
}
