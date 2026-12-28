# Integrate the Artis Canvas

Artis runs in the browser and requires a mounted container with non-zero dimensions. This example covers creating an instance, loading items, and disposing it.

## Integration Notes

- Create the instance on the client; in an SSR page, wait until the container is mounted.
- Give the container stable, non-zero dimensions before construction.
- Call `run()` once per instance. To replace the whole document, dispose the old instance and create a new one.
- Use Commands/Operations for undoable writes. Persist business Schemas rather than runtime Player IDs.
- Call `dispose()` and remove host event listeners when the component unmounts or the route changes.

For mode selection and run inputs, see the [Artis API](../../api/artis/) and [SceneArtis integration](../developer-scene/).

## Installation and Browser Environment

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` is a peer dependency; use the version declared by the package. Artis requires browser DOM, Canvas, and WebGL. In SSR applications, create the instance after the client container mounts. Give the container stable, non-zero dimensions:

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## Minimal Integration

Subscribe to the events you need before `run()`. Call `run()` only once per instance; dispose the old instance and create a new one when replacing the whole document.

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

Dispose the instance if initialization fails, as well as when unmounting.

## Construction Options

Use `ArtisOptions` for initial instance state. Use the relevant namespace for runtime changes.

| Field | Default | Purpose |
| --- | --- | --- |
| `background` | Unset | `color`, `image`, `chess-board`, or `dot-board` background |
| `enableHistory` | `true` | Record undoable commands |
| `maxHistoryLength` | `100` | History limit; must be an integer of at least 1 |
| `states` / `defaultState` | `[]` / `move` | Additional States and the initial State ID |
| `preferences` | Built-in defaults | Initial page, item, ruler, screenshot, size-adaptation, and async-loading preferences |
| `gizmoConfigs` | `[]` | Product-level Gizmo overrides, merged in array order |
| `perf` | `false` | Enable performance collection during construction; a monitor is still required to receive reports |
| `fallbackSize` | `[1024, 1024]` | Fallback for missing or invalid resource dimensions; both values must be positive finite numbers |
| `fontLoadMaxAttempts` | `3` | Maximum font load attempts, including the first; minimum is 1 |
| `editGotoPlaying` | `true` | Whether the Renderer continues playback after an edit refresh |
| `assetImportProvider` | Unset | Host file-upload and Effect preprocessing capability |
| `contextRecovery` | Unset | WebGL context-loss and recovery callbacks; setting it enables recovery |

`preferences` are end-user preferences; `gizmoConfigs` are product interaction defaults. They are not interchangeable. See [Gizmo configuration](../developer-gizmo-config/) and the [Artis API](../../api/artis/).

## Writes, History, and Persistence

Route changes that should enter History through `artis.command` or Command-backed `artis.operations` methods, and await asynchronous Command `completion`:

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

`artis.command.executePlan()` groups two to four supported synchronous commands into one undoable transaction. Each step's `commandId` determines the completion and type checking for `args`. Use `AtomicCommandStep` to type an array of steps and `getAtomicPlanCommands()` to find the supported commands registered on the current instance.

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

Persist both `items` from `artis.item.getItemSchemas(undefined, true)` and `ruler` from `artis.operations.rulerData`. Directly modifying low-level Elements, Items, Store, or Player objects does not enter History and may bypass synchronization. `scene.datachange` can fire frequently during dragging and async resource updates; debounce, throttle, or persist by version.

Business IDs can differ from Player runtime IDs. Persist only stable, unique business IDs. Common namespaces include `element`, `operations`, `item`, `command`, `history`, `selection`, `view`, `states`, `gizmos`, `preferences`, `keybinding`, and `screenshot`. See the [API reference](../../api/artis/) for complete symbols and types.

## Events, Errors, and Recovery

Subscribe to `artis.ready`, `scene.loaded`, and business events before calling `run()`. Use `scene.datachange` to enqueue persistence and `artis.error` / `artis.warning` for host diagnostics. See [Events and state](../developer-events/) for payloads, timing, and recovery behavior.

When `contextRecovery` is configured, Artis handles WebGL context loss and recovery. Writes may be blocked during recovery. `recreate()` returns a new instance; business listeners do not migrate from the old instance, so replace the reference and rebind them. Wait for commands and asynchronous resource work to finish before recreation.

## Assets, Screenshots, and UMD

The host provides `assetImportProvider` for local image, video, and Effect imports. Use `artis.screenshot.generateByItemIds()` for partial screenshots. HTML Cards are rasterized at their current size before being combined with other elements.

### Card screenshots

Use the scene export for artwork with rotation and cropping. To annotate a button in a scrolled page, capture the visible card in local coordinates.

```ts
const card = await artis.screenshot.captureCard(id, {
  cardCaptureMode: 'viewport',
  cardPixelRatio: 2,
});

const preview = await artis.screenshot.generateByItemIds(ids, {
  cardCaptureMode: 'viewport',
  onCardCaptureFailure: 'placeholder',
});
```

`captureCard` returns a PNG data URL before scene transforms. The default `fail` policy returns `undefined` for an unrenderable group. Other groups in a batch can still succeed. Choose `placeholder` for a missing-image symbol at the original position. The SDK applies `cardCaptureStyle` only during capture.

Isolated SDK HTML documents need scripts and Blob modules. Ship the ESM build with its `dist/capture/` assets for on-demand loading. Node hosts serving HTTP previews can import `captureAssets` from `@galacean/artis/capture`. Append the contents of `bridge` as an inline script to the iframe entry response and serve `renderer` as a JavaScript module at the entry URL with `?__artis_capture=v1`. Keep both resources under the preview's access control and CSP. An isolated third-party frame must cooperate to provide its pixels.

For UMD deployments, load the GE runtime first, then plugins in dependency order, and Artis last. `editor-gizmo` depends on the GUI, rich-text, and multimedia plugins. See the [package UMD reference](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn) for global names and a complete script example. Self-host CDN assets in production.

### Annotating objects in an Artis App viewer

Use the optional `DocumentContext.annotation` in a trusted reader's mount function. A slide deck can respond to a canvas click and offer its own button. Calling `request()` opens an editable draft. Only the user can send it.

```ts
const current = () => ({
  id: pages[index],
  label: title,
  role: 'slide',
  metadata: { page: index + 1, source: pages[index] },
});
const surface = context.annotation?.registerSurface({
  id: 'slides.page',
  hitTest: () => current(),
});
button.onclick = () => surface?.request({ target: current() });
return () => surface?.dispose();
```

Register one surface per card. Keep object IDs stable within a document revision. The coordinates in `hitTest([x, y], signal)` range from `[0, 0]` at the top left of the visible card to `[1, 1]` at the bottom right. The optional `rect` uses the same units for left, top, width and height. The handler can return a promise. After 350 ms the app falls back to a regular canvas mark. Include only shareable data in `metadata`.

Use `controls` in the hit result to offer a color picker, range slider, dropdown or toggle. Handle `preview`, `preview-original` and `reset` in `applyControl(id, value, phase)`. Keep previews separate from saved work. The message contains the previous and proposed values for changed fields.

## Integration Checklist

- The container is mounted and has non-zero dimensions before construction.
- Item IDs are unique and stable; business persistence does not store Player IDs.
- Writes go through Commands/Operations; async work is awaited.
- High-frequency data events are coalesced.
- Host listeners are removed and `dispose()` is called on unmount.
- Imports come from the `@galacean/artis` package root.

## What a Canvas-Only Product Still Needs

The lifecycle above requires no agent, daemon, model credentials, or Studio collaboration service. Add your own tools, persistence, assets, and export as needed.

Save `items` and `ruler` to your service, then pass them to a new instance through `run({ items, ruler })` when reopening to restore business items and ruler data. A `scene.datachange` event does not prove the backend saved; handle throttling, failed requests, and version ordering, and display save state.

Use stable resource URLs. Screenshots do not replace editable schemas. Compose export capabilities by element type without introducing a model. Later, follow [agent integration](../developer-agent-integration/) to add a Bridge without rebuilding the product shell.
