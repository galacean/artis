# Agent workspaces and recovery

[简体中文](agent-workspaces-zh_CN.md) | English

Conversations in one project share saved works. Each conversation has its own draft directory, shared by all windows on that conversation. When integrating a runtime, make sure the agent writes to the directory the host checks.

## Saving a work

Lin asks for a signup page with a separate stylesheet. Put the page and CSS under `output/tour/` and declare the work in `works/tour.tsx`.

```tsx
export default <Document id="tour" src="output/tour/index.html" root="output/tour" />;
```

`root` sets the collection boundary. A reference to `./css/site.css` requires `output/tour/css/site.css`. Use `artis-workspace check` to find missing dependencies. Consult `artis-workspace help components` or `artis-workspace help diagnostics` for details.

A successful check freezes a candidate. The project service verifies and saves it. Wait for the [host receipt](project-files.md#confirming-saved-work). Keep the ID `tour` when revising the page and use canvas commands to change its layout. Input copies belong in `references/` and temporary files in `scratch/`.

## Saving a web project with its source

The registration page now uses React. The viewer needs the built page, while the next conversation needs editable components. Declare both scopes in `works/tour.tsx`.

```tsx
export default <Document
  id="tour"
  sourceRoot="output/tour"
  root="output/tour/dist"
  src="output/tour/dist/index.html"
/>;
```

- The work owns `sourceRoot`, exactly `output/<workId>`. The restore list includes the declaration, source, configuration, lockfile, build record and output. Dependency directories, hidden files, common caches, logs, credentials and source maps are filtered by name. Never put secrets in the project or bundle.
- The viewer receives only the built files under `root`, a strict subdirectory containing the HTML entry. Use relative URLs and local assets. Omit `sourceRoot` for plain HTML.
- Prepare dependencies in the project, then run `artis-workspace build-work tour` from the workspace root. The default is `npm run build`. Supply another command after `--`. The [builder](../packages/workspace/src/node/build-work.ts) uses a clean temporary copy linked to installed dependencies. Scripts retain the caller's privileges. Run trusted commands only.
- The builder checks the entry, dependencies and unchanged inputs before replacing the output and writing `artis-build.json`. The [compiler](../packages/workspace/src/node/compiler.ts) and service verify relative paths and content digests. Adding, deleting or changing files invalidates the record. Resolve source conflicts and rebuild on `REBUILD_REQUIRED`. Check the host receipt before reporting success.
- A failed build leaves the saved page intact. Unaccepted drafts can still be lost. Copies preserve relative paths. A new conversation or checkpoint restore gets both source and output. Viewing requires no install. Reinstall dependencies from the lockfile before further builds if needed. Use chat to edit source to avoid overwriting manual output changes.

If two conversations build different edits of the same button, merge the component source. The workspace keeps the local output and build record together instead of mixing assets from the other build. Run `artis-workspace build-work tour` again after merging and confirm the save receipt.

The builder checks other declarations and saved ownership before the command and again before replacing output. For `FILE_OWNERSHIP_CONFLICT`, give the works separate directories. A SQLite exclusive lock protects publication for each project. On `BUILD_BUSY`, wait for the active publisher and retry. Exiting the process releases the lock. Leave lock files in place.

Only static outputs are supported. Opening or restoring works never installs dependencies or runs project scripts. Update the workspace CLI in OpenSandbox images and provide the required build tools.

## Instructions and skills

Before each file task, the host calls `POST /__artis/prepare-agent`. The [workspace](../packages/workspace/src/node/scaffold.ts) refreshes `AGENTS.md` when its contents change. With `preparation.workspace.instructionFormat: 'CLAUDE.md'` it also writes a file pointing to `@AGENTS.md`. These files are managed and local edits will be overwritten. A changed instruction hash starts a new native session on the next turn while preserving the project and chat history.

The host picks the available Skills at the start of each run. The root `skills/` directory covers canvas operations, consultation, Skill authoring and Viewer authoring. UI Design, Media Generation and SVG Slides supply their own Skills when enabled. Agents without file access can use `skill_reference`.

`.artis/authoring.d.ts` declares the available work types. `.artis/plugins/catalog.json` drives offline checks and `artis-workspace help plugins`. Disabled types remain bound to existing work IDs. New works require an active type. The host updates its own entries under `.agents/skills/` and preserves user files, rejecting name conflicts.

For canvas commands, update SDK command metadata and `packages/app-server/scripts/canvas-examples.json`. For UI actions, update `packages/plugins/src/ui-design/server/action-registry.ts` and `packages/plugins/scripts/skill-references.ts`. Generate and commit the corresponding `commands.json` and `actions.json`.

```sh
pnpm --filter @galacean/artis-agent-sdk build
pnpm --dir packages/app-server skills:generate
pnpm --dir packages/plugins skills:generate
pnpm --dir packages/app-server exec vitest run tests/skill-references.test.ts
```

## Workspace protocol compatibility

| Field | Meaning |
| --- | --- |
| `protocolVersion` in `/health` | App API version used by the browser and App Service |
| `workspaceProtocolVersion` in `/health` | Version the host requires, checked before reusing a local service |
| `protocolVersion` in `/__artis/state` and work manifests | Version the running workspace and its candidates use. Must match the host requirement |

Check the installed CLI with `artis-workspace --version` and verify the running process through the handshake. For missing or mismatched versions, save drafts, update the host and CLI, and restart old processes. Bump `WORKSPACE_PROTOCOL_VERSION` when old and new versions can no longer work together safely. For example, an older runtime might ignore a mandatory hash check and accept an invalid file. `PROMPT_FORMAT_VERSION` evolves separately.

## Session reuse and follow-ups

When a user says “continue”, the [host](../packages/app-server/src/runtimes/native-session.ts) checks the conversation, runtime, provider, model, working directory, last reply, instructions and canvas permissions. It omits history only after restoring both the native session and prior context. A failure, cancellation, workspace replacement or permission change requires a fresh session based on saved history. The host records the new session and context hashes after a successful turn and save.

- The [prompt builder](../packages/app-server/src/runtimes/agent-prompt.ts) compares groups of fields. Selecting a different headline sends the new selection. Clearing it sends an explicit reset. Playback ticks can be omitted, while seeking when paused sends a new position. The current request, attachments and interaction answers always travel with the turn.
- Ordinary conversation uses `{kind: "agent"}`. UI defaults live in `task.pluginPreferences["ui-design"]`. Greetings remain conversational. Resume a specific workflow with `{kind: "plugin", pluginId: "ui-design", action: "resume", input: {workflowId}}`. Plugin events carry the version, summary and data in a `type: "plugin"` envelope.
- Local Codex resumes a thread. Container Codex retries once only if the old thread is missing and execution has not started. agy negotiates ACP resume and receives a fresh MCP connection. OpenAI-compatible requests include the necessary history and system instructions each time.

## Getting files during a run

| Goal | How to access the file |
| --- | --- |
| Reuse a logo, generated image or export | Request a `workspacePath` through [project tools](project-files.md#what-an-agent-can-read). If `workspaceError` reports a draft conflict, download the saved asset without regenerating it |
| Read a published UI from another conversation | List with `ui_workflow_read`, then specify `artifactId` and `revision`. The entry and dependencies go under `references/ui/<id>/rN/` |
| Inspect a screenshot with a script | `canvas_render` returns an in-memory `artis-preview:` reference scoped to the run. Request a PNG under `scratch/previews/` with `workspaceFile: true`. Unmodified copies are removed at the end of the run |

The service saves a screenshot as a project resource before passing it to `media_generate`. To verify visual input, check that the model request or tool response contains actual image data.

## Resolving file conflicts

```sh
artis-workspace conflicts
artis-workspace conflicts --file output/tour/index.html
```

Compare `draft` and `upstream`. A missing file appears as `null`. Save the merged content separately as `scratch/merged.html` and submit it with the returned `reviewId`. To confirm deletion, replace `--from` and its argument with `--delete`.

```sh
artis-workspace resolve --review <reviewId> --from scratch/merged.html
```

Review IDs expire after 15 minutes or a runtime restart. If either side changes, `CONFLICT_CHANGED` requires a new comparison. Ask the user after two consecutive conflicts, for contradictory changes, binary files or text over 2 MiB. A `merged` result updates the draft. Wait for the project save receipt.

## Restoring a version before a work existed

If Lin created a poster after saving “First draft”, [restoring the draft](project-files.md#concurrent-restores) removes the poster from the project. The next sync removes untouched copies and frees the work ID. Modified drafts, declarations and dependencies survive as a deletion conflict. Files used by other works stay in place.

## Idle shutdown and sandbox replacement

The [idle timeout](../packages/app-server/src/workspaces/runtime-lifecycle.ts) defaults to 15 minutes. Set `workspaceIdleMs: 0` to disable it. Active tasks, sync, checks and saves delay shutdown. A local shutdown releases the port and watchers and leaves the directory intact. Status queries do not wake a workspace. Concurrent file requests share a single startup.

OpenSandbox recreates a missing instance when preparing a new task. Authentication failures do not trigger recreation. Replacement ends the old task and invalidates its native session. The fresh environment restores accepted declarations, sources and required dependencies, fetching other inputs on demand. If remote execution is uncertain, use `workspaces.blockRun` to prevent a duplicate launch.

## Storage and recovery

| Data | Location and lifetime |
| --- | --- |
| Saved works, canvas, revisions, receipts and UI workflows | Back up the host’s `app.sqlite` together with content in `objects/`. Run state and events live separately in `runs/` |
| Drafts, candidates, conflicts and caches | Local `projects/<projectId>/workspaces/<workspaceId>/` or container `/workspace/<projectId>/<workspaceId>/`. Losing that directory can lose unsaved work |
| `.artis/` | Context can be regenerated. Protect candidates involved in transfers or conflicts. Renew connection and review credentials after a restart |

Use one writer per data directory. Diagnostic mode exposes `storage.schemaVersion` in `/health`. For an incompatible development database, stop the service, back up the entire directory and start with an empty one. Editing the version number cannot supply missing tables. See [sandbox recovery checks](app-service-integration.md#sandbox-recovery).
