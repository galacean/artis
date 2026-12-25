# 参考 Studio 构建创意产品

Agent Studio 是仓库 `apps` 中的应用实现，将画布、对话、项目、UI 设计和媒体服务组织到一个工作台。需要完整体验时可运行它；需要嵌入已有产品时，按模块复用和替换。仅需画布或自有 Agent 的产品先看[接入路线](../developer-overview/)。

## 运行参考应用

按[开发指南](https://github.com/galacean/artis/blob/HEAD/docs/developing-zh_CN.md)安装仓库依赖，在根目录运行：

```sh
pnpm dev:agent
```

默认 Web 地址为 `http://localhost:3001/`，daemon 为 `http://127.0.0.1:4000`。先完成 runtime 与模型设置，再配置需要的媒体 Provider。前端单独启动时可通过 `VITE_ARTIS_SERVER_URL` 指向服务。

默认本机数据目录为 `.aa/`；独立开发实例可用 `ARTIS_AGENT_DATA_DIR` 指定新目录，并为 daemon/Web 配置不冲突的端口。不要通过清空已有目录解决 schema 或示例问题。模型 key、生成素材和会话数据不进入 Git。

## 模块地图

以下路径相对仓库根目录；它们是源码导览，不是稳定的公开包入口。

| 模块 | 主要实现 | 宿主替换时保留的职责 |
| --- | --- | --- |
| 产品外壳与项目 | `apps/web/src/app/`、`features/projects/` | 项目/会话归属、导航、加载和错误状态 |
| 对话与交互 | `apps/web/src/features/chat/` | 流式消息、问题卡、提案、任务与回执展示 |
| 画布连接 | `features/canvas/use-artis-canvas-bridge.ts`、`use-canvas-proposals.ts` | Artis 生命周期、上下文、策略、确认和执行结果 |
| 应用契约 | `packages/app-protocol/src/` | REST、SSE、交互、媒体和持久化的前后端一致性 |
| Run 与模型 | `packages/app-server/src/runs/`、`runtimes/`、`providers/` | 调度、运行时、取消、事件顺序和模型调用 |
| 创作咨询 | `packages/app-server/src/creative/` | 需求来源、收集、确认、授权与续跑 |
| UI 与设计规范 | `packages/plugins/src/ui-design/`、`apps/design-systems/` | workflow、artifact 版本、资源和规范引用 |
| 媒体生成 | `packages/app-server/src/media/` | Provider 能力、任务、产物、取消和错误 |
| 协作与存储 | `apps/web/src/features/collaboration/`、`packages/app-server/src/storage/` | Yjs 绑定、共享版本、条件提交与项目数据 |

`@galacean/artis-agent-sdk` 提供 Agent 操作画布的协议与 Bridge。App 与服务端共用 `@galacean/artis-app-protocol`；`@galacean/artis-app-client` 提供浏览器客户端，`@galacean/artis-app-server` 提供可注入执行器与工作区的服务核心。公共包无需内部沙箱 SDK，本地 daemon 与独立 backend 使用同一接口。源码边界与启动方式见[App Service 指南](https://github.com/galacean/artis/blob/HEAD/docs/app-services-zh_CN.md)。

## 一次创作如何流转

1. Web 等待当前画布同步，获取快照与项目画布版本，再提交用户任务。
2. daemon 创建 Run，由 runtime 输出有序事件；Web 通过 SSE 展示消息、任务和工具活动。
3. 需要补充需求时，创作服务保存 brief 与问题，运行暂停等待回答。
4. 回答按当前版本提交；更新 brief 并判断是否进入执行，通过 continuation outbox 衔接后续 Run。
5. 画布提案由 Web 的 Bridge 校验和执行；宿主上报回执，并对共享画布作条件提交。
6. UI/媒体工作流返回产物供预览、复用或添加到画布。生成、挂载、项目保存和导出分别处理。

每一处异步边界都需区分“已执行”和“执行结果未同步”。网络失败后重试事件补放或结果上报，不应默认重新执行生成或画布修改。

## 替换模型运行时

公共接口 `AgentRuntimeAdapter` 可从 `@galacean/artis-app-server/runtime` 导入，定义位于 `packages/app-server/src/runtimes/types.ts`：

| 接口部分 | 用途 |
| --- | --- |
| `descriptor` / `detect()` | 说明身份、能力、可用状态及模型选项 |
| `start(input, sink, context)` | 接收用户消息、上下文和受限运行信息，启动任务 |
| `sink.emit/fail/end` | 输出持久化的事件、错误和终态；等待交互时使用 suspended |
| handle 的结果/上下文入口 | 接收画布上下文、命令、渲染或导出回执 |
| `cancel(handle, reason)` | 取消进程或请求，准确区分停止、失败与暂停 |

现有 OpenAI-compatible 与 Codex CLI 两条路径可作为参考。新增适配需接入能力声明、预算与超时、取消、工具协议及结果回灌，不能只替换一次文本 completion 调用。Provider 返回的模型列表或输入模态也会影响附件能否真正作为视觉输入。

## 扩展创作场景与技能

图片场景由共享创作服务提供。`CreativeScenarioId` 是可扩展字符串，当前内置场景包括 `image` 和 `ui-design`。其他场景由插件注册，插件负责校验字段、解释答案并决定何时继续。宿主负责授权、版本校验、暂停和续跑。UI Design 的业务协议位于 `packages/plugins/src/ui-design/protocol.ts`。

通用 Skill 在 `skills/` 中，官方业务 Skill 随 `packages/plugins` 发布。每轮开始时宿主按当前目录提供工具与指引。用户安装的 Skill 仅携带文本。网页根据插件声明显示模式和阅读器。详见[插件使用手册](../studio-plugins/)。

自定义画布能力则沿[Artis 扩展](../developer-extensions/)和[Canvas Bridge](../canvas-agent/)接入，不必修改创作场景或完整应用协议。

## 接入媒体与 UI 产物

媒体 Provider 按支持的类型和模型能力声明入口，处理请求、结果存储和可访问 URL。参考图、mask、扩图等能力不能只根据“支持图片”推断；不支持的请求应在边界拒绝。外部任务受理和计费不总能随取消回滚，避免不明确的自动重发。

UI workflow 管理原型、视觉稿、设计规范与历史 artifact。产品需要保留：生成结果预览、显式添加到画布、历史版本选择、挂载状态及导出。选择设计规范时绑定具体 revision/hash；仅按名字查询最新规范可能改变已经确认的任务。

资源服务可以替换为自有存储；需要同步适配上传、访问控制、跨域、资源域名策略及导出资源。不要把 daemon 的本地路径当作前端可直接访问的下载地址。

## 保存、协作与恢复

当前画布以 Yjs 状态保存在 SQLite 中，版本元数据与条件提交回执在相应事务中处理；消息、Run 事件和生成资源各有存储。只迁移元素 JSON 不能自动保留项目、交互和任务语义。

替换为服务端数据库或协作服务时，明确共享画布版本、重复消息处理、操作发起端、恢复查询和回执持久化。用户视口和选区应保持独立；其他窗口的编辑不能被当前窗口的旧提案整体覆盖。

SSE 补放按事件序号恢复；待回答问题从持久化状态读取。UI 草稿继续、媒体重新生成、已执行回执补报属于不同恢复操作，分别向用户展示。

## 部署边界与落地检查

当前 daemon 为本机 loopback 工作台设计，包含 Host/Origin、项目路径和短期工具 token 等检查。公开网络部署需要额外实现身份与项目授权、租户隔离、共享资源、密钥管理、任务服务和网络策略。更改监听地址不能直接得到多租户生产服务。

接入后分别验证：普通问答不改图；需要确认的动作不会提前执行；已应用但上报失败的任务不重复执行；过期提案不能覆盖新编辑；刷新后能读取持久化状态；媒体与原型的生成、挂载和导出可分别判断成功。

产品体验步骤见[完整实战](../studio-quickstart/)，设计依据见[架构说明](../developer-ai-native-architecture/)，问题定位见[开发排障](../developer-troubleshooting/)。
