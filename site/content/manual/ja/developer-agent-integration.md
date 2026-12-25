# 独自のエージェントを接続する

既存のチャットおよびモデルサービスを持つ製品は、Artis と公開 Agent SDK のみを採用できます。このチュートリアルでは、Studio デーモン、SQLite、または `packages/app-protocol` は不要です。まず[キャンバスをマウント](../developer-artis/)し、次に[Bridge コントラクト](../canvas-agent/)を確認してください。

## クライアントとサーバーの責務を割り当てる

ブラウザが Artis、スナップショット、検証、確認、および実行を担います。お客様のサービスがモデルの認証情報、プロンプト、ツール呼び出し、および会話記録を担います。コンテキスト、提案、およびレシートを JSON として交換します。

![スナップショット、提案、検証、ホストの判断、実行、結果](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> スナップショット、提案、検証、ホストの判断、実行、結果

バックエンドには、メッセージとスナップショットから提案を取得する操作と、実行レシートを受け取ってモデルタスクを継続する操作が必要です。これらはホスト定義の操作であり、SDK の HTTP エンドポイントではありません。

## Bridge を作成しコンテキストを追跡する

Artis が `run()` を正常に完了した後に Bridge を作成します:

```ts
import { createArtisCanvasBridge } from '@galacean/artis-agent-sdk'

const bridge = createArtisCanvasBridge(artis, {
  allowedResourceDomains: ['assets.example.com'],
})

const snapshot = await bridge.getSnapshot()
const unsubscribe = bridge.subscribe(delta => {
  // Notify the host context store; send a fresh snapshot before each task.
})

// On unmount: unsubscribe(), bridge.dispose(), then artis.dispose().
```

`assets.example.com` を HTTPS アセットドメインに置き換え、アクセス、リダイレクト、およびライフサイクルを処理してください。モデルキーはフロントエンド、スナップショット、およびツール引数の外に保ってください。

スナップショットには要素、選択範囲、ビューポート、リビジョン、およびコマンド機能が含まれます。ID とプロトコルフィールドを保持しつつコンテキストを制限してください。切り詰められたスナップショットは完全なドキュメントではありません。選択範囲の変更はドキュメントのリビジョンをインクリメントせず、サブスクリプションは送信前の新規読み取りを代替しません。

## 解析、レビュー、および実行

以下の `HostAgentTransport` はお客様のアプリケーションによって実装されます。この例は 1 つの提案を処理します。`confirm()` がレビュー UI を提供します。モデルは最初に通常の回答を返す場合があるため、周囲のアプリケーションで回答と提案を区別してください。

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

  // execute() checks the current canvas again; confirmation is owned by the host.
  const result = await bridge.execute(proposal)
  await host.recordResult(result)
  return result
}
```

この例は確認を必要としない操作を自動的に実行します。すべての操作に確認を要求してもかまいませんが、`validation.requiresConfirmation` を決してスキップしてはなりません。モデルの要約だけでなく、ターゲット、スコープ、および検証済みの変更を表示してください。

本番ホストはまた、受信レスポンスを現在のユーザー、プロジェクト、実行、および保留中の提案にバインドする必要があります。解析はビジネス上の同一性を確立しません。確認中にポリシーまたはターゲットが変更された場合は再レビューしてください: 実行時の検証は追加のユーザー認可を取得しません。

## 提案の形状とモデルツール

公開 `CanvasCommandProposal` 型とパーサーをツールコントラクトとして使用してください。この単一コマンドの例は、現在のスナップショット内の見出しをターゲットにします:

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

`title` が存在しなければなりません。許可されたコマンドはスナップショットの機能から発見してください。モデルにコマンドを発明させてはなりません。SDK/ホストポリシーがリスク、ターゲット、引数、および確認を検証します。回答、ツール呼び出し、およびレシートを分離してください: キャンバスが変更されたという主張は実行レシートではありません。

## 失敗、並行性、およびリトライを処理する

| 結果 | ホストのアクション |
| --- | --- |
| `stale` | 新しいスナップショットを読み取り、更新された提案を要求する。リビジョンを変更して古い提案を強制してはならない |
| `unsupported` / `rejected` | 結果を説明し、コマンドまたはターゲットを調整する。ユーザーの拒否を報告し、モデルが待機したままにならないようにする |
| `failed` | スナップショット、`persistent`、および `recovery` を検査して、変更または不完全なロールバックを確認する |
| レポート失敗を伴う `applied` | 操作を再生成するのではなく、レシートを保持してレポートをリトライする |

`proposalId` で重複排除してください。異なるペイロードに同じ ID を再利用してはなりません。Bridge のキャッシュは有界であり、インスタンスに対してローカルです。提案/レシートの記録を永続化し、ローカル書き込みを直列化し、必要に応じてタスク記録またはアウトボックスを使用してください。キャンセル、切断、プロジェクト切り替え、およびアンマウントも、リクエストのキャンセルまたは遅延レスポンスの破棄を必要とします。

複数のコマンドは、機能が許す場合にのみアトミックなプランを形成します。任意の非同期効果はトランザクションではありません。マルチユーザーホストはまた、ブラウザローカルの `canvasRevision` を超えた共有リビジョンと条件付きコミットを必要とします。

## さらに拡張する

カスタムコマンドには Artis の登録と SDK/ホストのメタデータの両方が必要です。[Artis を拡張する](../developer-extensions/)を参照してください。相談カード、UI リビジョン、メディア、およびプロジェクトサービスについては、[Studio 統合](../developer-studio-integration/)をお読みください。これらのモジュールは基本的なエージェント接続にはオプションです。
