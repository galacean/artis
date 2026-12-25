# 擴充 Artis 與畫布互動

優先組合 Artis 的公開 namespace，不直接修改 Store、Player、`GizmoManager.activeGizmos` 或內部 wiring。擴充 ID 應使用業務字首，例如 `vendor.review.set`，避免覆蓋內建 Command、State、Gizmo 和 Config。

## 選擇擴充點

| 需求 | 擴充點 | History |
| --- | --- | --- |
| 儲存業務元素後設資料 | `item.updateExtension` Command | 支援撤銷/重做 |
| 新增可撤銷業務動作 | `artis.command.registerCommand` | 由 Command 決定 |
| 匯入本地圖片、影片或 Effect | `ArtisOptions.assetImportProvider` + `asset.import` | 支援撤銷/重做 |
| 增加 HTML Card 型別 | `artis.htmlCard.registry.register` | 由 Card 編輯命令決定 |
| 新增工具態或畫布互動 | `artis.states` + `artis.gizmos` | State 可隔離 History |
| 增加快捷鍵 | `artis.keybinding.register` | 取決於繫結的 Command |
| 管理一組可解除安裝擴充 | 宿主生命週期或 `PluginSystem<Artis>` | 由擴充實現決定 |
| 調整內建工具外觀 | `ArtisOptions.gizmoConfigs` | 否 |

新增元素透過擴充 `ArtisItemMap` 並在 `run()` 前呼叫 `item.registerItemAdapter()` 接入，複用命令與歷史流程。

### 編輯器繼承契約

自定義編輯器繼承 `BaseArtis`，實現 `createStore()` 和 `createInstance()`。自定義 `BaseStore` 實現 `items` 和 `unbind()`。直接使用 `Artis` 或 `SceneArtis` 時，透過公開擴充點組合功能。

複用基類的 `run()` 流程。構造鉤子在 `super()` 中執行，此時派生類欄位尚未初始化。每個例項需建立獨立的 State 物件，覆蓋 `prepareGizmo()` 或 `onReady()` 時呼叫對應的 `super` 方法。

`recreate()` 透過 `createInstance()` 建立同一變體並重新安裝例項級擴充。用 `captureRecreationInitializer()` 在釋放前捕獲編輯資料，用 `disposeVariantResources()` 釋放變體自有資源並返回清理 Promise。

## 後設資料與 Command

`ItemSchema.extension` 用於儲存不屬於渲染屬性的 JSON-safe 資料。需要進入 History、觸發資料同步並回寫 SceneArtis JSON 時，使用內建 Command：

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` 合併第一層欄位，`replace` 替換完整 extension。不要儲存 DOM、函式、迴圈引用、Player Item 或大體積二進位制物件。`operations.setItemExtension()` 和 `deleteItemExtensions()` 是直接寫入便利方法，不建立 History。

自定義 Command 應儲存執行前快照並實現 `execute()`、`undo()`、`redo()`。執行側最好封裝帶型別的業務函式；自定義工廠的引數標註不會自動約束其他檔案中的任意字串 Command ID。避免覆蓋內建 ID；自定義 Command 預設記錄到診斷軌跡，純內部技術命令可設 `recordable: false`。`cancelBatch()` 僅取消 History 聚合，不回滾已執行的子命令。

## 本地資源匯入

本地 `File` 匯入需要在構造期提供 `assetImportProvider`：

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

把 `signal` 傳給網路請求，以便取消或例項銷燬時終止 I/O。Provider 應返回非空持久 URL，不要把只在當前頁面有效的臨時 URL 儲存為業務資源。Effect 預處理可以返回替換檔案、尺寸和 warning。

## HTML Card

Card Type 將持久化的 `cardType` 對映為執行時 HTML，應在建立相應 Card Item 前註冊。內容模式包括 `inline`、`dom` 和多檔案 `document`。資料變化後使用 `artis.htmlCard.patch()`；沒有 patch handler 時呼叫 `refresh()`。iframe 訊息必須校驗約定的 `source`；渲染不可信 HTML 時啟用 sandbox，並在插入 DOM 前淨化內容。

解除安裝 Card Type 前先確保畫布中不再有該型別例項，再呼叫 `artis.htmlCard.registry.unregister(type)`。

## State 與 Gizmo

用 `options.states` 追加自定義 `BaseState`，用 `defaultState` 指定初始狀態 ID。State ID 必須唯一。內建的 `imageCut`、`imageExpand`、`imageMask` 和 `imageTextEdit` 由 `Artis` 提供。

State 管理工具態生命週期，Gizmo 負責繪製、命中和輸入。簡單擴充可以原子註冊 State 和 Gizmo 工廠：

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

`registerBundle()` 在任一步失敗時回滾註冊。重複 ID 應顯式使用 `replace()`，不要複用有生命週期的 Gizmo 例項。複雜工具可繼承 `BaseState` 並實現 `onEnter/onExit/onSuspend/onResume`；臨時覆蓋用 `push()/pop()`。有關 State/Gizmo 順序、工具生命週期和 SceneArtis 差異，見 [Artis API](../../api/artis/)。

## 外掛生命週期

產品外掛在宿主側組合。外掛可宣告依賴並實現 `activate/deactivate`；釋放時先停用外掛，再釋放 Artis。只有需要實現新的資料來源變體並能維護 Renderer、Item、State、Gizmo、事件、恢復和銷燬完整契約時，才考慮繼承 `BaseArtis`。

快捷鍵和衝突處理見[快捷鍵專題](../developer-keybindings/)；產品級 Gizmo 引數見[GizmoConfig 專題](../developer-gizmo-config/)；事件清理見[事件專題](../developer-events/)。

## 擴充實現注意事項

### 自定義 Command

註冊內建 Command ID 時，`registerCommand()` 會按 `CommandRegistry` 校驗工廠的引數和具體返回型別。註冊自定義 ID 時，透過 `(args: Args) => ...` 或 `CommandFactory<Args, Result>` 標註工廠型別。

自定義 Command 應儲存執行前快照並實現 `execute()`、`undo()`、`redo()`。註冊後用型別化業務函式包裝執行入口：

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

自定義工廠的引數標註不會自動約束其他檔案中的任意字串 Command ID。不要覆蓋內建 ID；自定義 Command 預設記錄到診斷軌跡，純內部技術命令可設 `recordable: false`。`cancelBatch()` 僅取消 History 聚合，不會回滾已經執行的子命令。

### 資源匯入

本地 File 上傳時將 `signal` 傳給網路請求，以便取消或例項銷燬時終止 I/O。Provider 應返回非空持久 URL，不要把頁面級臨時 URL 儲存為業務資源。Effect 預處理可以返回替換檔案、尺寸和 warning。透過 `asset.import` Command 發起並等待完成：

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### State 與 Gizmo 生命週期

State 切換會先構建完整目標 Gizmo 圖，成功後才提交舊 State 的 exit 與新 State 的 enter；失敗時舊 State/Gizmo 保持可用。`isolated = true` 可為確認/取消型工具建立獨立 History 會話。

需要共享 Gizmo 例項、構造依賴或動態建立工具圖時可使用 `GizmoTool`；普通擴充優先使用註冊圖，便於組合、查詢消費者和原子解除安裝。指標被 Gizmo capture 後，執行時會延遲銷燬舊集合直到輸入序列結束。

## 向 Agent 開放擴充命令

Artis 註冊命令與 Agent 授權是兩層：先註冊可執行、可撤銷的命令，再透過 `createArtisCanvasBridge` 的 `agentCommandMetadata` 宣告允許 Agent 使用的策略。註冊工廠本身不授予 Agent 許可權，SDK 生產程式碼也不讀取 Skill 檔案。

| Metadata 欄位 | 宿主需要定義的內容 |
| --- | --- |
| `agentCallable` | 是否向 Agent 開放 |
| `risk` / `requiresConfirmation` | 風險與確認策略，不接受模型降級 |
| `changesDocument` | 是否修改文件，決定相關執行處理 |
| `argsSchema` | 引數邊界，不信任外部 payload |
| `resolveTargetIds` | 所有讀取或修改目標，包含巢狀和父子引用 |

能力發現與執行會結合當前註冊命令和 metadata，統一檢查目標、鎖定、只讀及資源策略。命令名使用業務字首，但不能以名字字首推斷許可權或寫入行為。完整接入見[Canvas Bridge](../canvas-agent/)和[宿主示例](../developer-agent-integration/)。
