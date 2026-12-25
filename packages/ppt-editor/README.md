# @galacean/ppt-editor

[简体中文](./README-zh_CN.md) | English

Add a React inspector to slides represented as SVG. Pass the selected SVG element to `PPTSvgInspector` to edit text, styles, images and geometry with undo support.

If your source is a `.pptx` file, convert the slides to SVG first. Your application handles navigation, presentation mode, font loading, uploads, saving and PPTX export.

## Install

Use the `beta` release for `PPTSvgInspector` with React and React DOM 18 or later. Import the stylesheet shown in the example at your application entry point.

```sh
pnpm add @galacean/ppt-editor@beta @galacean/design-system@beta
```

## Quick Start

```tsx
import '@galacean/ppt-editor/styles.css';

import { PPTSvgInspector } from '@galacean/ppt-editor';
import type { ElementEditorMutation } from '@galacean/design-system/element-editor';

export function SlideInspector({
  element,
  onMutation,
}: {
  element: Element | null;
  onMutation: (mutation: ElementEditorMutation) => void;
}) {
  return <PPTSvgInspector element={element} onMutation={onMutation} />;
}
```

## Components

### `PPTSvgInspector`

Property inspector for SVG elements and page roots (`body > svg` by default). Field configuration is initialized when an element is selected; remount the component to switch schemas for the current element.

Props:

- `element: Element | null`: selected SVG element or page root.
- `originalElement?: Element`: original target element when editing a wrapper node.
- `disabled?: boolean`: disables all controls.
- `transientClasses?: Iterable<string>`: selection or hover classes ignored during inspection and mutation.
- `onMutation?(mutation)`, `onSession?(session)`, `onInteractionEnd?()`: edit transaction and interaction callbacks.
- `onFontFamilyChange?(value, session)`, `fontLoading?: boolean`: writes to SVG directly by default; provide `onFontFamilyChange` when the host loads font assets and commits through `session`.
- `onBusyChange?(busy)`: reports async sub-operations such as image replacement.
- `onPageResize?(size)`, `pageSizeLimits?: { min: number; max: number }`: host-managed deck dimensions and bounds.
- `createElementSchema?(element)`, `pageSchema?: ElementEditorSchema`: custom element or page field schemas.
- `getPatternLabel?(value)`: display label for SVG pattern fills.
- `QuickEditPanel`, `TextArea`, `renderImageReplacement`, `renderNativeObject`: host UI overrides for panel chrome, multiline text, image replacement, and native PPT object summaries.

## Public API

| Entry | Purpose |
| --- | --- |
| `PPTSvgInspector`, `PPTSvgInspectorProps`, `PPTSvgInspectorImageProps`, `PPTSvgInspectorTextAreaProps` | React property inspector for SVG elements and pages |
| `PPT_ELEMENT_SCHEMA`, `PPT_PAGE_SCHEMA`, `PPT_FIELD_HANDLERS` | Default schemas and SVG field handlers |
| `createPPTElementSession`, `createPPTPageSession`, `inspectPPTField` | Undoable editing sessions and field state inspection |
| `applyPPTElementChange`, `PPTElementEditError` | Validated element mutation and edit error type |
| `readPPTElement`, `readPPTNativeObject`, `readPPTMultilineText` | Element, native object, and multiline text readers |
| `readRenderGeometry`, `readPPTSelectionBounds`, `capturePPTBaselineGeometry`, `readPPTBaselineGeometry` | SVG geometry and selection bounds helpers |
| `getPPTResourceOptions`, `readUrlReference`, `samePPTResourceOrigin`, `validatePPTLink` | SVG `<defs>` resource lookup and link validation |
| `replacePPTImageSource`, `requiresPPTImageCropFitRebase`, `parsePPTImageFit`, `formatPPTImageFit`, `PPT_IMAGE_POSITION_OPTIONS` | Image source replacement and crop/fit helpers |
| `capturePPTComputedStyle`, `prepareLineHeightPageScale`, `restorePPTPageBackground` | Computed style, line-height scaling, and page background reset helpers |
