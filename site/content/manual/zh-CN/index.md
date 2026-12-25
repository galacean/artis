# Artis 使用手册

Artis 将实时画布编辑能力带入创作流程，也可以与 Agent 和 AI Native 应用结合。本手册面向使用这些能力进行创作的用户，帮助你找到适合当前任务的产品入口和阅读路径。

在 Agent Studio 中，项目和文件保存在当前连接的服务里。首页的示例对话由脚本播放。想用自己的 Agent 完成一次真实修改，可从 [Artis Connect](./artis-connect/) 开始。

## Artis 能做什么

- **编辑画面**：在画布中组织文字、图片、视频和其他元素，调整布局、层级与视口。
- **与 Agent 协作**：让 Agent 基于当前画布理解任务、提出修改建议，按宿主策略自动执行或等待你审核确认。
- **使用 AI Native 工作台**：在 Agent Studio 中管理项目、进行对话、生成 UI 原型或视觉稿，并创建和复用媒体素材。
- **集成与扩展**：需要把画布或 Agent 能力接入自己的产品时，查看独立的[开发者文档](./developer-overview/)。

## 根据目标开始

| 你想做什么 | 建议阅读 | 你会了解 |
| --- | --- | --- |
| 先了解 Artis 及适用环境 | [开始使用](./getting-started/) · [适用环境与阅读路径](./product-environments/) | Artis、Agent Studio 与集成型产品的区别 |
| 熟悉画布并编辑元素 | [Artis 画布能力](./canvas/) · [画布编辑](./canvas-editing/) · [视口、历史与快捷操作](./canvas-viewport/) | 画布模式，以及编辑、视口、场景等子主题 |
| 让 Agent 协助修改指定元素 | [Artis 与 Agent 融合](./agent-collaboration/) · [审阅与应用修改](./agent-proposals/) | 上下文、提案审阅、应用和确认边界 |
| 使用工作台完成创作 | [Artis AI Native 应用](./ai-native-apps/) · [插件、幻灯片与自定义 Skill](./studio-plugins/) | 项目、对话、设计、媒体和可选插件 |
| 制作可继续修改的报名网页 | [活动网页实战](./studio-file-works/) · [存档与导出](./studio-delivery/) | 文件访问、同步、存档、冲突、恢复和导出 |
| 制作海报和交互原型 | [从创意到交付](./studio-quickstart/) · [创作咨询](./studio-creative/) · [UI 设计](./studio-ui-design/) | 咨询、设计系统、生成和交付 |
| 配置工作台和共享画布 | [服务与项目](./studio-workspace/) · [多窗口协作](./studio-collaboration/) | 本地或远程服务、共享项目状态和个人设置 |
| 遇到问题或想查术语 | [常见问题](./faq/) · [术语表](./glossary/) | 在一篇 FAQ 中按工作环节排查，或查找产品概念 |
| 把 Artis 接入自己的产品 | [开发者指南](./developer-overview/) · [API 参考](../api/) | 仅画布、自有 Agent 或完整工作台三条接入路线 |

## 多窗口与个性化设置

使用 Agent Studio 时，可通过[多窗口画布协作](./studio-collaboration/)同步同一项目，并在[工作台设置](./studio-workspace/)中调整界面语言、明暗主题和任务通知。

## 推荐阅读路径

1. **初次使用**：[开始使用](./getting-started/) → [Artis 画布](./canvas/) → [视口、历史与快捷操作](./canvas-viewport/)。先了解当前产品开放了哪些能力，再熟悉画布操作。
2. **Agent 辅助创作**：[Artis 与 Agent 融合](./agent-collaboration/) → [Artis AI Native 应用](./ai-native-apps/) → [常见问题](./faq/)。每篇概览页均列出可单独阅读的主题。
3. **排查使用问题**：从[常见问题](./faq/)开始。按画布、Agent、服务配置、生成、保存或导出环节定位问题；必要时再返回相关操作章节。
4. **集成或扩展 Artis**：进入独立的[开发者文档](./developer-overview/)，再查阅 Artis、SceneArtis、Canvas Bridge 和 [API 参考](../api/)。

## 阅读前需要了解

- Artis 是运行在浏览器中的画布编辑运行时，底层由 Galacean Effects 提供实时渲染和场景运行能力。创作者通过宿主产品界面操作，运行时处理场景数据。集成与场景数据格式见开发者文档。
- Artis、Agent SDK 和 Agent Studio 属于不同层次。SDK 提供受控的画布协作接口；Agent Studio 将对话、画布编辑、设计和媒体工作流放在同一应用中。
- 公开站点的画布用于功能演示，不等同于完整的 Agent Studio 编辑器，也不代表所有集成产品的界面。
- 集成方可以配置各自的画布工具和元素类型。保存、恢复和导出行为取决于宿主产品实现，请按该产品的界面和提示操作。

## 产品环境说明

Artis 可以嵌入其他创作产品。Agent Studio 是仓库 `apps` 目录中的 AI Native 创作工作台，包含浏览器界面，可连接本地或远程 App Service。项目和文件保存在当前连接的服务中；切换服务不会自动迁移项目。连接方式见[工作台、服务与项目](./studio-workspace/)。

Agent 与媒体生成服务分别配置。可用模型和生成任务取决于配置的服务商、模型及其支持的能力。其他集成产品使用各自的服务和数据保存方式，详见[适用环境与阅读路径](./product-environments/)。

## 从一条完整任务开始

想生成并持续修改网页等文件作品，先读[活动网页实战](./studio-file-works/)；想体验海报和交互原型流程，跟随[从创意到可交付作品](./studio-quickstart/)，再按需要查看[创作咨询与确认](./studio-creative/)、[UI 原型与规范](./studio-ui-design/)。开发者从[三条接入路线](./developer-overview/)选择仅画布、自有 Agent 或完整工作台。
