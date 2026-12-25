# Artis Events and Host Integration

Top-level Artis events use the `<domain>.<action>` naming convention. `BaseArtisEvents` is shared by Artis and SceneArtis; regular Artis also exposes editing-State events. See the [Artis API](../../api/artis/) for complete payload types.

## Subscribe and Clean Up

Subscribe before `run()` when observing initialization or loading. Pass the same function reference to `on()` and `off()`. On unmount, remove host listeners before calling `dispose()`. The instance cleans up its own subscriptions; the host must also clear closures, timers, and persistence queues.

```ts
import type { Artis, ArtisEvents } from '@galacean/artis'

export function bindEditorEvents (artis: Artis): () => void {
  const onSelection = (ids: ArtisEvents['selection.change'][0]): void => {
    updateSelectionPanel(ids)
  }
  const onReady = (): void => hideEditorLoading()

  artis.on('selection.change', onSelection)
  artis.on('artis.ready', onReady)
  return () => {
    artis.off('selection.change', onSelection)
    artis.off('artis.ready', onReady)
  }
}
```

`artis.init` fires synchronously during construction, before callers usually receive the instance. Use `artis.ready` for application initialization.

## Persistence and Local UI

`scene.datachange` fires after command synchronization, async resource updates, and undo/redo. It can fire frequently during dragging. The event carries `ArtisData`. See the [data guide](../developer-data/) for saving the editing state.

Debounce, throttle, or write by version instead of issuing a network request for every event. Separate local UI updates from full persistence: use `item.propertychange` for property panels, `selection.change` / `selection.preselectchange` for selection and hover, and `view.transform` for zoom and translation.

## History, Errors, and WebGL Recovery

`history.change` reports execute, undo, redo, and other history changes. The payloads for `item.dragstart`, `item.drag`, and `item.dragend` are interaction-type strings, not Item IDs; query selection APIs for selected elements.

`artis.error` represents an actual failure and includes a diagnostic snapshot. `artis.warning` means the runtime degraded and continued; do not treat them as the same error policy. `renderer.contextlost` and `renderer.contextrestored` report WebGL recovery; the restored event can include synchronization failures. When constructor option `contextRecovery` is enabled, its callbacks suit recovery orchestration, while top-level renderer events suit UI updates.

| Event | Payload | Purpose |
| --- | --- | --- |
| `artis.ready` | None | The instance is ready for interaction. Fires before `run()` resolves. |
| `scene.loaded` | None | Player scene loaded; can fire repeatedly when SceneArtis switches scenes |
| `scene.datachange` | `ArtisData` | Edited data changed |
| `selection.change` | `string[]` | Business element IDs selected |
| `selection.preselectchange` | `string \| undefined` | Hover preselection changed |
| `item.propertychange` | `{ id, propertyKeys }` | Changed item and fields |
| `history.change` | `HistoryOperation` | History state changed |
| `renderer.contextlost` | None | WebGL context lost |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | Context recovery and sync result |
| `artis.error` / `artis.warning` | Diagnostic data | Handle failures and recoverable issues separately |
| `font.loadfailed` | `FontLoadFailedEventInfo` | Recovery after all font load attempts fail |

`item.errorCreate` applies only to resource failures during item creation. The error state is set and loading remains active when it fires. Error state is runtime-only and is not saved in Schema; custom error text is saved. Before applying a font fallback, verify the item still exists and the font values have not changed. Use the same command so a late fallback cannot overwrite a later user edit.

`item.errorCreate` and `font.loadfailed` can include optional HTTP status and resource URLs. Commands also expose `failure` / `failures` (`CommandFailureInfo`) with stage, classification, item, and request context. Ordinary media failures do not necessarily reject `completion`; inspect diagnostics before persisting or reporting success. See [Resource failure troubleshooting](../developer-troubleshooting/).

## Artis-Only Events

Regular Artis also exposes State and image-edit events:

| Event | Payload | Purpose |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | Editing State changed |
| `image-cut.change` | `{ box: Box2 }` | Image crop pixel bounds changed |
| `image-expand.change` | `{ box: Box2 }` | Image expansion pixel bounds changed |

`source` is host context passed to `states.activate/push/pop`. The initial State activates during construction, so external consumers usually receive only later transitions.

SceneArtis does not forward these top-level State events. Subscribe to the public `StateManager` only when implementing advanced State/Gizmo extensions:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

Playback, stopping, and read-only scene switching can also trigger StateManager events. See the [Artis API](../../api/artis/) for the full event shape.

## Recover from Font Load Failure

`fontLoadMaxAttempts` defaults to three attempts, including the first request. `font.loadfailed` fires only after all attempts fail. After resolving a fallback URL, execute the same font command and await its `completion`:

```ts
artis.on('font.loadfailed', async info => {
  const item = artis.item.getArtisItem(info.itemId)
  if (item?.type !== ArtisItemType.TEXT ||
      item.property.fontFamily !== info.fontFamily ||
      item.property.fontUrl !== info.fontUrl) return

  const fontUrl = await resolveFallbackFont(info)
  const current = artis.item.getArtisItem(info.itemId)
  if (current?.type !== ArtisItemType.TEXT ||
      current.property.fontFamily !== info.fontFamily ||
      current.property.fontUrl !== info.fontUrl) return

  const command = artis.command.execute('item.setFontFamily', {
    itemId: info.itemId,
    fontFamily: info.fontFamily,
    fontUrl,
  })
  await command.completion
})
```

Recheck the item and font values before applying an async fallback so a late response cannot overwrite a later edit. Do not revoke a `blob:` URL while undo/redo may still reference it.

## Events on Other Objects

These are not top-level Artis events:

- Progress and completion events on `artis.operations.exporter`.
- StateManager `stateChange`, `transitionError`, and registry events on `artis.states`.
- `activate/deactivate` callbacks from a custom `PluginSystem`.
- Native DOM, Effects Player, and custom Gizmo events.

## Artis and SceneArtis Differences

Regular Artis forwards `state.change`, `image-cut.change`, and `image-expand.change`. SceneArtis does not forward these top-level events; advanced State/Gizmo extensions can subscribe to `sceneArtis.states`. Prefer the public namespaces and shared events for playback, scene loading, and data changes.

See [Extensions and interactions](../developer-extensions/) for keyboard bindings and State/Command integration, and the [Artis API](../../api/artis/) for complete event types.

## Connect Events to Agent Context

Canvas events trigger host context and save queues; Bridge `subscribe()` provides normalized changes. Read a fresh snapshot before a task and process its receipt afterward. Selection/view events do not establish saving, and each event should not start a new model task.

On unmount, cancel in-flight host requests, unsubscribe, dispose the Bridge, then dispose Artis. Rebind after reconstruction and prevent old responses from reaching the new canvas. See [agent integration](../developer-agent-integration/).
