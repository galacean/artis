# Save, Recover, and Export

After editing or generation, confirm the project state and choose what to deliver. Saving preserves editable project or canvas state; export creates downloadable files.

## Automatic Saving and Synchronization

Agent Studio automatically synchronizes and saves edits through the shared project canvas. The status dot in the workspace header shows loading or saving state. Hover over an error for details and use Retry save. The top right shows the online canvas count or a collaboration reconnecting status.

Manual edits from multiple windows merge into the same project canvas without choosing one whole canvas to overwrite another. Selection and viewport remain local; undo tracks edits initiated in the current window. See [Canvas Collaboration Across Windows](../studio-collaboration/).

Confirm the save state before closing. During an interruption, pending edits remain in the current session: keep the page open, restore the connection, and wait for synchronization. Agent proposals still check canvas version and content. If a proposal becomes stale or fails to commit, inspect the current canvas before requesting a new proposal.

## Recover Interrupted Tasks

Check the service connection and reopen the original conversation from history. An unfinished UI draft offers Continue or Abandon. Continue reuses the project draft; Abandon ends that draft workflow. Media task status remains in the original conversation, but the workspace cannot resume media tasks. Regenerate creates a new task.

## File Synchronization and Project Snapshots

Open Work information to check synchronization and diagnostics. Wait for Synced to project and canvas and check the save indicator in the header before saving a snapshot.

Open Project snapshots from the project menu at the top left to save or restore synchronized works and the canvas. Restoring affects all connected windows, so review its scope. Unsynchronized drafts are excluded; chat history and running tasks do not return to their state at the time of the snapshot.

After restoring, ask the agent to retrieve project updates. If edits conflict, retain the draft and compare and merge versions. See the [file tutorial](../studio-file-works/) for the steps and sandbox recovery.

## Export a Selection

Select canvas content and open Export selection. The dialog groups formats and settings by item type.

| Content | Formats and actions | Settings |
| --- | --- | --- |
| Images | PNG, JPEG, WebP; export multiple images separately or merged | Original, preset, or custom dimensions; JPEG/WebP quality |
| Groups | PSD or image | Settings for the selected format |
| Video | MP4, GIF, JPEG preview | Custom dimensions; GIF frame rate |
| Effects | Effects JSON | Options provided by the dialog |
| Completed HTML prototypes | Individual download or ZIP | Inspect the page and its dependencies |

Design systems use their artifact menu to export Markdown or ZIP. Unfinished UI drafts cannot be exported as completed work. Keep editable projects through project saving and snapshots.

Track progress or cancel during export. On failure, inspect the error and settings. After success, open the download and check dimensions, bounds, and content. See [Saving and Exporting](../faq/#saving-and-exporting) for troubleshooting.

![HTML prototype options in Export Selection](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> HTML prototype options in Export Selection
