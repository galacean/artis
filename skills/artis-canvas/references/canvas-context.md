# Canvas Context

`CanvasSnapshot` is a bounded, JSON-safe view of the Artis canvas captured at a specific document revision. Use the latest host snapshot as the runtime source of truth.

## Snapshot contract

- `protocolVersion` identifies the Canvas protocol.
- `canvasRevision` is the document concurrency version. A command proposal is valid only for the revision used to create it.
- `snapshotId` identifies the captured content. It is context, not a replacement for `canvasRevision`.
- `capturedAt` records when the snapshot was captured.
- `document.elements` contains stable IDs, types, hierarchy, sibling order, visibility, lock state, computed bounds when available, and type-declared properties. Unknown fields are omitted.
- `document.truncated` and `document.totalElementCount` describe a bounded projection. An omitted element is unknown, not absent; `omitted` on an element identifies filtered fields.
- `document.elements[].assets.projectPaths` lists reusable project resources such as `artis-resource:<hash>.png`. `assets.resourceUrls` lists external HTTPS resources that passed host policy. Asset values are omitted from `properties`.
- `document.elements[].creative` is a bounded projection of generation metadata.
- `document.elements[].runtime` identifies persisted Store elements and, when present, session-only Effects layers.

## Selection, viewport, and runtime layers

- `selection.selectedIds` is the current selection. Prefer it when the user says “this” or “these”.
- `selection.referencedIds` contains elements explicitly attached to the conversation and remains useful after selection changes.
- `selection.preselectedId` is hover context and is weaker than an explicit selection.
- `selection.focusedGroupId` and `selection.effectsEditRootId` identify inspection focus. Effects focus does not make its contents editable.
- `viewport` contains zoom and translation. Viewport movement does not change document content.
- Effects roots have `runtime.editable: false`. Runtime child visibility can change through the Canvas UI for the current session, but does not change document revision or History.
- `canvas` reports read-only mode, playback state/time, and a bounded background projection. `history` reports whether undo and redo are available.

## Capabilities and commands

`capabilities.commands` is a catalog derived from the current Artis Registry. It is useful for discovery, but the host resolves each command against the live Registry during validation. `capabilities.readOnly` disables mutations. `capabilities.maxCommands` limits the number of commands in one proposal. A proposal with more than one command is valid only when every command is listed in `capabilities.atomicCommands` and the host supports an atomic plan.

`references/commands.json` contains local descriptions, JSON Schemas, and examples for common commands. It does not extend `capabilities.commands` and it does not override the host's schema or confirmation policy.

## Persisted project snapshot

Coding workspaces expose `.artis/context/canvas.json` as a read-only projection. Use the live canvas read/inspect tools for authoritative current schemas; do not derive a host absolute path from a project ID. Resource references returned by tools are opaque identities, not paths to pass to filesystem tools.

Use the projection's `contentHash` and `canvasVersion` to check the saved canvas identity. The projection also contains workspace metadata, so hashing the entire file cannot verify the canvas. Refresh stale or missing state through the live tools. Never write to the projection.

## Read tools and truncation

When available, use read-only `canvas_inspect` for sanitized, paginated elements by ID or type. It never accepts mutation commands. `canvas_snapshot` returns the latest bounded browser snapshot; `canvas_layer_tree` separates persisted Store elements from Effects runtime layers; `canvas_geometry` returns computed bounds and sibling order. These tools report the revision and snapshot ID used for their answer.

When `document.truncated` is true, an absent ID does not prove that an element is missing. Query the relevant ID/type page or request a fresh snapshot. If unsaved browser edits exist while the snapshot is truncated, inspection can return only that partial runtime state.

## Visual previews and exports

A `canvas_render` preview handle is scoped to this run. Use `workspaceFile: true` only for local processing. Read the returned `workspacePath` before the run ends. For a project file call `canvas_export`. When file access is available, read the returned `workspacePath` immediately. A `workspaceError` means the file copy is unavailable. Preserve the successful project result and avoid submitting another export or paid generation.


For visual checks use `canvas_render` when available. It captures the whole Canvas or up to 20 Store item IDs at an optional non-negative playback time. The result is an observation, not a downloadable deliverable. If the capture fails or the Canvas changes, use the error/current context rather than describing unseen pixels.

When the user requests a downloadable file, use `canvas_export` with 1 to 20 Store item IDs and a format. `png`, `jpeg`, and `webp` merge the selected items; `mp4` and `gif` require one video; `ge` requires one Effects item; `psd` requires one Group; `zip` packages multiple items. A successful result includes an `artis-resource:...` reference for download. Only report a file as delivered after receiving that reference.

## Revisions and receipts

A stale receipt means the Canvas changed before execution. Discard assumptions tied to the old snapshot, inspect the receipt's latest snapshot and revision, and create a fresh proposal only if the request is still needed.

An applied atomic plan includes `beforeSnapshot`, the resulting `snapshot`, and `documentDiff` with created, deleted, and changed IDs. These snapshots may be bounded: `documentDiff.incomplete: true` means truncation or omitted fields prevent a complete comparison; `includesLaterChanges: true` means the diff may include edits outside the plan.

A failed atomic plan with `recovery.status: "rolled-back"` restores the prior revision. `recovery.status: "incomplete"` means rollback or receipt construction did not prove restoration and the current Canvas may contain changes; inspect the current snapshot before recovery. Selection and viewport updates may arrive without a document revision increase, so prefer a full snapshot when deltas conflict.
