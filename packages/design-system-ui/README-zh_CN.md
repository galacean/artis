# @galacean/design-system-ui

[English](./README.md) | 简体中文

在 React 应用中预览 `DESIGN.md`，调整颜色、字体和圆角，并在 HTML 卡片中查看变化。应用通过回调决定如何保存主题以及何时将修改应用到页面。只需要解析文件或导出主题时，可以直接使用[设计系统工具包](../design-system/README-zh_CN.md)。

## 安装

示例使用 React 和 React DOM 18 或更高版本。请在应用入口引入示例中的样式表。

```sh
pnpm add @galacean/design-system-ui @galacean/design-system
```

## 快速开始

```tsx
import '@galacean/design-system-ui/styles.css'

import { useMemo, useState } from 'react'
import {
  DesignSystemPreview,
  DesignSystemThemePalette,
  createPreviewTheme,
} from '@galacean/design-system-ui'
import {
  parseDesignSystemMarkdown,
} from '@galacean/design-system'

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
        onSave={nextTheme => {
          console.log('save theme', nextTheme)
        }}
        onSaveAndApply={nextTheme => {
          console.log('save and apply theme', nextTheme)
        }}
      />
    </div>
  )
}
```

## 组件

### 接入元素编辑器

了解如何限定 HTML 或 SVG 的可编辑范围、绑定样式、属性和文本，以及如何撤销和保存修改，见[站点元素编辑器接入指南](https://github.com/galacean/artis/blob/HEAD/site/content/manual/zh-CN/developer-element-editor.md)。应用可为 `SchemaElementEditor` 提供自己的字段名称和编辑会话。与界面框架无关的数据模型可从 `@galacean/design-system/element-editor` 引入。

### `DesignSystemPreview`

可以传入 DESIGN.md 原文或已解析的 `ParsedDesignMd`。

Props：

- `designMd: string` 或 `parsed: ParsedDesignMd`
- `theme?: DesignSystemPreviewTheme`
- `className?: string`
- `style?: CSSProperties`

### `DesignSystemThemePalette`

在主题面板中调整主色、配色方案、字体和圆角。需要动态加载字体时，用 `createThemeFontLoadPlan(theme.font)` 获取字体清单，在 `resolveFontStylesheetUrls` 回调中返回字体样式表地址。

Props：

- `theme: DesignSystemPreviewTheme`
- `onThemeChange(theme)`
- `onReset()`
- `onSave?(theme)`
- `onSaveAndApply?(theme)`
- `className?: string`

## 卡片内容工厂

`createDesignSystemCardContent()` 为 DESIGN.md 卡片提供 `render`、`cleanup` 和 `patch` 方法。

通过 `content.render(container)` 挂载内容，通过 `content.patch(data, context)` 应用更新；由应用负责注册、保存和权限控制。

DESIGN.md 卡片可以由同一工厂管理 source state，并通过 `onSourceChange` 同步回宿主：

```ts
import { createDesignSystemCardContent } from '@galacean/design-system-ui'
import { createDefaultDesignSystemSourceState } from '@galacean/design-system'

let source = createDefaultDesignSystemSourceState()
const designCard = createDesignSystemCardContent({
  cardId: 'brand-system',
  source,
  onSourceChange: nextSource => {
    source = nextSource
  },
})
const container = document.createElement('div')
document.body.append(container)
designCard.render(container)
```

## 增量更新 DESIGN.md

`@galacean/design-system` 管理 DESIGN.md 的源文本。用 `createDefaultDesignSystemSourceState()` 创建初始状态，用 `resolveDesignSystemSourceState({ designMd })` 解析完整文档；流式生成时通过 `applyDesignSystemPatchToSourceState()` 更新 YAML 配置或 Markdown 正文，避免校验未完成的 YAML。

```ts
import {
  applyDesignSystemPatchToSourceState,
  createDefaultDesignSystemSourceState,
} from '@galacean/design-system'

let source = createDefaultDesignSystemSourceState()
source = applyDesignSystemPatchToSourceState(source, {
  phase: 'patching',
  markdownBody: '## Components\nButtons use the primary color.',
  markdownBodyMode: 'append',
}) ?? source
```

## Markdown 辅助

`createDesignSystemLintArtifactFromMarkdown()`、`parseDesignSystemMarkdown()` 和 `updateDesignSystemMarkdownTheme()` 分别用于生成检查报告、解析 DESIGN.md 和回写主题。默认文档可从 `getDefaultDesignSystemMarkdown()` 获取。

```ts
import {
  createDesignSystemLintArtifactFromMarkdown,
  parseDesignSystemMarkdown,
  updateDesignSystemMarkdownTheme,
} from '@galacean/design-system'

const markdown = '---\nname: Ocean\n---\n# Ocean\n\n## Typography\nUse sans-serif headings.'
const lint = createDesignSystemLintArtifactFromMarkdown(markdown)
const parsed = parseDesignSystemMarkdown(markdown)
const updatedMarkdown = updateDesignSystemMarkdownTheme(markdown, parsed.theme)
```

## 调整配色和排版

可用的函数包括 `createPreviewTheme()`、`updateThemeSeedColor()`、`updatePreviewPaletteColor()`、`updatePreviewTypographyProfile()` 和 `getGeneratedColorThemeOptions()`。

```ts
import {
  createPreviewTheme,
  updatePreviewPaletteColor,
  updateThemeSeedColor,
} from '@galacean/design-system-ui'

import { parseDesignSystemMarkdown } from '@galacean/design-system'

const parsed = parseDesignSystemMarkdown('---\nname: Ocean\n---\n# Ocean')
const theme = createPreviewTheme(parsed)
const brandedTheme = updateThemeSeedColor(theme, '#1457ff')
const nextTheme = updatePreviewPaletteColor(brandedTheme, 'secondary', '#12a88a')
```

- `useThemePaletteController({ theme, onThemeChange })`
- `useDesignSystemColorDrafts(theme)`
- `useGeneratedColorThemeOptions(theme)`

## 预览 HTML

使用 `resolveHtmlArtifactContent()` 读取 HTML 内容，`prepareHtmlArtifactPreview()` 注入预览基础 URL 与视口样式，或通过 `loadHtmlArtifact()` 加载远程 HTML。JSON 格式使用 `htmlContent` 字段。

```ts
import {
  prepareHtmlArtifactPreview,
  resolveHtmlArtifactContent,
} from '@galacean/design-system-ui'

const rawArtifact = JSON.stringify({ htmlContent: '<main>Hello Artis</main>' })
const baseUrl = 'https://example.org/'
const html = resolveHtmlArtifactContent(rawArtifact)
const previewHtml = prepareHtmlArtifactPreview(html, baseUrl)
```

## API 总览

### React 组件

- `DesignSystemPreview`
- `DesignSystemThemePalette`
- `DesignSystemCardPreview`

### DOM 内容工厂

- `createDesignSystemCardContent(options?)`
- `dispatchDesignSystemCardPreviewUpdate(update)`
- `loadDesignSystemMarkdown(url)`

### Theme UI

- `PALETTE_ROW_META`
- `createPreviewTheme(parsed)`
- `currentGeneratedColorTheme(theme)`
- `updateThemeSeedColor(theme, color)`
- `updatePreviewPaletteColor(theme, colorKey, color)`
- `splitSwatchColors(theme)`
- `colorDraftsFromTheme(theme)`
- `paletteEntries(palette)`
- `isHexColor(value)`
- `getGeneratedColorThemeOptions(theme)`
- `updatePreviewTypographyProfile(theme, profile)`

### HTML

- `loadHtmlArtifact(url)`
- `prepareHtmlArtifactPreview(content, baseUrl?)`
- `resolveHtmlArtifactContent(content)`
- `withHtmlPreviewBase(html, baseUrl)`
- `withHtmlPreviewViewportStyle(html)`

仓库开发、测试和构建命令见[开发指南](../../docs/developing-zh_CN.md)。
