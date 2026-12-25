# Canvas Collaboration Across Windows

Windows on the same project and service share canvas content. Keep the whole poster visible in one window and zoom in to edit the headline in another. The text updates in both windows. Zoom, pan and selection stay independent.

![Two windows of the same project with independent zoom levels](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/mivyTKkMSB4AAAAAQWAAAAgADuimAQFr/original)

> Two windows of the same project with independent zoom levels

The online count measures canvas connections to the project. One person with two windows counts as two connections.

## Edits and Undo

Manual edits merge through a shared document, without choosing one whole canvas to overwrite another. Edits to different properties can merge; when the same property is edited concurrently, inspect the synchronized result.

Undo and redo track changes initiated in the current window. They do not directly undo another window's edits. Changes caused by undo also synchronize to other windows. Generation tasks are separate from canvas history, and reopening a window does not restore its previous undo stack.

## Agent Proposals and Concurrent Edits

Before sending a canvas task, the workspace waits for pending edits to synchronize and supplies the saved project canvas as context. Proposal commits also check the shared canvas version and content to protect newer edits.

The current window temporarily locks editing while applying a proposal; another window can still change the shared canvas. If the state changes before submission, the workspace synchronizes the current canvas again. Inspect the result and ask the agent to regenerate its proposal from the latest state. See [Canvas Changes and Confirmation](../agent-safety/).

## Connection Interruptions

When the header shows collaboration reconnecting, local edits may still be waiting to synchronize. Keep the window open, check the local service and network, and wait for the connection to recover. Pending edits are sent during resynchronization; confirm the save state before closing the window.

If synchronization fails, inspect the status indicator's error and use the available retry control. A locally visible composition is not proof that it has been persisted. Refreshing a page can lose edits that have not synchronized.

Read [Save, Recover, and Export](../studio-delivery/) and [Viewport, History, and Shortcuts](../canvas-viewport/) next.
