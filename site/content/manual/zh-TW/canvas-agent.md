# Canvas Bridge 整合

Canvas Bridge 是公開 `@galacean/artis-agent-sdk` 的畫布連線層，提供快照、變化訂閱、提案校驗和執行。完整宿主示例見[接入自有 Agent](../developer-agent-integration/)；產品行為見[提案審閱](../agent-proposals/)。

## 入口與生命週期

| 包入口 | 用途 |
| --- | --- |
| `@galacean/artis-agent-sdk` | Bridge 和協議的瀏覽器入口 |
| `@galacean/artis-agent-sdk/bridge` | Bridge API 與策略型別 |
| `@galacean/artis-agent-sdk/protocol` | JSON-safe DTO 與 parser；不要求載入 Artis runtime |

先建立並執行 Artis，再建立 Bridge。例項替換或解除安裝時，取消宿主請求、釋放訂閱、呼叫 `bridge.dispose()`，最後銷燬 Artis。不要讓舊會話的遲到提案作用於新畫布。

| 方法 | 作用 |
| --- | --- |
| `getSnapshot()` | 讀取當前快照，任務傳送前重新獲取 |
| `subscribe(listener)` | 監聽文件、選區、視口和可用性變化；返回取消訂閱函式 |
| `validate(proposal)` | 對當前狀態檢查策略，返回狀態與確認要求 |
| `execute(proposal)` | 再次校驗並執行；不會代宿主彈出確認 UI |
| `locate(target)` | 定位相關畫布目標 |
| `dispose()` | 解綁 Bridge 監聽與快取相關生命週期資源 |

## 外部輸入先解析

在模型/網路響應邊界使用 `parseCanvasCommandProposal()`，失敗時向宿主報告協議問題，不直接執行未經解析的 payload。後端讀取快照或回執同樣可用 `parseCanvasSnapshot()`、`parseCanvasCommandResult()`。

校驗返回 `valid/rejected/stale/unsupported`。只有 `valid` 才進入執行決策；`requiresConfirmation` 為真時先取得使用者確認。SDK 不將“校驗透過”視為“使用者同意”。完整的解析、拒絕回執和執行程式碼見[宿主閉環](../developer-agent-integration/)。

## 上下文與能力發現

Snapshot 包含元素、選區、視口、文件 revision 與 capabilities，可能經過裁剪。Delta 中 `document.changed` 已合併與防抖，文件 revision 在防抖視窗前推進，避免漏掉剛發生的編輯；選區變化不推進文件 revision。

`capabilities.commands` 來自 Artis 已註冊命令與 Agent 策略的交集；`atomicCommands`、`maxCommands`、只讀狀態和資源域名策略限定可執行範圍。不要把完整 SDK 命令列表無條件告訴模型。

## 命令策略屬於 SDK 與宿主

`CommandAgentMetadata` 宣告 `agentCallable`、`risk`、`changesDocument`、`requiresConfirmation`、`argsSchema` 和 `resolveTargetIds`。Artis registry 僅負責註冊、執行與撤銷命令，不持有 Agent 授權規則。

自定義宣告透過 `agentCommandMetadata` option 提供；內建宣告可用 `getBuiltInAgentCommandMetadata()` 獲取。目標解析要包含所有讀取或修改物件及巢狀引用，供統一檢查存在性、鎖定和只讀狀態。模型不能透過降低風險欄位繞過宿主策略。更多擴充見[Artis 擴充](../developer-extensions/)。

資源使用明確的 HTTPS 域名 allowlist；引數中不傳入 token、cookie 或 secret。`allowedResourceDomains` 限定資源，不代替服務端訪問授權和資源生命週期管理。

## 回執、併發與恢復

`baseCanvasRevision` 不匹配當前狀態時返回 `stale`，應讀取新快照重新提出任務。`execute()` 再校驗，確認期間的畫布變化仍可能讓執行失敗。宿主不能修改舊提案 revision 來強行應用。

回執包含命令結果、受影響元素與最新 snapshot。執行失敗可能產生持久變化或不完整回滾；檢查 `persistent`、`documentDiff` 和 `recovery`。不能僅憑 `failed` 斷言什麼都沒發生。

`proposalId` 的回執在例項內有界快取，相同 ID 不可複用給不同內容。宿主負責跨重啟業務去重、持久化與結果補報。回執上報失敗時先重試回執，不要重新執行同一修改。

多命令計劃僅支援能力宣告中允許的 2–4 條同步命令，合併為一次可撤銷歷史事務；媒體生成等外部副作用不屬於該事務。多人宿主另需共享版本與條件提交，見[架構中的版本邊界](../developer-ai-native-architecture/)。

深入閱讀：[Agent SDK API](../../api/agent-sdk/)、[自有 Agent 接入](../developer-agent-integration/)與[Studio 實現](../developer-studio-integration/)。
