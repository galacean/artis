# Artis キーボードショートカットの設定

Artis は `artis.keybinding` を公開しており、キーの組み合わせをコマンドまたはカスタムハンドラーにマッピングします。コマンドは履歴に入ることができます。ハンドラーは、元に戻す/やり直しや編集モードの終了など、コマンド以外のアクション、または実行時コンテキストを必要とするアクションに適しています。

## 組み込みショートカット

デフォルトプロファイルは `default` です。`Cmd` はプラットフォーム非依存です。macOS では `metaKey` に、Windows/Linux では `ctrlKey` に一致します。

| コマンド | デフォルトショートカット | アクション |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | 元に戻す / やり直し |
| `item.delete` | `Delete` | 選択項目を削除 |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | グループ化 / グループ解除 |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | 整列 |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | 水平方向 / 垂直方向に中央揃え |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | 水平方向 / 垂直方向に分布 |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | 最前面へ移動 / 最背面へ移動 |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | 1 レイヤー前面へ / 背面へ移動 |
| `selection.all` | `Cmd+A` | すべて選択 |
| `state.exitToMove` | `Esc` | 現在の State を離れて Move に切り替え |
| `text.exit` | テキスト編集中は `Esc` | テキスト編集を終了 |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | ズームイン / ズームアウト |
| `viewport.resetZoom` | `Cmd+0` | ズームをリセット |
| `viewport.fit` | `Cmd+Shift+0` | ビューポートに合わせる |

`Esc` は相互排他的なスコープで再利用できます。テキスト編集外では Move に戻り、テキスト編集中はテキスト編集を終了します。textarea/input にフォーカスがある場合、`global` のバインディングはスキップされ、`editing` のバインディングのみが許可されます。

## バインディングの登録と管理

`commandId` または `handler` のいずれかを登録します:

```ts
artis.keybinding.register({
  id: 'vendor.panRight',
  combo: { key: 'arrowright', alt: true },
  commandId: 'viewport.move',
  args: { deltaX: 16, deltaY: 0 },
})

artis.keybinding.register({
  id: 'vendor.save',
  combo: { key: 's', ctrl: true },
  handler: () => saveCurrentScene(),
  label: 'Save',
})

artis.keybinding.setKey('item.delete', { key: 'x', ctrl: true })
artis.keybinding.disable('item.delete')
artis.keybinding.enable('item.delete')
artis.keybinding.unregister('vendor.save')
```

組み込みコマンドを選択すると、その `args` の補完と型チェックが有効になります。コマンドが空のオブジェクトを受け入れる場合は `args` を省略します。バインディングを別途宣言する際にコマンドのパラメーター型を保持するには `KeyBindingSpec<'viewport.move'>` を使用します。

組み込みバインディングの登録解除は削除ではなく無効化になります。カスタムバインディングは削除されます。`getAll()` はアクティブなプロファイルのバインディングを読み取ります。`on()` は登録、キー変更、有効状態、プロファイル変更を購読し、購読解除関数を返します。

## 競合とプロファイル

- `register` / `setKey` は、同じスコープ内で別の ID が同じ組み合わせを使用している場合に `DuplicateComboError` をスローします。
- 異なるスコープでは、Escape のような相互排他的な状態に対して同じ組み合わせを再利用できます。
- `force` による上書きはありません。先に現在の所有者を登録解除するか変更してください。
- カスタムプロファイルには `saveProfile(id)`、`switchProfile(id)`、`deleteProfile(id)` を使用します。`default` プロファイルは削除できません。

キーの上書きと無効状態は localStorage に保存され、アクティブなプロファイルは別途保存されます。プライバシーモードや SSR など localStorage のない環境では、インメモリストレージにフォールバックします。ハンドラーとコマンド ID は永続化されません。`pauseAll()` は実行時のみです。`artis.keybinding` は現在 `LocalStorageKeyBindingStore` を使用しており、公開されたカスタムストア注入ポイントはありません。

キーボードイベントは実行時の `Control` から取得されます。一致したバインディングはイベントを受け入れるため、Gizmo にもディスパッチされません。一致しないイベントは元のパスに従います（例: スペースキーによるパン）。

完全な `KeyBindingStore` とバインディング型については、[Artis API リファレンス](../../api/artis/)を参照してください。
