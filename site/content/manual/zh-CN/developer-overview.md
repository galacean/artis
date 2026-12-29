# 开发者文档导览

Artis 为 AI Native 创意产品提供可编辑画布，Agent SDK 将画布上下文与受控执行接入 Agent。你可以只使用画布，也可以组合自己的 Agent 或参考 `apps` 构建完整工作台。产品操作见[使用实战](../studio-quickstart/)。

## 先选择接入路线

| 路线 | 引入内容 | 宿主负责什么 | 开始阅读 |
| --- | --- | --- | --- |
| 仅画布 | `@galacean/artis`，按需增加 UI/导出模块 | 容器、业务元素、工具 UI、资源、保存与生命周期 | [集成 Artis](../developer-artis/) |
| 画布 + 自有 Agent | Artis + `@galacean/artis-agent-sdk` | 模型通信、确认 UI、回执、会话和业务去重 | [接入自有 Agent](../developer-agent-integration/) |
| 完整创意应用 | 参考 `apps/web`、`apps/daemon`、`packages/app-protocol` | 产品、运行时、工作流、存储与部署适配 | [参考 Studio 构建产品](../developer-studio-integration/) |

仅画布不需要模型、daemon 或 Studio 项目协议；自有 Agent 也不要求引入 UI/媒体工作流。完整应用模块是源码参考，不是公开 SDK 自动提供的服务。

## 按用途选择包

只嵌入画布时从 `@galacean/artis` 开始。让自己的 Agent 修改画布时，加上 Agent SDK。要保存项目、共享画布或交付文件，再接入 App Service。

| 分组 | 包或命令行工具 | 用途 |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | 在浏览器里编辑画布和动画场景 |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | 让 Agent 读取画布、校验编辑提案并执行命令 |
|  | [`@galacean/export-media`](../../api/export-media/) | 把场景导出为视频、动画或图片 |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | 解析 `DESIGN.md`，生成设计主题 |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | 在 React 中预览和编辑主题 |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | 在 React 中编辑幻灯片和 SVG 元素 |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | 为文档卡片提供 PDF、网页、表格和 3D 模型等阅读器 |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | 对齐客户端与服务端的请求、事件和文件格式 |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | 连接项目服务、订阅事件，用 `/renderer` 挂载文档 |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | 提供项目、协作和任务服务，接入自己的 Agent |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | 声明、检查工作区文件并交付作品，提供 `artis-workspace` 命令 |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | 按需启用 UI 设计、媒体生成和 SVG 幻灯片，注册工具、创作模式和阅读器 |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | 启动本机服务并把网页配对到自己的 Agent |

## 系统关系

Galacean Effects 提供实时渲染和场景运行，Artis 负责元素、交互、命令与历史；Canvas Bridge 读取快照并校验、执行受允许的命令。宿主负责模型、用户决策、项目与持久化。详见[AI Native 创作基础设施架构](../developer-ai-native-architecture/)。

## 建议接入顺序

1. 选择数据模式：业务元素使用 Artis；已有 Effects JSONScene 或场景级动画评估 SceneArtis。
2. 使用非零尺寸容器初始化实例，接入手动编辑、保存和销毁。
3. 需要 Agent 时接 Bridge，先跑读取、校验、确认、执行和回执闭环。
4. 按业务增加生成、咨询、产物、协作与恢复；共享版本和宿主授权需要单独设计。

## 画布与扩展参考

- [集成 Artis 画布](../developer-artis/)与[SceneArtis 场景](../developer-scene/)
- [事件与宿主集成](../developer-events/)与[数据契约](../developer-data/)
- [扩展 Artis](../developer-extensions/)、[快捷键](../developer-keybindings/)与[Gizmo 配置](../developer-gizmo-config/)
- [元素编辑器 UI](../developer-element-editor/)与[开发排障](../developer-troubleshooting/)
- [Canvas Bridge 契约](../canvas-agent/)、[自有 Agent](../developer-agent-integration/)与[完整应用](../developer-studio-integration/)

包导出见 [Artis API](../../api/artis/) 和 [Agent SDK API](../../api/agent-sdk/)。开发命令统一维护在[仓库开发指南](https://github.com/galacean/artis/blob/HEAD/docs/developing-zh_CN.md)，安装版本与 peer dependency 以实际使用的包声明为准。
