# Artis イベントとホスト統合

Artis のトップレベルイベントは `<domain>.<action>` の命名規則を使用します。`BaseArtisEvents` は Artis と SceneArtis で共有されます。通常の Artis は編集 State イベントも公開します。完全なペイロード型については [Artis API](../../api/artis/) を参照してください。

## 購読とクリーンアップ

初期化や読み込みを監視する場合は、`run()` より前に購読してください。`on()` と `off()` には同じ関数参照を渡します。アンマウント時は、`dispose()` を呼び出す前にホストリスナーを削除してください。インスタンスは自身の購読をクリーンアップしますが、ホスト側でもクロージャ、タイマー、永続化キューをクリアする必要があります。

```ts
import type { Artis, ArtisEvents } from '@galacean/artis'

export function bindEditorEvents (artis: Artis): () => void {
  const onSelection = (ids: ArtisEvents['selection.change'][0]): void => {
    updateSelectionPanel(ids)
  }
  const onReady = (): void => hideEditorLoading()

  artis.on('selection.change', onSelection)
  artis.on('artis.ready', onReady)
  return () => {
    artis.off('selection.change', onSelection)
    artis.off('artis.ready', onReady)
  }
}
```

`artis.init` は構築中に同期的に発火するため、通常は呼び出し元がインスタンスを受け取る前に発生します。アプリケーションの初期化には `artis.ready` を使用してください。

## 永続化とローカル UI

`scene.datachange` はコマンド同期、非同期リソース更新、undo/redo の後に発火します。ドラッグ中に頻繁に発火する可能性があります。イベントのペイロードは `ArtisData` です。編集状態の保存方法は [データガイド](../developer-data/) を参照してください。

イベントごとにネットワークリクエストを発行するのではなく、デバウンス、スロットル、またはバージョン単位の書き込みを行ってください。ローカル UI の更新と完全な永続化を分離します: プロパティパネルには `item.propertychange`、選択とホバーには `selection.change` / `selection.preselectchange`、ズームと平行移動には `view.transform` を使用してください。

## 履歴、エラー、WebGL リカバリ

`history.change` は execute、undo、redo、その他の履歴変更を報告します。`item.dragstart`、`item.drag`、`item.dragend` のペイロードは Item ID ではなくインタラクション種別の文字列です。選択された要素については選択 API を照会してください。

`artis.error` は実際の失敗を表し、診断スナップショットを含みます。`artis.warning` はランタイムが縮退して継続したことを意味します。これらを同じエラーポリシーとして扱わないでください。`renderer.contextlost` と `renderer.contextrestored` は WebGL リカバリを報告します。復元イベントには同期の失敗が含まれる場合があります。コンストラクタオプション `contextRecovery` が有効な場合、そのコールバックはリカバリのオーケストレーションに適しており、トップレベルのレンダラーイベントは UI 更新に適しています。

| イベント | ペイロード | 目的 |
| --- | --- | --- |
| `artis.ready` | なし | インスタンスが操作可能になった時点で発火します。`run()` の Promise はその後に解決されます。 |
| `scene.loaded` | なし | Player シーンが読み込まれた。SceneArtis がシーンを切り替えると繰り返し発火する可能性がある |
| `scene.datachange` | `ArtisData` | 編集データが変更された |
| `selection.change` | `string[]` | ビジネス要素 ID が選択された |
| `selection.preselectchange` | `string \| undefined` | ホバーによるプリセレクションが変更された |
| `item.propertychange` | `{ id, propertyKeys }` | 変更されたアイテムとフィールド |
| `history.change` | `HistoryOperation` | 履歴状態が変更された |
| `renderer.contextlost` | なし | WebGL コンテキストが失われた |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | コンテキストの復元と同期結果 |
| `artis.error` / `artis.warning` | 診断データ | 失敗と回復可能な問題を別々に処理する |
| `font.loadfailed` | `FontLoadFailedEventInfo` | すべてのフォント読み込み試行が失敗した後のリカバリ |

`item.errorCreate` はアイテム作成中のリソース失敗にのみ適用されます。発火時にはエラー状態が設定され、読み込みはアクティブなままです。エラー状態はランタイム専用であり、Schema には保存されません。カスタムエラーテキストは保存されます。フォントフォールバックを適用する前に、アイテムがまだ存在し、フォント値が変更されていないことを確認してください。遅延したフォールバックが後続のユーザー編集を上書きしないよう、同じコマンドを使用してください。

`item.errorCreate` と `font.loadfailed` には、オプションの HTTP ステータスとリソース URL を含めることができます。コマンドは `failure` / `failures` (`CommandFailureInfo`) も公開しており、ステージ、分類、アイテム、リクエストコンテキストを提供します。通常のメディア失敗が必ずしも `completion` を拒否するわけではありません。永続化や成功報告の前に診断を確認してください。[リソース失敗のトラブルシューティング](../developer-troubleshooting/) を参照してください。

## Artis 専用イベント

通常の Artis は State イベントと画像編集イベントも公開します:

| イベント | ペイロード | 目的 |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | 編集 State が変更された |
| `image-cut.change` | `{ box: Box2 }` | 画像クロップのピクセル境界が変更された |
| `image-expand.change` | `{ box: Box2 }` | 画像拡張のピクセル境界が変更された |

`source` は `states.activate/push/pop` に渡されるホストコンテキストです。初期 State は構築中にアクティブ化されるため、外部のコンシューマーは通常、以降の遷移のみを受け取ります。

SceneArtis はこれらのトップレベル State イベントを転送しません。高度な State/Gizmo 拡張を実装する場合にのみ、公開されている `StateManager` を購読してください:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

再生、停止、読み取り専用のシーン切り替えも StateManager イベントをトリガーする場合があります。完全なイベント形状については [Artis API](../../api/artis/) を参照してください。

## フォント読み込み失敗からのリカバリ

`fontLoadMaxAttempts` のデフォルトは 3 回の試行で、最初のリクエストを含みます。`font.loadfailed` はすべての試行が失敗した後にのみ発火します。フォールバック URL を解決した後、同じフォントコマンドを実行し、その `completion` を待機します:

```ts
artis.on('font.loadfailed', async info => {
  const item = artis.item.getArtisItem(info.itemId)
  if (item?.type !== ArtisItemType.TEXT ||
      item.property.fontFamily !== info.fontFamily ||
      item.property.fontUrl !== info.fontUrl) return

  const fontUrl = await resolveFallbackFont(info)
  const current = artis.item.getArtisItem(info.itemId)
  if (current?.type !== ArtisItemType.TEXT ||
      current.property.fontFamily !== info.fontFamily ||
      current.property.fontUrl !== info.fontUrl) return

  const command = artis.command.execute('item.setFontFamily', {
    itemId: info.itemId,
    fontFamily: info.fontFamily,
    fontUrl,
  })
  await command.completion
})
```

遅延したレスポンスが後続の編集を上書きしないよう、非同期フォールバックを適用する前にアイテムとフォント値を再確認してください。undo/redo がまだ参照している可能性がある間は、`blob:` URL を取り消さないでください。

## 他のオブジェクトのイベント

これらはトップレベルの Artis イベントではありません:

- `artis.operations.exporter` の進捗イベントと完了イベント。
- `artis.states` の StateManager `stateChange`、`transitionError`、およびレジストリイベント。
- カスタム `PluginSystem` からの `activate/deactivate` コールバック。
- ネイティブ DOM、Effects Player、カスタム Gizmo のイベント。

## Artis と SceneArtis の違い

通常の Artis は `state.change`、`image-cut.change`、`image-expand.change` を転送します。SceneArtis はこれらのトップレベルイベントを転送しません。高度な State/Gizmo 拡張は `sceneArtis.states` を購読できます。再生、シーン読み込み、データ変更には公開名前空間と共有イベントを優先してください。

キーボードバインディングと State/Command 統合については [拡張とインタラクション](../developer-extensions/) を、完全なイベント型については [Artis API](../../api/artis/) を参照してください。

## イベントを Agent コンテキストに接続する

キャンバスイベントはホストコンテキストと保存キューをトリガーします。Bridge `subscribe()` は正規化された変更を提供します。タスクの前に新しいスナップショットを読み取り、その後でそのレシートを処理してください。選択/ビューイベントは保存を確立するものではなく、各イベントが新しいモデルタスクを開始すべきではありません。

アンマウント時は、進行中のホストリクエストをキャンセルし、購読を解除し、Bridge を破棄してから Artis を破棄します。再構築後に再バインドし、古いレスポンスが新しいキャンバスに到達しないようにしてください。[agent 統合](../developer-agent-integration/) を参照してください。
