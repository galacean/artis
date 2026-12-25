# 整合 SceneArtis 場景

當輸入是 Galacean Effects `JSONScene`，或產品需要在同一例項中切換場景、管理尺寸檢視和控制場景級播放時，使用 `SceneArtis`。若業務資料本身是 `ItemSchema[]`，請使用 [Artis 畫布接入](../developer-artis/)。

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

容器必須已掛載且有非零尺寸。遠端 URL 由瀏覽器請求，服務端需允許 CORS；已取得 JSONScene 時直接傳物件可避免重複請求。

## 輸入與尺寸變體

`run()` 接受一個或多個 source：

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

每個 source 產生一個原始場景；每個 `views` 項再產生一個尺寸變體，因此單 source 的場景數量是 `1 + views.length`。`activeSceneId` 未設定時使用第一項。`typeTable` 用於消除 Generator、Card、Effects 等元素型別歧義。`showStandardProduct` 可將首個原始場景標記為只讀。

| `SceneView` 欄位 | 說明 |
| --- | --- |
| `viewSize` | 畫布尺寸 `[width, height]` |
| `safeArea` | 安全區 `[top, bottom, left, right]` |
| `direction` | 尺寸適配方向 `x` 或 `y` |
| `tick` | 構建後呼叫 `gotoAndStop` 的取樣時刻 |
| `ruler` | 當前檢視的標尺；預設為空，不繼承原始場景的參考線 |

是否執行 SizeAdapt 重排由 `preferences.sizeAdapt.enabled` 控制，而不是 `run()` 引數。

## 播放、切換與編輯

常用 API：

| API | 用途 |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | 讀取當前場景或場景列表的隔離副本 |
| `switchScene(sceneId)` | 序列切換場景並納入 undo/redo |
| `play(time?)` / `stop(time?)` / `seek(time)` | 播放、停止或定位時間 |
| `setPlaying(playing)` | 設定播放狀態；指定時間時先呼叫 `seek()` |
| `setSafeAreaEnabled(enabled)` | 顯示或隱藏安全區 |
| `exportScene*()` | 匯出當前、指定或全部 JSONScene 克隆 |
| `recreate()` / `reproduce(input)` | 從當前狀態或現場快照重建 |

`switchScene()` 返回 `Promise<SceneSwitchResult>`；等待完成後檢查 `result.ok`。場景切換在內部排隊執行。`run()` 與 `reproduce()` 不能併發。

透過 `command.execute()` 或 `operations` 修改資料，避免直接寫入 Store 或 runtime Player。SceneArtis 會將 Item 編輯結果同步回 JSONScene，撤銷和重做也會觸發同步。

## 持久化、恢復與釋放

`scene.datachange` 的 payload 是 `ArtisData`。使用 `exportSnapshot()` 儲存包含標尺的編輯狀態，透過 `reproduce()` 恢復；`exportScene*()` 匯出不含標尺的播放 JSON。高頻儲存應防抖、合併或按版本覆蓋。

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

在 `run()` 前訂閱 `scene.loaded`、`artis.ready`、`artis.error` 和 `renderer.contextlost`。初始化失敗或頁面解除安裝時呼叫 `dispose()` 並清理宿主監聽。播放態和只讀場景標記不能替代宿主許可權校驗。

## 接入檢查

- `sources` 至少包含一項；遠端資源允許 CORS，或直接傳 JSON 物件；
- `safeArea` 順序為 `[top, bottom, left, right]`；
- 使用 Command/Operations 編輯，使用 `exportSnapshot()` 持久化；
- `run()` 與 `reproduce()` 不併發，解除安裝時釋放例項。

完整型別見 [Artis API](../../api/artis/)。
