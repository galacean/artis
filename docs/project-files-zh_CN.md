# 项目文件与存档

[English](project-files.md) | 简体中文

小林昨天上传了 `Logo.png`，今天在另一个对话里要求“用昨天的 Logo 换掉报名页页头”。两段对话共享项目素材，但草稿各自独立。Agent 需要先找到正确版本，再把所需文件取到当前工作区。

## 文件、卡片和工作区各存什么

[上传接口](../packages/app-server/src/http/project-file-routes.ts) `POST /v1/projects/:id/files?name=…` 保存原文件。画布上传另建 `artis.document` 卡片，聊天上传附在消息上。上传本身不会启动 Agent 或生成 JSX。重试只处理失败项。仅支持单个或批量文件，不会展开压缩包或收集网页依赖。

| 要查什么 | 查哪里 |
| --- | --- |
| 原始字节 | `objects/<哈希前两位>/<完整哈希>`，相同内容共用一份 |
| 文件名和来源 | `app.sqlite` 的 `code_resource_names`。同一内容可有多个名称和来源 |
| 读取权限与使用关系 | `code_resources` 登记项目可读的哈希、类型和大小，`code_resource_claims` 记录仍持有资源的导入或任务 |
| 当前文件及工作区路径 | `code_projects.files_json` 登记清单。`references/<哈希>.png` 是按需交付的副本 |

普通文件上传记作 `file-upload`，媒体上传、生成和保存到项目的导出件分别记作 `uploads`、`generated`、`exports`。截图默认只供当前任务预览。[媒体工具](../packages/plugins/src/media-generation/server/media-tool.ts)把截图用作生成输入时，才将它保存为项目资源并记作 `render`。删除卡片不会立即删除原文件。

## Agent 实际能读什么

[项目工具](../packages/app-server/src/runtimes/project-tools.ts)从当前任务确定项目和对话。查询要求 `project:read`，取文件另需 `project:fetch`。只在历史存档中的内容不会出现在[当前目录](../packages/app-server/src/workspaces/project-catalog.ts)。

1. 用 `resource_list({"query":"Logo","type":"image"})` 找候选，传完整 `reference` 给 `resource_inspect` 核对名称和关联作品。无法确定时请用户选择。
2. 用 `work_list({"query":"signup"})` 和 `work_inspect({"workId":"signup"})` 查已保存的报名页、入口和依赖。画布上已移除的卡片仍可能有已保存的作品。
3. 附件已有 `workspacePath` 时直接读取，否则用 `resource_fetch` 取得副本。`artis-workspace context --inputs` 和 `--works` 只读上次同步的摘要。列表默认每页 10 项，最多 20 项，用 `nextOffset` 继续。

工作区打开或重建时恢复正式声明、源码和必要依赖。其余材料按需交付。相同内容直接复用，遇到已修改的草稿则保留并报告冲突。传输在 `.artis/uploads/` 暂存，复核大小、哈希和原文件版本后才写入。

| 无文件权限时 | 可用内容 |
| --- | --- |
| `resource_fetch` 单次取用 | UTF-8 文本最多 16 KiB。支持视觉输入时可取 PNG、JPEG、WebP 或 GIF，最多 8,000,000 字节 |
| 消息附件 | 支持的图片或合计最多 64 KiB 的 UTF-8 文本。PDF、Office、压缩包和超限文本返回 `ATTACHMENT_READER_UNAVAILABLE` |

文件型 Agent 可直接使用本轮附件的副本。服务重新核对项目归属、类型和大小。附件文字按用户材料处理。浏览器能预览文件不代表模型能读懂它。

## 任务结果如何确认

以宿主发出的 `work_results` 为准。`saved` 和 `removed` 表示项目已确认，`unsaved` 表示候选仍待保存。`invalid`、`conflict`、`failed` 分别表示检查未通过、版本冲突和保存失败。`unknown` 表示无法确认最终状态。

服务按任务和作品收集回执，结束前最多等待 5 秒处理在途保存。最终列表随事件回放，重试产生新任务。停止不会撤销已保存作品，也不会强制保存草稿。复现见[浏览器验收](app-service-integration-zh_CN.md#功能浏览器验收)。

<a id="project-checkpoint-example"></a>

## 为什么存档同时保存文件与画布

小林把报名页卡片从左侧移到右侧，网页文件没变。要恢复原布局，存档必须同时保存文件清单、作品、节点绑定和共享画布。聊天记录、运行进程和未同步草稿不随存档回退。

同一内容可以手动保存为“活动初稿”和“发给小周的版本”，两条记录都能标为当前版本。恢复前若新布局从未保存，服务先自动备份。已有相同内容时直接复用。

<a id="project-checkpoint-contract"></a>

## 恢复判定与并发保护

App Server 串行处理同一项目的画布修改。恢复执行前重新核对当前内容和目标快照。摘要包含文件、作品、显示状态、节点绑定和画布布局，忽略存档名称、时间、修订号和等价的默认值。

- 内容相同返回 `unchanged`，不会重复备份或使任务失效。
- 内容不同则在同一事务中写入必要的备份、文件清单、作品、绑定、画布和恢复记录。失败一起回滚。成功返回 `restored`，项目 `revision` 和 `epoch` 递增，画布内容变化时才递增画布版本。
- 恢复前的文件任务提交时收到 `PROJECT_RESTORED`。项目服务刷新 Agent 上下文，下一轮重新查询作品和材料。各对话在同步时处理[删除冲突](agent-workspaces-zh_CN.md#恢复到作品创建之前)，保留未提交修改。

## 存档接口

所有路径都相对于 `/v1/projects/:projectId/code-checkpoints`。名称去掉首尾空白后为 1 到 120 字。目标缺失或属于其他项目时返回 `CHECKPOINT_MISSING`。

| 操作 | 方法与相对路径 | 契约 |
| --- | --- | --- |
| 列表 | `GET` 集合 | 每条返回 `isCurrent`，相同内容可同时标记 |
| 保存 | `POST` 集合 | 始终新增命名记录 |
| 改名 | `PATCH /:checkpointId` | 保留 ID、内容与创建时间 |
| 删除 | `DELETE /:checkpointId` | 只删除该记录及摘要；用户取消确认时不发送请求 |
| 恢复 | `POST /:checkpointId/restore` | 返回 `restored` 或 `unchanged` |

验证并发恢复、旧任务拒绝和失败回滚，见[存档验收](app-service-integration-zh_CN.md#项目存档)。
