# Artis 使用手冊

Artis 將實時畫布編輯能力帶入創作流程，也可以與 Agent 和 AI Native 應用結合。本手冊面向使用這些能力進行創作的使用者，幫助你找到適合當前任務的產品入口和閱讀路徑。

在 Agent Studio 中，專案和檔案儲存在當前連線的服務裡。首頁的示例對話由指令碼播放。想用自己的 Agent 完成一次真實修改，可從 [Artis Connect](./artis-connect/) 開始。

## Artis 能做什麼

- **編輯畫面**：在畫布中組織文字、圖片、影片和其他元素，調整佈局、層級與視口。
- **與 Agent 協作**：讓 Agent 基於當前畫布理解任務、提出修改建議，按宿主策略自動執行或等待你審核確認。
- **使用 AI Native 工作臺**：在 Agent Studio 中管理專案、進行對話、生成 UI 原型或視覺稿，並建立和複用媒體素材。
- **整合與擴充**：需要把畫布或 Agent 能力接入自己的產品時，檢視獨立的[開發者文件](./developer-overview/)。

## 根據目標開始

| 你想做什麼 | 建議閱讀 | 你會了解 |
| --- | --- | --- |
| 先了解 Artis 及適用環境 | [開始使用](./getting-started/) · [適用環境與閱讀路徑](./product-environments/) | Artis、Agent Studio 與整合型產品的區別 |
| 熟悉畫布並編輯元素 | [Artis 畫布能力](./canvas/) · [畫布編輯](./canvas-editing/) · [視口、歷史與快捷操作](./canvas-viewport/) | 畫布模式，以及編輯、視口、場景等子主題 |
| 讓 Agent 協助修改指定元素 | [Artis 與 Agent 融合](./agent-collaboration/) · [審閱與應用修改](./agent-proposals/) | 上下文、提案審閱、應用和確認邊界 |
| 使用工作臺完成創作 | [Artis AI Native 應用](./ai-native-apps/) · [外掛、幻燈片與自定義 Skill](./studio-plugins/) | 專案、對話、設計、媒體和可選外掛 |
| 製作可繼續修改的報名網頁 | [活動網頁實戰](./studio-file-works/) · [存檔與匯出](./studio-delivery/) | 檔案訪問、同步、存檔、衝突、恢復和匯出 |
| 製作海報和互動原型 | [從創意到交付](./studio-quickstart/) · [創作諮詢](./studio-creative/) · [UI 設計](./studio-ui-design/) | 諮詢、設計系統、生成和交付 |
| 配置工作臺和共享畫布 | [服務與專案](./studio-workspace/) · [多視窗協作](./studio-collaboration/) | 本地或遠端服務、共享專案狀態和個人設定 |
| 遇到問題或想查術語 | [常見問題](./faq/) · [術語表](./glossary/) | 在一篇 FAQ 中按工作環節排查，或查詢產品概念 |
| 把 Artis 接入自己的產品 | [開發者指南](./developer-overview/) · [API 參考](../api/) | 僅畫布、自有 Agent 或完整工作臺三條接入路線 |

## 多視窗與個性化設定

使用 Agent Studio 時，可透過[多視窗畫布協作](./studio-collaboration/)同步同一專案，並在[工作臺設定](./studio-workspace/)中調整介面語言、明暗主題和任務通知。

## 推薦閱讀路徑

1. **初次使用**：[開始使用](./getting-started/) → [Artis 畫布](./canvas/) → [視口、歷史與快捷操作](./canvas-viewport/)。先了解當前產品開放了哪些能力，再熟悉畫布操作。
2. **Agent 輔助創作**：[Artis 與 Agent 融合](./agent-collaboration/) → [Artis AI Native 應用](./ai-native-apps/) → [常見問題](./faq/)。每篇概覽頁均列出可單獨閱讀的主題。
3. **排查使用問題**：從[常見問題](./faq/)開始。按畫布、Agent、服務配置、生成、儲存或匯出環節定位問題；必要時再返回相關操作章節。
4. **整合或擴充 Artis**：進入獨立的[開發者文件](./developer-overview/)，再查閱 Artis、SceneArtis、Canvas Bridge 和 [API 參考](../api/)。

## 閱讀前需要了解

- Artis 是執行在瀏覽器中的畫布編輯執行時，底層由 Galacean Effects 提供實時渲染和場景執行能力。創作者透過宿主產品介面操作，執行時處理場景資料。整合與場景資料格式見開發者文件。
- Artis、Agent SDK 和 Agent Studio 屬於不同層次。SDK 提供受控的畫布協作介面；Agent Studio 將對話、畫布編輯、設計和媒體工作流放在同一應用中。
- 公開站點的畫布用於功能演示，不等同於完整的 Agent Studio 編輯器，也不代表所有整合產品的介面。
- 整合方可以配置各自的畫布工具和元素型別。儲存、恢復和匯出行為取決於宿主產品實現，請按該產品的介面和提示操作。

## 產品環境說明

Artis 可以嵌入其他創作產品。Agent Studio 是倉庫 `apps` 目錄中的 AI Native 創作工作臺，包含瀏覽器介面，可連線本地或遠端 App Service。專案和檔案儲存在當前連線的服務中；切換服務不會自動遷移專案。連線方式見[工作臺、服務與專案](./studio-workspace/)。

Agent 與媒體生成服務分別配置。可用模型和生成任務取決於配置的服務商、模型及其支援的能力。其他整合產品使用各自的服務和資料儲存方式，詳見[適用環境與閱讀路徑](./product-environments/)。

## 從一條完整任務開始

想生成並持續修改網頁等檔案作品，先讀[活動網頁實戰](./studio-file-works/)；想體驗海報和互動原型流程，跟隨[從創意到可交付作品](./studio-quickstart/)，再按需要檢視[創作諮詢與確認](./studio-creative/)、[UI 原型與規範](./studio-ui-design/)。開發者從[三條接入路線](./developer-overview/)選擇僅畫布、自有 Agent 或完整工作臺。
