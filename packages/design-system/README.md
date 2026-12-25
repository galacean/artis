# @galacean/design-system

[简体中文](./README-zh_CN.md) | English

Parse `DESIGN.md` in the browser or Node.js and use its colors, typography and corner radii in a webpage. Generate a theme from a seed color, export Tailwind settings, write edits back to YAML front matter or apply changes directly to HTML and iframes.

For an interactive editor, use the [React components](../design-system-ui/README.md). In other frameworks, `@galacean/design-system/element-editor` provides DOM bindings and reversible style changes.

## Install

```bash
pnpm add @galacean/design-system
```

## Parse DESIGN.md

Use the same function in a browser or Node.js to parse Markdown directly.

```ts
import {
  parseDesignSystemMarkdown,
  resolveDesignSystemSourceState,
} from '@galacean/design-system'

const designMd = '---\nname: Ocean\n---\n# Ocean\n\n## Typography\nUse a sans-serif font for headings.'
const parsed = parseDesignSystemMarkdown(designMd)
const source = resolveDesignSystemSourceState({ designMd })

console.log(parsed.title)
console.log(source.lint.findings)
```

Prefer `parseDesignSystemMarkdown()` or `resolveDesignSystemSourceState()` for full DESIGN.md text. Use `parseDesignMd()` when a lint artifact already exists.

The main result types are:

- `DesignMdLintArtifact`: linter output such as `tokens`, `tailwindConfig`, document sections, and diagnostic summaries.
- `ParsedDesignMd`: title, subtitle, raw tokens, editable theme, component tokens, and Markdown content.
- `DesignMdTheme`: semantic tokens, palette, `seedColor`, `colorTheme`, light/dark mode, typography, and radius settings.

## Generate and Update Themes

```ts
import {
  generateThemeFromSeed,
  updateThemeColor,
} from '@galacean/design-system'

const theme = generateThemeFromSeed({
  seedColor: '#1457ff',
  mode: 'light',
  colorTheme: 'fidelity',
})

const nextTheme = updateThemeColor({
  theme,
  colorKey: 'secondary',
  color: '#12a88a',
})
```

Typography themes can be generated from typographic features. The host can derive a font-loading plan with `createThemeFontLoadPlan()`, then configure and validate stylesheets with `createFontStylesheetUrls()` and `validateFontStylesheetUrls()` from `@galacean/design-system/fonts`.

## Export Tailwind Themes

```ts
import { generateThemeFromSeed, themeToTailwindTheme } from '@galacean/design-system'

const theme = generateThemeFromSeed({ seedColor: '#1457ff', mode: 'light', colorTheme: 'fidelity' })
const tailwindTheme = themeToTailwindTheme(theme)
// { colors: { primary: '#...' }, fontFamily: { heading: '...', body: '...', label: '...' }, ... }
```

To group the tokens under a namespace, use

`themeToTailwindTheme(theme, { namespace: 'brand' })`

## Apply a Theme to HTML

Use `buildDesignSystemRuntimePayload()` and `patchHtmlDesignSystemPayload()` to apply a theme to an HTML runtime. The host should recreate the iframe document after data changes so Tailwind recompiles its styles.

```ts
import {
  parseDesignSystemMarkdown,
  buildDesignSystemRuntimePayload,
  patchHtmlDesignSystemPayload,
} from '@galacean/design-system'

export function applyDesign(html: string, markdown: string) {
  const parsed = parseDesignSystemMarkdown(markdown)
  const payload = buildDesignSystemRuntimePayload(parsed, parsed.theme)
  return patchHtmlDesignSystemPayload(html, payload).html
}
```

## API Overview

### Parsing and Types

- `parseDesignMd(lint): ParsedDesignMd`
- `DesignMdLintArtifact`, `ParsedDesignMd`, `DesignMdTheme`, `DesignMdSemanticTokens`, `DesignMdTokens`

### Themes

- `DESIGN_MD_COLOR_THEME_OPTIONS`, `DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS`
- `generateThemeFromSeed(options)`, `updateThemeColor(options)`, `inferSeedColor(tokens)`

### Tailwind

- `themeToTailwindTheme(input, options?)`

### Runtime

- `DESIGN_SYSTEM_UPDATE_EVENT`
- `buildDesignSystemRuntimePayload(parsed, theme)`
- `patchHtmlDesignSystemPayload(html, payload)`
- `applyDesignSystemRuntimePayloadToDocument(document, payload)`
- `dispatchDesignSystemRuntimeUpdate(window, payload)`

### DESIGN.md Text

- `DEFAULT_DESIGN_SYSTEM_MARKDOWN`, `getDefaultDesignSystemMarkdown()`
- `createDesignSystemLintArtifactFromMarkdown(markdown)`, `parseDesignSystemMarkdown(markdown?)`
- `resolveDesignSystemSourceState({ designMd })`, `getDesignSystemPreviewParsedSample()`
- `updateDesignSystemMarkdownTheme(markdown, theme)`

See the [repository development guide](../../docs/developing.md) for development, tests, and build commands.
