# Artis 业务插件

## 用户怎样使用

打开「设置 → 插件」。这里的开关作用于当前连接的整个 App Service。多人共用同一个服务时，其他人的下一轮任务也会受影响。正在运行的任务可以继续收尾。关闭插件保留作品和工作流数据。

| 场景 | 实际操作 | 预期结果 |
| --- | --- | --- |
| 普通问答 | 启用 UI Design，切换到 UI 设计，输入“你能做什么” | 只出现回答，画布不应产生空卡片 |
| 生成页面 | 让 Agent 制作一个手机报名页 | 支持分块的 Agent 交付第一段有效 HTML 后出现草稿，后续内容在同一张卡片上展开 |
| 暂停与继续 | 在工作流可恢复时点击继续 | 继续处理已有工作流。主动取消和暂停的含义不同，取消后不会自动重跑 |
| 交付后关闭 | 记住页面位置，关闭 UI Design，刷新项目 | 创建入口消失，已发布页面仍能预览与下载 |
| 重新启用 | 回到同一项目 | 已发布卡片沿用原来的身份和位置，开关本身不会发起新的生成请求 |
| 独立媒体生成 | 在「设置 → 媒体生成提供商」配置模型，启用 Media Generation，在普通对话中要求生成图片 | Agent 可以按模型支持的能力直接生成或编辑媒体，输入框不会多出一个创作模式 |
| 关闭独立媒体生成 | 关闭 Media Generation 并重新开始一轮对话 | 新任务不再提供独立生成和重查工具。已完成的媒体仍能打开，卡片上的重新生成入口隐藏。UI Design 仍可使用已配置的模型生成配图 |
| 阅读 Slides | 打开包含按序排列 SVG 页面的作品 | 可以翻页。关闭 SVG Slides 后可下载包含清单和各页 SVG 的 ZIP，重新启用后恢复阅读器 |

普通 HTML、Markdown 和模型继续用 `Document`。需要把一组文件解释成一件业务作品时才给 `Document` 指定 `type`，例如 `slides.deck`。例如一个报告目录有十张 SVG 和一张封面，文件名无法说明封面是否属于正文。适配器把顺序写进清单，画布按清单翻页。普通 Agent 只需按原来的方式交付文件。

## 工作区怎样接入插件

以小林的活动报名页为例。小林要修改原型，聊天里能看到生成进度和修订记录，画布上的页面保持在原来的位置。导出时可以选择单页 HTML，也可以和其他页面一起打包。这些步骤共用同一份业务状态。工作区只负责传入项目、对话、消息和画布能力。

- 完整版由 [workspace-plugins.ts](../../apps/web/src/app/workspace-plugins.ts) 接入 [设计会话](../../apps/web/src/features/plugins/design-session.tsx)。它提供输入框选项、发送后的临时参数清理、消息渲染和选区导出。
- [插件消息处理](src/ui-design/web/chat.ts)按工作流和作品版本合并更新。最终作品到达后，已完成的进度卡退出，避免同一结果重复展示。
- Core 构建改用[只读入口](../../apps/web/src/app/core-workspace-plugins.ts)，保留已发布文件的预览和下载。运行中停用插件时，已有作品和任务回执也需要正常显示。
- 切换插件时，宿主通过工作区接口更新指令、类型和可读配置。只有提供 `hostRootPath` 的本地运行时会在宿主文件系统写入技能。远端执行器通过 MCP 读取当前任务获准使用的技能。容器内的路径只对容器有效。

## 在对话中创作自己的扩展

例如“为会议待办做一个插件，既能提取任务，也能在画布上按清单显示”。Agent 用 `create-artis-plugin` 创建一个 `.artis-plugin.json` 附件。从对话结果或画布卡片点击“安装插件”，核对指令和文件读取范围，选择“仅安装”或“安装并启用”。外部插件可以通过“设置 → 插件”载入。安装包保存在当前服务，所有连接它的浏览器都能使用。阅读器在沙箱中只读取作品入口文件。

[组合示例](../../skills/create-artis-plugin/references/combined.json)同时定义 `contributes.skills` 和 `contributes.renderers`。两者均可独立使用。服务端的 `extension_package` 和安装 API 共用校验规则。目录只列能力和脚本摘要，脚本按需读取。用户通过同一个开关控制整包，关闭后可卸载，文件保留。详见[安装和验收](../../docs/document-viewers-zh_CN.md#制作一个可安装的包)。

## 系统设计

插件可以按需提供阅读器、编辑器和画布操作。参见[文档卡片与插件分工](../../docs/document-viewers-zh_CN.md#哪些事情由画布负责)。

### 为什么关闭 Media Generation 后还能给网页配图

假设你配置了一个图片模型。说“画一张咖啡海报”时，Agent 根据 Media Generation 的 Skill 选择模型，使用 `media_generate` 提交任务。如果已有任务需要查询上游结果，使用 `media_repoll`。点击历史卡片上的“重新生成”时，插件会校验原任务属于当前项目且已完成，再取回原来的提示词、参考图、模型和参数。

说“给咖啡店做一个首页”时，UI Design 自己规划页面。需要原创配图时，先让用户选择生成或使用占位图。选择生成后，工作流程序把图片需求交给宿主的 `MediaService`，等待结果并替换对应位置。这个过程不需要 Agent 额外调用独立生图工具。

两条路径共用一份 Provider 配置、凭据、模型目录、任务队列和项目资源。关闭 Media Generation 只撤下独立对话生成能力。UI Design、画布工具和宿主提供的媒体接口仍可产生模型调用和费用。已有图片、视频和音频的打开、播放和下载不受影响。

### 哪些插件会出现在输入框

随网页构建的插件在 `officialWebPlugins` 中声明 `composerModes`，浏览器按已启用的插件 ID、版本和 API 版本匹配。用户安装的包可以通过 `contributes.composerMode` 声明一个模式，启用后直接从服务目录读取。首页和项目对话框共用同一份模式列表。仅有通用 Agent 时隐藏选择器。关闭选中的插件后，输入框回到普通对话，保留未发送的文字。重新启用不会自动提交消息。

例如安装[会议待办示例](../../skills/create-artis-plugin/references/skill-only.json)，选择 Meeting actions，把输出改成列表，数量改成 3，取消勾选负责人。发送后，Agent 会收到 `pluginPreferences["user-meeting-actions"]` 中的 `format: "list"`、`limit: 3` 和 `owners: false`。服务端提示它读取包内的 `user-meeting-actions--extract`。这些偏好只影响本轮，用户在消息里明确提出的要求优先。下次输入时控件回到当前默认值。

- 每个安装包可以用 `skill` 指定包内一个技能的本地 ID。模式 ID 由宿主按包 ID 生成，避免不同作者的同名模式互相覆盖。
- 在 `controls` 中使用 `configKey` 复用允许 Agent 读取的项目或服务设置。首页使用服务默认值，服务没有设置时使用包内默认值。进入项目后，明确保存过的字段优先，点击该字段的恢复按钮即可重新跟随服务。个人配置不会作为输入参数传给 Agent。
- 只有本次发送需要的选项可以直接写 `key`、`title`、`type` 和 `default`。支持下拉选择、开关、数字输入。为下拉选项按顺序提供 `icons` 即可使用图标菜单。一个模式最多声明 8 个控件。文案支持插件语言表。
- [协议校验](../app-protocol/src/plugin-composer.ts)检查字段、选项和默认值。[服务端](../app-server/src/extension-packages.ts)在启动任务前再次校验提交内容，拒绝缺失、多余和超出范围的参数。插件包不能注入 React 或新增服务端工具。
- [UI Design 的可信入口](src/ui-design/web/composer.tsx)保留了分组、色板和字体预览、设计草稿恢复等交互。宿主传入通用 UI 组件、翻译和项目服务。自定义 React 代码随网页一起构建。

UI Design 注册设计模式和示例。Media Generation 提供两条普通对话示例，SVG Slides 通过普通对话生成演示文稿，提供阅读器和下载。示例、阅读器、Skill 和工具均可独立贡献。选中 UI 设计模式后，用户的普通消息仍按 Agent 任务发送，设计偏好放在 `pluginPreferences` 中。

### 哪些代码可以运行

应用启动时从 `@galacean/artis-plugins/server` 引入 `createOfficialServerPlugins()`，交给 `startAppServer` 的 `plugins` 选项。传入空数组就能运行无业务插件的服务。daemon 与远程 backend 各自在组装时做这件事。Connect 复用 daemon，保留插件包的目录结构，避免 CLI 打包后丢失 Skill 或设计系统。

服务端维护已安装和已启用两份清单，设置写在该服务自己的 SQLite 数据库里。浏览器通过 `GET /v1/plugins` 读取目录，匹配本地部署的 ID、版本和宿主 API 版本。在当前页面切换后立即更新，其他活动窗口在重新获得焦点或下一次轮询时刷新。开关调用 `PUT /v1/plugins/:id`，请求体为 `{"enabled":false}`。接口使用当前服务的访问策略。

静态网站只执行构建时已包含的官方入口。工作区 JSX、上传的文件和第三方 Skill 都没有注册宿主代码的权限。新的官方实现需要重新构建并部署相应的入口。既有第三方 Viewer 仍需自带依赖，并在沙箱中运行。

### 为什么关闭插件后还能打开报名页

草稿属于工作流，正式交付属于项目。发布时插件把正文和依赖写入对象存储，在同一笔数据库事务中提交业务回执与作品清单。清单记录作品 ID、修订号、格式版本、标题、内容指纹、入口和各文件的对象引用。画布保留作品引用和几何信息。

`GET /v1/projects/:projectId/views/:id/revisions/:revision` 可以取得该版本的清单。加上 `file` 查询参数读取清单内的文件。服务按项目、作品、版本和清单中的文件路径查找对象。相同内容可复用同一对象。即使服务重启后没有安装 UI Design，仍能取得完整的 HTML 与样式。恢复插件时无需复制文件或新建卡片。

流式预览和正式交付使用不同路径。草稿先保存再发事件。浏览器用已读序号请求后续块，首次加载、序号不匹配或资源标记需要跨块解析时读取快照。卡片通过独立消息通道把追加内容送入沙箱，保留已渲染节点。正式版本发布后由画布替换同一张卡片的引用。只提供最终 HTML 的生成器不会产生真实的逐块进度。

### Agent 怎样看到变化

服务在每次任务开始时保留这一轮的插件实例。工具目录、托管 Skill、工作区指引和插件上下文取自这份记录。关闭后新任务无法启动对应工作流。正在使用的实例留到旧任务结束，工具调用仍要检查当前授权。能力变化会影响原生会话复用判断。

- `AGENTS.md` 提供触发条件和简短指引，流程细节在工作区的 `.agents/skills`。用户自己安装的 Skill 不应被覆盖。
- `.artis/authoring.d.ts` 告诉编辑器当前可以写什么类型。`.artis/plugins/catalog.json` 给本地检查器和 `artis-workspace help plugins` 使用。交付时服务端会再按受信任目录复核资源。
- 本地 Codex 的动态工具、HTTP MCP、OpenAI 兼容运行时共用工具注册表。UI Design 提供 `ui_workflow_start`、`ui_workflow_read`、`ui_workflow_resume` 和 `ui_workflow_agent_response`。分块与完成是工作流动作。Slides 通过同一注册表提供一个发布工具，已有演示文稿的翻页和下载在浏览器完成。
- 普通发送使用 `kind: 'agent'`，可带插件偏好。明确的修订和恢复使用 `kind: 'plugin'`，包含 `pluginId`、`action` 和 `input`。事件外层保存插件 ID、版本、名称和摘要。读不懂某个业务载荷时仍可显示摘要。

### 关闭、重启和移除分别会发生什么

假设订阅页已经画出标题，按钮还没有生成。管理员此时关闭 UI Design，后续对话就不能启动新的设计工作流。原来那一轮仍可用已有工具提交按钮。宿主在旧任务结束前保留草稿的只读预览接口，项目配置和新建入口立即撤下。发布后，画布继续使用原卡片的位置和大小。

如果有人正在编辑文件，插件关闭时编辑器会保留文字并切到只读。用户可以复制文字，也可以在重新启用后保存。保存仍需校验原文件的哈希值。其他人已经改过同一个文件时，不能覆盖对方的新版。

服务按顺序处理开关操作。它先尝试更新空闲工作区的受管文件，全部成功后再写数据库并公布新目录。中途失败时，已处理的工作区会按原目录恢复，插件设置保持原值。工作区暂时离线导致恢复失败时，宿主会记录错误，下次连接和下一轮任务准备时会再次核对目录。

每轮运行保存当时的插件 ID、声明和 Skill 内容摘要，发生权限收窄时也记录上限。重启后，宿主校验这些信息，只为原任务恢复仍然匹配的能力。工具凭据重新签发。缺少插件或版本变化时，宿主不自动改用新版本，也不重新提交生成。运行进程本身能否接续取决于执行器是否实现 `recover`。未实现时只能从已保存的工作流和草稿继续。

### 如何部署不带官方插件的前端

在 Web 包中执行 `pnpm run build:core`，构建产物位于 `apps/web/dist-core`。该模式会在构建阶段排除官方插件运行代码。如果公共路径仍然直接导入插件实现，构建会报错。编译期的类型检查仍使用仓库中的插件类型声明。要同时停用服务端业务功能，启动服务时传入 `plugins: []`。单独更换网页不会改变其他用户连接的服务端设置。

普通文档沿用自带的阅读器。工作流发布的卡片还会带上 `artisPublished` 引用，里面只有作品 ID、版本和内容指纹。缺少业务阅读器时，网页通过项目的公开作品接口读取文件，在沙箱内展示静态 HTML 或文本，保留下载入口。多文件作品支持 ZIP 下载。双击画布中的卡片后可以操作下载按钮。这个基础预览不运行作品脚本，不提供业务编辑和修订。

### 用一句话制作演示文稿

启用 SVG Slides，在普通对话中输入“做三页中文幻灯片，主题是城市骑行新手指南。第一页封面，第二页图示，第三页清单。用深蓝和荧光绿。” 不需要切换模式。Agent 读一次 `slides` Skill，自己确定版式并画出每页 SVG。默认直接交付。用户明确要求先审大纲、缺少指定的资料或者要求互相矛盾时，才需要暂停。

新作品只需一次 `slides_publish`。短稿直接提交完整 SVG 页数组。长稿可以先保存在工作区的 `scratch/report/svg_final/`。如果另一个工具已经导出一组 SVG，直接提供该目录，无须重新生成。目录限定在当前工作区的 `scratch/`、`output/` 或 `references/` 下。现有本机路径需要先放入工作区。下面的调用会让程序把 2.svg 放在 10.svg 前面。

```json
{"id":"report","title":"季度汇报","directory":"scratch/report/svg_final"}
```

需要自定义页序时用 `order` 列出全部文件名，每个文件出现一次。程序校验每页 XML、画幅比例、内部引用和嵌入图片，拒绝脚本、外链、越界路径和符号链接。当前上限为 96 页，每页 2 MiB，整份 8 MiB。模型和执行器可能另有单次调用大小限制。发布前不会自动截图判断排版好坏。

插件负责生成 `output/report/deck.json`、`output/report/svg_final/` 和 `works/report.tsx`。宿主按照普通文件作品的权限、路径和版本规则校验并返回保存回执。修改时保留 ID，用 `work_inspect` 返回的版本作为 `expectedVersion`，提交完整页面。重复提交相同内容不会再创建卡片，旧版本和本地修改会触发冲突保护。

双击卡片，使用方向键、Page Up、Page Down、Home 和 End 浏览。点击全屏按钮进入放映。选中卡片，从工具栏或右键菜单导出 PPTX。浏览器会生成每页一张高清图片的 PowerPoint 文件，文字和图形不能单独编辑。ZIP 包保留 SVG 源文件与顺序清单。关闭插件仍能下载源文件包。导出按用户点击触发，生成和首次预览不等待打包。

### 代码位置与边界

| 位置 | 负责的部分 |
| --- | --- |
| `packages/app-server/src/plugin-host.ts` | 目录、开关、运行实例、工具注册和释放 |
| `packages/app-server/src/published-views.ts` | 正式版本和资源读取 |
| `packages/app-server/src/media` | 宿主媒体服务、模型与凭据配置、任务执行与存储 |
| `packages/plugins/src/media-generation` | 独立媒体创作 Skill、模型工具、参考图检查和重新生成 |
| `packages/plugins/src/slides` | Skill、SVG 校验、发布适配、翻页和 PPTX 导出 |
| `packages/plugins/src/web.ts` | 官方网页插件的模式、示例、阅读器声明 |
| `packages/plugins/src/ui-design/server` | 工作流、动作、设计规范、咨询会话绑定、工具、路由 |
| `packages/plugins/src/ui-design/web` | 设计请求、设备和设计规范选择、工作流消息、质量报告、画布卡片、增量预览和导出 |
| `packages/plugins/src/ui-design/skills` | UI 设计的工作区 Skill 与参考资料 |
| `apps/web/src/shared/plugin-provider.tsx` | 浏览器能力匹配、启停、阅读器挂载 |

UI 设计的请求、质量报告和字段校验在 `packages/plugins/src/ui-design/protocol.ts` 和 `server/scenario.ts`。共享协议识别通用任务、作品和事件，保留插件原始数据。插件校验自己的业务字段。输入框接收模式控件与待恢复提示，画布通过 `CanvasContribution` 加载内容、注册卡片和过滤临时草稿。应用组装层仍负责把这些入口接到具体的菜单、消息和工具栏。

## 本地验收

在仓库根目录使用 Node 24。先构建，再启动本地预览。

```sh
pnpm --filter @galacean/artis-agent-daemon... --filter @galacean/artis-agent-web... build
pnpm --dir apps/web exec vite preview --host 127.0.0.1 --port 48179 --strictPort
```

在另一个终端运行浏览器验收。脚本临时创建独立的 App Service 与项目，使用受控运行时，不消耗模型额度。

```sh
ARTIS_BROWSER_CHANNEL=chrome pnpm accept ui-intent --web http://127.0.0.1:48179 --report /tmp/artis-plugin-accept/report.json
pnpm --dir packages/app-server exec vitest run remote-canvas-mcp plugin-lifecycle
pnpm --dir packages/plugins exec vitest run
ARTIS_BROWSER_CHANNEL=chrome pnpm accept slides --web http://127.0.0.1:48179/
```

浏览器验收检查插件开关、模式切换、未发送文字、普通对话、暂停、继续、取消、增量更新、卡片位置与禁用后重载。服务端集成测试进一步验证空插件重启、跨项目文件隔离、MCP 工具和工作区指引。真实模型是否按指引选用工具仍需结合相应执行器验证。

要同时验收没有官方插件的网页，保留上面的预览服务，另起一个终端执行下列命令。

```sh
pnpm --dir apps/web run build:core
pnpm --dir apps/web exec vite preview --mode core --outDir dist-core --port 48180 --host 127.0.0.1 --strictPort
```

再运行跨版本验收。脚本在完整版发布一个订阅页，随后用精简版打开同一个项目，核对正文并点击 ZIP 下载。

```sh
ARTIS_BROWSER_CHANNEL=chrome pnpm accept ui-intent --web http://127.0.0.1:48179/ --core-web http://127.0.0.1:48180/ --report /tmp/artis-plugin-accept/report.json
```
