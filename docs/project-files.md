# Project files and snapshots

[简体中文](project-files-zh_CN.md) | English

Lin uploaded `Logo.png` yesterday. In a new conversation she asks, “Use yesterday’s logo in the signup page header.” Both conversations share project assets and keep separate drafts. The agent needs to identify the right version and fetch just that file into the current workspace.

## Files, cards and workspace copies

The [upload endpoint](../packages/app-server/src/http/project-file-routes.ts) `POST /v1/projects/:id/files?name=…` stores the original file. A canvas upload creates an `artis.document` card. A chat upload attaches the file to a message. Uploading alone never starts an agent or generates JSX. Retry only failed items. This endpoint takes individual files without unpacking archives or collecting dependencies.

| What to look up | Where to find it |
| --- | --- |
| Original bytes | `objects/<first two hash characters>/<full hash>`. Identical content shares one object |
| Names and origins | `code_resource_names` in `app.sqlite`. Content can have multiple names and origins |
| Read access and ownership | `code_resources` records project access, type and size. `code_resource_claims` tracks imports and tasks retaining the resource |
| Current files and local paths | `code_projects.files_json` holds the manifest. `references/<hash>.png` is a copy delivered on demand |

File uploads use `file-upload`. Media uploads, generated media and exports saved to the project use `uploads`, `generated` and `exports` respectively. Screenshots normally live for one run. The [media tool](../packages/plugins/src/media-generation/server/media-tool.ts) saves a screenshot with origin `render` when using it as a generation input. Removing a card leaves the original file available.

## What an agent can read

[Project tools](../packages/app-server/src/runtimes/project-tools.ts) derive the project and conversation from the active run. Queries require `project:read`. Fetching also requires `project:fetch`. Files retained only in historical snapshots are outside the [current catalog](../packages/app-server/src/workspaces/project-catalog.ts).

1. Find candidates with `resource_list({"query":"Logo","type":"image"})`. Pass each full `reference` to `resource_inspect` to compare names and associated works. Ask the user if the choice remains ambiguous.
2. Use `work_list({"query":"signup"})` and `work_inspect({"workId":"signup"})` to find the saved page, entry and dependencies. A work may remain saved after its card is removed.
3. Read the attachment’s `workspacePath` if supplied. Otherwise call `resource_fetch`. The commands `artis-workspace context --inputs` and `--works` read only the last synced summary. Lists default to 10 items per page, with a maximum of 20. Continue with `nextOffset`.

Opening or rebuilding a workspace restores accepted declarations, sources and required dependencies. Other assets arrive on demand. The host reuses identical bytes and preserves conflicting drafts. It stages transfers in `.artis/uploads/` and verifies size, hash and the previous file version before replacing a file.

| Without file access | Available content |
| --- | --- |
| One `resource_fetch` call | Up to 16 KiB of UTF-8 text. With vision support, PNG, JPEG, WebP or GIF up to 8,000,000 bytes |
| Message attachments | Supported images or up to 64 KiB of UTF-8 text in total. PDFs, Office files, archives and oversized text return `ATTACHMENT_READER_UNAVAILABLE` |

File-capable agents receive local copies of explicit attachments. The service checks ownership, type and size. It treats attached text as user material. Browser preview support alone cannot establish that a model can read the file.

## Confirming saved work

Use the host’s `work_results` event. `saved` and `removed` confirm project changes. `unsaved` means a valid candidate still awaits saving. `invalid`, `conflict` and `failed` indicate a failed check, a version conflict or another save error. `unknown` means the final state could not be verified.

The service collects receipts per run and work and waits up to five seconds for saves already in flight. History replays the final list. A retry starts another run. Stopping preserves accepted works and leaves unsaved drafts alone. See [browser checks](app-service-integration.md#browser-checks).

<a id="project-checkpoint-example"></a>

## Why snapshots include files and canvas state

Lin moves the signup card from left to right without changing the webpage. Restoring the layout requires the file manifest, works, node bindings and shared canvas together. Chat history, running processes and unsynced drafts stay outside the snapshot.

Both “First draft” and “Copy for Zhou” can name the same content and show as current. Before restoring, the service backs up the new layout if no matching snapshot exists. Otherwise it reuses the existing snapshot.

<a id="project-checkpoint-contract"></a>

## Concurrent restores

App Server serializes canvas changes per project and compares current and target content again when the restore runs. The digest covers files, works, visibility, bindings and layout. It ignores names of snapshots, timestamps, revision numbers and equivalent default values.

- Matching content returns `unchanged` without another backup or invalidating tasks.
- For different content, one transaction writes any required backup, manifest, works, bindings, canvas and restoration record. A failure rolls back the transaction. Success returns `restored` and advances the project `revision` and `epoch`. The canvas version advances only if its content changed.
- File tasks started before the restore receive `PROJECT_RESTORED` on submission. The service refreshes agent context. Recheck works and assets on the next turn. Each conversation handles [deletion conflicts](agent-workspaces.md#restoring-a-version-before-a-work-existed) on sync and keeps unsaved edits.

## Snapshot API

All paths are relative to `/v1/projects/:projectId/code-checkpoints`. Trimmed names must contain 1–120 characters. A missing snapshot or one from another project returns `CHECKPOINT_MISSING`.

| Action | Method and path | Result |
| --- | --- | --- |
| List | `GET` collection | `isCurrent` can be true for several records |
| Save | `POST` collection | Creates a new named record |
| Rename | `PATCH /:checkpointId` | Keeps the ID, content and creation time |
| Delete | `DELETE /:checkpointId` | Removes that record and its digest |
| Restore | `POST /:checkpointId/restore` | Returns `restored` or `unchanged` |

See [snapshot checks](app-service-integration.md#project-snapshots) for concurrent restores, stale submissions and rollback.
