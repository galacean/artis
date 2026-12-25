---
name: media-generation
description: Generate or edit project image, video, or audio assets through configured Artis Media Providers when the user explicitly asks for generated media.
metadata:
  references:
    - references/media-contract.md
---

# Media Generation

Use this Skill only when the user explicitly asks to generate, edit, transform, expand, animate, or synthesize media. Do not spend provider credits on speculative variants. A normal Canvas import, preview, or layout change belongs to `artis-canvas` and does not activate this Skill.

For a new creative target, use `creative-consultation` to resolve important missing requirements. When the request is sufficiently specified, proceed with generation without asking for redundant confirmation. Later edits that materially change the scope may need clarification.

## Operating contract

For file processing, use the returned `workspacePath` when available. Pass the original project reference to host tools. If file delivery fails, keep the completed task and its download. Never regenerate just to retry a file transfer.

- Use only the host `media_generate`/`media_repoll` tools. Never call provider endpoints directly.
- The host manages credentials. Keep all tokens and provider keys private.
- Project media tools use stable resource references. Generated outputs are returned as stable `artis-resource:...` references; pass the returned reference exactly. These are resource identities, not filesystem paths.
- The live tool catalog is authoritative for configured provider IDs, model IDs, surfaces, and capabilities. If the requested surface or capability is unavailable, report that fact and ask whether the user wants to reconfigure or rephrase the request.
- A successful image or video continues into the `artis-canvas` generated-media handoff. Audio remains a project asset and can be reported after generation.
- For an image creative session, use confirmed `inputAssetIds` from the brief as reference paths for every requested image that must preserve the same product, artwork, person, or visual identity. The host rejects a generation that omits these confirmed references.
- In a multi-image set, finish one image's Canvas handoff and wait for its applied receipt before generating the next. If generation or Canvas insertion fails, stop and report the partial result; do not silently retry with different or missing references.
- For product information graphics, use only facts and measurements explicitly supplied by the user. Never invent fabric composition, sizing, fit, care, printing process, or performance claims; when those details are missing, keep the image non-specific rather than presenting fabricated specifications.
- When editing an existing Canvas Sprite, carry its original item ID and the requested operation (`mask` or `expand`) into that handoff so the result is added as a separate layer and the source remains unchanged.
- Carry the user's explicit asset name, known subject or purpose, and meaningful source name into the Canvas handoff. The `artis-canvas` Skill owns element naming and command mapping; do not derive names from generated filenames or call another model just to name an asset.
- Before `media_generate`, choose a concise `assetName`: use the user's explicit name when provided, otherwise summarize the known subject or purpose. Pass it unchanged to Canvas as `schemas.name`; the returned task's `request.assetName` is the shared display name for chat and Canvas.

Read [media-contract.md](references/media-contract.md) for the request fields, task states, limits, and recovery conditions before using `media_generate` or `media_repoll`.

## Choose a surface and model

1. Infer one explicit surface: static artwork or appearance changes → `image`; motion, continuous/repeated action, camera movement, or a duration → `video`; speech, music, voice, or sound effects → `audio`.
2. Motion cues in any language, such as rolling, spinning, animating a still or specifying a duration, imply `video` even when the user leaves the medium implicit. If the request remains ambiguous, ask one clarifying question before any paid call.
3. Select one configured provider/model pair whose surface matches. Match editing capabilities too: `t2i`/`t2v` for text generation, `i2i`/`i2v` for reference-driven generation, and `inpaint` for masked image edits. Never pass a reference image to a text-only model.
4. Never silently turn a video request into a still image or substitute an unavailable surface.

## Reference and masked edits

- Before every media generation, decide whether the request needs a specific visual reference. Treat an explicit source/reference, a request to edit or transform existing media, or a requirement to preserve the identity of an existing product, person, character, artwork, logo, or scene as reference-driven. A genuinely new concept with no continuity requirement can remain text-to-image/video.
- When a reference is needed, find the asset that best matches the user's intent: use an explicitly named or attached asset first, then the current Canvas selection/references, then a clearly matching project asset. Inspect the relevant Canvas items when needed; do not choose an unrelated asset or infer image contents from its filename alone. If one candidate is clearly intended, pass its exact resource reference in `inputAssetPaths`. If multiple candidates are similarly plausible, ask one focused question before spending provider credits.
- Select a model whose input capability matches the requested operation: `i2i` for image references, `i2v` for video references, and `inpaint` for masked image edits. Do not rely on prompt text to reproduce distinctive source content when a reference is required. If the asset or compatible model is unavailable, explain the limitation and ask whether to proceed without the reference; never silently downgrade to text-only generation.
- Describe an attachment only when the host supplied visual content; otherwise state that the attachment cannot be visually inspected and use its path only as tool input.
- Pass `inputAssetPaths` only to a model advertising `i2i`, `i2v`, or `inpaint` as appropriate. A masked edit requires one source PNG and a same-size RGBA PNG in `maskAssetPath`; transparency marks the editable area. Both values must be resource references returned by the host; PNG dimensions and mask alpha are checked from the actual bytes.
- If no configured model supports the required reference capability, do not fall back to `t2i` or `t2v`. Tell the user that a compatible model is not configured, or ask whether to rephrase as text-only generation.

## Generation workflow

1. Resolve the surface, provider, model, prompt, references, and optional mask before calling the provider. Use only values exposed by the live catalog/tool schema.
2. Call `media_generate` when the host exposes it. Use one exact provider/model pair from the live catalog; stop if no compatible model is configured.
3. Read `result.task`. Treat `queued` and `running` as progress updates. Wait for completion without submitting another generation. Use `media_repoll` only for the recovery cases below.
4. On `done`, use the returned `result.task.file.path` exactly for internal handoff. For an image or video, continue with the `artis-canvas` Skill's generated-media handoff and do not say that it was added until an `applied` Canvas receipt exists. If Canvas insertion is unavailable, report that the asset was generated but not added; provide a host download entry when available, and do not substitute an internal path for a download link.
5. On failure, report the sanitized error. Preserve the original references. Avoid automatic retries, model changes and any new paid attempt without the user’s authorization.

For a follow-up image run, if `creative_read` returns `executionProgress`, do not regenerate `completedAssets`. Check Canvas and add any completed asset that is missing, then generate only `remainingCount` images.

## Interrupted tasks and retries

- Use `media_repoll` only when the host exposes it and a previous task is `interrupted` (for example, the host stopped) or `failed` with `MEDIA_TIMEOUT`. Pass the same local `taskId`; it probes the persisted upstream task and may return `done` or leave it `interrupted` for another repoll. If the task cannot be resumed, explain the limitation and wait for authorization before generating again.
- The host handles request identity and transport retries. If delivery is uncertain, check the existing task before considering another attempt.
- Provider errors, unsupported surfaces, and missing edit capabilities are stopping conditions. Do not hide them with a fallback generation.
- After a successful wait or repoll, reuse the original naming context for the Canvas handoff. Never start another paid generation merely to recover or improve a name. Keep task IDs and asset paths in internal tool handoffs; default user summaries use the content name, actual result, and relevant limitations.
