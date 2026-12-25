# Artis 事件與宿主整合

Artis 頂層事件使用 `<domain>.<action>` 命名。`BaseArtisEvents` 是 Artis 與 SceneArtis 的共有契約；普通 Artis 還提供編輯 State 事件。完整 payload 型別見 [Artis API](../../api/artis/)。

## 訂閱與清理

需要觀察初始化或載入過程的事件應在 `run()` 前繫結；`on()` 和 `off()` 必須使用同一個函式引用。元件解除安裝時先解除宿主監聽，再呼叫 `dispose()`。例項只負責自身訂閱，宿主仍需清理閉包、定時器和持久化佇列。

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

`artis.init` 在構造期間同步觸發，呼叫方拿到例項時通常已經錯過；業務初始化完成應監聽 `artis.ready`。

## 持久化與區域性 UI

`scene.datachange` 在命令同步、非同步資源變更及 undo/redo 後觸發，拖拽期間可能高頻出現。事件攜帶 `ArtisData`。編輯狀態的儲存方式見[資料指南](../developer-data/)。

持久化層應防抖、節流或按版本覆蓋，不要逐個事件髮網路請求。區分區域性 UI 更新和整體儲存：`item.propertychange` 適合重新整理屬性面板；`selection.change` / `selection.preselectchange` 更新選區和 hover；`view.transform` 更新縮放與平移狀態。

## History、錯誤與 WebGL 恢復

`history.change` 表示 execute、undo、redo 等歷史變化。`item.dragstart`、`item.drag`、`item.dragend` 的 payload 是互動型別字串，不是 Item ID；選中元素應從 selection API 查詢。

`artis.error` 是實際失敗並附診斷快照；`artis.warning` 表示系統已降級繼續執行，不應合併成同一種錯誤策略。`renderer.contextlost` 和 `renderer.contextrestored` 通知 WebGL 恢復；恢復事件可包含同步失敗列表。啟用構造期 `contextRecovery` 時，options 回撥適合恢復編排，頂層 renderer 事件適合更新 UI。

| 事件 | Payload | 用途 |
| --- | --- | --- |
| `artis.ready` | 無 | 例項已可互動，在 `run()` 返回前觸發 |
| `scene.loaded` | 無 | Player 場景載入完成；SceneArtis 切場景時可重複觸發 |
| `scene.datachange` | `ArtisData` | 編輯資料變化 |
| `selection.change` | `string[]` | 業務元素 ID 選區變化 |
| `selection.preselectchange` | `string \| undefined` | 懸停預選變化 |
| `item.propertychange` | `{ id, propertyKeys }` | 已變更元素及欄位 |
| `history.change` | `HistoryOperation` | History 狀態變化 |
| `renderer.contextlost` | 無 | WebGL context 丟失 |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | context 恢復和同步結果 |
| `artis.error` / `artis.warning` | 診斷資訊 | 分別處理失敗和可降級問題 |
| `font.loadfailed` | `FontLoadFailedEventInfo` | 字型最終載入失敗後的恢復入口 |

`item.errorCreate` 只表示元素建立期資源失敗；觸發時元素錯誤態已寫入且 loading 仍存在。錯誤態屬於執行時，不儲存進 Schema；自定義錯誤文案會儲存。字型 fallback 應重新確認元素仍存在且字型值未變化，再用同一 Command 更新，避免遲到的結果覆蓋使用者操作。

`item.errorCreate` 和 `font.loadfailed` 可攜帶可選的 HTTP 狀態及資源地址。命令側還提供 `failure` / `failures`（`CommandFailureInfo`），用於讀取失敗階段、分類、關聯元素與請求資訊。普通媒體失敗不一定使 `completion` reject，儲存或顯示成功前需檢查診斷。詳見[資源失敗排障](../developer-troubleshooting/)。

## Artis 專屬事件

普通 Artis 額外提供 State 和圖片編輯事件：

| 事件 | Payload | 用途 |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | 編輯 State 切換 |
| `image-cut.change` | `{ box: Box2 }` | 圖片裁切畫素框變化 |
| `image-expand.change` | `{ box: Box2 }` | 圖片擴邊畫素框變化 |

`source` 是呼叫 `states.activate/push/pop` 時傳入的宿主上下文。初始 State 在構造期間啟用，外部通常只能收到例項建立後的後續切換。

SceneArtis 不轉發上述頂層 State 事件。只在編寫高階 State/Gizmo 擴充時，才需要監聽公開 `StateManager`：

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

播放、停止和只讀場景切換也可能觸發 StateManager 事件。其詳細結構見 [Artis API](../../api/artis/)。

## 字型失敗恢復

`fontLoadMaxAttempts` 預設是 3 次，包含首次請求。所有嘗試失敗後才觸發 `font.loadfailed`。宿主取得替代 URL 後，可繼續執行相同的字型 Command，並等待 `completion`：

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

非同步回退完成前重新核對元素和字型值，避免遲到結果覆蓋使用者後續操作。若使用 `blob:` URL，不要在 undo/redo 仍可能引用時提前 revoke。

## 其他物件上的事件

以下能力不屬於 Artis 頂層事件：

- `artis.operations.exporter` 的進度和完成事件；
- `artis.states` 的 `stateChange`、`transitionError` 和登錄檔事件；
- 自定義 `PluginSystem` 的 `activate/deactivate` 生命週期回撥；
- DOM、Effects Player 和自定義 Gizmo 的原生事件。

## Artis 與 SceneArtis 差異

普通 Artis 轉發 `state.change`、`image-cut.change` 和 `image-expand.change`。SceneArtis 不轉發這些頂層事件；高階 State/Gizmo 擴充可訂閱 `sceneArtis.states`。播放、停止、場景載入和資料變化應優先使用對應的公開名稱空間和共有事件。

鍵盤操作與 State/命令繫結見[擴充與互動專題](../developer-extensions/)；完整事件型別見 [Artis API](../../api/artis/)。

## 將事件接入 Agent 上下文

畫布事件用於觸發宿主上下文和儲存佇列，Bridge 的 `subscribe()` 提供經過整理的變化資訊。傳送任務前讀取最新 snapshot，執行後處理 receipt；不要把 selection/view 事件當作作品已儲存，也不要為每次事件重新啟動模型任務。

解除安裝時先取消在途宿主請求、釋放訂閱與 Bridge，再銷燬 Artis。例項重建後重新繫結，不讓舊響應作用於新畫布。完整順序見[自有 Agent 接入](../developer-agent-integration/)。
