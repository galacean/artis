/**
 * Edit SVG text range, spacing, and line height.
 * @module
 */

export {
  applyRangeStyle,
  properties,
  previewRangeText,
  replaceRangeText,
  selectedLeaves,
} from './text-range';
export type { StyleRun, TextEdit } from './text-range';
export { textLeaves } from './text-leaves';
export type { TextRange } from './text-leaves';
export { lineHeightRuns } from './range-line-height';
export {
  clampPPTFontSize,
  getPPTFontSizeLimits,
  getPPTLetterSpacingLimits,
  getPPTLineHeightLimits,
} from './spacing-limits';
export { normalizePPTTextSpacing } from './text-advance';
