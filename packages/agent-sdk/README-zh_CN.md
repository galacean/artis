# @galacean/artis-agent-sdk

[English](./README.md) | 简体中文

让你的 Agent 读取 Artis 画布并提出可审核的修改。例如，用户要求放大标题时，应用可以先展示将要修改的元素和属性，等用户确认后再应用。应用负责调用模型和保存结果。

## 安装与入口

```sh
pnpm add @galacean/artis-agent-sdk@beta @galacean/artis@alpha @galacean/effects-math@1.2.1
```

浏览器端从 `@galacean/artis-agent-sdk` 导入画布桥接接口和解析函数。只需要在服务端传输或校验消息时，使用 `@galacean/artis-agent-sdk/protocol`。桥接接口也可从 `@galacean/artis-agent-sdk/bridge` 单独导入。

## 处理一次画布修改

先[初始化画布](../artis/README-zh_CN.md#artis-最小接入)。把已经执行过 `run()` 的画布、向 Agent 请求修改的函数和用户确认界面传给 `connectAgent`。示例对每次修改都请求确认。将示例域名替换为你允许加载资源的域名。

```ts
import type { Artis } from '@galacean/artis'
import { createArtisCanvasBridge, parseCanvasCommandProposal } from '@galacean/artis-agent-sdk'
import type { CanvasSnapshot } from '@galacean/artis-agent-sdk'

export function connectAgent(
  canvas: Artis,
  propose: (snapshot: CanvasSnapshot) => Promise<unknown>,
  confirmChanges: (changes: string[]) => Promise<boolean>,
) {
  const bridge = createArtisCanvasBridge(canvas, {
    allowedResourceDomains: ['assets.example.com'],
  })

  return {
    async requestEdit() {
      const snapshot = await bridge.getSnapshot()
      const proposal = parseCanvasCommandProposal(await propose(snapshot))
      const validation = await bridge.validate(proposal)
      if (validation.status !== 'valid') return validation.status

      const changes = validation.commands.map(command => command.diff)
      if (!await confirmChanges(changes)) return 'cancelled'

      return (await bridge.execute(proposal)).status
    },
    dispose: () => bridge.dispose(),
  }
}
```

在每次请求修改时调用返回对象的 `requestEdit()`。`propose` 应返回包含 `proposalId`、`runId`、`baseCanvasRevision` 和命令等字段的[提议对象](src/protocol/canvas.ts)。解析失败会抛出异常，应用应捕获错误并提示用户重试。

| 结果 | 应用如何处理 |
| --- | --- |
| `applied` | 画布已更新。按应用的保存流程持久化结果 |
| `stale` | 用户已改动画布。重新读取快照并请 Agent 基于新内容提出修改 |
| `cancelled` | 示例中的用户取消了修改。无需重试 |
| `rejected`、`unsupported` 或 `failed` | 检查命令、目标和权限。需要详细信息时保留 `validate` 或 `execute` 返回的完整结果 |

## Bridge 生命周期

同一画布复用一个 Bridge。用 `subscribe` 监听变化，`document.changed` 会合并短时间内的修改，`selection.changed` 不改变文档版本。处理重发的消息时按 `proposalId` 去重。替换或销毁画布前先调用返回对象的 `dispose()`。

## 命令边界

Agent 能使用的命令需要同时在画布注册，并由 `CommandAgentMetadata` 授权。可用 `getBuiltInAgentCommandMetadata` 查看内置规则，通过 `agentCommandMetadata` 选项补充自定义规则。

- 用 `agentCallable`、`risk` 和 `requiresConfirmation` 控制调用权限和用户确认，按 `argsSchema` 校验参数。
- 用 `changesDocument` 声明是否改动文档。`resolveTargetIds` 必须返回所有读写目标，包括嵌套字段和父子引用，才能检查锁定和只读状态。
- 要把多条修改合并为一次撤销操作，原子计划需要 2 到 4 条受支持的同步命令。其他提议遵循快照中 `capabilities.maxCommands` 的限制。

## 安全检查

向模型发送快照前限制文本、元素和属性大小，移除凭据。只允许受信任的 HTTPS 资源，检查重定向。删除元素或覆盖卡片内容前，向用户展示差异并请求确认。
