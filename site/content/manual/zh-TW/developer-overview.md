# 開發者文件導覽

Artis 為 AI Native 創意產品提供可編輯畫布，Agent SDK 將畫布上下文與受控執行接入 Agent。你可以只使用畫布，也可以組合自己的 Agent 或參考 `apps` 構建完整工作臺。產品操作見[使用實戰](../studio-quickstart/)。

## 先選擇接入路線

| 路線 | 引入內容 | 宿主負責什麼 | 開始閱讀 |
| --- | --- | --- | --- |
| 僅畫布 | `@galacean/artis`，按需增加 UI/匯出模組 | 容器、業務元素、工具 UI、資源、儲存與生命週期 | [整合 Artis](../developer-artis/) |
| 畫布 + 自有 Agent | Artis + `@galacean/artis-agent-sdk` | 模型通訊、確認 UI、回執、會話和業務去重 | [接入自有 Agent](../developer-agent-integration/) |
| 完整創意應用 | 參考 `apps/web`、`apps/daemon`、`packages/app-protocol` | 產品、執行時、工作流、儲存與部署適配 | [參考 Studio 構建產品](../developer-studio-integration/) |

僅畫布不需要模型、daemon 或 Studio 專案協議；自有 Agent 也不要求引入 UI/媒體工作流。完整應用模組是原始碼參考，不是公開 SDK 自動提供的服務。

## 按用途選擇包

只嵌入畫布時從 `@galacean/artis` 開始。讓自己的 Agent 修改畫布時，加上 Agent SDK。要儲存專案、共享畫布或交付檔案，再接入 App Service。

| 分組 | 包或命令列工具 | 用途 |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | 在瀏覽器裡編輯畫布和動畫場景 |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | 讓 Agent 讀取畫布、校驗編輯提案並執行命令 |
|  | [`@galacean/export-media`](../../api/export-media/) | 把場景匯出為影片、動畫或圖片 |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | 解析 `DESIGN.md`，生成設計主題 |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | 在 React 中預覽和編輯主題 |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | 在 React 中編輯幻燈片和 SVG 元素 |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | 為文件卡片提供 PDF、網頁、表格和 3D 模型等閱讀器 |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | 對齊客戶端與服務端的請求、事件和檔案格式 |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | 連線專案服務、訂閱事件，用 `/renderer` 掛載文件 |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | 提供專案、協作和任務服務，接入自己的 Agent |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | 宣告、檢查工作區檔案並交付作品，提供 `artis-workspace` 命令 |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | 按需啟用 UI 設計、媒體生成和 SVG 幻燈片，註冊工具、創作模式和閱讀器 |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | 啟動本機服務並把網頁配對到自己的 Agent |

## 系統關係

Galacean Effects 提供實時渲染和場景執行，Artis 負責元素、互動、命令與歷史；Canvas Bridge 讀取快照並校驗、執行受允許的命令。宿主負責模型、使用者決策、專案與持久化。詳見[AI Native 創作基礎設施架構](../developer-ai-native-architecture/)。

## 建議接入順序

1. 選擇資料模式：業務元素使用 Artis；已有 Effects JSONScene 或場景級動畫評估 SceneArtis。
2. 使用非零尺寸容器初始化例項，接入手動編輯、儲存和銷燬。
3. 需要 Agent 時接 Bridge，先跑讀取、校驗、確認、執行和回執閉環。
4. 按業務增加生成、諮詢、產物、協作與恢復；共享版本和宿主授權需要單獨設計。

## 畫布與擴充參考

- [整合 Artis 畫布](../developer-artis/)與[SceneArtis 場景](../developer-scene/)
- [事件與宿主整合](../developer-events/)與[資料契約](../developer-data/)
- [擴充 Artis](../developer-extensions/)、[快捷鍵](../developer-keybindings/)與[Gizmo 配置](../developer-gizmo-config/)
- [元素編輯器 UI](../developer-element-editor/)與[開發排障](../developer-troubleshooting/)
- [Canvas Bridge 契約](../canvas-agent/)、[自有 Agent](../developer-agent-integration/)與[完整應用](../developer-studio-integration/)

包匯出見 [Artis API](../../api/artis/) 和 [Agent SDK API](../../api/agent-sdk/)。開發命令統一維護在[倉庫開發指南](https://github.com/galacean/artis/blob/HEAD/docs/developing-zh_CN.md)，安裝版本與 peer dependency 以實際使用的包宣告為準。
