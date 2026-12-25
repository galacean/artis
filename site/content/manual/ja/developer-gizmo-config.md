# Gizmoの外観とインタラクションの設定

GizmoConfig は `preferences` とは別の設定 API を通じて、線幅、色、ブラシ、マスク、ズームの増分、ハンドルを設定します。組み込みの定義、既定値、型は `@galacean/effects-plugin-editor-gizmo` の 2D エクスポートと [Artis API](../../api/artis/) に従います。

## 構築時のデフォルト

`gizmoConfig(definition, partial)`を使用して、定義とオーバーライドを組み合わせます:

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

オーバーライドは`ConfigManager.set`のマージセマンティクスを再利用します: 部分値に存在するフィールドのみが置き換えられ、他のフィールドはデフォルトを維持します。1つのトークンに対する複数のオーバーライドは配列順にマージされます。構築時のオーバーライドは製品のデフォルトベースラインであり、ロックではありません。

`preferences`と`gizmoConfigs`は別個のものです: 前者はエンドユーザーの設定を保存し、後者は製品のインタラクションとビジュアルのデフォルトを定義します。 初期化時はルーラーの `enabled` と `linesVisible` に `preferences.ruler` の値を使用します。

## 実行時の読み取りと更新

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | 動作 |
| --- | --- |
| `get(definition)` | 初回読み取り時にデフォルトを初期化し、凍結された読み取り専用のコピーを返す |
| `set(definition, partial)` | 部分値を浅くマージする。値が変更されていない場合はイベントを発行しない |
| `reset(definition)` | 定義のデフォルトを復元する |
| `onChange(definition, listener)` | 1つのトークンを購読し、購読解除関数を返す |

`get()`から返されたオブジェクトやそのネストされた値を変更しないでください。組み込み設定は主にフィールドチェックにTypeScriptを使用します。追加の実行時検証は、定義が`validate`を宣言した場合にのみ実行されます。

## 組み込み設定ファミリー

主な組み込みトークンは次のとおりです:

| 目的 | 設定 |
| --- | --- |
| ホイールズームとパン | `viewportNavigationConfig` |
| ルーラー表示、ガイドの操作とスナップ | `rulerConfig` |
| ビューポート境界、外側マスク、セーフエリア | `viewportOverlayConfig` |
| 事前選択、領域選択、ビデオプレビュー | `selectionPreviewConfig` |
| 移動/リサイズのスナップガイド | `selectionSnapConfig` |
| トランスフォームのワイヤーフレーム、ハンドル、ラベル、アイテムアイコン | `resizeSelectionConfig` |
| 画像の切り抜きと拡張グリッド | `imageCutConfig`、`imageExpandConfig` |
| ブラシマスク | `maskConfig` |
| 精密なSpriteテキスト編集ボックス | `spriteTextEditConfig` |
| ビデオ/ジェネレータのフィードバックアイコン | `iconConfig` |
| アイテム作成のワイヤーフレーム | `itemCreateConfig` |
| ローディングシェーダー | `loadingConfig` |
| Effects子アイテムの編集 | `effectsEditModeConfig` |

正確なフィールド、デフォルト、型については、マニュアルで2つ目の完全なフィールド表を維持するのではなく、[Artis API](../../api/artis/)の設定型を使用してください。

## SceneArtisの違い

構築後、SceneArtisは`viewportOverlayConfig.outerMaskEnabled`を`false`に強制します。このフィールドに対する構築時のオーバーライドは持続しません。製品が外側マスクを必要とする場合は、インスタンス作成後に実行時のConfigManagerを通じて設定してください。

## カスタム設定

カスタムGizmoは、`defineConfig`でビジネスプレフィックス付きのトークンを定義し、それを`ArtisOptions.gizmoConfigs`に追加できます。同じIDを持つ異なる定義は競合します。組み込みGizmoの色は `0xRRGGBBAA` 形式です（例: 不透明な青は `0x3B82F6FF`）。末尾2桁はアルファ値で、`00` は完全な透明、`FF` は不透明を表します。半透明の塗りつぶしでは色の値にアルファ値を指定します。独立したアルファ設定フィールドは使用しません。線幅、ヒット距離、ハンドルサイズを異なるDPRとズームレベルで検証してください。

カスタムGizmoとStateのライフサイクルガイダンスについては、[Extensions](../developer-extensions/)を参照してください。
