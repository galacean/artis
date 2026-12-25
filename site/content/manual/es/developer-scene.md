# Integrar escenas de SceneArtis

Use `SceneArtis` cuando la entrada sea un `JSONScene` de Galacean Effects, o cuando una instancia deba cambiar de escena, gestionar variantes de viewport o controlar la reproducción a nivel de escena. Para `ItemSchema[]` propiedad del negocio, use la [integración con Artis Canvas](../developer-artis/).

## Integración mínima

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

El contenedor debe estar montado y tener dimensiones distintas de cero. Las URL remotas las obtiene el navegador y deben permitir CORS. Pase un objeto JSONScene ya cargado para evitar una segunda solicitud.

## Entradas y variantes de viewport

`run()` acepta una o más fuentes:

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

Cada fuente crea una escena original. Cada entrada `views` añade una variante de tamaño, por lo que una fuente produce `1 + views.length` escenas. `activeSceneId` toma por defecto la primera escena. Use `typeTable` para resolver la ambigüedad de tipo en elementos como Generator, Card, Effects y similares. `showStandardProduct` puede marcar la primera escena original como de solo lectura.

| Campo `SceneView` | Descripción |
| --- | --- |
| `viewSize` | Dimensiones del canvas `[width, height]` |
| `safeArea` | Márgenes interiores `[top, bottom, left, right]` |
| `direction` | Dirección de adaptación de tamaño, `x` o `y` |
| `tick` | Tiempo de muestra pasado a `gotoAndStop` tras la construcción |
| `ruler` | Regla de esta vista; vacía por defecto, sin heredar las guías de la escena original |

El reflujo de SizeAdapt se controla mediante `preferences.sizeAdapt.enabled`, no mediante una opción `run()`.

## Reproducción, cambio y edición

| API | Propósito |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | Leer copias aisladas de la escena activa o de la lista de escenas |
| `switchScene(sceneId)` | Encolar un cambio de escena e incluirlo en deshacer/rehacer |
| `play(time?)` / `stop(time?)` / `seek(time)` | Reproducir, detener o buscar en la escena |
| `setPlaying(playing)` | Establecer la reproducción; llame primero a `seek()` cuando se requiera un tiempo |
| `setSafeAreaEnabled(enabled)` | Mostrar u ocultar el área segura |
| `exportScene*()` | Exportar datos JSONScene clonados del actual, del seleccionado o de todos |
| `recreate()` / `reproduce(input)` | Reconstruir desde el estado actual o desde una instantánea capturada |

`switchScene()` devuelve `Promise<SceneSwitchResult>`; espera a que termine y comprueba `result.ok`. Los cambios de escena se encolan internamente. No llames a `run()` y `reproduce()` de forma simultánea.

Use `command.execute()` o `operations` para editar datos en lugar de escribir en Store o en el Player en tiempo de ejecución. SceneArtis sincroniza las ediciones de Item de vuelta a JSONScene, incluidos deshacer/rehacer.

## Persistencia, recuperación y liberación

El payload de `scene.datachange` es `ArtisData`. Guarda el estado de edición, incluidas las reglas, con `exportSnapshot()` y restáuralo con `reproduce()`. `exportScene*()` exporta JSON de reproducción sin reglas. Aplica debounce, combinación o control de versiones a los guardados frecuentes.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

Suscríbase a `scene.loaded`, `artis.ready`, `artis.error` y `renderer.contextlost` antes de `run()`. Llame a `dispose()` y elimine los listeners del host tras errores de inicialización o al desmontar. La reproducción y los marcadores de solo lectura no sustituyen la autorización del host.

## Lista de verificación de integración

- `sources`: Proporcione al menos una fuente; permita CORS para los recursos remotos o pase un objeto ya analizado.
- El orden de `safeArea` es `[top, bottom, left, right]`.
- Edite mediante Commands/Operations y persista con `exportSnapshot()`.
- No ejecute `run()` y `reproduce()` de forma concurrente; libere recursos al desmontar.

Consulte la [referencia de la API de Artis](../../api/artis/) para ver los tipos completos.
