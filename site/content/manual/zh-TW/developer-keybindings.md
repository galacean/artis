# 配置 Artis 快捷鍵

Artis 內建 `artis.keybinding`，把按鍵組合對映到 Command 或自定義 handler。Command 路徑可以進入 History；handler 適用於 undo/redo、退出編輯等非命令動作，或需要讀取執行時上下文的操作。

## 內建快捷鍵

預設 profile 為 `default`。`Cmd` 是平臺無關修飾鍵：macOS 匹配 `metaKey`，Windows/Linux 匹配 `ctrlKey`。

| 指令 | 預設鍵位 | 動作 |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | 撤銷 / 重做 |
| `item.delete` | `Delete` | 刪除選中元素 |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | 成組 / 解組 |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | 對齊 |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | 水平 / 垂直居中 |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | 水平 / 垂直分佈 |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | 置頂 / 置底 |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | 上移 / 下移一層 |
| `selection.all` | `Cmd+A` | 全選 |
| `state.exitToMove` | `Esc` | 退出當前 State 到 Move |
| `text.exit` | 文字編輯態的 `Esc` | 退出文字編輯 |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | 放大 / 縮小 |
| `viewport.resetZoom` | `Cmd+0` | 重置縮放 |
| `viewport.fit` | `Cmd+Shift+0` | 適應視口 |

`Esc` 在不同 scope 下可複用：非文字編輯態退出到 Move，文字編輯態退出文字編輯。textarea/input 聚焦時會跳過 `global` 繫結，僅允許 `editing` 繫結。

## 註冊與管理

註冊時提供 `commandId` 或 `handler`：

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

選定內建命令後，TypeScript 會補全並校驗它的 `args`。接受空物件的命令可以省略 `args`。將繫結單獨宣告為配置時，可用 `KeyBindingSpec<'viewport.move'>` 保留該命令的引數約束。

內建繫結登出時實際會禁用，不會刪除；自定義繫結會真正移除。`getAll()` 查詢當前 profile 的繫結，`on()` 訂閱註冊、改鍵、啟用狀態和 profile 變化，並返回解綁函式。

## 衝突與 Profile

- 同一 scope 下相同 combo 已被其他 ID 使用時，`register` / `setKey` 丟擲 `DuplicateComboError`。
- 不同 scope 可以複用 combo，用於 Escape 等互斥狀態。
- 不提供 `force` 搶佔引數；先登出或修改佔用繫結。
- `saveProfile(id)` 儲存當前鍵位，`switchProfile(id)` 切換配置，`deleteProfile(id)` 刪除自定義 profile；`default` 不可刪除。

鍵位覆蓋和禁用狀態儲存在 localStorage；active profile 單獨儲存。隱私模式或 SSR 環境沒有 localStorage 時降級為記憶體儲存。handler 和 commandId 不持久化；`pauseAll()` 是執行態狀態，不持久化。當前 `artis.keybinding` 固定使用 `LocalStorageKeyBindingStore`，沒有公開的自定義 store 注入入口。

鍵盤事件由 runtime `Control` 提供，命中的 binding 會接受事件並阻止同一事件繼續分發給 Gizmo；未命中則保留原始鏈路（例如空格平移）。

完整 `KeyBindingStore` 與繫結型別見 [Artis API 參考](../../api/artis/)。
