# Artis Canvas の統合

Artis はブラウザ上で動作し、ゼロでない寸法を持つマウント済みのコンテナを必要とします。この例では、最小限のライフサイクル（インスタンスの作成、アイテムの読み込み、破棄）を示します。

## 統合に関する注意事項

- インスタンスはクライアント側で作成してください。SSR ページでは、コンテナがマウントされるまで待機します。
- 構築前に、コンテナに安定したゼロでない寸法を設定してください。
- `run()` はインスタンスごとに 1 回だけ呼び出してください。ドキュメント全体を置き換える場合は、古いインスタンスを破棄して新しいインスタンスを作成します。
- 取り消し可能な書き込みには Commands/Operations を使用してください。ランタイムの Player ID ではなく、ビジネス Schema を永続化してください。
- コンポーネントのアンマウント時またはルート変更時に、`dispose()` を呼び出し、ホストのイベントリスナーを削除してください。

モードの選択と実行入力については、[Artis API](../../api/artis/)および [SceneArtis 統合トピック](../developer-scene/)を参照してください。

## インストールとブラウザ環境

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` はピア依存関係です。パッケージで宣言されているバージョンを使用してください。Artis にはブラウザの DOM、Canvas、および WebGL が必要です。SSR アプリケーションでは、クライアントのコンテナがマウントされた後にインスタンスを作成してください。コンテナには安定したゼロでない寸法を設定します。

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## 最小構成の統合

必要なイベントは `run()` の前に購読します。`run()` はインスタンスごとに 1 回だけ呼び出し、ドキュメント全体の差し替えでは古いインスタンスを破棄して新しく作成します。

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

初期化に失敗した場合、およびアンマウント時には、インスタンスを破棄してください。

## 構築オプション

初期インスタンス状態には `ArtisOptions` を使用してください。ランタイムの変更には、該当する名前空間を使用してください。

| フィールド | デフォルト | 目的 |
| --- | --- | --- |
| `background` | 未設定 | `color`、`image`、`chess-board`、または `dot-board` の背景 |
| `enableHistory` | `true` | 取り消し可能なコマンドを記録する |
| `maxHistoryLength` | `100` | 履歴の上限。1 以上の整数であること |
| `states` / `defaultState` | `[]` / `move` | 追加の State と初期 State の ID |
| `preferences` | 組み込みのデフォルト | 初期ページ、アイテム、ルーラー、スクリーンショット、サイズ適応、および非同期読み込みの設定 |
| `gizmoConfigs` | `[]` | 製品レベルの Gizmo オーバーライド。配列の順序でマージされる |
| `perf` | `false` | 構築中のパフォーマンス収集を有効にする。レポートを受け取るにはモニターが別途必要 |
| `fallbackSize` | `[1024, 1024]` | リソースの寸法が欠落または無効な場合のフォールバック。両方の値が正の有限数であること |
| `fontLoadMaxAttempts` | `3` | 最初の試行を含む、フォント読み込みの最大試行回数。最小値は 1 |
| `editGotoPlaying` | `true` | 編集リフレッシュ後に Renderer が再生を継続するかどうか |
| `assetImportProvider` | 未設定 | ホストのファイルアップロードおよび Effect 前処理機能 |
| `contextRecovery` | 未設定 | WebGL コンテキストの喪失および復元のコールバック。設定すると復元が有効になる |

`preferences` はエンドユーザーの設定であり、`gizmoConfigs` は製品のインタラクションのデフォルトです。これらは相互に置き換え可能ではありません。[Gizmo の設定](../developer-gizmo-config/)および [Artis API](../../api/artis/)を参照してください。

## 書き込み、履歴、永続化

History に入るべき変更は、`artis.command` または Command に基づく `artis.operations` メソッドを経由させ、非同期 Command の `completion` を待機してください。

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

`artis.command.executePlan()` は、サポートされている 2〜4 個の同期コマンドを 1 つの取り消し可能なトランザクションにまとめます。各ステップの `commandId` が、`args` の完了と型チェックを決定します。ステップの配列に型を付けるには `AtomicCommandStep` を使用し、現在のインスタンスに登録されているサポート対象のコマンドを検索するには `getAtomicPlanCommands()` を使用してください。

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

`artis.item.getItemSchemas(undefined, true)` で取得した `items` と `artis.operations.rulerData` で取得した `ruler` を一緒に永続化してください。低レベルの Element、Item、Store、または Player オブジェクトを直接変更しても History には入らず、同期がバイパスされる可能性があります。`scene.datachange` は、ドラッグ中や非同期リソースの更新中に頻繁に発火する可能性があります。デバウンス、スロットル、またはバージョン単位での永続化を行ってください。

ビジネス ID は Player のランタイム ID と異なる場合があります。永続化するのは、安定した一意のビジネス ID のみにしてください。一般的な名前空間には、`element`、`operations`、`item`、`command`、`history`、`selection`、`view`、`states`、`gizmos`、`preferences`、`keybinding`、および `screenshot` が含まれます。完全なシンボルと型については、[API リファレンス](../../api/artis/)を参照してください。

## イベント、エラー、復元

`run()` を呼び出す前に、`artis.ready`、`scene.loaded`、およびビジネスイベントを購読してください。永続化をキューに追加するには `scene.datachange` を、ホストの診断には `artis.error` / `artis.warning` を使用してください。ペイロード、タイミング、復元動作については、[イベントと状態](../developer-events/)を参照してください。

`contextRecovery` が設定されている場合、Artis は WebGL コンテキストの喪失と復元を処理します。復元中は書き込みがブロックされる場合があります。`recreate()` は新しいインスタンスを返します。ビジネスリスナーは古いインスタンスから移行されないため、参照を置き換えて再バインドしてください。再作成の前に、コマンドと非同期リソース処理が完了するのを待機してください。

## アセット、スクリーンショット、UMD

ホストは、ローカルの画像、動画、および Effect のインポート用に `assetImportProvider` を提供します。部分的なスクリーンショットには `artis.screenshot.generateByItemIds()` を使用してください。HTML Card は、他の要素と合成される前に現在のサイズでラスタライズされます。

### カードのスクリーンショット

ポスターの書き出しにはキャンバスでの回転や切り抜きを反映し、Web ページのボタンへの注釈にはクリック時にカード内で見えていた範囲を使います。どちらも `artis.screenshot` で取得できます。

```ts
const card = await artis.screenshot.captureCard(id, {
  cardCaptureMode: 'viewport',
  cardPixelRatio: 2,
});

const preview = await artis.screenshot.generateByItemIds(ids, {
  cardCaptureMode: 'viewport',
  onCardCaptureFailure: 'placeholder',
});
```

`captureCard` はシーン変換前の PNG データ URL を返します。既定の `fail` ではカードを撮影できないグループが `undefined` を返し、他のグループの書き出しは続行できます。`placeholder` は元の位置に欠落を示す記号を描きます。`cardCaptureStyle` は撮影時だけ適用されます。

SDK が作成する隔離 HTML カードではスクリプトと Blob モジュールを許可します。ESM では初回撮影時に読み込む `dist/capture/` を残してください。独自の HTTP プレビューを提供する Node ホストは `@galacean/artis/capture` から `captureAssets` をインポートし、iframe のエントリーレスポンス末尾に `bridge` の内容をインラインスクリプトとして追加します。同じ URL への `?__artis_capture=v1` リクエストには `renderer` を JavaScript モジュールとして返します。両方にプレビューのアクセス制御と CSP を適用します。隔離された外部ページには撮影用スクリプトの組み込みが必要です。

UMD デプロイメントでは、最初に GE ランタイムを読み込み、次に依存関係の順序でプラグインを読み込み、最後に Artis を読み込んでください。`editor-gizmo` は GUI、リッチテキスト、およびマルチメディアのプラグインに依存しています。グローバル名と完全なスクリプト例については、[パッケージ UMD リファレンス](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn)を参照してください。本番環境では CDN アセットをセルフホストしてください。

### Artis App のビューアーで注釈を有効にする

信頼できるビューアーのマウント関数で、任意の `DocumentContext.annotation` を使います。スライドの現在のページをキャンバスから選択するか、ビューアーのボタンで `request()` を呼び出すと編集可能な下書きが開きます。ユーザーが送信するとタスクが作成されます。

```ts
const current = () => ({
  id: pages[index],
  label: title,
  role: 'slide',
  metadata: { page: index + 1, source: pages[index] },
});
const surface = context.annotation?.registerSurface({
  id: 'slides.page',
  hitTest: () => current(),
});
button.onclick = () => surface?.request({ target: current() });
return () => surface?.dispose();
```

カードごとに Surface を 1 つ登録できます。同じ文書バージョン内でオブジェクト ID を維持します。`hitTest([x, y], signal)` には表示領域の左上を `[0, 0]`、右下を `[1, 1]` とした相対座標が渡ります。非同期で応答でき、350 ミリ秒を過ぎると通常のキャンバス注釈に切り替わります。任意の `rect` に左端、上端、幅、高さを同じ単位で指定します。`metadata` にはユーザーが共有を認めた情報だけを含めてください。

ヒット結果の `controls` には色、範囲、選択リスト、スイッチを指定できます。`applyControl(id, value, phase)` でプレビューの `preview`、元の表示との比較の `preview-original`、復元の `reset` を処理します。一時的なプレビューは作品に保存しません。メッセージには変更した項目の元の値と希望の値が含まれます。

## 統合チェックリスト

- コンテナは構築前にマウントされ、ゼロでない寸法を持っている。
- アイテム ID は一意で安定しており、ビジネスの永続化で Player ID を保存していない。
- 書き込みは Commands/Operations を経由し、非同期処理は待機されている。
- 高頻度のデータイベントはまとめられている。
- アンマウント時にホストリスナーが削除され、`dispose()` が呼び出されている。
- インポートは `@galacean/artis` パッケージのルートから行われている。

## Canvas のみの製品に必要なもの

上記のライフサイクルには、エージェント、デーモン、モデルの認証情報、または Studio コラボレーションサービスは不要です。必要に応じて、独自のツール、永続化、アセット、およびエクスポートを追加してください。

`items` と `ruler` をサービスに保存し、再度開く際に `run({ items, ruler })` で新しいインスタンスに渡して、ビジネスアイテムとルーラーデータを復元してください。`scene.datachange` イベントは、バックエンドが保存したことを証明するものではありません。スロットリング、失敗したリクエスト、バージョンの順序を処理し、保存状態を表示してください。

安定したリソース URL を使用してください。スクリーンショットは編集可能なスキーマの代わりにはなりません。モデルを導入せずに、要素タイプごとにエクスポート機能を組み合わせてください。後から、[エージェント統合](../developer-agent-integration/)に従って、製品シェルを再構築せずに Bridge を追加できます。
