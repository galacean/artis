# Artis 事件与宿主集成

Artis 顶层事件使用 `<domain>.<action>` 命名。`BaseArtisEvents` 是 Artis 与 SceneArtis 的共有契约；普通 Artis 还提供编辑 State 事件。完整 payload 类型见 [Artis API](../../api/artis/)。

## 订阅与清理

需要观察初始化或加载过程的事件应在 `run()` 前绑定；`on()` 和 `off()` 必须使用同一个函数引用。组件卸载时先解除宿主监听，再调用 `dispose()`。实例只负责自身订阅，宿主仍需清理闭包、定时器和持久化队列。

```ts
import type { Artis, ArtisEvents } from '@galacean/artis'

export function bindEditorEvents (artis: Artis): () => void {
  const onSelection = (ids: ArtisEvents['selection.change'][0]): void => {
    updateSelectionPanel(ids)
  }
  const onReady = (): void => hideEditorLoading()

  artis.on('selection.change', onSelection)
  artis.on('artis.ready', onReady)
  return () => {
    artis.off('selection.change', onSelection)
    artis.off('artis.ready', onReady)
  }
}
```

`artis.init` 在构造期间同步触发，调用方拿到实例时通常已经错过；业务初始化完成应监听 `artis.ready`。

## 持久化与局部 UI

`scene.datachange` 在命令同步、异步资源变更及 undo/redo 后触发，拖拽期间可能高频出现。事件携带 `ArtisData`。编辑状态的保存方式见[数据指南](../developer-data/)。

持久化层应防抖、节流或按版本覆盖，不要逐个事件发网络请求。区分局部 UI 更新和整体保存：`item.propertychange` 适合刷新属性面板；`selection.change` / `selection.preselectchange` 更新选区和 hover；`view.transform` 更新缩放与平移状态。

## History、错误与 WebGL 恢复

`history.change` 表示 execute、undo、redo 等历史变化。`item.dragstart`、`item.drag`、`item.dragend` 的 payload 是交互类型字符串，不是 Item ID；选中元素应从 selection API 查询。

`artis.error` 是实际失败并附诊断快照；`artis.warning` 表示系统已降级继续运行，不应合并成同一种错误策略。`renderer.contextlost` 和 `renderer.contextrestored` 通知 WebGL 恢复；恢复事件可包含同步失败列表。启用构造期 `contextRecovery` 时，options 回调适合恢复编排，顶层 renderer 事件适合更新 UI。

| 事件 | Payload | 用途 |
| --- | --- | --- |
| `artis.ready` | 无 | 实例已可交互，在 `run()` 返回前触发 |
| `scene.loaded` | 无 | Player 场景加载完成；SceneArtis 切场景时可重复触发 |
| `scene.datachange` | `ArtisData` | 编辑数据变化 |
| `selection.change` | `string[]` | 业务元素 ID 选区变化 |
| `selection.preselectchange` | `string \| undefined` | 悬停预选变化 |
| `item.propertychange` | `{ id, propertyKeys }` | 已变更元素及字段 |
| `history.change` | `HistoryOperation` | History 状态变化 |
| `renderer.contextlost` | 无 | WebGL context 丢失 |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | context 恢复和同步结果 |
| `artis.error` / `artis.warning` | 诊断信息 | 分别处理失败和可降级问题 |
| `font.loadfailed` | `FontLoadFailedEventInfo` | 字体最终加载失败后的恢复入口 |

`item.errorCreate` 只表示元素创建期资源失败；触发时元素错误态已写入且 loading 仍存在。错误态属于运行时，不保存进 Schema；自定义错误文案会保存。字体 fallback 应重新确认元素仍存在且字体值未变化，再用同一 Command 更新，避免迟到的结果覆盖用户操作。

`item.errorCreate` 和 `font.loadfailed` 可携带可选的 HTTP 状态及资源地址。命令侧还提供 `failure` / `failures`（`CommandFailureInfo`），用于读取失败阶段、分类、关联元素与请求信息。普通媒体失败不一定使 `completion` reject，保存或显示成功前需检查诊断。详见[资源失败排障](../developer-troubleshooting/)。

## Artis 专属事件

普通 Artis 额外提供 State 和图片编辑事件：

| 事件 | Payload | 用途 |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | 编辑 State 切换 |
| `image-cut.change` | `{ box: Box2 }` | 图片裁切像素框变化 |
| `image-expand.change` | `{ box: Box2 }` | 图片扩边像素框变化 |

`source` 是调用 `states.activate/push/pop` 时传入的宿主上下文。初始 State 在构造期间激活，外部通常只能收到实例创建后的后续切换。

SceneArtis 不转发上述顶层 State 事件。只在编写高级 State/Gizmo 扩展时，才需要监听公开 `StateManager`：

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

播放、停止和只读场景切换也可能触发 StateManager 事件。其详细结构见 [Artis API](../../api/artis/)。

## 字体失败恢复

`fontLoadMaxAttempts` 默认是 3 次，包含首次请求。所有尝试失败后才触发 `font.loadfailed`。宿主取得替代 URL 后，可继续执行相同的字体 Command，并等待 `completion`：

```ts
artis.on('font.loadfailed', async info => {
  const item = artis.item.getArtisItem(info.itemId)
  if (item?.type !== ArtisItemType.TEXT ||
      item.property.fontFamily !== info.fontFamily ||
      item.property.fontUrl !== info.fontUrl) return

  const fontUrl = await resolveFallbackFont(info)
  const current = artis.item.getArtisItem(info.itemId)
  if (current?.type !== ArtisItemType.TEXT ||
      current.property.fontFamily !== info.fontFamily ||
      current.property.fontUrl !== info.fontUrl) return

  const command = artis.command.execute('item.setFontFamily', {
    itemId: info.itemId,
    fontFamily: info.fontFamily,
    fontUrl,
  })
  await command.completion
})
```

异步回退完成前重新核对元素和字体值，避免迟到结果覆盖用户后续操作。若使用 `blob:` URL，不要在 undo/redo 仍可能引用时提前 revoke。

## 其他对象上的事件

以下能力不属于 Artis 顶层事件：

- `artis.operations.exporter` 的进度和完成事件；
- `artis.states` 的 `stateChange`、`transitionError` 和注册表事件；
- 自定义 `PluginSystem` 的 `activate/deactivate` 生命周期回调；
- DOM、Effects Player 和自定义 Gizmo 的原生事件。

## Artis 与 SceneArtis 差异

普通 Artis 转发 `state.change`、`image-cut.change` 和 `image-expand.change`。SceneArtis 不转发这些顶层事件；高级 State/Gizmo 扩展可订阅 `sceneArtis.states`。播放、停止、场景加载和数据变化应优先使用对应的公开命名空间和共有事件。

键盘操作与 State/命令绑定见[扩展与交互专题](../developer-extensions/)；完整事件类型见 [Artis API](../../api/artis/)。

## 将事件接入 Agent 上下文

画布事件用于触发宿主上下文和保存队列，Bridge 的 `subscribe()` 提供经过整理的变化信息。发送任务前读取最新 snapshot，执行后处理 receipt；不要把 selection/view 事件当作作品已保存，也不要为每次事件重新启动模型任务。

卸载时先取消在途宿主请求、释放订阅与 Bridge，再销毁 Artis。实例重建后重新绑定，不让旧响应作用于新画布。完整顺序见[自有 Agent 接入](../developer-agent-integration/)。
