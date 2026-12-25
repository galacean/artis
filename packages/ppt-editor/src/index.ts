export { formatPPTImageFit, parsePPTImageFit, PPT_IMAGE_POSITION_OPTIONS } from './components/ppt-image-fit';
export type { PPTImageFitMode, PPTImagePosition } from './components/ppt-image-fit';
export { PPTContentField } from './components/ppt-content-field';
export {
  createPPTElementMasterSchema,
  createPPTPageMasterSchema,
  PPT_FIELDS,
  PPT_FONT_SIZE_UNITS,
  PPT_FONT_WEIGHT_OPTIONS,
  readSvgProperty,
  simplifyPPTPanelProps,
} from './components/ppt-master-schema';
export { PPTQuickEditShell } from './components/ppt-quick-edit-panel';
export type { PPTQuickEditShellProps, PPTQuickEditTargetContext } from './components/ppt-quick-edit-panel';
export { renderPPTSpacingField } from './components/ppt-spacing-field';
export type { PPTSpacingSelectComponent } from './components/ppt-spacing-field';
export { PPTSvgInspector } from './components/ppt-svg-inspector';
export type { PPTSvgInspectorProps, PPTSvgInspectorImageProps, PPTSvgInspectorTextAreaProps } from './components/ppt-svg-inspector-types';
export { rangePanelProps } from './components/ppt-text-selection-panel';
export type { TextSelection } from './components/ppt-text-selection-panel';
export { usePPTNumberScrub } from './components/use-ppt-number-scrub';
export {
  capturePPTBatchResets,
  changedPPTStyles,
  resetPPTBatchStyles,
} from './element-editing/batch-style-reset';
export {
  applyColorAlpha,
  capturePPTStyleValues,
  mapTextAnchorToAlign,
  normalizeFontWeight,
  readPPTPaint,
  readPPTStyleValue,
  resolveSvgTextAlign,
  samePPTStyle,
  TEXT_ANCHOR_TO_ALIGN,
} from './element-editing/style-value';
export { startPPTInlineTextEdit } from './inline-text/inline-text-edit';
export type { PPTInlineTextEditCallbacks } from './inline-text/inline-text-edit';
export {
  countTextGraphemes,
  createTextHitMap,
  currentLine,
  setTextSelection,
} from './inline-text/text-hit';
export type { TextPoint } from './inline-text/text-hit';
export { createTextInputTracker, diffTextEdit, readInputText } from './inline-text/text-input';
export type { TextEdit } from './inline-text/text-input';
export { fitTextPreview, renderTextPreview } from './inline-text/text-preview';
export {
  applyRangeStyle,
  inlineSelections,
  publishSelection,
  readRangeStyles,
  replaceRangeText,
  selectionEvent,
  textLeaves,
} from './inline-text/text-range';
export type { InlineSelection, StyleRun, TextRange } from './inline-text/text-range';
export { readPPTElement } from './element-editing/read-element';
export { readPPTNativeObject } from './element-editing/native-object';
export type { PPTNativeObjectKind, PPTNativeObjectValue } from './element-editing/native-object';
export { readPPTMultilineText } from './element-editing/text/multiline-text';
export { getPPTLetterSpacingLimits, normalizePPTTextSpacing } from './element-editing/text/text-advance';
export * as PPTTextEditing from './element-editing/text/editing';
export { prepareLineHeightPageScale } from './element-editing/text/line-height';
export { restorePPTPageBackground } from './page-editing/page-background-reset';
export { applyPPTElementChange } from './element-editing/apply-change';
export { capturePPTBaselineGeometry, readPPTBaselineGeometry, readPPTSelectionBounds, readRenderGeometry } from './element-editing/geometry/geometry';
export { capturePPTComputedStyle } from './element-editing/svg-attributes';
export { readUrlReference, samePPTResourceOrigin } from './element-editing/resources/resource-definitions';
export { getPPTResourceOptions } from './element-editing/resources/resource-options';
export { PPTElementEditError } from './types';
export type {
  PPTAttributeValue,
  PPTElementChange,
  PPTElementValue,
  PPTGeometry,
  PPTTextStyleKey,
  PPTTextStyleValue,
} from './types';
export { PPT_ELEMENT_SCHEMA } from './element-editing/element-schema';
export { PPT_FIELD_HANDLERS, validatePPTLink } from './element-editing/field-handlers';
export { createPPTElementSession, inspectPPTField } from './element-editing/element-session';
export { replacePPTImageSource, requiresPPTImageCropFitRebase } from './element-editing/image/image-crop-handlers';
export { createPPTPageSession, PPT_PAGE_SCHEMA } from './page-editing/page-schema';
