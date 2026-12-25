# Configure Gizmo Appearance and Interaction

GizmoConfig controls line width, color, brushes, masks, zoom increments, and handles through a configuration API separate from `preferences`. Built-in definitions, defaults, and types follow the 2D exports from `@galacean/effects-plugin-editor-gizmo` and the [Artis API](../../api/artis/).

## Construction-Time Defaults

Use `gizmoConfig(definition, partial)` to combine a definition with an override:

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

Overrides reuse `ConfigManager.set` merge semantics: only fields present in the partial value are replaced; other fields keep their defaults. Multiple overrides for one token merge in array order. Construction overrides are a product default baseline, not a lock.

`gizmoConfigs` defines default Gizmo appearance and interaction. `preferences` manages user preferences. On initialization, ruler `enabled` and `linesVisible` come from `preferences.ruler`.

## Read and Update at Runtime

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | Behavior |
| --- | --- |
| `get(definition)` | Initializes defaults on first read and returns a frozen, read-only copy |
| `set(definition, partial)` | Shallow-merges the partial; emits no event when values are unchanged |
| `reset(definition)` | Restores the definition defaults |
| `onChange(definition, listener)` | Subscribes to one token and returns an unsubscribe function |

Do not mutate the object returned from `get()` or its nested values. Built-in configs primarily use TypeScript for field checking; extra runtime validation runs only when a definition declares `validate`.

## Built-in Configuration Families

Common built-in tokens include:

| Purpose | Config |
| --- | --- |
| Wheel zoom and pan | `viewportNavigationConfig` |
| Ruler display, guide interaction, and snapping | `rulerConfig` |
| Viewport bounds, outer mask, and safe area | `viewportOverlayConfig` |
| Preselection, region selection, and video preview | `selectionPreviewConfig` |
| Move/resize snapping guides | `selectionSnapConfig` |
| Transform wireframe, handles, labels, and item icons | `resizeSelectionConfig` |
| Image cropping and expansion grids | `imageCutConfig`, `imageExpandConfig` |
| Brush mask | `maskConfig` |
| Precise Sprite text-edit box | `spriteTextEditConfig` |
| Video/generator feedback icons | `iconConfig` |
| Item-creation wireframe | `itemCreateConfig` |
| Loading shader | `loadingConfig` |
| Effects child-item editing | `effectsEditModeConfig` |

Use the configuration types in the [Artis API](../../api/artis/) for exact fields, defaults, and types instead of maintaining a second full field table in the manual.

## SceneArtis Difference

After construction, SceneArtis forces `viewportOverlayConfig.outerMaskEnabled` to `false`. A construction-time override for this field does not persist. If the product requires an outer mask, set it through the runtime ConfigManager after creating the instance.

## Custom Configurations

Custom Gizmos can define a business-prefixed token with `defineConfig` and add it to `ArtisOptions.gizmoConfigs`. Different definitions with the same ID conflict. Built-in Gizmo colors use `0xRRGGBBAA` (for example, opaque blue `0x3B82F6FF`); the last two digits encode alpha: `00` is fully transparent and `FF` is opaque. Specify alpha in the color value for translucent fills; separate alpha configuration fields are no longer used. Validate line widths, hit distances, and handle sizes at different DPR and zoom levels.

See [Extensions](../developer-extensions/) for custom Gizmo and State lifecycle guidance.
