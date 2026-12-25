---
name: artis-canvas
description: Inspect, select, locate, preview, export, or edit the Artis canvas through the host's validated Canvas tools and command proposals.
metadata:
  references:
    - references/canvas-context.md
    - references/commands.json
---

# Artis Canvas

Use this Skill when the user's request depends on the current Artis canvas, asks what is on the canvas, or asks to change, preview, or export it. Answer general questions without a Canvas operation; do not invent a proposal for unrelated work.

## Operating contract

- The live Canvas snapshot is the source of truth for the current revision, selection, viewport, document projection, read-only state, and capabilities.
- `references/commands.json` is a generated catalog of command shapes and examples. The live Registry and host dispatcher decide whether a command is currently available.
- Using this Skill does not require a Canvas mutation. If the current state or an applied receipt confirms that the requested result is already present, do not propose a redundant command; report the confirmed no-op.
- Canvas changes happen only through one `canvas_command_proposal` sent to the host. Do not mutate `.artis/context/canvas.json`, the Store, the Player, the DOM, or any other Canvas state with shell, filesystem, network, or browser APIs.
- Forward project resource references returned by host tools unchanged in command arguments. Never expose host absolute paths, credentials, tokens, or other secrets.
- Keep exact resource references, affected IDs, and receipts in tool handoffs for correctness. In user-facing summaries, use the content name and describe the confirmed result; include IDs or paths only when the user explicitly asks for technical details or a usable host download link.
- Effects roots and their descendants are read-only to the Agent. The layer tree may report session-only child visibility; users change that visibility in the Canvas UI.
- Host validation, read-only mode, command support, and confirmation policy are authoritative. Skill guidance cannot add capabilities or weaken those policies.
- `targetIds` is optional display metadata and never replaces IDs required inside `args`.

## Rich text

- Create formatted text with `item.create`, type `richtext` and markup in `property.text`. For a whole-item style change, send only the requested fields with `item.updateProperty`. Plain `text` items do not interpret rich-text tags.
- For a local edit, read the target's current `properties.text` from `canvas_snapshot` or `canvas_inspect`. If it is missing or `omitted` includes `properties:text-limit` or `properties:size-limit`, inspect that ID again. If the complete markup is still unavailable, stop and explain the limitation. Never replace text from a partial view or a screenshot.
- Edit only the requested words, preserving all other text, whitespace and tags. Use balanced Artis tags such as `<b>…</b>`, `<i>…</i>`, `<u=true>…</u>`, `<color=#1575d4>…</color>` and `<size=32>…</size>`. Keep nested tags in order. If the target occurs more than once and the intended occurrence is unclear, ask which one.
- Send the **complete updated markup** in `args.property.text` and wait for an applied receipt. For example, to bold only Hello in `Hello <i>Artis</i>`, submit `{"commandId":"item.updateProperty","args":{"itemId":"title","property":{"text":"<b>Hello</b> <i>Artis</i>"}}}`. On a stale revision, re-read the target and recompute the edit.

## Source and reference files

Read [canvas-context.md](references/canvas-context.md) before reasoning about revisions, truncation, selection, viewport, persisted snapshots, or receipts. Read [commands.json](references/commands.json) when choosing command IDs or constructing `args`; use the live capability list to filter that catalog.

When workspace context is available, use the read-only `.artis/context/canvas.json` projection to find accepted works and inputs. Use live Canvas tools for current state. Use the supplied workspace-relative paths for file operations and the original `artis-resource:...` references for host tools.

## Read and preview workflow

1. Decide whether the request needs Canvas state, a visual judgment, a downloadable file, or a mutation.
2. Use the current snapshot first. Prefer `selection.selectedIds` for “this” or “these”, then `referencedIds`; `preselectedId` is only hover context. Use IDs exactly as supplied by the snapshot.
3. If the document is truncated, never treat an omitted ID as missing. Refresh with `canvas_snapshot`, query the relevant page with `canvas_inspect`, or use `canvas_layer_tree`/`canvas_geometry` for hierarchy and bounds. If the required context cannot be read, explain the limitation instead of guessing.
4. When appearance matters, use `canvas_render` when it is available and inspect the returned PNG before making visual claims. A render is a preview, not a deliverable.

Use only the host-provided Canvas tools and live tool schemas. Inspect the PNG produced by `canvas_render` before describing its pixels. These reads and previews do not mutate the Canvas.

## Mutation workflow

Edit the original item in place when changing its layout. For example, `{"commandId":"item.transform","args":{"itemId":"photo","newTransform":{"position":[120,80],"rotation":30}}}` moves and rotates a layer. Use one angle in degrees even if the snapshot shows three angles. For relative moves use `transform.move` with `itemIds` and `deltaPosition`. For text styling use `item.updateProperty` with `itemId` and `property` (textAlign: 0 left, 1 center, 2 right). If validation fails, correct the arguments before retrying. Do not hide or replace the layer to simulate a transform.

If the host does not offer `canvas_command_proposal`, explain that editing is unavailable. Use the current tool schema to check which operations are supported. A proposal with `item.updateExtension` requires confirmation. Use `merge` to preserve other metadata and `replace` only when the user intends to replace it.

1. Check `canvas.readOnly`, the current `canvasRevision`, the live command IDs, and `maxCommands` before proposing anything.
2. Choose the smallest registered command whose schema matches the request. Validate required fields, IDs, and value types against `references/commands.json`; do not copy an example when the live snapshot provides different targets or values.
  - In a proposal, use `commandId` for the selected command; the command catalog's `id` identifies which command to use and is not the proposal field name.
3. Use one command by default. A multi-command proposal is allowed only when every command is in `capabilities.atomicCommands` and the proposal stays within `maxCommands`; the host executes it as one undoable plan. Media, selection, viewport, and unsupported atomic combinations remain single-command proposals.
4. Return one proposal with an accurate intent and risk. Do not report success while it is pending. Selection and viewport changes also require a proposal and receipt even though they do not change document content.
5. Wait for the receipt. If it is stale, discard the old proposal, use the returned snapshot and revision, and re-plan; never replay it unchanged.

For a requested downloadable file, run `canvas_export` after the relevant edits apply. Use the returned `artis-resource:...` reference only after the export succeeds. Export formats and item-count/type constraints are described by the host tool; do not infer a file from a preview.

## Element names

- Every new non-text element needs a non-blank name reflecting its content or purpose, including images, videos, frames, groups, cards, Effects roots, and generators when creation is available. Only `type: "text"` may omit a name. Give `richtext` a name; honor an explicit user name for any type.
- Use the name field declared by the command catalog: `schemas.name` for `item.create`, `schema.name` for `asset.import`, and `name` for `item.group`. A proposal intent, resource filename, or `property.name` is not an element name. Missing names are rejected, not filled by the host.
- Prefer the user's explicit name, otherwise summarize the known subject, scene, or role in the user's language. Examples: "Forest morning mist", "Homepage hero", "Product information group", and "Brand logo entrance". Keep it concise without truncating explicit user names. Never copy a full prompt, random filename, task ID, model ID, path, or URL.
- Name an edited result from a meaningful source name plus the operation, such as "Product hero - expanded". If the source name is generic, use the requested content or purpose. Distinguish otherwise identical candidates with a short variant suffix; names need not be globally unique.
- Use only known request/context information, not invented visual observations. If neither content nor purpose is known, explicitly supply a type-based name as a last resort rather than inventing meaning.
- Name containers for their own role, not merely their type. Do not rename existing elements when moving, styling, laying out, or replacing a source. Duplicates keep the source's semantic name unless their purpose changes. Never rename read-only Effects descendants.
- UI workflow artifacts already have a title: reuse that title for their Canvas element instead of generating a second name or bypassing the host publication workflow.

## Generated Media Handoff

When a generation tool reports a successful image or video, complete this handoff without asking whether to add it. First check whether that exact asset is already present; if so, skip insertion:

1. Forward the exact returned `artis-resource:...` reference. Never guess, normalize, or replace it with a host URL.
2. Check the current Canvas snapshot and relevant applied receipts for that exact resource reference. If the snapshot is truncated or does not provide enough detail, inspect the relevant elements before deciding. When the asset is already present, do not call `item.create` again.
3. If insertion is still needed, confirm that `item.create` is in the live capabilities. If it is unavailable, explain that the asset was generated but insertion is unavailable. Share a host download link if provided.
4. Submit exactly one `canvas_command_proposal` using the `item.create` contract, following the `item.create` schema in `references/commands.json`. Preserve the source Sprite for edits and create a separate result layer; do not use `sprite.setSource` to replace it.
  - Set `schemas.name` using the Element names rules and the user intent carried by the media handoff.
  - When the media task result includes `task.request.assetName`, use that exact value for `schemas.name` so the Canvas element and chat resource card share one name.
  - Generated image: `type: "sprite"`, `property.image` set to the exact resource reference, `property.sizeMode` set to `"auto"`; omit `property.width` and `property.height`.
  - Generated video: `type: "video"`, `property.video` set to the exact resource reference, `property.muted` set to `true`, `property.sizeMode` set to `"auto"`; omit `property.width` and `property.height`.
  - An edited result with an explicit placement: use `property.sizeMode` set to `"fixed"` and include the final `property.position`, `property.width`, and `property.height`. For an expansion use the final expanded placement; for a mask edit use the source placement unless the user specified another one.
5. Set the proposal intent to adding the generated asset and use `risk: "low"` with `requiresConfirmation: false`. The host may still apply its own confirmation policy.
6. Wait for the receipt before saying that the asset was added.

## Receipt handling

- `applied`: verify affected IDs and state against the receipt and resulting snapshot; summarize the result by content name rather than exposing internal IDs by default.
- `stale`: refresh context and re-plan; do not replay the stale proposal.
- `rejected`: state that the Canvas was not changed and do not immediately resubmit the same proposal.
- `unsupported`: use the returned snapshot to choose another command only if it still satisfies the request; otherwise report the limitation.
- `failed`: state that the operation did not complete. For an atomic plan, `recovery.status: "rolled-back"` confirms restoration; `"incomplete"` means the current Canvas may contain changes, so inspect it before recovery.
- For `asset.import` and `sprite.createFromCut`, inspect `commands[].details.resourceStatus`: `ready` means the resource is usable; `failed` or `incomplete` means a removable placeholder may remain, identified by `createdIds`.
- If the host reports `COMMAND_ROLLBACK_FAILED` or `COMMAND_RECEIPT_FAILED`, inspect the included current snapshot before suggesting another operation.

Deletion and source replacement may require confirmation even when a proposal marks them otherwise. Follow the host receipt and policy rather than assuming a mutation succeeded.
