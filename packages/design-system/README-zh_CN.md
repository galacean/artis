# @galacean/design-system

[English](./README.md) | 简体中文

在浏览器或 Node.js 中解析 `DESIGN.md`，把设计规范中的颜色、字体和圆角用于实际页面。可以从主色生成主题，导出 Tailwind 配置，将修改写回 Markdown 文件顶部的 YAML 配置，或直接更新 HTML 和 iframe 的样式。

如果你要做主题预览和编辑界面，可以配合 [React 组件](../design-system-ui/README-zh_CN.md)使用。要在其他框架中编辑元素，`@galacean/design-system/element-editor` 提供 DOM 属性绑定和可撤销的样式修改。

## 安装

```bash
pnpm add @galacean/design-system
```

## 基础用法

浏览器和 Node.js 可以用相同的函数直接解析 Markdown 文本。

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

要处理完整的 DESIGN.md 文本，可用 `parseDesignSystemMarkdown()` 或 `resolveDesignSystemSourceState()`；已有的检查结果可以传给 `parseDesignMd()`。

解析结果的主要结构：

- `DesignMdLintArtifact` 保存检查结果，包括 `tokens`、`tailwindConfig`、文档章节和诊断摘要。
- `ParsedDesignMd` 提供 `title`、`subtitle`、原始 `tokens`、可编辑的 `theme`、组件 token 与 Markdown 内容。
- `DesignMdTheme` 包含语义 token、调色板、`seedColor`、`colorTheme`、明暗模式、字体和圆角设置。

## 主题生成与修改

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

字体主题支持基于排版特征生成。宿主可用 `createThemeFontLoadPlan()` 派生字体加载计划，并通过 `@galacean/design-system/fonts` 的 `createFontStylesheetUrls()` 和 `validateFontStylesheetUrls()` 配置、检查字体样式表。

## 导出 Tailwind

```ts
import { generateThemeFromSeed, themeToTailwindTheme } from '@galacean/design-system'

const theme = generateThemeFromSeed({ seedColor: '#1457ff', mode: 'light', colorTheme: 'fidelity' })
const tailwindTheme = themeToTailwindTheme(theme)
// { colors: { primary: '#...' }, fontFamily: { heading: '...', body: '...', label: '...' }, ... }
```

可通过 `namespace` 对扩展 token 分组：

`themeToTailwindTheme(theme, { namespace: 'brand' })`

## HTML 应用主题

HTML runtime 可通过 `buildDesignSystemRuntimePayload()` 和 `patchHtmlDesignSystemPayload()` 应用主题；宿主在数据变化后重建 iframe document，使 Tailwind 重新编译样式。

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

## API 总览

### 解析与类型

- `parseDesignMd(lint): ParsedDesignMd`
- `DesignMdLintArtifact`
- `ParsedDesignMd`
- `DesignMdTheme`
- `DesignMdSemanticTokens`
- `DesignMdTokens`

### 主题

- `DESIGN_MD_COLOR_THEME_OPTIONS`
- `DESIGN_MD_TYPOGRAPHY_THEME_OPTIONS`
- `generateThemeFromSeed(options)`
- `updateThemeColor(options)`
- `inferSeedColor(tokens)`

### Tailwind

- `themeToTailwindTheme(input, options?)`

### Runtime

- `DESIGN_SYSTEM_UPDATE_EVENT`
- `buildDesignSystemRuntimePayload(parsed, theme)`
- `patchHtmlDesignSystemPayload(html, payload)`
- `applyDesignSystemRuntimePayloadToDocument(document, payload)`
- `dispatchDesignSystemRuntimeUpdate(window, payload)`

### DESIGN.md 文本

- `DEFAULT_DESIGN_SYSTEM_MARKDOWN`
- `getDefaultDesignSystemMarkdown()`
- `createDesignSystemLintArtifactFromMarkdown(markdown)`
- `parseDesignSystemMarkdown(markdown?)`
- `resolveDesignSystemSourceState({ designMd })`
- `getDesignSystemPreviewParsedSample()`
- `updateDesignSystemMarkdownTheme(markdown, theme)`

仓库开发、测试和构建命令见[开发指南](../../docs/developing-zh_CN.md)。
