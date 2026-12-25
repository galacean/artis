# Agent 创作契约与工作区恢复

[English](agent-workspaces.md) | 简体中文

同一项目的对话共享已保存作品，每个对话各有一份草稿目录。两个窗口打开同一对话时复用同一工作区。接入执行器时，先确认 Agent 写文件的目录和宿主检查的目录一致。

## 一件作品怎样保存

小林让 Agent 做一个带独立样式表的报名页。把入口和 CSS 放在 `output/tour/` 下，在 `works/tour.tsx` 中声明作品。

```tsx
export default <Document id="tour" src="output/tour/index.html" root="output/tour" />;
```

`root` 决定收集范围。页面引用 `./css/site.css` 时，文件应在 `output/tour/css/site.css`。运行 `artis-workspace check` 查看缺失依赖，必要时查 `artis-workspace help components` 或 `artis-workspace help diagnostics`。

检查通过后，工作区固定这一版文件，项目服务复核并保存。以[宿主回执](project-files-zh_CN.md#任务结果如何确认)确认成功。修改网页时沿用 `tour`，布局交给画布命令，避免生成第二张卡片。输入副本放在 `references/`，临时文件放在 `scratch/`。

## 工程源码如何随网页保存

小林的报名页改成了 React 工程。画布要打开编译好的网页，下次对话却需要原始组件才能继续改。只保存网页会丢掉组件，把整个工程交给浏览器又会暴露源码。为此，`works/tour.tsx` 可以分别指定两份文件清单的范围。

```tsx
export default <Document
  id="tour"
  sourceRoot="output/tour"
  root="output/tour/dist"
  src="output/tour/dist/index.html"
/>;
```

- `sourceRoot` 固定为 `output/<作品 ID>`，由该作品独占。恢复清单包含作品声明、源码、配置、锁文件、构建记录和成品。依赖目录、隐藏文件、缓存、日志、常见凭据和源码映射不参与交付。过滤依赖文件名，请勿把密钥放进工程或打进网页。
- `root` 必须是其中的独立产物子目录。`src` 指向其中的 HTML。浏览器只获得该目录的成品。仍要使用相对路径和本地依赖。普通 HTML 不填 `sourceRoot`，保存方式保持不变。
- Agent 在工程内准备依赖，从工作区运行 `artis-workspace build-work tour`。默认执行 `npm run build`，也可以在 `--` 后提供命令。构建在临时副本运行，复用工程的 `node_modules`。只执行可信脚本。这个副本用于保持文件一致性，脚本仍具有当前执行环境的权限。
- [构建工具](../packages/workspace/src/node/build-work.ts)从空产物目录开始，校验入口和依赖，核对输入有没有变化。成功后才替换原产物并写入 `artis-build.json`。记录绑定相对路径和内容摘要，复制工程时仍有效。[编译器](../packages/workspace/src/node/compiler.ts)和项目服务会复核它。只有本地构建成功且收到宿主回执，才能确认项目已更新。
- 源码新增、删除、修改或直接改了生成文件会使记录失效。遇到 `REBUILD_REQUIRED` 时先解决源文件冲突，再重新构建。构建失败保留上一版，未提交草稿仍可能随着工作区丢失。不要用旧产物手写构建记录。
- 复制卡片时保留工程内部目录结构。新会话和检查点恢复会取回工程和对应成品，观看无需安装依赖。需要继续修改时按锁文件重新安装。含构建步骤的作品请通过对话修改源码，避免直接编辑后在下次构建时丢失修改。

例如，两次对话把同一个报名按钮分别改成绿色和蓝色，并且各自完成了构建。同步时只需合并按钮源码。工作区保留本次生成的页面和构建记录，不把另一个版本的脚本混进来。解决冲突后重新执行 `artis-workspace build-work tour`，再确认保存回执。

构建开始前、替换产物前，工具都会核对其他作品的声明和已保存的目录归属。遇到 `FILE_OWNERSHIP_CONFLICT`，先给两件作品分配独立目录。发布期间由 SQLite 独占锁保护同一工程。遇到 `BUILD_BUSY` 等当前发布完成后重试，进程退出时锁会释放，无需删除锁文件。

工作区不会自动安装依赖，也不会因接收、打开或恢复作品而执行工程脚本。只支持静态输出。OpenSandbox 镜像需要安装同一版工作区 CLI，并提供工程使用的构建工具。

## 指令和 Skill

每轮文件任务开始前，宿主调用 `POST /__artis/prepare-agent`。[工作区](../packages/workspace/src/node/scaffold.ts)按内容刷新 `AGENTS.md`。执行器声明 `preparation.workspace.instructionFormat: 'CLAUDE.md'` 时，另写引用 `@AGENTS.md` 的入口。手改这些文件会被覆盖。指令哈希变化时，下轮重建原生会话，项目和聊天记录保留。

宿主在每轮任务开始时选定可用的 Skill。根目录的 `skills/` 提供画布、创作咨询、创建 Skill 插件和创建 Viewer 的指引。UI Design、Media Generation 和 SVG Slides 的 Skill 随插件发布，只有启用后才加入工作区。无文件访问权限的执行器通过 `skill_reference` 读取同一份资料。

`.artis/authoring.d.ts` 声明可创建的作品类型，`.artis/plugins/catalog.json` 为离线检查和帮助命令提供依据。运行 `artis-workspace help plugins` 查看当前可用的类型和示例。关闭插件后，已保存作品的类型仍与原 ID 绑定，无法据此新建同类型作品。程序会更新托管的 `.agents/skills/` 内容并保留用户文件。同名冲突会阻止覆盖。

修改画布指令时同步更新 SDK 的命令元数据和 `packages/app-server/scripts/canvas-examples.json`。修改 UI 工作流动作时同步更新 `packages/plugins/src/ui-design/server/action-registry.ts` 和 `packages/plugins/scripts/skill-references.ts`。分别生成 `commands.json` 和 `actions.json` 后提交。

```sh
pnpm --filter @galacean/artis-agent-sdk build
pnpm --dir packages/app-server skills:generate
pnpm --dir packages/plugins skills:generate
pnpm --dir packages/app-server exec vitest run tests/skill-references.test.ts
```

## 怎样判断工作区协议是否匹配

| 字段 | 含义 |
| --- | --- |
| `/health` 的 `protocolVersion` | 浏览器与 App Service 使用的 API 版本 |
| `/health` 的 `workspaceProtocolVersion` | 宿主要求的工作区版本，本地启动器复用服务时核对 |
| `/__artis/state` 和作品清单中的 `protocolVersion` | 运行中的工作区及候选作品实际采用的版本，须与宿主要求一致 |

用 `artis-workspace --version` 核对安装包，再检查运行中进程的握手。版本缺失或不符时，保留草稿，更新宿主和工作区 CLI 并重启旧进程。新旧版本无法安全协作时，再递增 `WORKSPACE_PROTOCOL_VERSION`。例如，旧版会忽略必需的哈希校验，导致错误接受文件。提示词格式由 `PROMPT_FORMAT_VERSION` 独立管理。

## 会话续接与追问

用户说“继续”时，[宿主](../packages/app-server/src/runtimes/native-session.ts)会核对对话、执行器、提供方、模型、工作目录、最近回复、指令和画布权限。原生会话与上次上下文都能恢复时，才省略旧历史。执行失败、取消、工作区重建或权限变化后，从已保存对话重建。只有本轮成功并完成保存，才登记新的会话和上下文哈希。

- [上下文组装器](../packages/app-server/src/runtimes/agent-prompt.ts)按组比较变化。选中另一个标题后说“改这个”，模型会收到新选区。取消选中时显式清空。播放中的时钟跳动可忽略，暂停后拖动时间轴要发送新位置。当前消息、附件和交互答案始终传递。
- 普通对话发送 `{kind: "agent"}`。UI 设计偏好放在 `task.pluginPreferences["ui-design"]`，问候和咨询仍由通用 Agent 回答。明确继续工作流时发送 `{kind: "plugin", pluginId: "ui-design", action: "resume", input: {workflowId}}`。业务事件使用 `type: "plugin"`，保留版本、摘要和数据。
- 本机 Codex 按线程续接。容器 Codex 仅在旧线程确认丢失且尚未执行时重试一次。agy 按 ACP 握手能力恢复并重传 MCP 连接。OpenAI 兼容接口每次请求携带必要历史和系统指令。

## 同一轮内怎么拿到文件

| 需求 | 读取方式 |
| --- | --- |
| 复用 Logo、生成图或导出件 | 从[项目工具](project-files-zh_CN.md#agent-实际能读什么)获取 `workspacePath`。若 `workspaceError` 表示本地草稿冲突，正式资源仍可下载，无需重新生成 |
| 在另一对话读取已发布 UI | 用 `ui_workflow_read` 查询，再指定 `artifactId` 和 `revision`。入口和依赖放在 `references/ui/<id>/rN/` |
| 用脚本检查截图 | `canvas_render` 默认返回本轮内存引用 `artis-preview:`。指定 `workspaceFile: true` 可请求 `scratch/previews/` 下的 PNG，结束时清理未改动的副本 |

截图用于 `media_generate` 时，服务先把它保存为项目资源。判断模型是否收到截图，需要检查协议中的图片内容，单凭文件路径无法确认。

## 文件冲突通过工具处理

```sh
artis-workspace conflicts
artis-workspace conflicts --file output/tour/index.html
```

比较返回的 `draft` 和 `upstream`，`null` 表示该侧没有文件。将合并内容另存为 `scratch/merged.html`，用本次返回的 `reviewId` 提交。明确接受删除时用 `--delete` 替代 `--from`。

```sh
artis-workspace resolve --review <reviewId> --from scratch/merged.html
```

凭据在 15 分钟后或运行时重启后失效。任一侧又有变化会返回 `CONFLICT_CHANGED`，需重新比较。连续两次冲突、要求相互矛盾、二进制文件或超过 2 MiB 的文本交给用户决定。`merged` 表示已写回草稿，仍需等待正式保存回执。

## 恢复到作品创建之前

如果海报是在“活动初稿”之后创建的，[恢复初稿](project-files-zh_CN.md#恢复判定与并发保护)会从项目中移除海报。下次同步时，未改动的旧副本可清理，作品 ID 可复用。已改动的草稿、声明和依赖保留并标记删除冲突。其他作品仍在使用的文件继续保留。

## 空闲回收和沙箱重建

[空闲计时](../packages/app-server/src/workspaces/runtime-lifecycle.ts)默认 15 分钟，`workspaceIdleMs: 0` 关闭回收。任务、同步、检查或保存进行中会延后回收。停止本地运行时会释放端口和监听器，保留目录。状态查询不会唤醒它。需要文件时，并发请求共用一次启动。

OpenSandbox 确认实例不存在后，才在准备新任务时重建。鉴权失败不触发重建。实例更换会结束原任务并使旧会话失效。新环境恢复已接受的声明、源码和必要依赖，其他材料按需取用。远端执行状态不明时，适配器可用 `workspaces.blockRun` 防止重复启动。

## 数据持久化边界

| 数据 | 保存位置和恢复范围 |
| --- | --- |
| 正式作品、画布、版本、回执和 UI 工作流 | 宿主 `app.sqlite`，和 `objects/` 中的正式字节一起备份。`runs/` 单独保存任务状态和事件 |
| 草稿、候选、冲突、缓存 | 本机 `projects/<projectId>/workspaces/<workspaceId>/` 或容器 `/workspace/<projectId>/<workspaceId>/`。目录丢失时无法保证恢复未提交修改 |
| `.artis/` | 上下文可重建。传输中或冲突中的候选仍需保留。重启后重新签发连接和查看凭据 |

每个数据根由一个宿主写入。诊断模式下可查 `/health` 的 `storage.schemaVersion`。遇到不兼容的开发数据库时，停服、备份整个目录，再用空目录启动。手改版本号不会补齐表结构。恢复检查见[沙箱重建验收](app-service-integration-zh_CN.md#容器重建后的恢复)。
