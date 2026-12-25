# 資料契約、架構與執行環境

Artis 將業務資料、Command/History、狀態化畫布互動、Player 投影與場景匯出組合為一個例項。宿主負責 UI、許可權、上傳和網路持久化；Artis 負責編輯會話內的一致性。只讀 State 和播放態是互動約束，不是服務端許可權邊界。

## Artis 與 SceneArtis 的資料真源

| 模式 | 初始化輸入 | 編輯態真源 | 持久化出口 |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`、URL 或多 source | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

Artis 適合業務直接維護元素陣列；SceneArtis 適合複用 Effects 產物、多場景或多尺寸檢視。兩種模式都透過 Command 維護 History 和執行時同步，不應同時直接修改 JSONScene、Store 和 Player。

## ID 與寫入邊界

Artis 同時存在業務 Item ID、Effects runtime Item ID 和 Scene ID。公共 selection、事件、Command 引數和元素 API 面向業務 ID；Player ID 只用於執行時對映，不應持久化。Scene ID 用於 `activeSceneId`、切場景和按場景匯出；陣列索引僅對當前快照有效。

需要撤銷、重做和持久化的修改必須經過 Command：

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

直接改 Store、Player 或物件屬性不會自動進入 History。非同步資源修改應等待 `completion` 後再提交伺服器版本。

## 事件與持久化

- `scene.datachange` 可觸發儲存，但可能在拖動或非同步資源更新期間高頻出現；應防抖、節流或按版本合併。
- `item.propertychange` 適合區域性重新整理屬性面板，`selection.change` 適合更新選區 UI。
- `SceneArtis`: `scene.datachange` 的 payload 是 `ArtisData`。使用 `exportSnapshot()` 儲存包含標尺的編輯狀態，透過 `reproduce()` 恢復；`exportScene*()` 匯出不含標尺的播放 JSON。
- `exportScene*()` 返回隔離副本，修改返回值不會汙染內部 Store。

## Agent Studio 共享畫布邊界

Agent Studio 在應用層使用 Yjs 文件同步同一專案的多個畫布，並由 daemon 持久化。瀏覽器繫結將共享元素投影到 Artis；視口、選區和渲染快取不作為共享編輯狀態。撤銷追蹤本視窗的編輯來源。

daemon 將畫布文件、版本及條件提交回執儲存在 `app.sqlite`。資料庫採用 schema 1，並記錄專案與會話標題來源。開發驗證使用獨立的 `ARTIS_AGENT_DATA_DIR`；部署與儲存說明見[daemon 參考](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README-zh_CN.md)。

這是 Agent Studio 的應用整合，不是 Artis 或公開 Canvas Bridge 自動提供的多人同步能力。自建宿主仍需實現傳輸、持久化、許可權和歷史策略。Agent Studio 的提案提交會檢查儲存版本和內容雜湊，手動編輯合併不等於可以跳過 Agent 提案校驗。

## 生命週期與系統關係

執行時由 `BaseArtis` 組合根裝配 Item、Command、History、State、Gizmo、Selection、View、Preferences 和可選 Features。Effects Player 是執行時投影；SceneArtis 在 Command 和 undo/redo 後同步編輯結果回 JSONScene。銷燬例項會釋放 Player、Gizmo、DOM listener、訂閱和 GPU 資源；`dispose()` 後例項不可複用。

業務擴充應依賴包根 API，不依賴 Store、Renderer、Player adapter 或內部 wiring。完整公共型別和成員見 [Artis API](../../api/artis/)。

## 瀏覽器與資源約束

Artis 依賴現代 ES modules、DOM、Canvas 和 WebGL。構造前容器需已掛載並有非零尺寸；隱藏容器顯示後要重新評估佈局。瀏覽器策略或驅動可能導致 WebGL 上下文建立/恢復失敗。

遠端圖片、影片、字型和 JSONScene 必須滿足瀏覽器 CORS 與正確 MIME 型別。宿主應處理資源超時、失敗回退、context 丟失恢復、記憶體壓力和例項釋放。倉庫 Browserslist 是靜態 lint 基線，不等於正式相容承諾；釋出前應按目標瀏覽器、裝置、DPR、網路和 WebGL 恢復場景建立真實驗證矩陣。

## Agent 與應用資料的邊界

公開 Canvas snapshot/proposal/result 是 JSON-safe 傳輸契約，不等於完整專案資料庫。Snapshot 可裁剪，不能作為無損專案備份；儲存作品仍使用相應業務資料契約。

Bridge revision、共享畫布版本、諮詢 brief/interaction 版本與 artifact revision 各有用途。接入時分別處理併發和持久化，不混用一個版本號。見[架構說明](../developer-ai-native-architecture/)與[Studio 資料流](../developer-studio-integration/)。
