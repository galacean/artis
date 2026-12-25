# Eventos de Artis e integración con el host

Los eventos de nivel superior de Artis utilizan la convención de nombres `<domain>.<action>`. `BaseArtisEvents` es compartido por Artis y SceneArtis; Artis regular también expone eventos de State de edición. Consulte la [API de Artis](../../api/artis/) para ver los tipos de payload completos.

## Suscripción y limpieza

Suscríbase antes de `run()` cuando observe la inicialización o la carga. Pase la misma referencia de función a `on()` y `off()`. Al desmontar, elimine los listeners del host antes de llamar a `dispose()`. La instancia limpia sus propias suscripciones; el host también debe limpiar closures, timers y colas de persistencia.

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

`artis.init` se dispara de forma síncrona durante la construcción, antes de que los llamadores suelan recibir la instancia. Utilice `artis.ready` para la inicialización de la aplicación.

## Persistencia y UI local

`scene.datachange` se dispara después de la sincronización de comandos, las actualizaciones asíncronas de recursos y deshacer/rehacer. Puede dispararse con frecuencia durante el arrastre. El evento contiene `ArtisData`. Consulte la [guía de datos](../developer-data/) para guardar el estado de edición.

Aplique debounce, throttle o escritura por versión en lugar de emitir una solicitud de red por cada evento. Separe las actualizaciones de UI local de la persistencia completa: use `item.propertychange` para paneles de propiedades, `selection.change` / `selection.preselectchange` para selección y hover, y `view.transform` para zoom y traslación.

## Historial, errores y recuperación de WebGL

`history.change` informa ejecuciones, deshacer, rehacer y otros cambios de historial. Los payloads de `item.dragstart`, `item.drag` y `item.dragend` son cadenas de tipo de interacción, no IDs de Item; consulte las APIs de selección para los elementos seleccionados.

`artis.error` representa un fallo real e incluye una instantánea de diagnóstico. `artis.warning` significa que el runtime se degradó y continuó; no los trate como la misma política de errores. `renderer.contextlost` y `renderer.contextrestored` informan la recuperación de WebGL; el evento de restauración puede incluir fallos de sincronización. Cuando la opción del constructor `contextRecovery` está habilitada, sus callbacks son adecuados para la orquestación de la recuperación, mientras que los eventos de renderer de nivel superior son adecuados para actualizaciones de UI.

| Evento | Payload | Propósito |
| --- | --- | --- |
| `artis.ready` | Ninguno | La instancia está lista para interactuar. El evento se dispara antes de que se resuelva `run()`. |
| `scene.loaded` | Ninguno | Escena del Player cargada; puede dispararse repetidamente cuando SceneArtis cambia de escena |
| `scene.datachange` | `ArtisData` | Los datos editados cambiaron |
| `selection.change` | `string[]` | IDs de elementos de negocio seleccionados |
| `selection.preselectchange` | `string \| undefined` | Cambió la preselección por hover |
| `item.propertychange` | `{ id, propertyKeys }` | Item y campos modificados |
| `history.change` | `HistoryOperation` | Cambió el estado del historial |
| `renderer.contextlost` | Ninguno | Contexto de WebGL perdido |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | Recuperación del contexto y resultado de sincronización |
| `artis.error` / `artis.warning` | Datos de diagnóstico | Gestione los fallos y los problemas recuperables por separado |
| `font.loadfailed` | `FontLoadFailedEventInfo` | Recuperación tras fallar todos los intentos de carga de fuente |

`item.errorCreate` se aplica solo a fallos de recursos durante la creación de items. El estado de error se establece y la carga permanece activa cuando se dispara. El estado de error es solo de runtime y no se guarda en Schema; el texto de error personalizado sí se guarda. Antes de aplicar un fallback de fuente, verifique que el item aún existe y que los valores de fuente no han cambiado. Use el mismo comando para que un fallback tardío no pueda sobrescribir una edición posterior del usuario.

`item.errorCreate` y `font.loadfailed` pueden incluir estado HTTP opcional y URLs de recursos. Los comandos también exponen `failure` / `failures` (`CommandFailureInfo`) con etapa, clasificación, item y contexto de la solicitud. Los fallos de medios ordinarios no rechazan necesariamente `completion`; inspeccione los diagnósticos antes de persistir o informar de éxito. Consulte [Solución de problemas de fallos de recursos](../developer-troubleshooting/).

## Eventos exclusivos de Artis

Artis regular también expone eventos de State y de edición de imágenes:

| Evento | Payload | Propósito |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | Cambió el State de edición |
| `image-cut.change` | `{ box: Box2 }` | Cambiaron los límites de píxeles del recorte de imagen |
| `image-expand.change` | `{ box: Box2 }` | Cambiaron los límites de píxeles de la expansión de imagen |

`source` es el contexto del host pasado a `states.activate/push/pop`. El State inicial se activa durante la construcción, por lo que los consumidores externos suelen recibir solo las transiciones posteriores.

SceneArtis no reenvía estos eventos de State de nivel superior. Suscríbase al `StateManager` público solo cuando implemente extensiones avanzadas de State/Gizmo:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

La reproducción, la detención y el cambio de escena en modo de solo lectura también pueden desencadenar eventos de StateManager. Consulte la [API de Artis](../../api/artis/) para ver la forma completa del evento.

## Recuperación de fallos de carga de fuentes

`fontLoadMaxAttempts` tiene como valor predeterminado tres intentos, incluida la primera solicitud. `font.loadfailed` se dispara solo después de que fallan todos los intentos. Tras resolver una URL de fallback, ejecute el mismo comando de fuente y espere su `completion`:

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

Vuelva a comprobar el item y los valores de fuente antes de aplicar un fallback asíncrono para que una respuesta tardía no pueda sobrescribir una edición posterior. No revoque una URL `blob:` mientras deshacer/rehacer aún pueda hacer referencia a ella.

## Eventos en otros objetos

Estos no son eventos de nivel superior de Artis:

- Eventos de progreso y finalización en `artis.operations.exporter`.
- Eventos `stateChange`, `transitionError` y de registro de StateManager en `artis.states`.
- Callbacks `activate/deactivate` de un `PluginSystem` personalizado.
- Eventos nativos de DOM, de Effects Player y de Gizmo personalizados.

## Diferencias entre Artis y SceneArtis

Artis regular reenvía `state.change`, `image-cut.change` y `image-expand.change`. SceneArtis no reenvía estos eventos de nivel superior; las extensiones avanzadas de State/Gizmo pueden suscribirse a `sceneArtis.states`. Prefiera los espacios de nombres públicos y los eventos compartidos para la reproducción, la carga de escenas y los cambios de datos.

Consulte [Extensiones e interacciones](../developer-extensions/) para ver los atajos de teclado y la integración de State/Command, y la [API de Artis](../../api/artis/) para ver los tipos de eventos completos.

## Conexión de eventos con el contexto del Agent

Los eventos del canvas desencadenan el contexto del host y las colas de guardado; Bridge `subscribe()` proporciona cambios normalizados. Lea una instantánea reciente antes de una tarea y procese su recibo después. Los eventos de selección/vista no establecen el guardado, y cada evento no debe iniciar una nueva tarea del modelo.

Al desmontar, cancele las solicitudes del host en curso, cancele las suscripciones, libere el Bridge y luego libere Artis. Vuelva a enlazar tras la reconstrucción y evite que las respuestas antiguas lleguen al nuevo canvas. Consulte [integración del agent](../developer-agent-integration/).
