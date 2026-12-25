# Artis とキャンバスインタラクションの拡張

Artis の公開名前空間を組み合わせて使用することを推奨します。Store、Player、`GizmoManager.activeGizmos`、または内部配線を変更しないでください。組み込みの Command、State、Gizmo、Config との衝突を避けるため、拡張 ID にはビジネス名前空間のプレフィックス（例: `vendor.review.set`）を付けてください。

## 拡張ポイントの選択

| 要件 | 拡張ポイント | 履歴 |
| --- | --- | --- |
| アイテムにビジネスメタデータを保存する | `item.updateExtension` Command | 元に戻せる |
| 元に戻せるビジネスアクションを追加する | `artis.command.registerCommand` | Command によって定義される |
| ローカル画像、動画、Effects をインポートする | `ArtisOptions.assetImportProvider` + `asset.import` | 元に戻せる |
| HTML Card タイプを追加する | `artis.htmlCard.registry.register` | Card 編集コマンドによって定義される |
| ツール State またはキャンバスインタラクションを追加する | `artis.states` + `artis.gizmos` | State は履歴を分離できる |
| キーボードショートカットを追加する | `artis.keybinding.register` | バインドされた Command に依存する |
| アンロード可能な拡張バンドルを管理する | ホストライフサイクルまたは `PluginSystem<Artis>` | 拡張によって定義される |
| 組み込みツールの外観を変更する | `ArtisOptions.gizmoConfigs` | なし |

`ArtisItemMap` を拡張し、`run()` の前に `item.registerItemAdapter()` を呼ぶと、既存のコマンドと履歴の処理を使って新しい要素型を追加できます。

### エディターの継承契約

カスタムエディターは `BaseArtis` を継承し、`createStore()` と `createInstance()` を実装します。カスタム `BaseStore` は `items` と `unbind()` を実装します。`Artis` や `SceneArtis` を直接使う場合は、公開された拡張ポイントで機能を組み合わせます。

基底クラスの `run()` フローを再利用してください。構築フックは派生クラスのフィールド初期化前に `super()` 内で呼び出されます。インスタンスごとに独立した State オブジェクトを作成し、`prepareGizmo()` または `onReady()` をオーバーライドする場合は対応する `super` メソッドを呼び出してください。

`recreate()` では `createInstance()` で同じ種類のインスタンスを作成し、その拡張を再設定します。解放前に `captureRecreationInitializer()` で編集データを保存し、`disposeVariantResources()` で独自リソースを解放してクリーンアップの Promise を返してください。

## メタデータとコマンド

`ItemSchema.extension` は、レンダープロパティではない JSON セーフなビジネスデータを保存します。変更を履歴に記録し、データ同期をトリガーし、SceneArtis JSON に書き戻す必要がある場合は、組み込み Command を使用してください:

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` は第1階層のフィールドをマージします。`replace` は拡張オブジェクト全体を置き換えます。DOM ノード、関数、循環参照、Player Item、または大きなバイナリオブジェクトを保存しないでください。`operations.setItemExtension()` と `deleteItemExtensions()` は直接書き込みを行い、履歴エントリを作成しません。

カスタム Command は実行前のスナップショットをキャプチャし、`execute()`、`undo()`、`redo()` を実装する必要があります。実行を型付きビジネス関数でラップしてください。カスタムファクトリのパラメータ注釈は、他の呼び出し箇所での任意の文字列 Command ID を制約しません。組み込み ID をオーバーライドしないでください。カスタム Command はデフォルトで診断トレースに記録されます。内部技術コマンドには `recordable: false` を設定してください。`cancelBatch()` は履歴の集約をキャンセルするだけで、実行済みの子コマンドをロールバックしません。

## ローカルアセットのインポート

ローカルの `File` インポートには、構築時に `assetImportProvider` が必要です:

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

キャンセルまたはインスタンスの破棄で I/O を中断できるよう、ネットワークリクエストに `signal` を渡してください。空でない永続 URL を返してください。現在のページでのみ有効な一時 URL を永続化しないでください。Effect の準備では、置換ファイル、寸法、警告を返すことができます。

## HTML Card

Card タイプは、永続化された `cardType` をランタイム HTML にマッピングし、対応する Card Item を作成する前に登録する必要があります。コンテンツモードは `inline`、`dom`、およびマルチファイルの `document` です。更新は `artis.htmlCard.patch()` で適用してください。パッチハンドラが利用できない場合は `refresh()` を呼び出してください。iframe メッセージで合意された `source` を検証してください。信頼できない HTML をサンドボックス化し、DOM に挿入する前にサニタイズしてください。

Card タイプの登録を解除する前に、そのタイプのインスタンスがキャンバス上に残っていないことを確認してから、`artis.htmlCard.registry.unregister(type)` を呼び出してください。

## State と Gizmo

`options.states` でカスタムの `BaseState` を追加し、`defaultState` で初期 State の ID を指定します。State ID は一意にしてください。組み込みの `imageCut`、`imageExpand`、`imageMask`、`imageTextEdit` は `Artis` が提供します。

State はツールのライフサイクルを管理し、Gizmo は描画、ヒットテスト、入力を処理します。シンプルな拡張では、State と Gizmo ファクトリをアトミックに登録できます:

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// Leave the bundle's State before disposing the registration.
artis.states.activate('move')
registration.dispose()
```

`registerBundle()` は、いずれかの登録ステップが失敗した場合にロールバックします。既存の ID には `replace()` を明示的に使用してください。ライフサイクルにバインドされた Gizmo インスタンスを再利用しないでください。複雑なツールは `BaseState` を拡張して `onEnter/onExit/onSuspend/onResume` を実装できます。一時的なオーバーライドには `push()/pop()` を使用してください。State/Gizmo の順序、ツールライフサイクル、SceneArtis との違いについては [Artis API](../../api/artis/) を参照してください。

## プラグインライフサイクル

プロダクトプラグインはホスト側で組み合わせてください。プラグインは依存関係を宣言し、`activate/deactivate` を実装できます。Artis を破棄する前に非アクティブ化してください。新しいデータソースバリアントを実装し、完全な Renderer、Item、State、Gizmo、イベント、リカバリ、破棄の契約を維持する場合にのみ、`BaseArtis` を拡張してください。

関連する統合の詳細については、[キーボードショートカット](../developer-keybindings/)、[GizmoConfig](../developer-gizmo-config/)、[イベント](../developer-events/) を参照してください。

## 実装上の注意

### カスタムコマンド

組み込み Command ID の場合、`registerCommand()` はファクトリの引数と具体的な戻り値の型を `CommandRegistry` に対してチェックします。カスタム ID の場合は、ファクトリに `(args: Args) => ...` または `CommandFactory<Args, Result>` を注釈してください。

カスタム Command は実行前のスナップショットをキャプチャし、`execute()`、`undo()`、`redo()` を実装する必要があります。登録後、実行を型付きビジネス関数でラップしてください:

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

カスタムファクトリのパラメータ注釈は、他の呼び出し箇所での任意の文字列 Command ID を制約しません。組み込み ID をオーバーライドしないでください。カスタム Command はデフォルトで診断トレースに記録されます。内部技術コマンドには `recordable: false` を設定してください。`cancelBatch()` は履歴の集約をキャンセルするだけで、実行済みの子コマンドをロールバックしません。

### アセットのインポート

ローカル File をアップロードする場合、キャンセルまたはインスタンスの破棄で I/O を中断できるよう、ネットワークリクエストに `signal` を渡してください。空でない永続 URL を返してください。ページスコープの一時 URL をビジネスアセットとして永続化しないでください。Effect の準備では、置換ファイル、寸法、警告を返すことができます。インポートは `asset.import` で開始し、完了を待機してください:

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### State と Gizmo のライフサイクル

State の遷移は、古い State の終了フックと新しい State の開始フックをコミットする前に、完全なターゲット Gizmo グラフを構築します。失敗した場合、古い State と Gizmo は引き続き使用可能です。確認/キャンセルツールに独自の履歴セッションを持たせるには、`isolated = true` を設定してください。

Gizmo がインスタンス、構築依存関係、または動的ツールグラフを共有する必要がある場合は、`GizmoTool` を使用してください。通常の拡張では、組み合わせ、検査、アトミックなアンロードが容易なため、登録グラフを推奨します。Gizmo がポインタをキャプチャしている場合、古いセットのランタイム破棄は入力シーケンスが完了するまで遅延されます。

## 拡張コマンドをエージェントに公開する

Artis の登録とエージェントの認可は別々です。実行可能で元に戻せるコマンドを登録してから、`createArtisCanvasBridge` の `agentCommandMetadata` を通じてポリシーを提供してください。ファクトリだけではエージェントの権限は付与されず、本番 SDK コードは Skill ファイルを読み取りません。

| メタデータフィールド | ホスト定義 |
| --- | --- |
| `agentCallable` | エージェントが呼び出せるかどうか |
| `risk` / `requiresConfirmation` | モデルが弱められないリスクと確認ポリシー |
| `changesDocument` | 実行がドキュメントを変更するかどうか |
| `argsSchema` | 外部引数の検証 |
| `resolveTargetIds` | ネストされた参照や親子参照を含む、すべての読み取り/書き込みターゲット |

ディスカバリと実行は、メタデータを登録済みコマンドと交差させ、ターゲット、ロック、読み取り専用、リソースのチェックを適用します。名前にビジネスプレフィックスを使用してください。ただし、それらのプレフィックスから権限や書き込みを推測しないでください。[Canvas Bridge](../canvas-agent/) と [ホストの例](../developer-agent-integration/) を参照してください。
