# Viewport, History, and Shortcuts

Viewport controls change how you see the canvas; they do not directly change the items. Editing history lets you undo or redo changes recorded by the product.

## Pan and Zoom

Use zoom controls to enlarge or reduce the canvas and pan to view another area. **Fit canvas** shows the overall composition; **Focus selection** brings selected items into view. In Agent Studio, the top zoom menu offers 50%, 100%, 150%, and 200%, and the plus/minus buttons adjust zoom by 5%. Integrated hosts place these controls according to their own UI. Zoom changes the viewport, not item dimensions; panning moves the viewed area.

If you cannot find an item, use **Fit canvas** first. To inspect only the current selection, choose **Focus selection**. Resetting zoom does not move or delete items.

## Undo and Redo

Undo and redo reverse or restore commands recorded in editing history. In Agent Studio, generated tasks and external resource loading are not recorded as single undoable canvas commands. Integrated hosts define their own history scope. Check the canvas before undoing repeatedly to avoid reverting unrelated changes.

In Agent Studio, use the top undo/redo buttons or their shortcuts. Applying an agent proposal changes the canvas. If the result is not what you expected, inspect the canvas and undo the relevant operation before requesting another change.

For collaborating windows in the same project, undo tracks changes initiated in the current window. Edits from another window do not directly enter its undo stack; the result of undo synchronizes to the shared canvas. Selection, pan, and zoom remain local. See [Canvas Collaboration Across Windows](../studio-collaboration/).

## Shortcuts

Shortcuts are part of Artis canvas interaction. Common defaults include:

| Action | macOS | Windows |
| --- | --- | --- |
| Undo | Cmd+Z | Ctrl+Z |
| Redo | Cmd+Shift+Z | Ctrl+Shift+Z |
| Delete selection | Delete | Delete |
| Group / ungroup | Cmd+G / Cmd+Shift+G | Ctrl+G / Ctrl+Shift+G |
| Select all | Cmd+A | Ctrl+A |
| Zoom in / out | Cmd+= / Cmd+- | Ctrl+= / Ctrl+- |
| Reset zoom | Cmd+0 | Ctrl+0 |
| Fit viewport | Cmd+Shift+0 | Ctrl+Shift+0 |
| Exit the current editing state | Esc | Esc |

Agent Studio uses `Cmd` on macOS and `Ctrl` on Windows. Integrated hosts can change or disable defaults; follow the shortcuts displayed by the product.

In Agent Studio, `V` selects the Select tool, `H` selects the Hand tool, and `Esc` exits the current editing state. When an input has focus, its text-editing shortcuts take precedence. Integrated hosts display remapped shortcuts in the UI.

## Editing Safeguards

Check the selection before deleting or making bulk changes. Agent Studio locks editing controls in the current window while applying canvas operations; wait for completion and inspect the result before continuing. Integrated hosts define their own locking behavior.
