# Artis 與 Agent 融合：概覽

Agent 可以結合當前畫布和你的描述提出創作建議。它不是直接繞過畫布規則修改內容：宿主會檢查操作是否受支援、目標是否有效，以及是否需要你確認。

## 協作流程

Artis 提供畫布，宿主產品連線 Agent 並提供當前創作上下文；Agent 根據你的目標提出建議，宿主校驗後按執行策略處理。Agent Studio 會自動執行校驗透過且無需確認的提案；需要確認的提案等待你應用或拒絕。普通問答不會自動修改畫布。

建議按以下順序使用：描述目標並提供必要上下文，觀察執行與修改狀態，按提示確認目標和風險，再檢查畫布實際結果。需要先討論方向或確認生成計劃時，使用[創作諮詢與確認](../studio-creative/)；完整任務見[從創意到交付的實戰](../studio-quickstart/)。

![標題調整完成後的 DeepSeek 執行回執](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TsXTRIcRcGwAAAAAQIAAAAgADuimAQFr/original)

> 標題調整完成後的 DeepSeek 執行回執

需要確認的操作會顯示“應用/拒絕”卡片，由使用者決策。

## 分主題閱讀

- [畫布上下文與對話](../agent-context/)
- [建議審閱與應用](../agent-proposals/)
- [版本變化與確認邊界](../agent-safety/)

Artis 本身不依賴 Agent；Canvas Bridge 的 API 和策略配置見[開發者參考](../canvas-agent/)。
