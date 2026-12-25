# データコントラクト、アーキテクチャ、ランタイム要件

Artis は、ビジネスデータ、Command/History、State ベースのキャンバスインタラクション、Player プロジェクション、シーンエクスポートを 1 つのインスタンスに統合します。ホストは UI、権限、アップロード、ネットワーク永続化を担い、Artis は編集セッション内での整合性を維持します。読み取り専用の State と再生はインタラクション上の制約であり、サーバー側の認可ではありません。

## Artis と SceneArtis の信頼できる情報源

| モード | 初期入力 | 編集の信頼できる情報源 | 永続化出力 |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`、URL、または複数のソース | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

Artis は要素配列を自前で管理するプロダクトに適しています。SceneArtis は再利用される Effects 出力、複数シーン、サイズバリアントに適しています。どちらのモードも Command を使用して History とランタイム同期を維持します。JSONScene、Store、Player を同時に直接変更しないでください。

## ID と書き込み境界

Artis にはビジネス Item ID、Effects ランタイム Item ID、Scene ID があります。公開される選択、イベント、Command 引数、item API はビジネス ID を使用します。Player ID はランタイムマッピングであり、永続化すべきではありません。Scene ID は `activeSceneId`、シーン切り替え、シーン単位のエクスポートをサポートします。配列インデックスは現在のスナップショットに対してのみ有効です。

undo、redo、永続化を必要とする変更は Command 経由でルーティングしてください:

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

Store、Player、オブジェクトプロパティへの直接書き込みは自動的に History に記録されません。非同期リソースの変更をサーバーにコミットする前に `completion` を待機してください。

## イベントと永続化

- 永続化のトリガーには `scene.datachange` を使用しますが、ドラッグや非同期リソース更新中に頻繁に発火する可能性があるため、デバウンス、スロットル、またはバージョン単位のマージを行ってください。
- ローカルのプロパティパネル更新には `item.propertychange` を、選択 UI には `selection.change` を使用してください。
- `SceneArtis`: `scene.datachange` のペイロードは `ArtisData` です。ルーラーを含む編集状態は `exportSnapshot()` で保存し、`reproduce()` で復元します。`exportScene*()` はルーラーを含まない再生用 JSON を出力します。
- `exportScene*()` は分離されたコピーを返します。これを変更しても内部の Store は変更されません。

## Agent Studio 共有キャンバス境界

Agent Studio はアプリケーション層で Yjs ドキュメントを使用して同一プロジェクトのウィンドウ間を同期し、永続化はデーモンが処理します。ブラウザバインディングは共有アイテムを Artis にプロジェクションします。ビューポート、選択、レンダーキャッシュはローカルに保持されます。Undo は現在のウィンドウで開始された変更を追跡します。

デーモンはキャンバスドキュメント、バージョン、条件付きコミットレシートを `app.sqlite` に保存します。データベースはスキーマ 1 を使用し、プロジェクトと会話タイトルのソースを記録します。開発検証には専用の `ARTIS_AGENT_DATA_DIR` を使用してください。デプロイとストレージの詳細は[デーモンリファレンス](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README.md)を参照してください。

これは Agent Studio の統合であり、Artis や公開 Canvas Bridge における自動マルチプレイヤーサポートではありません。カスタムホストは引き続きトランスポート、永続化、権限、履歴ポリシーを実装します。Agent Studio のプロポーザルコミットは保存済みバージョンとコンテンツハッシュを検証します。手動編集のマージはプロポーザル検証をバイパスしません。

## ライフサイクルとシステム境界

`BaseArtis` コンポジションルートは Item、Command、History、State、Gizmo、Selection、View、Preferences、およびオプション機能を組み立てます。Effects Player はランタイムプロジェクションです。SceneArtis は Command および undo/redo の後に編集を JSONScene に同期します。破棄は Player、Gizmo、DOM リスナー、サブスクリプション、GPU リソースを解放します。`dispose()` 後にインスタンスを再利用することはできません。

ビジネス拡張はパッケージルート API に依存すべきであり、Store、Renderer、Player アダプター、内部配線に依存すべきではありません。公開型とメンバーについては [Artis API](../../api/artis/) を参照してください。

## ブラウザとリソース要件

Artis はモダンな ES モジュール、DOM、Canvas、WebGL を必要とします。構築前にコンテナを非ゼロの寸法でマウントしてください。非表示のコンテナが可視になったらレイアウトを再評価してください。ブラウザポリシーやドライバーが WebGL コンテキストの作成や復元を妨げる可能性があります。

リモートの画像、動画、フォント、JSONScene リソースはブラウザの CORS および MIME 要件を満たす必要があります。ホストはリソースのタイムアウト、フォールバック、コンテキストロストからの復元、メモリプレッシャー、破棄を処理すべきです。リポジトリの Browserslist は静的な lint ベースラインであり、互換性の保証ではありません。リリース前に実際のターゲットブラウザ、デバイス、DPR、ネットワーク条件、WebGL 復元を検証してください。

## Agent とアプリケーションデータの境界

公開 Canvas スナップショット、プロポーザル、結果は JSON セーフなトランスポートコントラクトであり、完全なプロジェクトデータベースではありません。スナップショットは切り詰められる可能性があり、ロスレスバックアップではありません。作業はそのビジネスデータコントラクトを通じて永続化してください。

Bridge リビジョン、共有キャンバスバージョン、brief/インタラクションバージョン、アーティファクトリビジョンはそれぞれ異なる境界を保護します。並行性と永続化は別々に処理してください。[アーキテクチャ](../developer-ai-native-architecture/)と [Studio データフロー](../developer-studio-integration/)を参照してください。
