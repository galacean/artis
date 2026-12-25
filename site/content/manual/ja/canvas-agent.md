# Canvas Bridge 統合

Canvas Bridge は、スナップショット、サブスクリプション、プロポーザルの検証、および実行のための公開 `@galacean/artis-agent-sdk` 接続レイヤーです。ホストの例については[独自のエージェントを接続する](../developer-agent-integration/)を、製品の動作については[プロポーザルレビュー](../agent-proposals/)を参照してください。

## エントリポイントとライフサイクル

| エントリポイント | 目的 |
| --- | --- |
| `@galacean/artis-agent-sdk` | Bridge とプロトコルのブラウザエントリ |
| `@galacean/artis-agent-sdk/bridge` | Bridge API とポリシーの型 |
| `@galacean/artis-agent-sdk/protocol` | Artis ランタイムを読み込まずに使用できる JSON セーフな DTO とパーサー |

Artis を実行してから Bridge を作成します。置き換えやアンマウント時はホストのリクエストを中止し、購読を解除して `bridge.dispose()` を呼び、最後に Artis を破棄します。古いセッションの遅延提案を新しいキャンバスに適用しないでください。

| メソッド | 目的 |
| --- | --- |
| `getSnapshot()` | タスクを送信する前に現在のコンテキストを再度読み取る |
| `subscribe(listener)` | ドキュメント、選択範囲、ビューポート、および可用性を追跡する。解除関数を返す |
| `validate(proposal)` | 現在の状態とポリシーを確認し、ステータスと確認要件を返す |
| `execute(proposal)` | 再検証して実行する。ホストの確認 UI は表示しない |
| `locate(target)` | 関連するキャンバスターゲットを特定する |
| `dispose()` | Bridge のリスナーとライフサイクルリソースを解放する |

## 最初に外部入力をパースする

モデル/ネットワークの境界では `parseCanvasCommandProposal()` を使用してください。未検証のペイロードを実行するのではなく、パースの失敗を報告します。バックエンドのコンシューマーは `parseCanvasSnapshot()` と `parseCanvasCommandResult()` も使用できます。

検証は `valid/rejected/stale/unsupported` を返します。実行の判断に進むのは `valid` のみであり、`requiresConfirmation` が true の場合はユーザーの確認を取得します。検証は同意を確立するものではありません。パース、拒否レシート、および実行については[ホストループ](../developer-agent-integration/)を参照してください。

## コンテキストと機能の検出

スナップショットには要素、選択、ビューポート、リビジョン、機能が含まれ、一部が省略される場合があります。`document.changed` の差分は集約・デバウンスされますが、リビジョンはその待機前に進み、直近の編集を保護します。選択変更では文書リビジョンは進みません。

`capabilities.commands` は、登録済みの Artis コマンドとエージェントポリシーの積集合を取ります。`atomicCommands`、`maxCommands`、読み取り専用状態、およびリソースポリシーがさらに実行を制約します。すべての SDK コマンドを無条件にモデルへ公開しないでください。

## ポリシーは SDK とホストに属する

`CommandAgentMetadata` は `agentCallable`、`risk`、`changesDocument`、`requiresConfirmation`、`argsSchema`、および `resolveTargetIds` を定義します。Artis レジストリはコマンドの登録、実行、および元に戻す処理を行いますが、エージェントの認可ポリシーは保存しません。

カスタムメタデータは `agentCommandMetadata` を通じて提供し、組み込みのものは `getBuiltInAgentCommandMetadata()` で確認します。ネストされた参照を含むすべての読み取り/書き込みターゲットを解決し、存在、ロック、および読み取り専用のチェックが適用されるようにします。モデルが提供するリスクによってホストポリシーを弱めることはできません。[Artis 拡張](../developer-extensions/)を参照してください。

明示的な HTTPS ドメインの許可リストを使用し、引数からトークン、Cookie、およびシークレットを除外してください。`allowedResourceDomains` はリソースを制約しますが、サーバー認可やアセットのライフサイクル管理を置き換えるものではありません。

## レシート、並行性、およびリカバリ

`baseCanvasRevision` が一致しない場合は `stale` になります。最新情報を読み直して新しい提案を求めます。`execute()` は再検証するため、確認中の編集でも実行できなくなる場合があります。古い提案のリビジョンを書き換えて強制実行しないでください。

実行結果にはコマンド結果、影響した要素、スナップショットが含まれます。失敗後も変更が残ったりロールバックが不完全だったりするため、`persistent`、`documentDiff`、`recovery` を確認します。`failed` だけで無変更と判断しないでください。

レシートのキャッシュは上限付きでインスタンスローカルです。異なるコンテンツに対して `proposalId` を再利用しないでください。永続的な重複排除、永続化、および結果の報告はホストが担います。報告が失敗した場合は、適用済みの変更を繰り返す前にレシートを再試行してください。

アトミックプランは、2〜4 個の対象となる同期コマンドのみを 1 つの元に戻せる履歴トランザクションとしてサポートします。外部メディアのエフェクトは対象外です。マルチユーザーホストには共有バージョンと条件付きコミットが必要です。[アーキテクチャの境界](../developer-ai-native-architecture/)を参照してください。

[Agent SDK API](../../api/agent-sdk/)、[エージェントチュートリアル](../developer-agent-integration/)、および [Studio 実装](../developer-studio-integration/)をお読みください。
