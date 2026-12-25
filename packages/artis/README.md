# @galacean/artis

[简体中文](./README-zh_CN.md) | English

`@galacean/artis` is a browser canvas runtime built on Galacean Effects. It supports two data models:

- `Artis` edits your application’s `ItemSchema[]` data for posters, whiteboards, cards, and asset-composition tools.
- `SceneArtis` edits Galacean Effects `JSONScene` data for animation previews, multiple scenes, and responsive variants.

Both modes provide item operations, commands, undo/redo, selection, viewport control, Gizmos, screenshots, and events.

## Install

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math@1.2.1` is a peer dependency. Artis requires a browser DOM, Canvas, and WebGL, so create instances only after the client-side container is mounted. Initialize SSR applications from a client-side lifecycle.

If you use `@galacean/export-media`, test both preview and export. The exporter has its own runtime and cannot automatically use plugins loaded by the canvas. When using a CDN, match the Effects and plugin versions declared by the installed Artis package.

The container must already be mounted and have non-zero dimensions before constructing an instance:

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

## Choose a Mode

| Requirement | Mode | Data source |
| --- | --- | --- |
| Your application stores an array of items | `Artis` | `ItemSchema[]` |
| The application already has an Effects scene | `SceneArtis` | `spec.JSONScene` or a URL |
| Item CRUD, selection, grouping, and history | `Artis` | Item data |
| Animation playback, multiple scenes, or size variants | `SceneArtis` | Scene data |
| Write edits back to a JSONScene | `SceneArtis` | `exportScene*()` result |

To build a custom editor variant, extend `BaseArtis`. See the [extension guide](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-extensions.md).

## Minimal Artis Example

Bind event listeners before calling `run()`. The instance emits `artis.ready` when it becomes ready, before `run()` resolves. Item IDs must be unique and stable so your application can save and restore edits.

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ArtisRunInput, ItemSchema } from '@galacean/artis'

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

export async function mountArtis (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, {
    background: { type: 'color', color: '#ffffff' },
    enableHistory: true,
    maxHistoryLength: 100,
  })

  const onReady = (): void => console.log('Artis ready')
  artis.on('artis.ready', onReady)

  const input: ArtisRunInput = { items }
  await artis.run(input)

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

Call `run()` once per instance. To replace the entire document, dispose of the old instance and create a new one.

## Minimal SceneArtis Example

`SceneArtis` accepts a parsed `JSONScene` or a remote URL. When using a URL, the resource server must allow browser cross-origin requests.

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountSceneArtis (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{
      url: scene,
      views: [{ viewSize: [1080, 1920], safeArea: [80, 80, 80, 80] }],
    }],
  }

  await artis.run(input)
  const nextScene = artis.exportSnapshot().entries[1]
  if (nextScene) {
    const result = await artis.switchScene(nextScene.id)
    if (!result.ok) console.error('Scene switch failed', result.reason)
  }

  return () => artis.dispose()
}
```

Each source creates an original scene; each `views` entry creates a size variant. Do not call `run()` and `reproduce()` concurrently. See the [SceneArtis integration guide](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-scene.md) for scene input, playback, and export details.

## Editing, Persistence, and Lifecycle

- Route changes that must enter undo/redo history through `artis.command` or `artis.operations` methods backed by Commands, and await asynchronous Command `completion`.
- Save Artis items and their hierarchy with `artis.item.getItemSchemas(undefined, true)`, and save rulers with `artis.operations.rulerData`. Use `exportSnapshot()` and `reproduce()` to save and restore SceneArtis edits. Use `exportScene*()` for playback. Debounce or throttle high-frequency `scene.datachange` events.
- Call `dispose()` and remove host listeners when unmounting. By the time `recreate()` resolves, the new instance has already emitted `artis.ready`. Replace the instance reference, bind listeners for subsequent events, and refresh the host UI.
- Use `gizmoConfigs` for product interaction defaults and `preferences` for end-user preferences.

In the first example, call `await moveTitle(artis)` after `await artis.run(input)` to move the title. Use `artis.history.undo()` to undo the move.

```ts
import type { Artis } from '@galacean/artis'

export async function moveTitle(artis: Artis) {
  const command = artis.command.execute('item.updateProperty', {
    itemId: 'title',
    property: { position: [160, 80] },
  })
  await command.completion
}
```

When creating or replacing resources, catch errors from `completion` and inspect `command.failures`. Individual resources can fail even when the promise resolves. A failure includes `status` when the browser can read the HTTP response. Otherwise inspect `error` and `resourceUrl`.

## Public Entry Points

Import the public APIs from the package root.

```ts
import { Artis, SceneArtis } from '@galacean/artis'
import type { ArtisOptions } from '@galacean/artis'
```

`@galacean/artis/core`, `@galacean/artis/utils`, `@galacean/artis/artis`, `@galacean/artis/features`, and `@galacean/artis/shared` are not public subpaths.

### Capture an HTML card

Use `await artis.screenshot.captureCard(id, { cardCaptureMode: 'viewport' })` to capture the visible area of a mounted card as a PNG data URL. If capture fails, the default result is `undefined`.

When deploying the ESM build directly, keep `dist/capture/` alongside `dist/index.mjs`. Node hosts serving isolated HTML previews can import `captureAssets` from `@galacean/artis/capture`. See [Card screenshots](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-artis.md#card-screenshots) for setup and failure handling.

## Documentation

- [Integrate the Artis canvas](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-artis.md)
- [Integrate SceneArtis scenes](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-scene.md)
- [Events and host integration](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-events.md)
- [Extend Artis and canvas interactions](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-extensions.md)
- [Keyboard shortcuts](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-keybindings.md)
- [Data contracts and runtime requirements](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-data.md)
- [Developer troubleshooting](https://github.com/galacean/artis/blob/HEAD/site/content/manual/en/developer-troubleshooting.md)
- [Repository development guide](../../docs/developing.md)

## Load the UMD Build from a CDN

Load the GE runtime first and expose the required globals below before loading Artis:

| npm package | Required global |
| --- | --- |
| `@galacean/effects` | `ge` |
| `@galacean/effects-plugin-editor-gizmo` | `ge.editorGizmoPlugin` |
| `@galacean/effects-plugin-ffd` | `ge.ffdPlugin` |
| `@galacean/effects-plugin-gui` | `ge.gui` (not `ge.guiPlugin`) |
| `@galacean/effects-plugin-model` | `ge.modelPlugin` |
| `@galacean/effects-plugin-multimedia` | `ge.multimediaPlugin` |
| `@galacean/effects-plugin-rich-text` | `ge.richTextPlugin` |
| `@galacean/effects-plugin-spine` | `ge.spinePlugin` |

The UMD build of `editor-gizmo` depends on the GUI, rich-text, and multimedia plugins. Load those plugins first, then `editor-gizmo`, and load Artis last. Copy `dist/index.min.js` from the installed Artis package to `/vendor/artis/index.min.js` on your site or replace that URL with your own CDN location.

```html
<script src="https://unpkg.com/@galacean/effects@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-gui@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-rich-text@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-model@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-multimedia@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-spine@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-ffd@2.11.2/dist/index.min.js"></script>
<script src="https://unpkg.com/@galacean/effects-plugin-editor-gizmo@2.11.2/dist/index.min.js"></script>

<script src="/vendor/artis/index.min.js"></script>
<script>
  const { Artis, SceneArtis } = window.artis;
</script>
```
