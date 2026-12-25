# AI Native 創作基礎設施架構

Artis + Agent 將自然語言創作和直接編輯連線到同一份作品：Agent 讀取畫布上下文，提出受控操作或啟動生成工作流；創作者檢查結果後繼續編輯，並將新的狀態交給下一輪創作。它適合成為 AI Native 創意產品的基礎設施，承載從需求、生成到可編輯交付的持續過程。

這裡的基礎設施由多個可組合層次構成。公開 Artis 和 Agent SDK 可以獨立接入；`apps` 中的 Studio 是這些層次組成完整產品的參考實現。

## 分層與職責

![Artis、宿主產品、Agent 服務、Canvas Bridge 與畫布的職責和連線](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/V0I9RqLsNqcAAAAAQEAAAAgADuimAQFr/original)

> Artis、宿主產品、Agent 服務、Canvas Bridge 與畫布的職責和連線

宿主產品連線創作者、Agent 服務和 Canvas Bridge；專案狀態由宿主管理。畫布透過 Bridge 暴露受限能力，模型和媒體服務由 Agent 工作流按任務呼叫。

| 層次 | 提供的能力 | 接入邊界 |
| --- | --- | --- |
| Galacean Effects | 實時渲染、場景和資源執行 | 不承擔宿主業務授權或專案管理 |
| `@galacean/artis` | 元素、互動、命令、選區、歷史和截圖 | 不依賴 Agent，不儲存模型憑據或 Agent 許可權策略 |
| `@galacean/artis-agent-sdk` | JSON-safe Canvas 協議、快照、變化訂閱、校驗和命令執行 | 不包含 Studio REST/SSE、資料庫或媒體 API |
| 宿主產品與 Agent 服務 | 模型通訊、確認策略、結果展示、任務與資料持久化 | 可使用自有後端；需要自行接好使用者決策和執行回執 |
| Agent Studio | Web、本機 daemon、諮詢、UI/媒體、專案與多視窗協作 | 倉庫內應用參考實現，其內部協議不屬於公開 SDK |

## 讓作品成為持續創作的上下文

單次生成通常只交付一份輸出。Artis 保留畫布上的元素、層級、文字、資源和選區，讓後續需求可以指向作品中的物件，例如“只修改選中的標題，保留背景”。

Bridge 將畫布轉換為版本化快照，暴露實際可呼叫命令、只讀狀態和操作限制。變化訂閱用於通知宿主更新上下文；傳送任務前仍應讀取最新快照。模型得到的是宿主提供的受限資料，不是瀏覽器和專案的任意訪問權。

編輯粒度由產物決定：獨立文字與業務元素可分別修改，HTML 原型有自己的版本和編輯路徑；點陣圖內部物件不會僅因加入畫布就變成結構化元素。

## 從模型意圖到可檢查的執行

![畫布快照、Agent 提案、校驗、使用者決策、執行與回執的閉環](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/qTSgQ40vcH0AAAAAQDAAAAgADuimAQFr/original)

> 畫布快照、Agent 提案、校驗、使用者決策、執行與回執的閉環

典型閉環如下：

1. 宿主取得當前快照和使用者目標，呼叫自有 Agent。
2. Agent 返回結構化 `CanvasCommandProposal`。
3. 宿主解析響應，Bridge 檢查命令、引數、目標、資源策略和畫布版本。
4. 宿主按校驗結果展示必要的確認；無需確認的操作可按產品策略自動執行。
5. Bridge 執行後返回 `CanvasCommandResult`，宿主記錄結果並交回 Agent。
6. 新的畫布狀態進入下一輪對話；執行失敗、過期或部分恢復也有明確處理路徑。

`valid` 表示當前校驗透過，不代表使用者已授權、不代表執行成功，也不代表專案已持久化。Bridge 不會替宿主彈出確認介面；呼叫 `execute()` 前，宿主必須完成需要的決策。

命令許可權來自 SDK/宿主 metadata 與 Artis 已註冊命令的交集。只註冊命令工廠不會開放 Agent 許可權；模型生成的 `risk` 或確認欄位不能降低宿主策略。見[Canvas Bridge](../canvas-agent/)。

## 把需求確認與生成分開

Studio 用 CreativeBrief 記錄需求及其來源，用互動卡收集資訊和確認計劃。當前結構化場景為 UI 設計與圖片；通用欄位或媒體型別的存在不意味著每種媒體都有相同的諮詢適配。

提問後執行進入 `suspended`，等待持久化的使用者答案。使用者答案與當前 brief/interaction 版本關聯，需求儲存內容 hash 和事實來源；服務側據此判斷執行就緒狀態並傳遞對應創作上下文。模型宣告的“已確認”不能代替真實使用者答案或直接操作。UI 快捷任務和畫布擴圖按宿主接收到的明確操作進入直接執行路徑。當前互動請求為 collect，使用者提交答案後可能繼續收集或執行，並非固定 collect→confirm 兩種卡片。

提交使用版本條件更新，continuation outbox 將已提交答案銜接到後續執行。它解決應用內部互動與續跑的一致性，不保證所有外部 Provider 都支援冪等、退款或取消。詳見[完整 Studio 接入](../developer-studio-integration/)。

## 幾種版本各自保護什麼

| 標識 | 作用範圍 | 宿主處理 |
| --- | --- | --- |
| `canvasRevision` / `baseCanvasRevision` | Bridge 快照與提案 | 過期後基於新快照重新生成提案 |
| Studio `canvasVersion` / content hash | 專案共享畫布提交 | 檢查共享狀態，處理條件提交衝突 |
| interaction/brief version 與 hash | 問題、需求與生成授權 | 舊卡片不能確認新計劃，重複提交需去重 |
| artifact revision | UI 生成產物歷史 | 區分當前預覽與畫布掛載版本 |

Bridge 的 proposal 回執快取是有界的例項內機制。跨頁面、跨程序和跨重啟的業務去重、執行記錄與持久化由宿主實現，不應聲稱 SDK 自動提供永久 exactly-once 執行。

## 人工編輯與協作如何共存

Studio 使用 Yjs 同步同一專案的畫布編輯，視口和選區保持本地狀態，撤銷按發起視窗記錄。Agent 修改還需經過版本和內容檢查，不能因為協作文件可合併就忽略提案的基準。

部分同步命令可以合併為 2–4 步的可撤銷原子計劃，但這不是跨模型、媒體、資料庫的全域性事務。執行失敗時須檢查回執中的 snapshot、持久變化和恢復狀態，不能一律假設零副作用。

當前 Studio 演示的是同一本機服務下的多視窗協作。公網多人產品仍需身份、許可權、租戶隔離、資源儲存和部署設計。

## 組合與擴充

| 產品目標 | 接入內容 | 可繼續擴充 |
| --- | --- | --- |
| 加入可編輯畫布 | Artis 與宿主工具 UI | 元素編輯器、場景、資源和匯出 |
| 讓現有 Agent 操作畫布 | 公開協議、Bridge、自有通訊和確認 UI | 命令 metadata、上下文裁剪、宿主工作流 |
| 構建完整創意工作臺 | 參考 Web/daemon、專案與領域服務 | runtime、Provider、諮詢場景、產物和持久化 |

這套組合的價值在於把生成、編輯、決策和狀態銜接做成可以分別接入的機制。模型、產品介面和業務工作流可以演進，畫布執行仍保有明確的物件、策略和回執邊界。開始實踐請看[開發者導覽](../developer-overview/)和[自有 Agent 接入教程](../developer-agent-integration/)。
