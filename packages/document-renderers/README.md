# @galacean/artis-document-renderers

[简体中文](./README-zh_CN.md) | English

Add ready-made previews to [the App Client renderer API](../app-client/README.md#preview-documents-in-a-browser). Register all readers or filter them by `mediaTypes`. The registry loads each implementation when a file needs it.

## Preview a file

Use React and React DOM 18+. After installing dependencies, run `pnpm --filter @galacean/artis-document-renderers... build` in the Artis repository root. In a browser app that depends on `@galacean/artis-app-client` and `@galacean/artis-document-renderers`, pass a container, document descriptor and authorized file URL resolver to `preview`. Call the returned cleanup function when closing the preview.

```ts
import { createDocumentResources, DocumentRendererRegistry, mountDocument } from '@galacean/artis-app-client/renderer'
import type { DocumentDescriptor } from '@galacean/artis-app-client/renderer'
import { createBuiltinDocumentRenderers } from '@galacean/artis-document-renderers'
import '@galacean/artis-document-renderers/styles.css'

const registry = new DocumentRendererRegistry()
for (const reader of createBuiltinDocumentRenderers()) {
  registry.register(reader)
}

export function preview(
  container: HTMLElement,
  descriptor: DocumentDescriptor,
  fileURL: (path: string) => string,
) {
  const resources = createDocumentResources(descriptor, fileURL)
  return mountDocument(container, registry, { document: descriptor, resources })
}
```

## Formats and requirements

| File | Support |
| --- | --- |
| Markdown, text, JSON, CSV, TSV | Formatted Markdown and plain text for the other formats |
| PDF | Pages and zoom. Configure PDF.js as described below |
| XLSX | Worksheets and stored formula results. Formulas are not recalculated |
| HTML | Relative assets. For multi-file pages, supply a [versioned preview URL](../../docs/document-viewers.md#http-previews) via `previewURL` |
| GLB, glTF | Orbit, zoom and embedded animations. Requires WebGL. Declare all external textures and buffers in the file list. The combined limit is 64 MiB |
| Images, audio and video | PNG, JPEG, WebP, GIF, SVG, MP3, WAV, Ogg, MP4 and WebM. Playback depends on browser codec support |

Formats such as DOCX, PPTX and ZIP fall back to downloading the original file. [Register a custom reader](../app-client/README.md#add-a-json-reader) to support other formats. HTML editing also requires a `DocumentEditHost` for authorization and saving.

## Preview a 3D model

The first GLB or glTF preview loads Galacean Effects and the model plugin on demand. The reader uses the document's file list. Keep the runtime and plugin versions aligned when embedding the package. The build includes the glTF converter so consumers do not need its Node tooling.

Drag to orbit, scroll or pinch to zoom, and right-drag to pan. Use the toolbar to reset the view, pause or change clips. Reduced motion starts playback paused. Each card has independent controls and releases rendering resources on close. Node names are adjusted in memory only. Downloads preserve the original bytes.

## Load PDFs with Vite

1. In your Vite configuration, import `pdfAssetsPlugin` from `@galacean/artis-document-renderers/vite` and add `pdfAssetsPlugin()` to `plugins`.
2. In the example, import `pdfWorkerUrl` from `virtual:artis-document-assets` and use `createBuiltinDocumentRenderers({ pdfWorkerUrl, pdfAssetsUrl: '/pdfjs/' })`. Adjust the asset path if the site runs under a subpath.
3. For TypeScript, add `/// <reference types="@galacean/artis-document-renderers/client" />` to the environment declarations. For other bundlers, provide the PDF.js worker, fonts, CMaps and WASM files yourself.

## Authoring an installable viewer

Use `create-artis-plugin` to generate an installable `.artis-plugin.json`. Review and enable it in Settings → Plugins. See the [reader example](../../skills/create-artis-plugin/references/renderer-only.json).
