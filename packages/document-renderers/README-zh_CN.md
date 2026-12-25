# @galacean/artis-document-renderers

[English](./README.md) | 简体中文

为 [App Client 文档组件](../app-client/README-zh_CN.md#在浏览器中预览文档)提供文件预览。可以注册全部阅读器，也可以按 `mediaTypes` 筛选。打开相应格式的文件时才会加载阅读器代码。

## 预览文件

示例使用 React 和 React DOM 18+。在 Artis 仓库根目录安装依赖后运行 `pnpm --filter @galacean/artis-document-renderers... build`。在依赖 `@galacean/artis-app-client` 和 `@galacean/artis-document-renderers` 的浏览器应用中，向 `preview` 传入容器、文档描述和获取授权文件地址的函数。关闭预览时调用返回的清理函数。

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

## 格式与要求

| 文件 | 支持范围 |
| --- | --- |
| Markdown、文本、JSON、CSV、TSV | Markdown 排版预览，其余格式按文本显示 |
| PDF | 翻页和缩放。需另行配置 PDF.js，见下文 |
| XLSX | 查看工作表和已保存的公式结果，不重新计算公式 |
| HTML | 支持相对路径资源。多文件网页可由 `previewURL` 返回[固定版本的网页地址](../../docs/document-viewers-zh_CN.md#http-网页预览) |
| GLB、glTF | 旋转、缩放和播放内嵌动画。需要 WebGL，文件总大小上限为 64 MiB。外部贴图和缓冲文件必须列入文档清单 |
| 图片、音频和视频 | PNG、JPEG、WebP、GIF、SVG、MP3、WAV、Ogg、MP4 和 WebM。实际播放取决于浏览器支持的编码 |

不支持的格式（如 DOCX、PPTX、ZIP）会显示原文件下载入口。需要更多格式时可以[注册自定义阅读器](../app-client/README-zh_CN.md#添加-json-阅读器)。编辑 HTML 时应用还需提供 `DocumentEditHost` 负责授权和保存。

## 预览三维模型

首次打开 GLB 或 glTF 时，阅读器才加载 Galacean Effects 和模型插件。内置阅读器直接使用文档清单中的文件，不需要额外配置解码地址。单独使用这个包时请保留默认的 Effects 依赖版本，避免播放器和插件版本不同。glTF 转换代码随包构建，使用方无需安装转换工具。

拖动模型可以旋转，滚轮或双指可缩放，右键拖动可以平移。工具栏可以恢复视角、暂停播放或切换动画。开启系统的“减少动态效果”后，动画默认暂停。每张卡片独立控制，关闭后释放渲染资源。节点名称只在解析时处理，下载的原文件保持不变。

## 使用 Vite 加载 PDF

1. 在 Vite 配置中从 `@galacean/artis-document-renderers/vite` 导入 `pdfAssetsPlugin`，将 `pdfAssetsPlugin()` 加入 `plugins`。
2. 在上方示例中从 `virtual:artis-document-assets` 导入 `pdfWorkerUrl`，改用 `createBuiltinDocumentRenderers({ pdfWorkerUrl, pdfAssetsUrl: '/pdfjs/' })`。部署到子路径时相应调整静态资源地址。
3. TypeScript 项目在环境声明文件中加入 `/// <reference types="@galacean/artis-document-renderers/client" />`。使用其他构建工具时，需自行提供 PDF.js 的 Worker、字体、CMaps 和 WASM 文件。

## 在对话中创建阅读器

在对话中使用 `create-artis-plugin` 生成包含阅读器的 `.artis-plugin.json`，通过“设置 → 插件 → 安装插件”安装并启用。见[阅读器示例](../../skills/create-artis-plugin/references/renderer-only.json)。
