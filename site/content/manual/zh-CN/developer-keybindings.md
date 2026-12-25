# 配置 Artis 快捷键

Artis 内置 `artis.keybinding`，把按键组合映射到 Command 或自定义 handler。Command 路径可以进入 History；handler 适用于 undo/redo、退出编辑等非命令动作，或需要读取运行时上下文的操作。

## 内置快捷键

默认 profile 为 `default`。`Cmd` 是平台无关修饰键：macOS 匹配 `metaKey`，Windows/Linux 匹配 `ctrlKey`。

| 指令 | 默认键位 | 动作 |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | 撤销 / 重做 |
| `item.delete` | `Delete` | 删除选中元素 |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | 成组 / 解组 |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | 对齐 |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | 水平 / 垂直居中 |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | 水平 / 垂直分布 |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | 置顶 / 置底 |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | 上移 / 下移一层 |
| `selection.all` | `Cmd+A` | 全选 |
| `state.exitToMove` | `Esc` | 退出当前 State 到 Move |
| `text.exit` | 文本编辑态的 `Esc` | 退出文本编辑 |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | 放大 / 缩小 |
| `viewport.resetZoom` | `Cmd+0` | 重置缩放 |
| `viewport.fit` | `Cmd+Shift+0` | 适应视口 |

`Esc` 在不同 scope 下可复用：非文本编辑态退出到 Move，文本编辑态退出文本编辑。textarea/input 聚焦时会跳过 `global` 绑定，仅允许 `editing` 绑定。

## 注册与管理

注册时提供 `commandId` 或 `handler`：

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

选定内置命令后，TypeScript 会补全并校验它的 `args`。接受空对象的命令可以省略 `args`。将绑定单独声明为配置时，可用 `KeyBindingSpec<'viewport.move'>` 保留该命令的参数约束。

内置绑定注销时实际会禁用，不会删除；自定义绑定会真正移除。`getAll()` 查询当前 profile 的绑定，`on()` 订阅注册、改键、启用状态和 profile 变化，并返回解绑函数。

## 冲突与 Profile

- 同一 scope 下相同 combo 已被其他 ID 使用时，`register` / `setKey` 抛出 `DuplicateComboError`。
- 不同 scope 可以复用 combo，用于 Escape 等互斥状态。
- 不提供 `force` 抢占参数；先注销或修改占用绑定。
- `saveProfile(id)` 保存当前键位，`switchProfile(id)` 切换配置，`deleteProfile(id)` 删除自定义 profile；`default` 不可删除。

键位覆盖和禁用状态保存在 localStorage；active profile 单独存储。隐私模式或 SSR 环境没有 localStorage 时降级为内存存储。handler 和 commandId 不持久化；`pauseAll()` 是运行态状态，不持久化。当前 `artis.keybinding` 固定使用 `LocalStorageKeyBindingStore`，没有公开的自定义 store 注入入口。

键盘事件由 runtime `Control` 提供，命中的 binding 会接受事件并阻止同一事件继续分发给 Gizmo；未命中则保留原始链路（例如空格平移）。

完整 `KeyBindingStore` 与绑定类型见 [Artis API 参考](../../api/artis/)。
