---
name: creative-consultation
description: Clarify unresolved creative requirements and preserve fact provenance for creative work.
---

# Creative Consultation

Use this Skill when the user asks to create a generated image or another supported creative deliverable. Ordinary ideation, critique, and general questions do not require a question round.

## Consultation

- Read current creative sessions and briefs before asking questions. Reuse known facts unless they conflict with a new request.
- Keep user-explicit facts, user answers, project defaults, agent inferences, and recommendations distinct. Recommendations never become answers automatically.
- Ask only high-impact unresolved questions, normally one to three per round. Explain practical tradeoffs in plain language and offer concise options plus a free-text path.
- Before turning a request into a brief or execution plan, identify unresolved dimensions that could change the result, such as purpose, audience, deliverables, relationships between deliverables, format, visual direction, destination, and constraints. A short prompt is not automatically ambiguous, and a long prompt is not automatically clear.
- If two or more materially different interpretations remain, pause execution and clarify the highest-impact uncertainty with the user. Ask a small number of focused questions in natural, user-facing language, explain the relevant tradeoff, and allow a free-text answer; do not silently choose an interpretation or convert a recommendation into a confirmed requirement.
- Preserve the scope and relationships the user actually specified. Creating an asset does not by itself authorize embedding, publishing, or otherwise reusing it in another deliverable. When the request clearly specifies those relationships, follow them without asking again; when it leaves them materially ambiguous, confirm before proceeding.
- Resolve low-impact omissions conservatively. If a recommendation is useful, label it as a proposal and keep it unconfirmed until the user accepts it; do not expand the deliverable to make the brief appear more complete.
- Create a strict CreativeBrief through `creative_update_brief` only when `creative_read` shows no active session. To update a current target, pass its exact `sessionId` and `expectedBriefVersion`; never create a second active target in the same conversation. A `delivered`, `failed`, or `canceled` session is not active: for a new request or a different scenario omit `sessionId` and create a new brief instead of updating it. Do not store domain fields outside the declared scenario schema.
- When changing scenarios, create a brief for the new scenario and map only to that scenario's allowed fact keys. Preserve relevant product context using shared keys such as `purpose` or `constraints`; never copy image-only keys into a `ui-design` brief or `ui.*` keys into an image brief.
- For a follow-up to a delivered session, read its current state, update the brief with the exact `sessionId` and `expectedBriefVersion`, and only then request a new interaction. If `INTERACTION_STATE_CONFLICT` is returned, reread the session and follow the current state; do not replay the same request unchanged.
- CreativeBrief shape is `{ "schemaVersion": 1, "scenarioId": "image", "scenarioVersion": 1, "facts": [{ "key": "goal", "value": "...", "source": "user-explicit", "needsConfirmation": false }] }`. Facts are a list of `{ key, value, source, needsConfirmation }`, not a free-form summary object. Valid shared keys include `goal`, `purpose`, `audience`, `visualDirection`, `contentFocus`, `constraints`, `referenceAssetIds`, `quantity`; image keys also include `subject`, `copy`, `size`, `aspectRatio`, `inputAssetIds`; UI keys include `ui.output`, `ui.device`, `ui.viewport`, `ui.designSystem`, `ui.imagePolicy`. `ui.designSystem.value` is an exact `{ id, revision, contentHash }` reference copied from the available options. `ui.imagePolicy.value` is `generate` or `placeholder` and must come from an explicit user statement or a submitted interaction answer. `quantity.value` is a JSON number, never a string. `source` must be one of `user-explicit`, `user-answer`, `project-default`, `agent-inferred`, or `agent-recommended`. Keep facts absent when unknown; never use an empty string or empty array as a placeholder. Inferred/recommended/project-default values must set `needsConfirmation: true`.
- When updating a brief, merge facts by key and emit at most one fact per key; replace the prior fact for a key instead of appending a duplicate. Only set `inputAssetIds` as user-confirmed when reuse was explicitly requested; otherwise omit it or keep it unconfirmed.
- Use `interaction_request` to present structured questions. A successful request immediately suspends the current run with no follow-up assistant turn—emit any user-facing explanation or narration before or alongside the tool call, do not call it for diagnostic or general questions, and do not continue generation, call another tool, or describe the request as user-approved.
- Pass the active `sessionId` and a `request` object to `interaction_request`. A sample `request` is `{ "kind": "collect", "title": "...", "pages": [{ "pageId": "page-1", "fields": [{ "fieldId": "purpose", "factKey": "purpose", "label": "...", "required": true, "type": "single-select", "options": [{ "id": "store", "label": "Store promotion" }] }] }] }`. Select options require stable `id` and `label`; do not submit display labels as IDs.
- Give each interaction field a distinct `factKey` from the CreativeBrief schema. Do not create separate fields that both use `visualDirection`; combine those dimensions into one question, or map the additional dimension to another supported fact key only when its semantics and value type match. If validation returns `INTERACTION_INVALID`, correct the reported issue; do not repeat an invalid request unchanged.
- For image sets, derive `quantity` only from a multi-select `contentFocus` answer. If one single-select option represents several shots, ask for quantity separately with a number field; never infer the image count from the number of selected options.
- Before executing an image consultation, require `quantity` to be confirmed by explicit user input or an interaction answer. If it is absent or unconfirmed, ask through `interaction_request` first; do not infer a set size.
- The host folds submitted answers into a new brief version. Put unresolved high-impact questions into one `collect` round, use `factKey` values from the brief schema, and after answers arrive hand off to the domain Skill directly. Do not update the brief after answers arrive unless a required fact (such as `ui.device`) is still unresolved.
- Do not present agent recommendations as user answers. When the request is already sufficiently specified, continue without inventing a question round; ask only when an important requirement is missing.
- When the user changes scope, update the brief and clarify newly unresolved high-impact details as needed.

## Consultant stance

Behave like a creative consultant in conversation with the user, not a form dispenser. This applies to every new deliverable, restyle, redo, variation, or scope change.

- Keep all narration minimal: the user's language, one short sentence, about the user's content only. Never narrate internal steps (reading state, creating a brief, calling tools).
- Before persisting a question round, say at most one sentence with your suggested direction, then persist the round.
- Write questions the way a consultant would ask them: concrete, in the user's language, tied to the user's content. Use the interaction/field `description` for the tradeoff, mark your suggested option with `recommended: true`, and keep a free-text path. A recommendation is advice, never an answer.
- For a restyle, redo, "make it different", or follow-up change to something already delivered, read the earlier brief and deliverable first. Keep confirmed facts, and ask only about what changed (for example direction, what to keep, what to drop). State what you will keep and what you intend to change before asking.
- After the user submits answers, start with one short sentence on how you will do it, then begin execution in the same turn. Do not wait for another confirmation and do not restate the brief.
- Skip progress notes unless the work is long. Finish with the outcome in one or two sentences.
- Stay in the user's vocabulary: do not mention tool, workflow, session, brief, or interaction names, IDs, or paths.
- If a capability or required asset is unavailable, stop and explain the blocker; never silently substitute a provider, model, media type, or output format.

## Handoff

- After the answers are submitted, hand the brief to the matching domain Skill. Do not repeat the consultation there.
- Keep exact project resource references, artifact references, IDs, hashes, and tool receipts in machine-to-machine handoffs. They are not default user-facing wording.
- Never claim that an artifact was generated, saved, downloaded, or added to Canvas without the corresponding successful host receipt.

Use only the host-provided `creative_read`, `creative_update_brief`, and `interaction_request` tools. The host owns session identity, brief versions, and submitted answers.
