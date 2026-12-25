# Integrate SceneArtis Scenes

Use `SceneArtis` when the input is a Galacean Effects `JSONScene`, or when one instance must switch scenes, manage viewport variants, or control scene-level playback. For business-owned `ItemSchema[]`, use the [Artis Canvas integration](../developer-artis/).

## Minimal Integration

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountScene (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{ url: scene, views: [{ viewSize: [1080, 1920] }] }],
  }
  try {
    await artis.run(input)
  } catch (error) {
    artis.dispose()
    throw error
  }
  return () => artis.dispose()
}
```

The container must be mounted and have non-zero dimensions. Remote URLs are fetched by the browser and must allow CORS. Pass an already-loaded JSONScene object to avoid a second request.

## Inputs and Viewport Variants

`run()` accepts one or more sources:

```ts
type SceneArtisRunInput = {
  sources: SceneSourceInput[]
  activeSceneId?: string
  typeTable?: ArtisItemTypeTable
  showStandardProduct?: boolean
}

type SceneSourceInput = {
  url: spec.JSONScene | string
  ruler?: Partial<RulerSceneData>
  views?: SceneView[]
}
```

Each source creates an original scene. Each `views` entry adds a size variant, so one source produces `1 + views.length` scenes. `activeSceneId` defaults to the first scene. Use `typeTable` to resolve type ambiguity for Generator, Card, Effects, and similar items. `showStandardProduct` can mark the first original scene read-only.

| `SceneView` field | Description |
| --- | --- |
| `viewSize` | Canvas dimensions `[width, height]` |
| `safeArea` | Insets `[top, bottom, left, right]` |
| `direction` | Size-adaptation direction, `x` or `y` |
| `tick` | Sample time passed to `gotoAndStop` after construction |
| `ruler` | Ruler for this view; defaults to empty and does not inherit the original scene's guides |

SizeAdapt reflow is controlled by `preferences.sizeAdapt.enabled`, not by a `run()` option.

## Playback, Switching, and Editing

| API | Purpose |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | Read isolated copies of the active scene or scene list |
| `switchScene(sceneId)` | Queue a scene switch and include it in undo/redo |
| `play(time?)` / `stop(time?)` / `seek(time)` | Play, stop, or seek the scene |
| `setPlaying(playing)` | Set playback; call `seek()` first when a time is required |
| `setSafeAreaEnabled(enabled)` | Show or hide the safe area |
| `exportScene*()` | Export cloned current, selected, or all JSONScene data |
| `recreate()` / `reproduce(input)` | Rebuild from current state or a captured snapshot |

`switchScene()` returns `Promise<SceneSwitchResult>`; await it and check `result.ok`. Switches are queued internally. Do not call `run()` and `reproduce()` concurrently.

Use `command.execute()` or `operations` to edit data rather than writing to Store or the runtime Player. SceneArtis synchronizes Item edits back to JSONScene, including undo/redo.

## Persistence, Recovery, and Disposal

The `scene.datachange` payload is `ArtisData`. Save editing state, including rulers, with `exportSnapshot()` and restore it with `reproduce()`. `exportScene*()` exports playback JSON without rulers. Debounce, merge, or version high-frequency saves.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

Subscribe to `scene.loaded`, `artis.ready`, `artis.error`, and `renderer.contextlost` before `run()`. Call `dispose()` and remove host listeners after initialization errors or when unmounting. Playback and read-only markers do not replace host authorization.

## Integration Checklist

- Provide at least one entry in `sources`; allow CORS for remote assets or pass a parsed object.
- `safeArea` order is `[top, bottom, left, right]`.
- Edit through Commands/Operations and persist with `exportSnapshot()`.
- Do not run `run()` and `reproduce()` concurrently; dispose on teardown.

See the [Artis API reference](../../api/artis/) for complete types.
