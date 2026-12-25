# Canvas Bridge 集成

Canvas Bridge 是公开 `@galacean/artis-agent-sdk` 的画布连接层，提供快照、变化订阅、提案校验和执行。完整宿主示例见[接入自有 Agent](../developer-agent-integration/)；产品行为见[提案审阅](../agent-proposals/)。

## 入口与生命周期

| 包入口 | 用途 |
| --- | --- |
| `@galacean/artis-agent-sdk` | Bridge 和协议的浏览器入口 |
| `@galacean/artis-agent-sdk/bridge` | Bridge API 与策略类型 |
| `@galacean/artis-agent-sdk/protocol` | JSON-safe DTO 与 parser；不要求加载 Artis runtime |

先创建并运行 Artis，再创建 Bridge。实例替换或卸载时，取消宿主请求、释放订阅、调用 `bridge.dispose()`，最后销毁 Artis。不要让旧会话的迟到提案作用于新画布。

| 方法 | 作用 |
| --- | --- |
| `getSnapshot()` | 读取当前快照，任务发送前重新获取 |
| `subscribe(listener)` | 监听文档、选区、视口和可用性变化；返回取消订阅函数 |
| `validate(proposal)` | 对当前状态检查策略，返回状态与确认要求 |
| `execute(proposal)` | 再次校验并执行；不会代宿主弹出确认 UI |
| `locate(target)` | 定位相关画布目标 |
| `dispose()` | 解绑 Bridge 监听与缓存相关生命周期资源 |

## 外部输入先解析

在模型/网络响应边界使用 `parseCanvasCommandProposal()`，失败时向宿主报告协议问题，不直接执行未经解析的 payload。后端读取快照或回执同样可用 `parseCanvasSnapshot()`、`parseCanvasCommandResult()`。

校验返回 `valid/rejected/stale/unsupported`。只有 `valid` 才进入执行决策；`requiresConfirmation` 为真时先取得用户确认。SDK 不将“校验通过”视为“用户同意”。完整的解析、拒绝回执和执行代码见[宿主闭环](../developer-agent-integration/)。

## 上下文与能力发现

Snapshot 包含元素、选区、视口、文档 revision 与 capabilities，可能经过裁剪。Delta 中 `document.changed` 已合并与防抖，文档 revision 在防抖窗口前推进，避免漏掉刚发生的编辑；选区变化不推进文档 revision。

`capabilities.commands` 来自 Artis 已注册命令与 Agent 策略的交集；`atomicCommands`、`maxCommands`、只读状态和资源域名策略限定可执行范围。不要把完整 SDK 命令列表无条件告诉模型。

## 命令策略属于 SDK 与宿主

`CommandAgentMetadata` 声明 `agentCallable`、`risk`、`changesDocument`、`requiresConfirmation`、`argsSchema` 和 `resolveTargetIds`。Artis registry 仅负责注册、执行与撤销命令，不持有 Agent 授权规则。

自定义声明通过 `agentCommandMetadata` option 提供；内置声明可用 `getBuiltInAgentCommandMetadata()` 获取。目标解析要包含所有读取或修改对象及嵌套引用，供统一检查存在性、锁定和只读状态。模型不能通过降低风险字段绕过宿主策略。更多扩展见[Artis 扩展](../developer-extensions/)。

资源使用明确的 HTTPS 域名 allowlist；参数中不传入 token、cookie 或 secret。`allowedResourceDomains` 限定资源，不代替服务端访问授权和资源生命周期管理。

## 回执、并发与恢复

`baseCanvasRevision` 不匹配当前状态时返回 `stale`，应读取新快照重新提出任务。`execute()` 再校验，确认期间的画布变化仍可能让执行失败。宿主不能修改旧提案 revision 来强行应用。

回执包含命令结果、受影响元素与最新 snapshot。执行失败可能产生持久变化或不完整回滚；检查 `persistent`、`documentDiff` 和 `recovery`。不能仅凭 `failed` 断言什么都没发生。

`proposalId` 的回执在实例内有界缓存，相同 ID 不可复用给不同内容。宿主负责跨重启业务去重、持久化与结果补报。回执上报失败时先重试回执，不要重新执行同一修改。

多命令计划仅支持能力声明中允许的 2–4 条同步命令，合并为一次可撤销历史事务；媒体生成等外部副作用不属于该事务。多人宿主另需共享版本与条件提交，见[架构中的版本边界](../developer-ai-native-architecture/)。

深入阅读：[Agent SDK API](../../api/agent-sdk/)、[自有 Agent 接入](../developer-agent-integration/)与[Studio 实现](../developer-studio-integration/)。
