# 接入自有 Agent

如果產品已經有對話和模型服務，可以只引入 Artis 與公開 Agent SDK。本文將自有 Agent 連線到畫布，不依賴 Studio daemon、SQLite 或 `packages/app-protocol`。先按[畫布接入](../developer-artis/)建立例項，再理解[Canvas Bridge 契約](../canvas-agent/)。

## 劃分前後端責任

瀏覽器持有 Artis 與 Bridge，負責快照、校驗、確認和執行。自有服務負責模型憑據、提示詞、工具呼叫及會話記錄；以 JSON 協議傳輸上下文、提案和回執。

![自有 Agent 與畫布之間的快照、提案、決策、執行和回執流程](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/qTSgQ40vcH0AAAAAQDAAAAgADuimAQFr/original)

> 自有 Agent 與畫布之間的快照、提案、決策、執行和回執流程

後端至少提供兩種業務能力：根據使用者訊息與 snapshot 取得提案；接收執行 receipt 並繼續模型任務。這些通訊方法由宿主實現，不是 SDK 內建的 HTTP API。

## 建立 Bridge 並同步上下文

在已成功 `run()` 的 Artis 例項上建立 Bridge：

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

不要把 `assets.example.com` 當成實際素材服務。替換為自有 HTTPS 資源域名，並處理訪問許可權、重定向和資源生命週期。模型 key 不進入前端、快照或工具引數。

快照包含元素、選區、視口、revision 與命令能力。按任務裁剪上下文，保留元素 ID 和協議欄位；若快照標記截斷，不要把它當作完整文件。選擇變化不會增加文件 revision；訂閱也不能代替傳送前的強一致讀取。

## 解析、審閱和執行

下面的 `HostAgentTransport` 是宿主自己實現的介面。示例覆蓋一次提案閉環，UI 如何展示差異由 `confirm()` 決定；模型可能先返回普通回答，業務層應先區分回答與提案。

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

示例允許無需確認的操作自動執行。產品若要求每次確認，可在宿主中統一請求確認；不能反過來忽略 `validation.requiresConfirmation`。確認 UI 應展示目標、操作範圍和校驗後的變更，而不只顯示模型的概括。

生產宿主還需在接收邊界繫結當前使用者、專案、run 和 pending proposal，防止另一會話的響應執行；欄位解析不能替代業務身份檢查。確認期間策略或目標變化時重新審閱，Bridge 的再次校驗不會替宿主補做新的使用者授權。

## 提案形狀與模型工具

模型工具引數以公開 `CanvasCommandProposal` 型別及 parser 為準，下面是針對當前快照中標題的單命令示意：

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

`title` 必須存在於該畫布；實際允許命令來自 snapshot capabilities，不能讓模型臆造。風險、目標、引數和確認要求最終由 SDK/宿主策略校驗。文字回答、工具請求和 receipt 分開處理；模型聲稱“已修改”不能代替成功回執。

## 處理失敗、併發與重試

| 結果 | 宿主動作 |
| --- | --- |
| `stale` | 讀取最新快照，向 Agent 提供當前狀態並重新提出任務，不改舊提案 revision 強行執行 |
| `unsupported` / `rejected` | 展示原因，限制命令或調整目標；使用者拒絕同樣返回結果，避免模型一直等待 |
| `failed` | 檢查 snapshot、`persistent`、`recovery`，判斷是否有變化或回滾不完整 |
| `applied`，結果回傳失敗 | 保留 receipt，重試上報；不要把整個任務當作未執行而重新生成提案 |

`proposalId` 用於去重，相同 ID 不能承載不同 payload。Bridge 只有有界的例項內快取；宿主應持久化 proposal/receipt，序列處理本地寫入，必要時將執行狀態放入業務任務或 outbox。使用者取消、斷線、切換專案和元件解除安裝也需終止對應請求或丟棄遲到結果。

多條命令僅在能力允許時組成原子計劃，不支援任意非同步副作用事務。多人宿主另需共享版本和條件提交；僅靠瀏覽器裡的 `canvasRevision` 無法覆蓋所有跨端併發。

## 擴充下一步

自定義命令需同時註冊 Artis 命令與 SDK/宿主 metadata，見[擴充 Artis](../developer-extensions/)。需要諮詢卡片、UI 版本、媒體或完整專案服務時，繼續閱讀[Studio 接入](../developer-studio-integration/)；無需為了接 Agent 引入所有這些模組。
