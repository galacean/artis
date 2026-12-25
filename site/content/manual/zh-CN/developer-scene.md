# 集成 SceneArtis 场景

当输入是 Galacean Effects `JSONScene`，或产品需要在同一实例中切换场景、管理尺寸视图和控制场景级播放时，使用 `SceneArtis`。若业务数据本身是 `ItemSchema[]`，请使用 [Artis 画布接入](../developer-artis/)。

## 最小接入

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountScene (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{ url: scene, views: [{ viewSize: [1080, 1920] }] }],
  }
  try {
    await artis.run(input)
  } catch (error) {
    artis.dispose()
    throw error
  }
  return () => artis.dispose()
}
```

容器必须已挂载且有非零尺寸。远程 URL 由浏览器请求，服务端需允许 CORS；已取得 JSONScene 时直接传对象可避免重复请求。

## 输入与尺寸变体

`run()` 接受一个或多个 source：

```ts
type SceneArtisRunInput = {
  sources: SceneSourceInput[]
  activeSceneId?: string
  typeTable?: ArtisItemTypeTable
  showStandardProduct?: boolean
}

type SceneSourceInput = {
  url: spec.JSONScene | string
  ruler?: Partial<RulerSceneData>
  views?: SceneView[]
}
```

每个 source 产生一个原始场景；每个 `views` 项再产生一个尺寸变体，因此单 source 的场景数量是 `1 + views.length`。`activeSceneId` 未设置时使用第一项。`typeTable` 用于消除 Generator、Card、Effects 等元素类型歧义。`showStandardProduct` 可将首个原始场景标记为只读。

| `SceneView` 字段 | 说明 |
| --- | --- |
| `viewSize` | 画布尺寸 `[width, height]` |
| `safeArea` | 安全区 `[top, bottom, left, right]` |
| `direction` | 尺寸适配方向 `x` 或 `y` |
| `tick` | 构建后调用 `gotoAndStop` 的采样时刻 |
| `ruler` | 当前视图的标尺；缺省为空，不继承原始场景的参考线 |

是否执行 SizeAdapt 重排由 `preferences.sizeAdapt.enabled` 控制，而不是 `run()` 参数。

## 播放、切换与编辑

常用 API：

| API | 用途 |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | 读取当前场景或场景列表的隔离副本 |
| `switchScene(sceneId)` | 串行切换场景并纳入 undo/redo |
| `play(time?)` / `stop(time?)` / `seek(time)` | 播放、停止或定位时间 |
| `setPlaying(playing)` | 设置播放状态；指定时间时先调用 `seek()` |
| `setSafeAreaEnabled(enabled)` | 显示或隐藏安全区 |
| `exportScene*()` | 导出当前、指定或全部 JSONScene 克隆 |
| `recreate()` / `reproduce(input)` | 从当前状态或现场快照重建 |

`switchScene()` 返回 `Promise<SceneSwitchResult>`；等待完成后检查 `result.ok`。场景切换在内部排队执行。`run()` 与 `reproduce()` 不能并发。

通过 `command.execute()` 或 `operations` 修改数据，避免直接写入 Store 或 runtime Player。SceneArtis 会将 Item 编辑结果同步回 JSONScene，撤销和重做也会触发同步。

## 持久化、恢复与释放

`scene.datachange` 的 payload 是 `ArtisData`。使用 `exportSnapshot()` 保存包含标尺的编辑状态，通过 `reproduce()` 恢复；`exportScene*()` 导出不含标尺的播放 JSON。高频保存应防抖、合并或按版本覆盖。

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

在 `run()` 前订阅 `scene.loaded`、`artis.ready`、`artis.error` 和 `renderer.contextlost`。初始化失败或页面卸载时调用 `dispose()` 并清理宿主监听。播放态和只读场景标记不能替代宿主权限校验。

## 接入检查

- `sources` 至少包含一项；远程资源允许 CORS，或直接传 JSON 对象；
- `safeArea` 顺序为 `[top, bottom, left, right]`；
- 使用 Command/Operations 编辑，使用 `exportSnapshot()` 持久化；
- `run()` 与 `reproduce()` 不并发，卸载时释放实例。

完整类型见 [Artis API](../../api/artis/)。
