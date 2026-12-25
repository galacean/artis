# 接入自有 Agent

如果产品已经有对话和模型服务，可以只引入 Artis 与公开 Agent SDK。本文将自有 Agent 连接到画布，不依赖 Studio daemon、SQLite 或 `packages/app-protocol`。先按[画布接入](../developer-artis/)创建实例，再理解[Canvas Bridge 契约](../canvas-agent/)。

## 划分前后端责任

浏览器持有 Artis 与 Bridge，负责快照、校验、确认和执行。自有服务负责模型凭据、提示词、工具调用及会话记录；以 JSON 协议传输上下文、提案和回执。

![自有 Agent 与画布之间的快照、提案、决策、执行和回执流程](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/qTSgQ40vcH0AAAAAQDAAAAgADuimAQFr/original)

> 自有 Agent 与画布之间的快照、提案、决策、执行和回执流程

后端至少提供两种业务能力：根据用户消息与 snapshot 取得提案；接收执行 receipt 并继续模型任务。这些通信方法由宿主实现，不是 SDK 内置的 HTTP API。

## 创建 Bridge 并同步上下文

在已成功 `run()` 的 Artis 实例上创建 Bridge：

```ts
import { createArtisCanvasBridge } from '@galacean/artis-agent-sdk'

const bridge = createArtisCanvasBridge(artis, {
  allowedResourceDomains: ['assets.example.com'],
})

const snapshot = await bridge.getSnapshot()
const unsubscribe = bridge.subscribe(delta => {
  // 通知宿主上下文存储；每次任务前发送最新快照。
})

// 卸载时：先调用 unsubscribe()，再调用 bridge.dispose()，最后调用 artis.dispose()。
```

不要把 `assets.example.com` 当成实际素材服务。替换为自有 HTTPS 资源域名，并处理访问权限、重定向和资源生命周期。模型 key 不进入前端、快照或工具参数。

快照包含元素、选区、视口、revision 与命令能力。按任务裁剪上下文，保留元素 ID 和协议字段；若快照标记截断，不要把它当作完整文档。选择变化不会增加文档 revision；订阅也不能代替发送前的强一致读取。

## 解析、审阅和执行

下面的 `HostAgentTransport` 是宿主自己实现的接口。示例覆盖一次提案闭环，UI 如何展示差异由 `confirm()` 决定；模型可能先返回普通回答，业务层应先区分回答与提案。

```ts
import type { createArtisCanvasBridge, CanvasCommandValidation } from '@galacean/artis-agent-sdk'
import { parseCanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol'
import type { CanvasCommandProposal, CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol'

type HostAgentTransport = {
  requestProposal(input: { message: string; snapshot: CanvasSnapshot }): Promise<unknown>
  confirm(proposal: CanvasCommandProposal, validation: CanvasCommandValidation): Promise<boolean>
  recordResult(result: CanvasCommandResult): Promise<void>
}

export async function runCanvasTask (
  bridge: ReturnType<typeof createArtisCanvasBridge>,
  host: HostAgentTransport,
  message: string,
): Promise<CanvasCommandResult> {
  const snapshot = await bridge.getSnapshot()
  const raw = await host.requestProposal({ message, snapshot })
  const proposal = parseCanvasCommandProposal(raw)
  const validation = await bridge.validate(proposal)

  async function reportWithoutExecution (
    status: 'rejected' | 'stale' | 'unsupported',
    errorCode: string,
  ): Promise<CanvasCommandResult> {
    const current = await bridge.getSnapshot()
    const result: CanvasCommandResult = {
      proposalId: proposal.proposalId,
      status,
      previousCanvasRevision: current.canvasRevision,
      canvasRevision: current.canvasRevision,
      commands: proposal.commands.map(command => ({
        commandInstanceId: command.commandInstanceId, status, errorCode,
      })),
      affectedElementIds: [],
      snapshot: current,
      errorCode,
    }
    await host.recordResult(result)
    return result
  }

  if (validation.status !== 'valid') {
    return reportWithoutExecution(validation.status, 'HOST_VALIDATION_FAILED')
  }
  if (validation.requiresConfirmation && !await host.confirm(proposal, validation)) {
    return reportWithoutExecution('rejected', 'USER_REJECTED')
  }

  // execute() 会重新检查当前画布；是否需要确认由宿主决定。
  const result = await bridge.execute(proposal)
  await host.recordResult(result)
  return result
}
```

示例允许无需确认的操作自动执行。产品若要求每次确认，可在宿主中统一请求确认；不能反过来忽略 `validation.requiresConfirmation`。确认 UI 应展示目标、操作范围和校验后的变更，而不只显示模型的概括。

生产宿主还需在接收边界绑定当前用户、项目、run 和 pending proposal，防止另一会话的响应执行；字段解析不能替代业务身份检查。确认期间策略或目标变化时重新审阅，Bridge 的再次校验不会替宿主补做新的用户授权。

## 提案形状与模型工具

模型工具参数以公开 `CanvasCommandProposal` 类型及 parser 为准，下面是针对当前快照中标题的单命令示意：

```ts
const proposal: CanvasCommandProposal = {
  proposalId: crypto.randomUUID(),
  runId: 'host-run-1',
  baseCanvasRevision: snapshot.canvasRevision,
  intent: 'Move the existing headline',
  risk: 'low',
  requiresConfirmation: false,
  commands: [{
    commandInstanceId: crypto.randomUUID(),
    commandId: 'transform.move',
    args: { itemIds: ['title'], deltaPosition: [24, 0] },
  }],
}
```

`title` 必须存在于该画布；实际允许命令来自 snapshot capabilities，不能让模型臆造。风险、目标、参数和确认要求最终由 SDK/宿主策略校验。文本回答、工具请求和 receipt 分开处理；模型声称“已修改”不能代替成功回执。

## 处理失败、并发与重试

| 结果 | 宿主动作 |
| --- | --- |
| `stale` | 读取最新快照，向 Agent 提供当前状态并重新提出任务，不改旧提案 revision 强行执行 |
| `unsupported` / `rejected` | 展示原因，限制命令或调整目标；用户拒绝同样返回结果，避免模型一直等待 |
| `failed` | 检查 snapshot、`persistent`、`recovery`，判断是否有变化或回滚不完整 |
| `applied`，结果回传失败 | 保留 receipt，重试上报；不要把整个任务当作未执行而重新生成提案 |

`proposalId` 用于去重，相同 ID 不能承载不同 payload。Bridge 只有有界的实例内缓存；宿主应持久化 proposal/receipt，串行处理本地写入，必要时将执行状态放入业务任务或 outbox。用户取消、断线、切换项目和组件卸载也需终止对应请求或丢弃迟到结果。

多条命令仅在能力允许时组成原子计划，不支持任意异步副作用事务。多人宿主另需共享版本和条件提交；仅靠浏览器里的 `canvasRevision` 无法覆盖所有跨端并发。

## 扩展下一步

自定义命令需同时注册 Artis 命令与 SDK/宿主 metadata，见[扩展 Artis](../developer-extensions/)。需要咨询卡片、UI 版本、媒体或完整项目服务时，继续阅读[Studio 接入](../developer-studio-integration/)；无需为了接 Agent 引入所有这些模块。
