# @galacean/design-system-ui

[简体中文](./README-zh_CN.md) | English

Preview `DESIGN.md` in React, adjust colors, fonts and corner radii, and see the results on HTML cards. Your application decides when to save a theme or apply changes to a page. For parsing and theme export alone, use the [design system toolkit](../design-system/README.md).

## Install

Use React and React DOM 18 or later. Import the stylesheet shown in the example at your application entry point.

```sh
pnpm add @galacean/design-system-ui @galacean/design-system
```

## Quick Start

```tsx
import '@galacean/design-system-ui/styles.css'

import { useMemo, useState } from 'react'
import {
  DesignSystemPreview,
  DesignSystemThemePalette,
  createPreviewTheme,
} from '@galacean/design-system-ui'
import { parseDesignSystemMarkdown } from '@galacean/design-system'

export function DesignSystemEditor ({ markdown }: { markdown: string }) {
  const parsed = useMemo(() => parseDesignSystemMarkdown(markdown), [markdown])
  const [theme, setTheme] = useState(() => createPreviewTheme(parsed))

  return (
    <div>
      <DesignSystemPreview designMd={markdown} theme={theme} />
      <DesignSystemThemePalette
        theme={theme}
        onThemeChange={setTheme}
        onReset={() => setTheme(createPreviewTheme(parsed))}
        onSave={nextTheme => console.log('save theme', nextTheme)}
        onSaveAndApply={nextTheme => console.log('save and apply theme', nextTheme)}
      />
    </div>
  )
}
```

## Components

### Edit HTML and SVG elements

The [element editor integration guide](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-element-editor.md) covers HTML/SVG selection, custom schemas, CSS/attribute/text bindings, history, and persistence. `SchemaElementEditor` accepts custom field keys and editing sessions supplied by your application. Import framework-independent models from `@galacean/design-system/element-editor`.

### `DesignSystemPreview`

Parses and displays DESIGN.md directly and also accepts an existing `ParsedDesignMd`:

Props: `designMd` or `parsed`, optional `theme`, `className`, and `style`.

### `DesignSystemThemePalette`

The theme editor supports seed colors, color schemes, typography presets and feature vectors, separate Headline/Body/Label font search, four radius presets, palette editing, save, and save-and-apply. The host can derive provider-neutral font plans with `createThemeFontLoadPlan(theme.font)` and map them to its font service with `resolveFontStylesheetUrls`. `useFontStylesheets` deduplicates host-provided links and manages their lifecycle.

## Card Content Factories

Call `render`, `patch` and `cleanup` on the object returned by `createDesignSystemCardContent()` to display, update and remove a DESIGN.md card. Your application manages registration, saving and permissions.

DESIGN.md cards can keep source state in the factory and synchronize it to the host with `onSourceChange`.

## DESIGN.md Source and Patch Helpers

`@galacean/design-system` manages the DESIGN.md source text. Create initial state with `createDefaultDesignSystemSourceState()`, parse complete documents with `resolveDesignSystemSourceState({ designMd })`, and apply streamed front-matter or Markdown-body updates with `applyDesignSystemPatchToSourceState()` so incomplete YAML is not validated prematurely.

## Markdown and Theme Helpers

`createDesignSystemLintArtifactFromMarkdown()`, `parseDesignSystemMarkdown()`, and `updateDesignSystemMarkdownTheme()` create lint artifacts, parse DESIGN.md, and write themes back to Markdown. Get the default document with `getDefaultDesignSystemMarkdown()`.

Theme UI helpers include `createPreviewTheme()`, `updateThemeSeedColor()`, `updatePreviewPaletteColor()`, `updatePreviewTypographyProfile()`, and `getGeneratedColorThemeOptions()`. Hooks include `useThemePaletteController()`, `useDesignSystemColorDrafts()`, and `useGeneratedColorThemeOptions()`.

## HTML Artifact Helpers

Use `resolveHtmlArtifactContent()` to read artifact content, `prepareHtmlArtifactPreview()` to add a preview base URL and viewport styles, or `loadHtmlArtifact()` to load remote HTML. JSON artifacts use the `htmlContent` field.

## API Overview

### React Components

- `DesignSystemPreview`, `DesignSystemThemePalette`, `DesignSystemCardPreview`

### DOM Content Factories

- `createDesignSystemCardContent(options?)`
- `dispatchDesignSystemCardPreviewUpdate(update)`, `loadDesignSystemMarkdown(url)`

### HTML Helpers

- `loadHtmlArtifact(url)`, `prepareHtmlArtifactPreview(content, baseUrl?)`
- `resolveHtmlArtifactContent(content)`, `withHtmlPreviewBase(html, baseUrl)`
- `withHtmlPreviewViewportStyle(html)`

Theme parsing, Tailwind export, and HTML runtime injection are provided by `@galacean/design-system`; this package focuses on UI and card helpers.

See the [repository development guide](../../docs/developing.md) for development, tests, and build commands.
