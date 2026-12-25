# SceneArtis シーンの統合

入力が Galacean Effects の `SceneArtis` である場合、または 1 つのインスタンスでシーンを切り替えたり、ビューポートバリアントを管理したり、シーンレベルの再生を制御したりする必要がある場合は、`JSONScene` を使用します。ビジネス所有の `ItemSchema[]` については、[Artis Canvas 統合](../developer-artis/)を使用してください。

## 最小限の統合

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountScene (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{ url: scene, views: [{ viewSize: [1080, 1920] }] }],
  }
  try {
    await artis.run(input)
  } catch (error) {
    artis.dispose()
    throw error
  }
  return () => artis.dispose()
}
```

コンテナはマウントされ、ゼロ以外の寸法を持つ必要があります。リモート URL はブラウザによって取得されるため、CORS を許可する必要があります。2 回目のリクエストを避けるには、既に読み込まれた JSONScene オブジェクトを渡してください。

## 入力とビューポートバリアント

`run()` は 1 つ以上のソースを受け入れます:

```ts
type SceneArtisRunInput = {
  sources: SceneSourceInput[]
  activeSceneId?: string
  typeTable?: ArtisItemTypeTable
  showStandardProduct?: boolean
}

type SceneSourceInput = {
  url: spec.JSONScene | string
  ruler?: Partial<RulerSceneData>
  views?: SceneView[]
}
```

各ソースはオリジナルシーンを作成します。各 `views` エントリはサイズバリアントを追加するため、1 つのソースから `1 + views.length` 個のシーンが生成されます。`activeSceneId` はデフォルトで最初のシーンになります。Generator、Card、Effects などの項目の型の曖昧さを解決するには `typeTable` を使用します。`showStandardProduct` は最初のオリジナルシーンを読み取り専用としてマークできます。

| `SceneView` フィールド | 説明 |
| --- | --- |
| `viewSize` | キャンバスの寸法 `[width, height]` |
| `safeArea` | インセット `[top, bottom, left, right]` |
| `direction` | サイズ適応方向、`x` または `y` |
| `tick` | 構築後に `gotoAndStop` に渡されるサンプル時間 |
| `ruler` | このビューのルーラー。既定では空で、元のシーンのガイドを継承しない |

SizeAdapt のリフローは `run()` オプションではなく、`preferences.sizeAdapt.enabled` によって制御されます。

## 再生、切り替え、編集

| API | 目的 |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | アクティブなシーンまたはシーンリストの分離されたコピーを読み取る |
| `switchScene(sceneId)` | シーン切り替えをキューに追加し、元に戻す/やり直しに含める |
| `play(time?)` / `stop(time?)` / `seek(time)` | シーンを再生、停止、またはシークする |
| `setPlaying(playing)` | 再生を設定する。時間が必要な場合は最初に `seek()` を呼び出す |
| `setSafeAreaEnabled(enabled)` | セーフエリアを表示または非表示にする |
| `exportScene*()` | クローンされた現在、選択中、またはすべての JSONScene データをエクスポートする |
| `recreate()` / `reproduce(input)` | 現在の状態またはキャプチャされたスナップショットから再構築する |

`switchScene()` は `Promise<SceneSwitchResult>` を返します。完了を待って `result.ok` を確認してください。シーンの切り替えは内部でキューに追加されます。`run()` と `reproduce()` を同時に呼び出さないでください。

Store やランタイム Player に書き込むのではなく、`command.execute()` または `operations` を使用してデータを編集してください。SceneArtis は元に戻す/やり直しを含め、Item の編集を JSONScene に同期します。

## 永続化、復元、破棄

`scene.datachange` のペイロードは `ArtisData` です。ルーラーを含む編集状態は `exportSnapshot()` で保存し、`reproduce()` で復元します。`exportScene*()` はルーラーを含まない再生用 JSON を出力します。高頻度の保存にはデバウンス、統合、またはバージョン管理を使用してください。

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

`run()` の前に `scene.loaded`、`artis.ready`、`artis.error`、`renderer.contextlost` を購読してください。初期化エラー後またはアンマウント時に `dispose()` を呼び出し、ホストのリスナーを削除してください。再生および読み取り専用マーカーはホストの認可を置き換えるものではありません。

## 統合チェックリスト

- `sources`: 少なくとも 1 つのソースを提供する。リモートアセットには CORS を許可するか、解析済みオブジェクトを渡す。
- `safeArea` の順序は `[top, bottom, left, right]` です。
- Commands/Operations を通じて編集し、`exportSnapshot()` で永続化する。
- `run()` と `reproduce()` を同時に実行しない。ティアダウン時に破棄する。

完全な型については [Artis API リファレンス](../../api/artis/)を参照してください。
