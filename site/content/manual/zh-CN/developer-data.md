# 数据契约、架构与运行环境

Artis 将业务数据、Command/History、状态化画布交互、Player 投影与场景导出组合为一个实例。宿主负责 UI、权限、上传和网络持久化；Artis 负责编辑会话内的一致性。只读 State 和播放态是交互约束，不是服务端权限边界。

## Artis 与 SceneArtis 的数据真源

| 模式 | 初始化输入 | 编辑态真源 | 持久化出口 |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`、URL 或多 source | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

Artis 适合业务直接维护元素数组；SceneArtis 适合复用 Effects 产物、多场景或多尺寸视图。两种模式都通过 Command 维护 History 和运行时同步，不应同时直接修改 JSONScene、Store 和 Player。

## ID 与写入边界

Artis 同时存在业务 Item ID、Effects runtime Item ID 和 Scene ID。公共 selection、事件、Command 参数和元素 API 面向业务 ID；Player ID 只用于运行时映射，不应持久化。Scene ID 用于 `activeSceneId`、切场景和按场景导出；数组索引仅对当前快照有效。

需要撤销、重做和持久化的修改必须经过 Command：

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

直接改 Store、Player 或对象属性不会自动进入 History。异步资源修改应等待 `completion` 后再提交服务器版本。

## 事件与持久化

- `scene.datachange` 可触发保存，但可能在拖动或异步资源更新期间高频出现；应防抖、节流或按版本合并。
- `item.propertychange` 适合局部刷新属性面板，`selection.change` 适合更新选区 UI。
- `SceneArtis`: `scene.datachange` 的 payload 是 `ArtisData`。使用 `exportSnapshot()` 保存包含标尺的编辑状态，通过 `reproduce()` 恢复；`exportScene*()` 导出不含标尺的播放 JSON。
- `exportScene*()` 返回隔离副本，修改返回值不会污染内部 Store。

## Agent Studio 共享画布边界

Agent Studio 在应用层使用 Yjs 文档同步同一项目的多个画布，并由 daemon 持久化。浏览器绑定将共享元素投影到 Artis；视口、选区和渲染缓存不作为共享编辑状态。撤销追踪本窗口的编辑来源。

daemon 将画布文档、版本及条件提交回执保存在 `app.sqlite`。数据库采用 schema 1，并记录项目与会话标题来源。开发验证使用独立的 `ARTIS_AGENT_DATA_DIR`；部署与存储说明见[daemon 参考](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README-zh_CN.md)。

这是 Agent Studio 的应用集成，不是 Artis 或公开 Canvas Bridge 自动提供的多人同步能力。自建宿主仍需实现传输、持久化、权限和历史策略。Agent Studio 的提案提交会检查保存版本和内容哈希，手动编辑合并不等于可以跳过 Agent 提案校验。

## 生命周期与系统关系

运行时由 `BaseArtis` 组合根装配 Item、Command、History、State、Gizmo、Selection、View、Preferences 和可选 Features。Effects Player 是运行时投影；SceneArtis 在 Command 和 undo/redo 后同步编辑结果回 JSONScene。销毁实例会释放 Player、Gizmo、DOM listener、订阅和 GPU 资源；`dispose()` 后实例不可复用。

业务扩展应依赖包根 API，不依赖 Store、Renderer、Player adapter 或内部 wiring。完整公共类型和成员见 [Artis API](../../api/artis/)。

## 浏览器与资源约束

Artis 依赖现代 ES modules、DOM、Canvas 和 WebGL。构造前容器需已挂载并有非零尺寸；隐藏容器显示后要重新评估布局。浏览器策略或驱动可能导致 WebGL 上下文创建/恢复失败。

远程图片、视频、字体和 JSONScene 必须满足浏览器 CORS 与正确 MIME 类型。宿主应处理资源超时、失败回退、context 丢失恢复、内存压力和实例释放。仓库 Browserslist 是静态 lint 基线，不等于正式兼容承诺；发布前应按目标浏览器、设备、DPR、网络和 WebGL 恢复场景建立真实验证矩阵。

## Agent 与应用数据的边界

公开 Canvas snapshot/proposal/result 是 JSON-safe 传输契约，不等于完整项目数据库。Snapshot 可裁剪，不能作为无损项目备份；保存作品仍使用相应业务数据契约。

Bridge revision、共享画布版本、咨询 brief/interaction 版本与 artifact revision 各有用途。接入时分别处理并发和持久化，不混用一个版本号。见[架构说明](../developer-ai-native-architecture/)与[Studio 数据流](../developer-studio-integration/)。
