<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./apps/web/public/brand/artis-logo-dark.svg">
    <img alt="Artis" src="./apps/web/public/brand/artis-logo.svg" width="244">
  </picture>
</h1>

[English](./README.md) | 简体中文

Artis 是一套开源 Web 画布 SDK。你可以把可编辑的海报、白板或动画场景嵌入自己的产品，也可以直接使用 Agent Studio，在同一块画布上与 AI 一起创作。

- 想用自己的 Agent 创建作品，从[体验 Agent Studio](#体验-agent-studio)开始。
- 想在已有应用里加入画布，直接看[接入自己的产品](#接入自己的产品)。
- 只想试用画布工具，可运行[画布演示](./web-packages/artis/README-zh_CN.md)，无需安装 Agent。

## 名称由来

**Artis** 源自 *artisan*（工匠），也暗含 `Art is`，以简洁有力的名字传递品质感与手工匠心。

## 为什么选择 Artis

- **让 AI 操作真实画布。** 文字、图片、视频和动效以结构化元素或 Galacean Effects 场景呈现，Agent 可以读取画布、提出编辑并和用户一起继续修改，而不是只能生成不可编辑的结果。
- **保留用户对执行的控制。** Agent SDK 提供画布快照、schema 校验、版本检查和受控执行；产品可以展示提议、要求确认，并沿用画布撤销历史。
- **适配不同 Agent 架构。** 浏览器画布、Agent bridge、模型 runtime、会话管理和确认界面可以分别选型，不绑定特定模型服务，也便于接入已有 Agent。
- **覆盖创作与交付链路。** 可组合视频和图片导出、DESIGN.md 主题工具、PPT 编辑、文档阅读器以及项目协作和文件交付能力，按产品需求构建完整工作台。

## 适用场景

- AI 海报、社交媒体素材、广告和品牌视觉编辑器
- 可用自然语言继续修改的白板、卡片和图文排版工具
- 基于 Galacean Effects 的动画、动效和多尺寸场景编辑器
- 能保存项目、共享画布并交付网页、文档或媒体作品的 Agent Studio
- 需要展示编辑提议、由用户确认后再执行 Agent 操作的创意工作台

## 体验 Agent Studio

![Artis Agent Studio 创作页中的「海上放映会」海报、图层面板和 Agent 对话](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/bXSRRahh-MoAAAAAX_AAAAgADuimAQFr/original)

准备 Node.js 24+、pnpm 10+ 和一个已登录的本机 Agent。下面以 Codex 为例。在仓库根目录运行以下命令，保持终端运行。

```sh
pnpm install --frozen-lockfile
pnpm app:up -- --only local
```

在[本机工作台](http://localhost:3001/)用 Codex 试做一件可继续修改的作品。

> 做一个读书会报名页，包含活动时间、地点和报名按钮。把网页放到画布上。

保存后再说“把活动时间改成周六下午三点”，确认原卡片更新。生成网页需要有文件权限的 Agent。普通模型 API 支持对话和画布操作。

本机项目默认保存在仓库的 `.aa/` 下。按 Ctrl+C 停止本次启动的服务，重新启动后可继续编辑。Agent 可能把提示词和相关内容发给所选模型服务，并使用你的账户额度。

[工作台手册](./site/content/manual/zh-CN/index.md) · [制作活动网页](./site/content/manual/zh-CN/studio-file-works.md) · [用 Connect 配对网页](./apps/connect/README-zh_CN.md) · [在 OpenSandbox 中运行](./apps/backend/README-zh_CN.md)

## 接入自己的产品

在使用打包工具的 Web 项目中安装画布 SDK。浏览器需要支持 DOM、Canvas 和 WebGL。

```sh
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

在页面加载后运行下面的模块代码。画布中会出现一个可选中、拖动和编辑的文本元素。

```ts
import { Artis, ArtisItemType } from '@galacean/artis'

const container = document.createElement('div')
container.style.cssText = 'position:relative;width:100%;height:400px;overflow:hidden'
document.body.append(container)

const canvas = new Artis(container, { enableHistory: true })
await canvas.run({
  items: [{
    id: 'title',
    name: 'Title',
    type: ArtisItemType.TEXT,
    property: {
      position: [80, 64], width: 320, text: 'Hello Artis',
      fontFamily: 'sans-serif', fontSize: 40, lineHeight: 48,
      color: [0, 0, 0, 1],
    },
  }],
})
```

卸载页面组件时调用 `canvas.dispose()`。加载 Galacean Effects 动画场景请使用 [SceneArtis](./packages/artis/README-zh_CN.md#sceneartis-最小接入)。要让 Agent 读取画布并提出修改，按 [Agent SDK 指南](./packages/agent-sdk/README-zh_CN.md)接入校验和用户确认。

## 项目模块

只嵌入画布时从 `@galacean/artis` 开始。让自己的 Agent 修改画布时，加上 Agent SDK。要保存项目、共享画布或交付文件，再接入 App Service。

| 分组 | 包或命令行工具 | 用途 |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](./packages/artis/README-zh_CN.md) | 在浏览器里编辑画布和动画场景 |
|  | [`@galacean/artis-agent-sdk`](./packages/agent-sdk/README-zh_CN.md) | 让 Agent 读取画布、校验编辑提案并执行命令 |
|  | [`@galacean/export-media`](./packages/export-media/README-zh_CN.md) | 把场景导出为视频、动画或图片 |
| `design-sdk` | [`@galacean/design-system`](./packages/design-system/README-zh_CN.md) | 解析 `DESIGN.md`，生成设计主题 |
|  | [`@galacean/design-system-ui`](./packages/design-system-ui/README-zh_CN.md) | 在 React 中预览和编辑主题 |
|  | [`@galacean/ppt-editor`](./packages/ppt-editor/README-zh_CN.md) | 在 React 中编辑幻灯片和 SVG 元素 |
| `document-sdk` | [`@galacean/artis-document-renderers`](./packages/document-renderers/README-zh_CN.md) | 为文档卡片提供 PDF、网页、表格和 3D 模型等阅读器 |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](./packages/app-protocol/README-zh_CN.md) | 对齐客户端与服务端的请求、事件和文件格式 |
|  | [`@galacean/artis-app-client`](./packages/app-client/README-zh_CN.md) | 连接项目服务、订阅事件，用 `/renderer` 挂载文档 |
|  | [`@galacean/artis-app-server`](./packages/app-server/README-zh_CN.md) | 提供项目、协作和任务服务，接入自己的 Agent |
|  | [`@galacean/artis-workspace`](./packages/workspace/README-zh_CN.md) | 声明、检查工作区文件并交付作品，提供 `artis-workspace` 命令 |
|  | [`@galacean/artis-plugins`](./packages/plugins/README-zh_CN.md) | 按需启用 UI 设计、媒体生成和 SVG 幻灯片，注册工具、创作模式和阅读器 |
| `cli` | [`@galacean/artis-connect`](./apps/connect/README-zh_CN.md) | 启动本机服务并把网页配对到自己的 Agent |

例如，给报名页添加 PDF 预览时，App Client 的 [`/renderer`](./packages/app-client/README-zh_CN.md#在浏览器中预览文档) 负责挂载，Document Renderers 提供 PDF 阅读器。只想用本机 Agent 创作时，Connect 已包含 [daemon](./apps/daemon/README-zh_CN.md)，无需单独安装服务端。

[服务架构与扩展](./docs/app-services-zh_CN.md) · [包版本管理](./docs/developing-zh_CN.md#包版本管理) · [主题编辑示例](./web-packages/design-system/README-zh_CN.md)

## 开发与贡献

[开发指南](./docs/developing-zh_CN.md)按任务介绍本地开发环境和[提交前的检查](./docs/developing-zh_CN.md#校验)。涉及 Agent 或服务连接的改动，参照 [App Service 测试指南](./docs/app-service-integration-zh_CN.md)选择回归场景。网站与 App 联合部署见 [Pages 指南](./site/README-zh_CN.md#github-pages)。

[参与贡献](./CONTRIBUTING-zh_CN.md) · [反馈安全问题](./SECURITY-zh_CN.md) · [许可证](./LICENSE)
