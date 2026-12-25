# 術語表

- **Artis**：執行於瀏覽器中的畫布編輯執行時。
- **SceneArtis**：以 Galacean Effects 場景為資料來源的 Artis 模式，可用於場景和尺寸檢視工作流。
- **Galacean Effects**：為 Artis 提供實時渲染和場景執行能力的底層框架。
- **宿主產品**：整合 Artis 的創作應用，負責提供具體介面、功能範圍和資料儲存方式。
- **Agent Studio**：倉庫 `apps` 下的 AI Native 創作工作臺，組合了畫布、Agent 對話、UI 設計和媒體生成。
- **Canvas Bridge**：Agent SDK 中連線 Agent 與 Artis 畫布的受控介面；使用者操作流程見[Artis 與 Agent 融合](../agent-collaboration/)，開發接入見[開發者文件](../developer-overview/)。
- **提案（proposal）**：Agent 請求執行的一組畫布操作。提案透過校驗不代表已經應用，需按產品策略自動執行或等待人工確認。
- **畫布版本**：標識提案建立時依據的畫布狀態。畫布版本變化後，舊提案過期，需基於最新狀態重新生成。
- **UI 產物**：UI 設計流程生成的互動原型、視覺稿或設計規範。生成、預覽和新增到畫布是不同步驟。

整合宿主可自定義功能名稱和開放範圍；本術語表統一使用 Artis 與 Agent Studio 的術語。宿主專屬的按鈕名稱和操作定義見該產品手冊。

- **共享畫布**：Agent Studio 同一專案在多個視窗間同步的元素與編輯狀態；選區和視口仍屬於各視窗。操作流程見[多視窗畫布協作](../studio-collaboration/)。

- **創作需求（CreativeBrief）**：記錄本輪創作目標、約束與來源的結構化資訊；開發語義見[架構說明](../developer-ai-native-architecture/)。
- **互動卡（Interaction）**：收集需求或確認計劃的產品介面；已提交卡片與當前待處理卡片有不同狀態。
- **執行回執（receipt）**：畫布執行返回的結果，描述狀態、受影響元素和快照；模型文字不能代替回執。
- **掛載版本**：當前實際用於畫布的 UI 產物版本，可能不同於正在預覽的歷史版本。
