# Configure Artis Keyboard Shortcuts

Artis exposes `artis.keybinding`, which maps key combinations to Commands or custom handlers. Commands can enter History. Handlers suit non-command actions such as undo/redo and leaving edit mode, or actions that need runtime context.

## Built-in Shortcuts

The default profile is `default`. `Cmd` is platform-independent: it matches `metaKey` on macOS and `ctrlKey` on Windows/Linux.

| Command | Default shortcut | Action |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | Undo / redo |
| `item.delete` | `Delete` | Delete selected items |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | Group / ungroup |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | Align |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | Center horizontally / vertically |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | Distribute horizontally / vertically |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | Bring to front / send to back |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | Move forward / backward one layer |
| `selection.all` | `Cmd+A` | Select all |
| `state.exitToMove` | `Esc` | Leave the current State for Move |
| `text.exit` | `Esc` while editing text | Exit text editing |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | Zoom in / out |
| `viewport.resetZoom` | `Cmd+0` | Reset zoom |
| `viewport.fit` | `Cmd+Shift+0` | Fit the viewport |

`Esc` can be reused in mutually exclusive scopes: it exits to Move outside text editing and exits text editing while editing. When a textarea/input is focused, `global` bindings are skipped and only `editing` bindings are allowed.

## Register and Manage Bindings

Register either a `commandId` or a `handler`:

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

Selecting a built-in command enables completion and type checking for its `args`. Omit `args` when the command accepts an empty object. Use `KeyBindingSpec<'viewport.move'>` to preserve the command's parameter types when declaring a binding separately.

Unregistering a built-in binding disables it rather than deleting it; custom bindings are removed. `getAll()` reads bindings for the active profile. `on()` subscribes to registration, key changes, enabled-state, and profile changes and returns an unsubscribe function.

## Conflicts and Profiles

- `register` / `setKey` throws `DuplicateComboError` when another ID uses the same combination in the same scope.
- Different scopes may reuse a combination for mutually exclusive states such as Escape.
- There is no `force` override; unregister or change the current owner first.
- Use `saveProfile(id)`, `switchProfile(id)`, and `deleteProfile(id)` for custom profiles. The `default` profile cannot be deleted.

Key overrides and disabled states are stored in localStorage; the active profile is stored separately. Environments without localStorage, including privacy mode or SSR, fall back to in-memory storage. Handlers and command IDs are not persisted; `pauseAll()` is runtime-only. `artis.keybinding` currently uses `LocalStorageKeyBindingStore` and has no public custom-store injection point.

Keyboard events come from runtime `Control`. A matched binding accepts the event so it is not also dispatched to Gizmos; an unmatched event follows the original path (for example, space-to-pan).

See the [Artis API reference](../../api/artis/) for complete `KeyBindingStore` and binding types.
