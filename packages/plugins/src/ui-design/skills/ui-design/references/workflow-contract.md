# UI workflow contract

## Operations

Use `start` for an explicit UI-design request, `resume` for a non-terminal workflow, and `agent_response` only for the current `pendingAction`. `resume` accepts only `{ "workflowId": "<workflowId>" }`; use the exact ID from a workflow result, never a Canvas card/draft item ID. Use `read` without a workflow ID to discover available design systems and recent versions. With a workflow ID, read that workflow and its draft context. The host handles authentication.

For a revision of a published artifact, use `start` with the exact latest artifact ID/revision from its `ui_artifact` result and its owning workflow ID as `sourceWorkflowId`. Do not guess IDs or revisions. A completed workflow is terminal and cannot be resumed; a new revision starts a new workflow.

The `agent_response` body must be `{ "workflowId": "<workflowId>", "actionId": "<pendingAction.actionId>", "stateVersion": <pendingAction.stateVersion>, "response": { ...action-specific fields } }`. Keep action-specific fields inside `response`; use the current IDs and version verbatim.

The workflow is durable and project-scoped. Run status describes the current execution; workflow status describes the longer-lived design task. A workflow may be `running`, `completed`, `failed`, or `canceled`. Resolve missing information through `creative-consultation` before creating or resuming a UI workflow.

## Actions

The host issues one action at a time. Follow its live response schema. The [generated examples](actions.json) show the object to put inside `response`.

- `resolve_request`: summarize the already confirmed intent and choose `ready`. If a blocking choice remains, collect it through `interaction_request` before submitting this action.
- `plan_page`: return `title`, `summary`, ordered `sections`, and `imageNeeds`. Send `imageNeeds: []` when no new imagery is needed.
- `define_design_system`: return a complete `DesignSystemDefinition`; do not return Markdown.
- `define_image_prompt`: return one polished generation prompt. Do not call media generation separately.
- `write_html_chunk`: return the next body fragment in `content` and a boolean `done`. When generating planned images, supply up to four entries in `media`, each with the planned `id`, an `alt` and a `prompt`. Pair each entry with its `ui-media:<id>` marker. Do not resend prior fragments or the document shell.
- `complete_html`: acknowledge completion with an empty object after all body fragments have been written.

Every response carries the current action ID and expected state version. Do not reuse either value for a different response. A repeated action is safe only when the same identity and exact input are reused.

The host performs deterministic steps between actions, including validation, draft cursor updates, media task creation, artifact publication, and receipt persistence. When `stage` is `waiting_media` and `pendingAction` is `null`, the host is waiting on media generation: never poll in a loop with `read` (it does not wait or trigger publication); either end the turn with a brief status note so the host completes media waiting and publishes automatically, or call `resume` to wait for publication. Never claim an artifact is published until the host returns an artifact reference.
