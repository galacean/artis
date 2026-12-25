# Artis Agent Studio

[English](./README.md) | 简体中文

Agent Studio 是 Artis 的网页工作台。你可以在同一项目中与 Agent 对话、预览文件、编辑画布。两个窗口打开同一服务的同一项目时会共享画布内容，缩放和选区各自独立。

## 选择连接方式

| 目标 | 入口 |
| --- | --- |
| 在自己的电脑上创作 | [从源码启动 Studio 和本机服务](../../README-zh_CN.md#体验-agent-studio) |
| 已有工作台网址，希望使用本机 Agent | [通过 Connect 配对](../connect/README-zh_CN.md) |
| 让 Codex 在容器里执行任务 | [部署 OpenSandbox 服务](../backend/README-zh_CN.md) |

切换服务会改变你能看到的项目和 Agent。找不到原项目时先检查当前连接。初次使用可跟随[活动网页示例](../../site/content/manual/zh-CN/studio-file-works.md)，更多操作见[用户手册](../../site/content/manual/zh-CN/index.md)。

## 开发与部署

只调试前端时，在仓库根目录运行 `pnpm dev:agent:remote`。项目、文件和任务需要连接一个可用的服务。可配置[开发代理](../../docs/developing-zh_CN.md#agent-子项目)，或由部署方[注入服务地址与登录凭据](../../docs/app-services-zh_CN.md#启动和连接)。静态站点可以使用 [Pages 部署](../../site/README-zh_CN.md#github-pages)并通过 Connect 访问本机项目。

## 品牌与偏好

品牌资源、配色和默认主题在 [product.config.ts](product.config.ts) 中配置，页面标题、图标和界面共用这份配置。

语言和主题适用于当前网站。Agent、模型和对话选择按连接的服务分别保存。

## 本地化

界面支持 14 种语言，包括从右到左排版的阿拉伯语。切换语言会改变新对话的默认语言，已保存的作品保持原样。你可以在消息中指定回复语言。

维护界面翻译时请参阅[本地化术语表](src/shared/i18n/glossary.md)。
