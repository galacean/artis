# Artis 与 Agent 融合：概览

Agent 可以结合当前画布和你的描述提出创作建议。它不是直接绕过画布规则修改内容：宿主会检查操作是否受支持、目标是否有效，以及是否需要你确认。

## 协作流程

Artis 提供画布，宿主产品连接 Agent 并提供当前创作上下文；Agent 根据你的目标提出建议，宿主校验后按执行策略处理。Agent Studio 会自动执行校验通过且无需确认的提案；需要确认的提案等待你应用或拒绝。普通问答不会自动修改画布。

建议按以下顺序使用：描述目标并提供必要上下文，观察运行与修改状态，按提示确认目标和风险，再检查画布实际结果。需要先讨论方向或确认生成计划时，使用[创作咨询与确认](../studio-creative/)；完整任务见[从创意到交付的实战](../studio-quickstart/)。

![标题调整完成后的 DeepSeek 执行回执](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TsXTRIcRcGwAAAAAQIAAAAgADuimAQFr/original)

> 标题调整完成后的 DeepSeek 执行回执

需要确认的操作会显示“应用/拒绝”卡片，由用户决策。

## 分主题阅读

- [画布上下文与对话](../agent-context/)
- [建议审阅与应用](../agent-proposals/)
- [版本变化与确认边界](../agent-safety/)

Artis 本身不依赖 Agent；Canvas Bridge 的 API 和策略配置见[开发者参考](../canvas-agent/)。
