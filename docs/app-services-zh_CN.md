# Artis App Service 接入与开源边界

[English](./app-services.md) | 简体中文

面向服务维护者与宿主接入者，说明公共核心、执行器和工作区的职责，以及连接和授权边界。开发命令见[开发指南](developing-zh_CN.md)，回归入口见[测试指南](app-service-integration-zh_CN.md)。

同一套 Artis App 通过统一的 App Service 接口访问项目、对话、任务、协作和资源。Service Host 是承载这些接口的进程：本机使用 daemon，远程环境使用 OpenSandbox 或业务宿主。App 不导入服务端实现或沙箱 SDK。

## 首次打开的欢迎项目

App Server 内置[示例清单](../packages/app-server/src/examples/catalog.json)。第一次在空数据目录打开项目列表时，服务端会在后台从清单指定的地址下载标记为 `initial: true` 的 ZIP。新建项目无需等待。导入完成后，用户可以离线编辑项目或恢复初稿。整个过程无需调用 Agent 或模型。

第一次打开时，可以从三个项目中选一个动手。

| 项目 | 画布怎么分组 | 可以试什么 |
| --- | --- | --- |
| 周末骑行日 | 招募物料、报名页、行前说明会、宣传素材四组并列 | 双击报名页模拟报名，翻看三页骑行指南，播放短片或按响鹈鹕的车铃。报名不会发送数据。 |
| 海上放映会 | 一个组包含电影海报和四步图解 | 双击太阳后拖动它，双击片名改字。海报有自己的 Frame，导出时可以只选海报。 |
| 黑胶试听会 | 唱片包装、试听台和筹备工具三组并列。筹备工具中有两个子组 | 听样曲、转动唱机。每个子组都配有 TXT 和插件包。按需在「设置 → 插件」检查、安装并启用。用 Line counter 打开曲单应显示 3 行，或让 Agent 用 Meeting actions 整理待办。 |

### 本地体验和手动导入

在仓库根目录执行 `pnpm app:up -- --only local`，打开 [Studio](http://localhost:3001/)。本机 daemon、Connect 和远程后端都从 App Server 读取清单。示例无需额外构建或部署到 Pages。

已有项目的数据目录跳过自动导入。使用以下命令查看本地 daemon 的示例清单并创建独立副本，刷新首页即可看到新项目。读取清单只返回当前语言的标题、简介和封面地址，不会下载项目包。

```sh
curl -fsS -H 'Accept-Language: zh-CN' http://127.0.0.1:4000/v1/examples
curl -fsS -X POST -H 'Accept-Language: zh-CN' http://127.0.0.1:4000/v1/examples/weekend-ride/import
```

### 更新示例

[清单](../packages/app-server/src/examples/catalog.json)随 App Server 发布，条目顺序决定展示顺序。`id` 是稳定标识。省略 `initial` 或设为 `false` 时，项目仅供手动导入。`tags` 和 `plugins` 用于标注内容及相关插件，导入不会自动安装或启用插件。

1. 执行 `pnpm examples restore weekend-ride`，把完整项目解包到 `tmp/app-examples/edit/weekend-ride/`。已有编辑目录会保留。新增示例时，在清单中登记 `id`、`initial`、`tags`、`plugins`，并创建同名编辑目录。
2. 修改项目后执行 `pnpm examples pack weekend-ride`，检查图层、文件引用和文案占位符。把输出的 ZIP 和 WebP 封面分别上传到可匿名直接下载的 HTTPS 地址。每次使用新地址，保留旧文件供已发布的客户端使用。
3. 将下方参数替换为项目和封面的实际地址。命令会下载两份文件，核对大小和 SHA-256，从 ZIP 提取多语言标题和简介，验证成功后才更新清单。

```sh
pnpm examples pin weekend-ride https://example.org/weekend-ride.zip https://example.org/weekend-ride.webp
```

提交清单并重新构建 App Server。项目包与封面保留在资源服务上，清单中只保存展示信息、资源地址和项目包校验信息。更新内置清单需要发布新的服务端版本。

### 自定义清单与缓存

需要独立运营示例库的宿主，可以将 `startAppServer` 的 `examplesCatalogUrl` 选项或服务端环境变量 `ARTIS_EXAMPLES_CATALOG_URL` 设为完整清单地址，选项优先。外部清单与内置清单格式相同，使用完整的 HTTPS 下载地址。本机测试允许回环 HTTP 清单和同源资源。配置 `welcomeProjects: false` 关闭初始化与示例接口。

外部清单暂时不可用时，服务端尝试使用同一地址上次成功校验的缓存。首次初始化会记住项目 ID 和语言，失败项在稍后访问首页时重试。已删除的项目不会自动恢复。下载的 ZIP 按大小和 SHA-256 校验后保存在服务数据目录的 `example-cache/` 中。

解包后，项目根目录包含以下内容。

- `cover.webp` 是列表封面。

- `project.json` 保存布局。容器的 `property.children` 按图层顺序列出子元素，子元素的 `parentId` 指回容器。只锁定底图等固定背景，保留可编辑图层的独立 ID。
- `copy.json` 提供简体中文、繁体中文和英文文案，其他语言回退到英文。含文字的截图也按语言选取，例如上手指南的 `{{chat-image}}`。
- `assets/` 保存共享媒体。导入时按内容哈希登记，沿用普通项目的存档和预览规则。

需要继续改稿的作品还要在卡片上声明 `view`，其中 `id` 标识作品，`type` 指定插件视图，`files` 按顺序列出资源。初始化时，宿主将本地化后的文件交给已启用插件的 `importView`。UI Design 保存可修改的原型初版，保留来源为导入，不创建虚构的对话或任务。Slides 通过普通作品编译器保存声明、目录和三页 SVG，整个演示文稿只占一张卡。如果首次导入时宿主缺少对应插件，则用 `asset` 展示独立 HTML 或幻灯片封面。媒体文件和两个插件安装包以普通资源导入，初始化不会发起生成或自动安装。

验证首次打开时请使用单独的空数据目录。打开三张画布后，不做修改时初稿仍应是当前版本。移动贴纸、保存新版，再恢复初稿，检查分组、卡片和资源是否一同恢复。

## 代码结构

```text
apps/web/                         画布与对话界面
apps/daemon/                      本机 Agent、工作区和访问守卫
apps/connect/                     本机服务启动、复用与网页配对
apps/backend/                     OpenSandbox 服务入口
packages/app-protocol/            请求、响应、事件与文档描述
packages/app-client/              HTTP、上传、认证连接与 SSE
packages/app-server/              项目、作品、版本、资源、任务与协作核心
packages/service-host/            宿主注册与本地进程管理
packages/workspace/               JSX 声明、检查、CLI 与工作区协议
packages/plugins/                 官方业务插件、工具、Skill 和网页入口
packages/sandbox-opensandbox/     容器工作区和 Agent 适配
packages/agent-sdk/               Agent 操作画布的协议与 Bridge
packages/app-client/src/renderer/ 文档资源、阅读器选择与挂载
packages/document-renderers/      随应用提供的格式阅读器
```

## 服务依赖边界

以加载项目列表为例，组件调用 `client.getProjects()`。在本机开发时，请求可以发给 daemon。通过 Connect 配对后，同一调用会带上当前连接的路径前缀和授权。组件如果直接请求 `/v1/projects`，在静态网站上就会把请求发给网站本身。

修改连接、接口或宿主依赖时，在仓库根目录运行 `pnpm lint`。ESLint 会指出具体位置，可按下面的分工调整。

| 发现的问题 | 应该改在哪里 |
| --- | --- |
| 写死本机地址，或用主机名和端口拼 URL | 默认端口归各应用维护，地址转换复用 [service-address.ts](../packages/app-protocol/src/service-address.ts) |
| Web 组件读取连接变量、拼接 `client.baseUrl` 或写入 `/v1/` 路由 | 在 [service-connection.ts](../apps/web/src/shared/api/service-connection.ts) 选择连接，在 [AppClient](../packages/app-client/src/client.ts) 封装请求 |
| 共享包通过源码路径或包名导入 daemon 实现 | 把通用逻辑放到共享包，本机能力由 daemon 在注册时注入 |

[ESLint 规则](../eslint.config.mjs)检查 `site/src`、`apps/*/src` 和 `packages/*/src` 中的服务地址。测试用例可以直接写本地地址和接口路径。共享包源码目录里的测试也要遵守依赖方向，不能导入 daemon。

修改发布清单或包依赖时，运行 `node --test scripts/tests/release-packages.test.mjs` 校验发布范围。改了配对或代理路径后，还要用[浏览器验收](app-service-integration-zh_CN.md#功能浏览器验收)确认请求确实到达目标服务。

### 包的使用方式

`artis-connect` 构建时把本机 daemon 编入 CLI。用户安装 CLI 后可以直接配对，开发者仍能在源码中独立调试 daemon。OpenSandbox 适配器随后端部署，本地进程管理工具随仓库使用。需要接入自定义后端时，从 [App Server 的公开入口](../packages/app-server/README-zh_CN.md#扩展入口)导入接口。发布范围见[公开包清单](../scripts/release-packages.mjs)。

## 替换哪些能力

```mermaid
flowchart TB
  App[同一套 App] --> Client[App Client]
  Client --> Local[本机 daemon]
  Client --> Open[OpenSandbox]
  Client --> Other[业务宿主]
  Local --> Core[公共项目服务]
  Open --> Core
  Other --> Core
  Local --> CLI[本机 Agent 与目录]
  Open --> Container[容器 Agent 与目录]
  Other --> Adapter[业务执行器与工作区]
```

Service Host 通过 `configure` 注入 runtime 和工作区 Provider，通过 `accessPolicy` 注入身份与访问规则。runtime 负责 Agent 启动、输出、取消和会话续接；Provider 负责目录、文件、固定 CLI 和工作区连接。两者使用同一工作区。

daemon 注册 Codex App Server、agy 和 OpenAI 兼容 API；OpenSandbox 在容器内执行 Codex。前端按服务返回的能力展示入口，具体账户和执行权限在启动任务时检查。

宿主工具由公共 `createHostToolRegistry` 注册。本地 Codex 使用动态工具，agy 和容器 Codex 使用 HTTP MCP。宿主、执行器和访问策略共用 `ToolTokenStore`；Run token 只允许调用 `POST /v1/mcp`，工具再检查运行、项目和 scope。工具存在不等于每个执行器都已经验收。

画布修改经过浏览器 Bridge 校验、确认和持久化回执；取消后拒绝迟到提交。截图通过各执行器的视觉协议交付，下载使用导出工具。文件任务在最终接受成功后完成，具体规则见[工作区契约](agent-workspaces-zh_CN.md)。

### 任务工具授权

每次启动任务时，项目服务都会签发新的工具凭据，限定本轮可访问的项目、对话和工具。只要任务仍在运行，即使 Agent 连续几小时只在本地生成文件，之后仍可调用工具，无需定期保活。

任务完成、失败、挂起或取消时，项目服务先撤销凭据，再清理资源。对于支持恢复任务的执行器，服务重启后会在恢复任务时重新签发凭据。同一对话开启下一轮任务时，服务按新一轮的权限签发凭据。

工具授权没有独立的超时限制。宿主如需限制执行时长，应在达到上限时取消任务。工作区空闲回收由单独的配置管理。

自定义宿主如需自行签发凭据，请调用 `toolTokens.mint(runId, projectId, conversationId, scopes)`。升级时请移除原来的第三个参数，包括用来占位的 `undefined`。任务结束时调用 `revokeRun(runId)` 撤销授权。

## 服务注册与进程管理

已部署服务只需提供连接。需要由本地启动器管理的宿主，可在 `scripts/dev/host-services.mjs` 中注册，或通过 `--services <module>` 提供外部模块。模块负责配置、进程识别、健康检查和启动。

[进程管理器](../packages/service-host/README-zh_CN.md)合并构建，按依赖顺序启动，复用已核对的实例。失败只清理自己启动的进程。停机前仍需核对目录、入口、启动时间和数据锁。

## 服务地址与端口

端口、环境变量和多 worktree 配置统一见[开发指南](developing-zh_CN.md#服务配置)。这里说明地址在服务连接中的职责。

**一个服务可以有几个不同的地址。** 例如浏览器请求同源的 `/artis-api`，本机代理把请求转发到后端监听端口。容器中的 localhost 指向容器本身，容器回调需要配置从容器能访问的 `ARTIS_BACKEND_PUBLIC_URL`。如果它是 `https://gateway.example/team/artis`，MCP 回调就是 `https://gateway.example/team/artis/v1/mcp`。开发代理始终监听本机回环地址，`--browser-host` 只指定访问时使用的主机名。

`app-protocol` 提供纯 URL 函数，`AppTransport` 负责解析服务前缀并校验请求范围，`AppClient` 提供资源、文档编辑、协作等具体接口。业务组件只传项目和文件标识。开发时本地服务的偏好使用数据目录摘要作为标识，Connect 使用配对返回的持久标识。浏览器按来源隔离存储，换 Web 端口或域名不会把旧来源的浏览器数据搬过来。

## 启动和连接

本地进程的启动、停止、代理配置与排错见[开发指南](developing-zh_CN.md#agent-子项目)；外部宿主可按需注册管理接口。

业务宿主可以在加载 App 前注入连接：

```ts
window.artisService = {
  baseURL: '/artis-api',
  credentials: 'include',
  getAccessToken: async () => session.getAccessToken(),
};
```

普通入口的连接优先级为宿主注入、已配对的 Connect 会话、`VITE_ARTIS_SERVER_URL`、开发默认地址；正式构建未配置时使用当前站点。凭据由宿主会话或令牌回调提供，不放进 `VITE_*` 构建变量。原生图片、视频和 iframe 的鉴权还需支持会话或专用只读资源地址。

主题和语言保存在浏览器的全局偏好中。Agent、模型、当前对话和 UI 设计草稿按服务的 `namespace` 分开保存。切换服务后只读取当前服务的选择。多人协作需要连接同一服务下的同一项目。

清除本地偏好会重置共享显示设置，以及当前服务的 Agent、模型和对话选择，保留其他服务的选择。

## Connect 配对与授权

Connect 是 Local App Service 的启动和配对入口，复用已有的项目服务、工作区和 runtime。静态网站只分发界面，项目与 Agent 留在用户电脑上。

1. CLI 按网站和数据目录启动或复用兼容实例，新服务默认监听随机 loopback 端口。
2. CLI 为指定网站签发一次性邀请，通过 URL fragment 打开 App。网页先移除邀请，再校验协议和来源；本机页面自动连接，公开网站的新邀请需用户授权。
3. 配对后注入统一服务连接，再加载业务 App。项目 API、上传、事件流、协作和资源读取都使用这次连接。

邀请默认 5 分钟有效且只能使用一次；浏览器授权默认 8 小时，服务退出后失效。浏览器保存连接授权和服务稳定身份，不保存 Agent 登录凭据。同一数据目录重启换端口后重新配对，仍可读取原项目。重复运行 CLI 只复用实例，新命令退出不会停止原服务。

JSON API 使用连接令牌；图片、视频和 iframe 使用配对产生的只读资源前缀，仅允许指定读取路由。工作区代理不能将资源读取升级为控制权限，正式 HTML 另使用[固定文档包授权](document-viewers-zh_CN.md#http-网页预览)。断线时保留画面和重连入口，不回退到默认 daemon。文件写入权限由 runtime 控制，Connect 不修改用户的全局 Agent 配置。

`apps/connect` 管理参数、实例和进程，daemon 的 `connect` 模块签发并校验授权，`app-protocol/connect.ts` 定义协议，Web 的 `features/connect` 完成配对与重连。项目保存和任务执行继续由公共 App Server 负责。CLI 使用见 [README](../apps/connect/README-zh_CN.md)，本地调试见[开发指南](developing-zh_CN.md#本地-connect-调试)，连接验收见[测试指南](app-service-integration-zh_CN.md#connect-连接)。

## 为什么同一份作品在不同入口需要相同的工作区版本

启动器复用服务时核对 `/health` 的 `workspaceProtocolVersion`。远端握手检查 `/__artis/state` 的 `protocolVersion`。缺失或不一致时拒绝复用，处理方式见[工作区协议](agent-workspaces-zh_CN.md#怎样判断工作区协议是否匹配)。

同一批作品最多并行传输四件，写入前按提交顺序复核。某件作品冲突时，其他已保存的作品仍然有效。

## 服务连接与 Agent 发现怎样避免重复等待

一个 Agent 的模型列表加载缓慢，不应阻塞其他 Agent。daemon 启动时只注册适配器。首次健康检查或运行器请求触发并行探测，`/health` 立即返回，Web 通过 `/v1/runtimes?background=1` 获取进度。

- 同一服务的并发探测共享请求，结果缓存 30 秒。手动刷新跳过缓存，忽略迟到的旧列表。
- 声明 `modelsOnDemand` 的 agy 只在需要模型列表时请求 `GET /v1/runtimes/agy/models`。查询失败仍可使用 CLI 默认值。
- 发送消息只检查选中的执行器，可复用进行中的探测。启动失败使缓存失效。探测不会调用模型，实际任务仍需账号权限。

### 如何增加一个本地 Agent

例如要支持名为 `foo` 的新 CLI，可以照着 [agy](../apps/daemon/src/runtimes/agy/) 建一个目录，在 [daemon 的注册入口](../apps/daemon/src/runtimes/index.ts) 加入工厂函数。它随 daemon 一起发布，Connect 也能直接使用。远端 App Service 自己决定注册哪些执行器，不会因此去查找服务器上的 `foo` 命令。

- `manifest.ts` 声明稳定的 ID、名称、命令、图标、优先级、工具能力和工作区要求。网页优先保留用户已选的 Agent。没有偏好时按优先级从小到大选择，避免更快返回的 API 供应商抢先成为默认选项。
- `probe.ts` 实现可用性检查。耗时的可选查询放进 `listModels`。单个执行器探测失败只影响自己。
- `index.ts` 实现启动和取消，协议与会话处理留在该目录内。OpenAI 兼容 API 使用[共享服务中的独立模块](../packages/app-server/src/runtimes/openai/)，只有它需要读取供应商配置。
- 图标通过 `descriptor.icon` 提供 HTTPS 图片地址或内嵌图片数据。菜单、设置和聊天头像使用同一份声明，缺失或加载失败显示通用图标。浏览器只为历史头像保留当前服务的名称、类型和图片，不能凭这份记录启动任务。

发现流程的回归入口见[测试指南](app-service-integration-zh_CN.md#功能浏览器验收)。

## 文件如何到达画布

```text
Agent 修改 output/ 与 works/
  → 工作区监听、检查并固定候选
  → 项目服务保存 objects、版本与正式画布
  → 协作通道广播
  → App 读取当前服务的资源
```

工作区 Vite 在文件所在的一端运行，Yjs 留在项目服务与浏览器。App 取得公共代理地址，远程平台和工作区控制凭据留在服务端。网关需要轮询或 JSON 请求封装时由适配器显式启用，授权和作品接受规则保持一致。

## 部署边界

公共核心使用 SQLite、对象仓库和进程内协作房间，需要持久卷与单实例归属；备份数据库和文件时保持一致性。公网部署另需用户和项目权限、配额及实例路由。

本机开发凭据代理用于受控开发。业务宿主应提供自己的身份和项目授权，私有 SDK 与签发逻辑留在独立仓库。

## 服务端插件开关

在应用组装时通过 `plugins` 选择可信的官方模块。每个服务单独保存已安装和启用状态，客户端按 `GET /v1/plugins` 的版本匹配可用入口。停用只影响后续任务。故障回滚、工作流恢复、已发布作品读取与空插件构建见[业务插件说明](../packages/plugins/README-zh_CN.md)。服务中执行的扩展代码只由部署方提供。用户上传的 Skill 包只包含指令文本。
