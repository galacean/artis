# 扩展 Artis 与画布交互

优先组合 Artis 的公开 namespace，不直接修改 Store、Player、`GizmoManager.activeGizmos` 或内部 wiring。扩展 ID 应使用业务前缀，例如 `vendor.review.set`，避免覆盖内置 Command、State、Gizmo 和 Config。

## 选择扩展点

| 需求 | 扩展点 | History |
| --- | --- | --- |
| 保存业务元素元数据 | `item.updateExtension` Command | 支持撤销/重做 |
| 添加可撤销业务动作 | `artis.command.registerCommand` | 由 Command 决定 |
| 导入本地图片、视频或 Effect | `ArtisOptions.assetImportProvider` + `asset.import` | 支持撤销/重做 |
| 增加 HTML Card 类型 | `artis.htmlCard.registry.register` | 由 Card 编辑命令决定 |
| 添加工具态或画布交互 | `artis.states` + `artis.gizmos` | State 可隔离 History |
| 增加快捷键 | `artis.keybinding.register` | 取决于绑定的 Command |
| 管理一组可卸载扩展 | 宿主生命周期或 `PluginSystem<Artis>` | 由扩展实现决定 |
| 调整内置工具外观 | `ArtisOptions.gizmoConfigs` | 否 |

新增元素通过扩展 `ArtisItemMap` 并在 `run()` 前调用 `item.registerItemAdapter()` 接入，复用命令与历史流程。

### 编辑器继承契约

自定义编辑器继承 `BaseArtis`，实现 `createStore()` 和 `createInstance()`。自定义 `BaseStore` 实现 `items` 和 `unbind()`。直接使用 `Artis` 或 `SceneArtis` 时，通过公开扩展点组合功能。

复用基类的 `run()` 流程。构造钩子在 `super()` 中执行，此时派生类字段尚未初始化。每个实例需创建独立的 State 对象，覆盖 `prepareGizmo()` 或 `onReady()` 时调用对应的 `super` 方法。

`recreate()` 通过 `createInstance()` 建立同一变体并重新安装实例级扩展。用 `captureRecreationInitializer()` 在释放前捕获编辑数据，用 `disposeVariantResources()` 释放变体自有资源并返回清理 Promise。

## 元数据与 Command

`ItemSchema.extension` 用于保存不属于渲染属性的 JSON-safe 数据。需要进入 History、触发数据同步并回写 SceneArtis JSON 时，使用内置 Command：

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` 合并第一层字段，`replace` 替换完整 extension。不要保存 DOM、函数、循环引用、Player Item 或大体积二进制对象。`operations.setItemExtension()` 和 `deleteItemExtensions()` 是直接写入便利方法，不创建 History。

自定义 Command 应保存执行前快照并实现 `execute()`、`undo()`、`redo()`。执行侧最好封装带类型的业务函数；自定义工厂的参数标注不会自动约束其他文件中的任意字符串 Command ID。避免覆盖内置 ID；自定义 Command 默认记录到诊断轨迹，纯内部技术命令可设 `recordable: false`。`cancelBatch()` 仅取消 History 聚合，不回滚已执行的子命令。

## 本地资源导入

本地 `File` 导入需要在构造期提供 `assetImportProvider`：

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

把 `signal` 传给网络请求，以便取消或实例销毁时终止 I/O。Provider 应返回非空持久 URL，不要把只在当前页面有效的临时 URL 保存为业务资源。Effect 预处理可以返回替换文件、尺寸和 warning。

## HTML Card

Card Type 将持久化的 `cardType` 映射为运行时 HTML，应在创建相应 Card Item 前注册。内容模式包括 `inline`、`dom` 和多文件 `document`。数据变化后使用 `artis.htmlCard.patch()`；没有 patch handler 时调用 `refresh()`。iframe 消息必须校验约定的 `source`；渲染不可信 HTML 时启用 sandbox，并在插入 DOM 前净化内容。

卸载 Card Type 前先确保画布中不再有该类型实例，再调用 `artis.htmlCard.registry.unregister(type)`。

## State 与 Gizmo

用 `options.states` 追加自定义 `BaseState`，用 `defaultState` 指定初始状态 ID。State ID 必须唯一。内置的 `imageCut`、`imageExpand`、`imageMask` 和 `imageTextEdit` 由 `Artis` 提供。

State 管理工具态生命周期，Gizmo 负责绘制、命中和输入。简单扩展可以原子注册 State 和 Gizmo 工厂：

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// 卸载前先切离 bundle 中的状态。
artis.states.activate('move')
registration.dispose()
```

`registerBundle()` 在任一步失败时回滚注册。重复 ID 应显式使用 `replace()`，不要复用有生命周期的 Gizmo 实例。复杂工具可继承 `BaseState` 并实现 `onEnter/onExit/onSuspend/onResume`；临时覆盖用 `push()/pop()`。有关 State/Gizmo 顺序、工具生命周期和 SceneArtis 差异，见 [Artis API](../../api/artis/)。

## 插件生命周期

产品插件在宿主侧组合。插件可声明依赖并实现 `activate/deactivate`；释放时先停用插件，再释放 Artis。只有需要实现新的数据源变体并能维护 Renderer、Item、State、Gizmo、事件、恢复和销毁完整契约时，才考虑继承 `BaseArtis`。

快捷键和冲突处理见[快捷键专题](../developer-keybindings/)；产品级 Gizmo 参数见[GizmoConfig 专题](../developer-gizmo-config/)；事件清理见[事件专题](../developer-events/)。

## 扩展实现注意事项

### 自定义 Command

注册内置 Command ID 时，`registerCommand()` 会按 `CommandRegistry` 校验工厂的参数和具体返回类型。注册自定义 ID 时，通过 `(args: Args) => ...` 或 `CommandFactory<Args, Result>` 标注工厂类型。

自定义 Command 应保存执行前快照并实现 `execute()`、`undo()`、`redo()`。注册后用类型化业务函数包装执行入口：

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

自定义工厂的参数标注不会自动约束其他文件中的任意字符串 Command ID。不要覆盖内置 ID；自定义 Command 默认记录到诊断轨迹，纯内部技术命令可设 `recordable: false`。`cancelBatch()` 仅取消 History 聚合，不会回滚已经执行的子命令。

### 资源导入

本地 File 上传时将 `signal` 传给网络请求，以便取消或实例销毁时终止 I/O。Provider 应返回非空持久 URL，不要把页面级临时 URL 保存为业务资源。Effect 预处理可以返回替换文件、尺寸和 warning。通过 `asset.import` Command 发起并等待完成：

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### State 与 Gizmo 生命周期

State 切换会先构建完整目标 Gizmo 图，成功后才提交旧 State 的 exit 与新 State 的 enter；失败时旧 State/Gizmo 保持可用。`isolated = true` 可为确认/取消型工具建立独立 History 会话。

需要共享 Gizmo 实例、构造依赖或动态创建工具图时可使用 `GizmoTool`；普通扩展优先使用注册图，便于组合、查询消费者和原子卸载。指针被 Gizmo capture 后，运行时会延迟销毁旧集合直到输入序列结束。

## 向 Agent 开放扩展命令

Artis 注册命令与 Agent 授权是两层：先注册可执行、可撤销的命令，再通过 `createArtisCanvasBridge` 的 `agentCommandMetadata` 声明允许 Agent 使用的策略。注册工厂本身不授予 Agent 权限，SDK 生产代码也不读取 Skill 文件。

| Metadata 字段 | 宿主需要定义的内容 |
| --- | --- |
| `agentCallable` | 是否向 Agent 开放 |
| `risk` / `requiresConfirmation` | 风险与确认策略，不接受模型降级 |
| `changesDocument` | 是否修改文档，决定相关执行处理 |
| `argsSchema` | 参数边界，不信任外部 payload |
| `resolveTargetIds` | 所有读取或修改目标，包含嵌套和父子引用 |

能力发现与执行会结合当前注册命令和 metadata，统一检查目标、锁定、只读及资源策略。命令名使用业务前缀，但不能以名字前缀推断权限或写入行为。完整接入见[Canvas Bridge](../canvas-agent/)和[宿主示例](../developer-agent-integration/)。
