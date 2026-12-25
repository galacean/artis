# 參考 Studio 構建創意產品

Agent Studio 是倉庫 `apps` 中的應用實現，將畫布、對話、專案、UI 設計和媒體服務組織到一個工作臺。需要完整體驗時可執行它；需要嵌入已有產品時，按模組複用和替換。僅需畫布或自有 Agent 的產品先看[接入路線](../developer-overview/)。

## 執行參考應用

按[開發指南](https://github.com/galacean/artis/blob/HEAD/docs/developing-zh_CN.md)安裝倉庫依賴，在根目錄執行：

```sh
pnpm dev:agent
```

預設 Web 地址為 `http://localhost:3001/`，daemon 為 `http://127.0.0.1:4000`。先完成 runtime 與模型設定，再配置需要的媒體 Provider。前端單獨啟動時可透過 `VITE_ARTIS_SERVER_URL` 指向服務。

預設本機資料目錄為 `.aa/`；獨立開發例項可用 `ARTIS_AGENT_DATA_DIR` 指定新目錄，併為 daemon/Web 配置不衝突的埠。不要透過清空已有目錄解決 schema 或示例問題。模型 key、生成素材和會話資料不進入 Git。

## 模組地圖

以下路徑相對倉庫根目錄；它們是原始碼導覽，不是穩定的公開包入口。

| 模組 | 主要實現 | 宿主替換時保留的職責 |
| --- | --- | --- |
| 產品外殼與專案 | `apps/web/src/app/`、`features/projects/` | 專案/會話歸屬、導航、載入和錯誤狀態 |
| 對話與互動 | `apps/web/src/features/chat/` | 流式訊息、問題卡、提案、任務與回執展示 |
| 畫布連線 | `features/canvas/use-artis-canvas-bridge.ts`、`use-canvas-proposals.ts` | Artis 生命週期、上下文、策略、確認和執行結果 |
| 應用契約 | `packages/app-protocol/src/` | REST、SSE、互動、媒體和持久化的前後端一致性 |
| Run 與模型 | `packages/app-server/src/runs/`、`runtimes/`、`providers/` | 排程、執行時、取消、事件順序和模型呼叫 |
| 創作諮詢 | `packages/app-server/src/creative/` | 需求來源、收集、確認、授權與續跑 |
| UI 與設計規範 | `packages/plugins/src/ui-design/`、`apps/design-systems/` | workflow、artifact 版本、資源和規範引用 |
| 媒體生成 | `packages/app-server/src/media/` | Provider 能力、任務、產物、取消和錯誤 |
| 協作與儲存 | `apps/web/src/features/collaboration/`、`packages/app-server/src/storage/` | Yjs 繫結、共享版本、條件提交與專案資料 |

`@galacean/artis-agent-sdk` 提供 Agent 操作畫布的協議與 Bridge。App 與服務端共用 `@galacean/artis-app-protocol`；`@galacean/artis-app-client` 提供瀏覽器客戶端，`@galacean/artis-app-server` 提供可注入執行器與工作區的服務核心。公共包無需內部沙箱 SDK，本地 daemon 與獨立 backend 使用同一介面。原始碼邊界與啟動方式見[App Service 指南](https://github.com/galacean/artis/blob/HEAD/docs/app-services-zh_CN.md)。

## 一次創作如何流轉

1. Web 等待當前畫布同步，獲取快照與專案畫布版本，再提交使用者任務。
2. daemon 建立 Run，由 runtime 輸出有序事件；Web 透過 SSE 展示訊息、任務和工具活動。
3. 需要補充需求時，創作服務儲存 brief 與問題，執行暫停等待回答。
4. 回答按當前版本提交；更新 brief 並判斷是否進入執行，透過 continuation outbox 銜接後續 Run。
5. 畫布提案由 Web 的 Bridge 校驗和執行；宿主上報回執，並對共享畫布作條件提交。
6. UI/媒體工作流返回產物供預覽、複用或新增到畫布。生成、掛載、專案儲存和匯出分別處理。

每一處非同步邊界都需區分“已執行”和“執行結果未同步”。網路失敗後重試事件補放或結果上報，不應預設重新執行生成或畫布修改。

## 替換模型執行時

公共介面 `AgentRuntimeAdapter` 可從 `@galacean/artis-app-server/runtime` 匯入，定義位於 `packages/app-server/src/runtimes/types.ts`：

| 介面部分 | 用途 |
| --- | --- |
| `descriptor` / `detect()` | 說明身份、能力、可用狀態及模型選項 |
| `start(input, sink, context)` | 接收使用者訊息、上下文和受限執行資訊，啟動任務 |
| `sink.emit/fail/end` | 輸出持久化的事件、錯誤和終態；等待互動時使用 suspended |
| handle 的結果/上下文入口 | 接收畫布上下文、命令、渲染或匯出回執 |
| `cancel(handle, reason)` | 取消程序或請求，準確區分停止、失敗與暫停 |

現有 OpenAI-compatible 與 Codex CLI 兩條路徑可作為參考。新增適配需接入能力宣告、預算與超時、取消、工具協議及結果回灌，不能只替換一次文字 completion 呼叫。Provider 返回的模型列表或輸入模態也會影響附件能否真正作為視覺輸入。

## 擴充創作場景與技能

圖片場景由共享創作服務提供。`CreativeScenarioId` 是可擴充字串，當前內建場景包括 `image` 和 `ui-design`。其他場景由外掛註冊，外掛負責校驗欄位、解釋答案並決定何時繼續。宿主負責授權、版本校驗、暫停和續跑。UI Design 的業務協議位於 `packages/plugins/src/ui-design/protocol.ts`。

通用 Skill 在 `skills/` 中，官方業務 Skill 隨 `packages/plugins` 釋出。每輪開始時宿主按當前目錄提供工具與指引。使用者安裝的 Skill 僅攜帶文字。網頁根據外掛宣告顯示模式和閱讀器。詳見[外掛使用手冊](../studio-plugins/)。

自定義畫布能力則沿[Artis 擴充](../developer-extensions/)和[Canvas Bridge](../canvas-agent/)接入，不必修改創作場景或完整應用協議。

## 接入媒體與 UI 產物

媒體 Provider 按支援的型別和模型能力宣告入口，處理請求、結果儲存和可訪問 URL。參考圖、mask、擴圖等能力不能只根據“支援圖片”推斷；不支援的請求應在邊界拒絕。外部任務受理和計費不總能隨取消回滾，避免不明確的自動重發。

UI workflow 管理原型、視覺稿、設計規範與歷史 artifact。產品需要保留：生成結果預覽、顯式新增到畫布、歷史版本選擇、掛載狀態及匯出。選擇設計規範時繫結具體 revision/hash；僅按名字查詢最新規範可能改變已經確認的任務。

資源服務可以替換為自有儲存；需要同步適配上傳、訪問控制、跨域、資源域名策略及匯出資源。不要把 daemon 的本地路徑當作前端可直接訪問的下載地址。

## 儲存、協作與恢復

當前畫布以 Yjs 狀態儲存在 SQLite 中，版本後設資料與條件提交回執在相應事務中處理；訊息、Run 事件和生成資源各有儲存。只遷移元素 JSON 不能自動保留專案、互動和任務語義。

替換為服務端資料庫或協作服務時，明確共享畫布版本、重複訊息處理、操作發起端、恢復查詢和回執持久化。使用者視口和選區應保持獨立；其他視窗的編輯不能被當前視窗的舊提案整體覆蓋。

SSE 補放按事件序號恢復；待回答問題從持久化狀態讀取。UI 草稿繼續、媒體重新生成、已執行回執補報屬於不同恢復操作，分別向使用者展示。

## 部署邊界與落地檢查

當前 daemon 為本機 loopback 工作臺設計，包含 Host/Origin、專案路徑和短期工具 token 等檢查。公開網路部署需要額外實現身份與專案授權、租戶隔離、共享資源、金鑰管理、任務服務和網路策略。更改監聽地址不能直接得到多租戶生產服務。

接入後分別驗證：普通問答不改圖；需要確認的動作不會提前執行；已應用但上報失敗的任務不重複執行；過期提案不能覆蓋新編輯；重新整理後能讀取持久化狀態；媒體與原型的生成、掛載和匯出可分別判斷成功。

產品體驗步驟見[完整實戰](../studio-quickstart/)，設計依據見[架構說明](../developer-ai-native-architecture/)，問題定位見[開發排障](../developer-troubleshooting/)。
