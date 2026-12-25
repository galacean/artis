# Artis Developer Troubleshooting

Confirm the instance lifecycle is valid first, then use symptoms and events to locate the failing stage. Browser resources and host permissions can fail outside Artis itself.

## Quick Checks

1. The container is mounted and has non-zero dimensions at construction.
2. Imports come from the `@galacean/artis` package root.
3. Do not call `run()` / `reproduce()` concurrently; await promises and Command `completion`.
4. Resource URLs are accessible cross-origin from the current page and use valid formats and MIME types.
5. Call `dispose()` and remove host listeners when changing routes or unmounting.

## Container Size Problems

Artis reads container dimensions during initialization. An unmounted container, an unlaid-out parent, `display: none`, or an undefined parent height can result in zero dimensions.

- Check `container.getBoundingClientRect()` before construction.
- Give parent elements explicit dimensions; reassess the viewport when a hidden panel becomes visible.
- Use public viewport APIs instead of mutating Player internals.

## Stalled Loads or Failed Scene Switches

An instance should have only one load or recovery operation in progress. Do not start another `run()` or `reproduce()` before the previous operation settles. For SceneArtis switching, inspect the `switchScene()` result and `scene.loaded` / `artis.error` events. Do not continue editing an incomplete Player.

## Image, Video, Font, or JSONScene Load Failures

Use the browser Network panel to check response status, CORS after redirects, MIME types, font format, and JSONScene `dataPath` / resource-pool references. Preserve the last successful version so a failed intermediate state does not overwrite server data.

## A Command Completes but an Asset Still Fails

A resolved `completion` does not guarantee every resource loaded. For example, ordinary media failures in `item.create` retain resolve semantics, while an embedded Frame scene build can still reject. After completion, inspect the command’s `failure` / `failures`. If a batch rejects early, other resource tasks may still be running.

Details can include `code`, `stage`, `itemId`, `assetType`, and optional `status`, `statusText`, `resourceUrl`, and `requestUrl`. Use them to distinguish HTTP errors, the original resource, and the actual request URL. Do not infer import success from the Promise state alone. Creation failures also emit `item.errorCreate`; see [Events](../developer-events/).

## Undo/Redo Does Not Work

Persistent writes must go through `artis.command.execute()` or Command-backed `artis.operations`. Direct writes to Store, Player, Items, or runtime objects do not automatically enter History. Use the existing batch/Command mechanism for batch actions and save only after asynchronous resources complete.

## HTML Card Interaction or Screenshot Issues

Confirm the Card Type is registered, the host has not overridden overlay `pointer-events`, `z-index`, or `transform`, and cleanup runs on rerender and `dispose()`. Wait for the render/capture promise before taking a screenshot. Do not move internal overlay nodes directly.

## WebGL Context Loss

Listen for `renderer.contextlost` and `renderer.contextrestored`. Pause Player-dependent writes during loss and show a recovery state. If using `await artis.recreate()`, replace the reference with the returned instance and rebind host listeners. An instance cannot be reused after `dispose()`.

## Report a Reproducible Issue

Include Artis/Effects/Gizmo/browser versions, Artis or SceneArtis mode, container dimensions, resource URL type, relevant event order, and the last successful operation. Attach a minimal sanitized `ItemSchema` / JSONScene; do not upload complete business assets or access tokens.

## Diagnose Agent and Workflow Integration

| Symptom | Check first |
| --- | --- |
| Registered command is absent | `agentCallable` metadata and the intersection with registered capabilities |
| Valid proposal does not execute | Host confirmation, execute call, and current session binding |
| Execution becomes stale | Edits during confirmation and shared version changes; refresh context |
| Canvas changed but agent waits | Durable receipt and reporting, before redoing the action |
| Media or UI is unavailable | Independent provider, capabilities, authorization, workflow/artifact state |
| Questions or results disappear after refresh | Persisted queries, event replay, continuation/outbox |

Use proposal/run correlation for diagnostics without secrets or sensitive user content. See [architecture](../developer-ai-native-architecture/) for boundaries and [Studio integration](../developer-studio-integration/) for application modules.
