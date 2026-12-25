# Artis 開發排障

先確認例項生命週期有效，再根據症狀和事件定位問題。涉及瀏覽器資源和宿主許可權時，問題可能不在 Artis 本身。

## 快速檢查

1. 容器已掛載，構造時有非零寬高。
2. 只從 `@galacean/artis` 包根匯入公共 API。
3. 不併發呼叫 `run()` / `reproduce()`，並等待 Promise 或 Command `completion`。
4. 資源 URL 可從當前頁面跨域訪問，格式和 MIME 型別正確。
5. 路由切換或解除安裝時呼叫 `dispose()` 並解綁宿主監聽。

## 容器尺寸異常

Artis 在初始化時讀取容器尺寸。容器未掛載、父級尚未佈局、處於 `display: none` 或父級高度未定義時，可能得到 0 尺寸。

- 在構造前檢查 `container.getBoundingClientRect()`。
- 確認父級有確定寬高；隱藏面板顯示後重新評估視口。
- 透過公開視口 API 調整佈局，不要改 Player 內部物件。

## 載入卡住或場景切換失敗

一個例項只應有一個進行中的載入或恢復流程；不要在上次 `run()`、`reproduce()` 尚未結束時再次呼叫。SceneArtis 切換時檢查 `switchScene()` 結果及 `scene.loaded` / `artis.error` 事件。不要繼續修改半完成的 Player。

## 圖片、影片、字型或 JSONScene 載入失敗

在瀏覽器 Network 面板確認請求狀態、重定向後的 CORS、資源 MIME 型別、字型格式，以及 JSONScene 的 `dataPath` / resource-pool 引用。記錄最後一個成功版本，避免失敗的中間狀態覆蓋伺服器資料。

## Command 完成但資源仍報錯

`completion` 的 resolve 不一定代表每個資源載入成功。例如 `item.create` 的普通媒體失敗保留 resolve 語義，Frame 內嵌場景構建失敗則仍可能 reject。等待完成後檢查命令的 `failure` / `failures`；提前 reject 的批次任務中，其餘資源可能尚未結束。

詳情可包含 `code`、`stage`、`itemId`、`assetType` 及可選的 `status`、`statusText`、`resourceUrl`、`requestUrl`。用它們區分 HTTP 錯誤、原始資源地址和實際請求地址；不要僅根據 Promise 狀態認定匯入成功。元素建立期還可監聽 `item.errorCreate`，見[事件專題](../developer-events/)。

## Undo/Redo 未生效

持久化寫入須經 `artis.command.execute()` 或 Command-backed `artis.operations`。直接寫 Store、Player、Item 或執行時物件不會自動進入 History。批次操作使用現有 batch/Command 機制，並等待非同步資源完成後再儲存。

## HTML Card 互動或截圖問題

確認 Card Type 已註冊，宿主沒有覆蓋 overlay 的 `pointer-events`、`z-index` 或 `transform`，清理函式在重渲染和 `dispose()` 時執行。截圖前等待對應的渲染/捕獲 Promise；不要直接移動內部 overlay 節點。

## WebGL Context 丟失

監聽 `renderer.contextlost` 和 `renderer.contextrestored`，丟失期間暫停依賴 Player 的寫操作並顯示恢復狀態。若呼叫 `await artis.recreate()`，用返回的新例項替換舊引用並重新繫結宿主監聽。舊例項 `dispose()` 後不可繼續使用。

## 提交可復現資訊

報告時提供 Artis/Effects/Gizmo/瀏覽器版本、Artis 或 SceneArtis 模式、容器尺寸、資源 URL 型別、相關事件順序和最後一個成功操作。附最小的脫敏 `ItemSchema` / JSONScene；不要上傳完整業務素材或訪問令牌。

## Agent 與工作流接入排查

| 現象 | 優先檢查 |
| --- | --- |
| 命令已註冊但 Agent 看不到 | metadata 的 `agentCallable`、註冊命令與能力交集 |
| 提案有效但沒有執行 | 宿主是否等待確認、是否呼叫 execute，以及當前會話繫結 |
| 執行時過期 | 確認期間的新編輯、共享版本變化，重新讀取上下文 |
| 畫布已變但 Agent 仍等待 | receipt 是否持久化、結果是否上報；不要先重做操作 |
| 媒體或 UI 不可用 | 獨立 Provider、模型能力、授權、workflow 與 artifact 狀態 |
| 重新整理後問題/結果丟失 | 持久化狀態讀取、事件補放與 continuation/outbox |

診斷記錄使用 proposal/run 等關聯資訊，排除金鑰、令牌和使用者敏感內容。SDK 與 Studio 的責任劃分見[架構](../developer-ai-native-architecture/)，完整應用導覽見[Studio 接入](../developer-studio-integration/)。
