# Data Contracts, Architecture, and Runtime Requirements

Artis combines business data, Command/History, State-based canvas interactions, Player projection, and scene export in one instance. The host owns UI, permissions, uploads, and network persistence; Artis maintains consistency within an editing session. Read-only States and playback are interaction constraints, not server-side authorization.

## Artis and SceneArtis Sources of Truth

| Mode | Initial input | Editing source of truth | Persistence output |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`, URL, or multiple sources | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

Artis suits products that own an element array. SceneArtis suits reused Effects output, multiple scenes, and size variants. Both modes use Commands to maintain History and runtime synchronization; do not directly mutate JSONScene, Store, and Player together.

## IDs and Write Boundaries

Artis has business Item IDs, Effects runtime Item IDs, and Scene IDs. Public selection, events, Command arguments, and item APIs use business IDs; Player IDs are runtime mappings and should not be persisted. Scene IDs support `activeSceneId`, scene switching, and export by scene; array indices are valid only for the current snapshot.

Route changes that require undo, redo, and persistence through Commands:

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

Direct writes to Store, Player, or object properties do not automatically enter History. Wait for `completion` before committing asynchronous resource changes to the server.

## Events and Persistence

- Use `scene.datachange` to trigger persistence, but debounce, throttle, or merge by version because it can fire frequently during dragging and async resource updates.
- Use `item.propertychange` for local property-panel refresh and `selection.change` for selection UI.
- `SceneArtis`: The `scene.datachange` payload is `ArtisData`. Save editing state, including rulers, with `exportSnapshot()` and restore it with `reproduce()`. `exportScene*()` exports playback JSON without rulers.
- `exportScene*()` returns an isolated copy; modifying it does not mutate the internal Store.

## Agent Studio Shared Canvas Boundary

Agent Studio uses a Yjs document at the application layer to synchronize windows of the same project, with persistence handled by the daemon. A browser binding projects shared items into Artis; viewport, selection, and render caches remain local. Undo tracks changes initiated in the current window.

The daemon stores canvas documents, versions, and conditional commit receipts in `app.sqlite`. The database uses schema 1 and tracks the source of project and conversation titles. Use a separate `ARTIS_AGENT_DATA_DIR` for development verification; see the [daemon reference](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README.md) for deployment and storage details.

This is an Agent Studio integration, not automatic multiplayer support in Artis or the public Canvas Bridge. Custom hosts still implement transport, persistence, permissions, and history policy. Agent Studio proposal commits check the saved version and content hash; merging manual edits does not bypass proposal validation.

## Lifecycle and System Boundaries

The `BaseArtis` composition root assembles Item, Command, History, State, Gizmo, Selection, View, Preferences, and optional features. The Effects Player is a runtime projection. SceneArtis synchronizes edits back to JSONScene after Commands and undo/redo. Disposal releases the Player, Gizmos, DOM listeners, subscriptions, and GPU resources; an instance cannot be reused after `dispose()`.

Business extensions should depend on package-root APIs, not Store, Renderer, Player adapters, or internal wiring. See the [Artis API](../../api/artis/) for public types and members.

## Browser and Resource Requirements

Artis requires modern ES modules, DOM, Canvas, and WebGL. Mount the container with non-zero dimensions before construction; reassess layout when a hidden container becomes visible. Browser policies or drivers can prevent WebGL context creation or recovery.

Remote images, video, fonts, and JSONScene resources must satisfy browser CORS and MIME requirements. The host should handle resource timeouts, fallbacks, context-loss recovery, memory pressure, and disposal. The repository Browserslist is a static lint baseline, not a compatibility guarantee. Validate actual target browsers, devices, DPR, network conditions, and WebGL recovery before release.

## Agent and Application Data Boundaries

Public Canvas snapshots, proposals, and results are JSON-safe transport contracts rather than a complete project database. Snapshots may be truncated and are not lossless backups; persist work through its business data contract.

Bridge revision, shared canvas version, brief/interaction version, and artifact revision protect different boundaries. Handle concurrency and persistence separately. See [architecture](../developer-ai-native-architecture/) and [Studio data flow](../developer-studio-integration/).
