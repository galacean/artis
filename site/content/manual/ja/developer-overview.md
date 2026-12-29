# 開発者ドキュメント概要

Artisは、AIネイティブなクリエイティブ製品向けの編集可能なキャンバスを提供します。Agent SDKは、キャンバスのコンテキストと制御された実行をエージェントに接続します。キャンバスのみを採用する、既存のエージェントを接続する、または`apps`を完全なワークスペースのリファレンスとして使用することができます。製品の操作については、[チュートリアル](../studio-quickstart/)を参照してください。

## 統合パスの選択

| パス | コンポーネント | ホストの責務 | 開始点 |
| --- | --- | --- | --- |
| キャンバスのみ | `@galacean/artis`、オプションのUI/エクスポートモジュール | コンテナ、要素、ツール、アセット、保存、ライフサイクル | [Artis統合](../developer-artis/) |
| キャンバス + 既存エージェント | Artis + `@galacean/artis-agent-sdk` | モデルトランスポート、確認UI、レシート、セッション、重複排除 | [独自のエージェント](../developer-agent-integration/) |
| フルクリエイティブアプリケーション | リファレンス`apps/web`、`apps/daemon`、`packages/app-protocol` | 製品、ランタイム、ワークフロー、ストレージ、デプロイ | [Studio統合](../developer-studio-integration/) |

キャンバスにはモデル、デーモン、Studioプロジェクトプロトコルは不要です。エージェント接続にはUI/メディアワークフローは必要ありません。完全なアプリケーションモジュールはソースリファレンスであり、パブリックSDKが自動的に提供するサービスではありません。

## 用途に合わせたパッケージ選択

キャンバスだけを埋め込む場合は `@galacean/artis` から始めます。独自のエージェントに編集させる場合は Agent SDK を追加します。プロジェクトの保存、キャンバス共有、ファイルの納品が必要なら App Service を接続します。

| 分類 | パッケージまたは CLI | 用途 |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | ブラウザでキャンバスやアニメーションシーンを編集 |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | エージェントによるキャンバス読み取り、提案検証、コマンド実行 |
|  | [`@galacean/export-media`](../../api/export-media/) | シーンを動画、アニメーション、画像として出力 |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | `DESIGN.md` を解析してデザインテーマを生成 |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | React でテーマをプレビュー、編集 |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | React でスライドと SVG 要素を編集 |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | 文書カードに PDF、Web ページ、表計算、3D モデルなどのビューアーを提供 |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | クライアントとサーバー間のリクエスト、イベント、ファイル形式を共有 |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | プロジェクトサービスへの接続、イベント購読、`/renderer` による文書表示 |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | プロジェクト、共同編集、タスクのサービスに独自エージェントを接続 |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | ワークスペースのファイルを宣言・検証して成果物を納品。`artis-workspace` コマンドを提供 |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | UI デザイン、メディア生成、SVG スライドを必要に応じて有効化し、ツール、モード、ビューアーを登録 |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | ローカルサービスを起動し、Web ページを独自エージェントとペアリング |

## システムの関係

Galacean Effectsはレンダリングとシーン実行を提供します。Artisは要素、インタラクション、コマンド、履歴を管理します。Canvas Bridgeはスナップショットを読み取り、許可されたコマンドを検証して実行します。ホストはモデル、ユーザーの意思決定、プロジェクト、永続化を管理します。[AIネイティブクリエイティブインフラストラクチャ](../developer-ai-native-architecture/)を参照してください。

## 推奨される順序

1. データモードを選択します。ビジネス要素にはArtis、既存のEffects JSONSceneデータやシーンアニメーションにはSceneArtisを使用します。
2. 非ゼロのコンテナで初期化し、編集、保存、破棄を接続します。
3. 必要に応じて、Bridgeのコンテキスト、検証、確認、実行、レシートフィードバックを追加します。
4. ビジネスに合わせて、生成、相談、アーティファクト、コラボレーション、リカバリを追加します。共有バージョンとホストの認可には明示的な設計が必要です。

## キャンバスと拡張機能のリファレンス

- [Artisキャンバス](../developer-artis/)と[SceneArtisシーン](../developer-scene/)
- [イベントとホスト統合](../developer-events/)と[データコントラクト](../developer-data/)
- [拡張機能](../developer-extensions/)、[キーボードショートカット](../developer-keybindings/)、[Gizmo設定](../developer-gizmo-config/)
- [要素エディタUI](../developer-element-editor/)と[トラブルシューティング](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/)、[独自のエージェント](../developer-agent-integration/)、[Studio](../developer-studio-integration/)

エクスポートについては、[Artis API](../../api/artis/)と[Agent SDK API](../../api/agent-sdk/)を参照してください。コマンドは[開発ガイド](https://github.com/galacean/artis/blob/HEAD/docs/developing.md)に記載されています。バージョンとピア依存関係は、実際に使用するパッケージに対して確認してください。
