# Artis 开发排障

先确认实例生命周期有效，再根据症状和事件定位问题。涉及浏览器资源和宿主权限时，问题可能不在 Artis 本身。

## 快速检查

1. 容器已挂载，构造时有非零宽高。
2. 只从 `@galacean/artis` 包根导入公共 API。
3. 不并发调用 `run()` / `reproduce()`，并等待 Promise 或 Command `completion`。
4. 资源 URL 可从当前页面跨域访问，格式和 MIME 类型正确。
5. 路由切换或卸载时调用 `dispose()` 并解绑宿主监听。

## 容器尺寸异常

Artis 在初始化时读取容器尺寸。容器未挂载、父级尚未布局、处于 `display: none` 或父级高度未定义时，可能得到 0 尺寸。

- 在构造前检查 `container.getBoundingClientRect()`。
- 确认父级有确定宽高；隐藏面板显示后重新评估视口。
- 通过公开视口 API 调整布局，不要改 Player 内部对象。

## 加载卡住或场景切换失败

一个实例只应有一个进行中的加载或恢复流程；不要在上次 `run()`、`reproduce()` 尚未结束时再次调用。SceneArtis 切换时检查 `switchScene()` 结果及 `scene.loaded` / `artis.error` 事件。不要继续修改半完成的 Player。

## 图片、视频、字体或 JSONScene 加载失败

在浏览器 Network 面板确认请求状态、重定向后的 CORS、资源 MIME 类型、字体格式，以及 JSONScene 的 `dataPath` / resource-pool 引用。记录最后一个成功版本，避免失败的中间状态覆盖服务器数据。

## Command 完成但资源仍报错

`completion` 的 resolve 不一定代表每个资源加载成功。例如 `item.create` 的普通媒体失败保留 resolve 语义，Frame 内嵌场景构建失败则仍可能 reject。等待完成后检查命令的 `failure` / `failures`；提前 reject 的批量任务中，其余资源可能尚未结束。

详情可包含 `code`、`stage`、`itemId`、`assetType` 及可选的 `status`、`statusText`、`resourceUrl`、`requestUrl`。用它们区分 HTTP 错误、原始资源地址和实际请求地址；不要仅根据 Promise 状态认定导入成功。元素创建期还可监听 `item.errorCreate`，见[事件专题](../developer-events/)。

## Undo/Redo 未生效

持久化写入须经 `artis.command.execute()` 或 Command-backed `artis.operations`。直接写 Store、Player、Item 或运行时对象不会自动进入 History。批量操作使用现有 batch/Command 机制，并等待异步资源完成后再保存。

## HTML Card 交互或截图问题

确认 Card Type 已注册，宿主没有覆盖 overlay 的 `pointer-events`、`z-index` 或 `transform`，清理函数在重渲染和 `dispose()` 时运行。截图前等待对应的渲染/捕获 Promise；不要直接移动内部 overlay 节点。

## WebGL Context 丢失

监听 `renderer.contextlost` 和 `renderer.contextrestored`，丢失期间暂停依赖 Player 的写操作并显示恢复状态。若调用 `await artis.recreate()`，用返回的新实例替换旧引用并重新绑定宿主监听。旧实例 `dispose()` 后不可继续使用。

## 提交可复现信息

报告时提供 Artis/Effects/Gizmo/浏览器版本、Artis 或 SceneArtis 模式、容器尺寸、资源 URL 类型、相关事件顺序和最后一个成功操作。附最小的脱敏 `ItemSchema` / JSONScene；不要上传完整业务素材或访问令牌。

## Agent 与工作流接入排查

| 现象 | 优先检查 |
| --- | --- |
| 命令已注册但 Agent 看不到 | metadata 的 `agentCallable`、注册命令与能力交集 |
| 提案有效但没有执行 | 宿主是否等待确认、是否调用 execute，以及当前会话绑定 |
| 执行时过期 | 确认期间的新编辑、共享版本变化，重新读取上下文 |
| 画布已变但 Agent 仍等待 | receipt 是否持久化、结果是否上报；不要先重做操作 |
| 媒体或 UI 不可用 | 独立 Provider、模型能力、授权、workflow 与 artifact 状态 |
| 刷新后问题/结果丢失 | 持久化状态读取、事件补放与 continuation/outbox |

诊断记录使用 proposal/run 等关联信息，排除密钥、令牌和用户敏感内容。SDK 与 Studio 的责任划分见[架构](../developer-ai-native-architecture/)，完整应用导览见[Studio 接入](../developer-studio-integration/)。
