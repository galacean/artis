# Extender Artis y las interacciones del lienzo

Prioriza la composición de los espacios de nombres públicos de Artis. No modifiques Store, Player, `GizmoManager.activeGizmos` ni el cableado interno. Prefija los ID de extensión con el espacio de nombres del negocio, como `vendor.review.set`, para evitar colisiones con los Commands, States, Gizmos y Configs integrados.

## Elegir un punto de extensión

| Requisito | Punto de extensión | Historial |
| --- | --- | --- |
| Almacenar metadatos de negocio en un elemento | Command `item.updateExtension` | Reversible |
| Añadir una acción de negocio reversible | `artis.command.registerCommand` | Definido por el Command |
| Importar imágenes, vídeo o Effects locales | `ArtisOptions.assetImportProvider` + `asset.import` | Reversible |
| Añadir un tipo de HTML Card | `artis.htmlCard.registry.register` | Definido por los comandos de edición de Card |
| Añadir un State de herramienta o una interacción de lienzo | `artis.states` + `artis.gizmos` | El State puede aislar el Historial |
| Añadir un atajo de teclado | `artis.keybinding.register` | Depende del Command vinculado |
| Gestionar un paquete de extensión no descargable | Ciclo de vida del host o `PluginSystem<Artis>` | Definido por la extensión |
| Cambiar la apariencia de una herramienta integrada | `ArtisOptions.gizmoConfigs` | No |

Amplíe `ArtisItemMap` y llame a `item.registerItemAdapter()` antes de `run()` para añadir tipos de elemento mediante el flujo existente de comandos e historial.

### Contrato de herencia del editor

Para crear un editor propio, extiende `BaseArtis` e implementa `createStore()` y `createInstance()`. Un `BaseStore` propio implementa `items` y `unbind()`. Al usar directamente `Artis` o `SceneArtis`, combina funciones mediante los puntos de extensión públicos.

Reutiliza el flujo `run()` de la clase base. Los hooks de construcción se ejecutan dentro de `super()`, antes de inicializar los campos de la clase derivada. Crea objetos State independientes para cada instancia y llama al método `super` correspondiente al sobrescribir `prepareGizmo()` u `onReady()`.

Para `recreate()`, `createInstance()` debe crear la misma variante y reinstalar las extensiones de la instancia. Captura las ediciones antes de liberar recursos con `captureRecreationInitializer()`. Libera los recursos propios en `disposeVariantResources()` y devuelve la Promise de limpieza.

## Metadatos y Commands

`ItemSchema.extension` almacena datos de negocio seguros para JSON que no son una propiedad de renderizado. Usa el Command integrado cuando el cambio deba entrar en el Historial, activar la sincronización de datos y escribirse de vuelta en el JSON de SceneArtis:

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` fusiona los campos de primer nivel; `replace` reemplaza el objeto de extensión completo. No almacenes nodos DOM, funciones, referencias circulares, Player Items ni objetos binarios grandes. `operations.setItemExtension()` y `deleteItemExtensions()` escriben directamente y no crean entradas en el Historial.

Un Command personalizado debe capturar su instantánea previa a la ejecución e implementar `execute()`, `undo()` y `redo()`. Envuelve la ejecución en una función de negocio tipada: la anotación de parámetros de una factoría personalizada no restringe los ID de Command de cadena arbitrarios en otros puntos de llamada. Evita sobrescribir los ID integrados. Los Commands personalizados se registran en las trazas de diagnóstico de forma predeterminada; establece `recordable: false` para los comandos técnicos internos. `cancelBatch()` solo cancela la agregación del Historial; no revierte los comandos hijos ya ejecutados.

## Importar recursos locales

Las importaciones locales de `File` requieren un `assetImportProvider` durante la construcción:

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

Pasa `signal` a las solicitudes de red para que la cancelación o la eliminación de la instancia puedan abortar la E/S. Devuelve una URL persistente no vacía; no persistas una URL temporal que solo sea válida en la página actual. La preparación de Effects puede devolver un archivo de reemplazo, dimensiones y advertencias.

## HTML Cards

Los Card Types asignan un `cardType` persistido al HTML en tiempo de ejecución y deben registrarse antes de crear el Card Item correspondiente. Los modos de contenido son `inline`, `dom` y `document` de varios archivos. Aplica las actualizaciones con `artis.htmlCard.patch()`; llama a `refresh()` cuando no haya disponible ningún controlador de parches. Valida el `source` acordado en los mensajes del iframe. Aísla el HTML no confiable en un sandbox y sanéalo antes de insertarlo en el DOM.

Antes de anular el registro de un Card Type, asegúrate de que no quede ninguna instancia de ese tipo en el lienzo y, a continuación, llama a `artis.htmlCard.registry.unregister(type)`.

## States y Gizmos

Añade instancias de `BaseState` con `options.states` y elige el ID del State inicial con `defaultState`. Los ID de State deben ser únicos. `Artis` proporciona las herramientas integradas `imageCut`, `imageExpand`, `imageMask` e `imageTextEdit`.

State gestiona el ciclo de vida de la herramienta; Gizmo se encarga del dibujo, las pruebas de impacto y la entrada. Una extensión sencilla puede registrar de forma atómica una factoría de State y Gizmo:

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// Leave the bundle's State before disposing the registration.
artis.states.activate('move')
registration.dispose()
```

`registerBundle()` se revierte si falla algún paso del registro. Usa `replace()` explícitamente para un ID existente; no reutilices instancias de Gizmo vinculadas al ciclo de vida. Las herramientas complejas pueden extender `BaseState` e implementar `onEnter/onExit/onSuspend/onResume`; usa `push()/pop()` para las sobrescrituras temporales. Consulta la [API de Artis](../../api/artis/) para el orden de State/Gizmo, el ciclo de vida de las herramientas y las diferencias con SceneArtis.

## Ciclo de vida de los plugins

Compón los plugins de producto en el lado del host. Los plugins pueden declarar dependencias e implementar `activate/deactivate`; desactívalos antes de eliminar Artis. Extiende `BaseArtis` solo cuando implementes una nueva variante de origen de datos y mantengas los contratos completos de Renderer, Item, State, Gizmo, eventos, recuperación y eliminación.

Consulta [Atajos de teclado](../developer-keybindings/), [GizmoConfig](../developer-gizmo-config/) y [Eventos](../developer-events/) para obtener detalles de integración relacionados.

## Notas de implementación

### Commands personalizados

Para los ID de Command integrados, `registerCommand()` comprueba los argumentos de la factoría y el tipo de retorno concreto con respecto a `CommandRegistry`. Para los ID personalizados, anota la factoría con `(args: Args) => ...` o `CommandFactory<Args, Result>`.

Un Command personalizado debe capturar su instantánea previa a la ejecución e implementar `execute()`, `undo()` y `redo()`. Tras el registro, envuelve la ejecución en una función de negocio tipada:

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

La anotación de parámetros de una factoría personalizada no restringe los ID de Command de cadena arbitrarios en otros puntos de llamada. No sobrescribas los ID integrados. Los Commands personalizados se registran en las trazas de diagnóstico de forma predeterminada; establece `recordable: false` para los comandos técnicos internos. `cancelBatch()` solo cancela la agregación del Historial y no revierte los comandos hijos ya ejecutados.

### Importación de recursos

Al subir un File local, pasa `signal` a las solicitudes de red para que la cancelación o la eliminación de la instancia puedan abortar la E/S. Devuelve una URL persistente no vacía; no persistas una URL temporal limitada a la página como recurso de negocio. La preparación de Effects puede devolver un archivo de reemplazo, dimensiones y advertencias. Inicia las importaciones a través de `asset.import` y espera a que finalicen:

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### Ciclo de vida de State y Gizmo

Las transiciones de State construyen el grafo completo de Gizmos de destino antes de confirmar los hooks de salida del State antiguo y de entrada del nuevo State. Si se produce un fallo, el State y los Gizmos antiguos siguen siendo utilizables. Establece `isolated = true` para que las herramientas de confirmación/cancelación tengan su propia sesión de Historial.

Usa `GizmoTool` cuando los Gizmos deban compartir instancias, dependencias de construcción o un grafo de herramientas dinámico. Prefiere los grafos de registro para las extensiones ordinarias, ya que son más fáciles de componer, inspeccionar y descargar de forma atómica. Si un Gizmo ha capturado un puntero, la destrucción en tiempo de ejecución del conjunto antiguo se retrasa hasta que finalice la secuencia de entrada.

## Exponer los Commands de extensión a un Agent

El registro en Artis y la autorización del agent son independientes. Registra un comando ejecutable y reversible y, a continuación, proporciona la política a través de `agentCommandMetadata` de `createArtisCanvasBridge`. Una factoría por sí sola no concede ningún permiso al agent, y el código del SDK de producción no lee archivos de Skill.

| Campo de metadatos | Definición en el host |
| --- | --- |
| `agentCallable` | Si el agent puede llamarlo |
| `risk` / `requiresConfirmation` | Política de riesgo y confirmación que el modelo no puede debilitar |
| `changesDocument` | Si la ejecución modifica el documento |
| `argsSchema` | Validación de argumentos externos |
| `resolveTargetIds` | Cada destino de lectura/escritura, incluidas las referencias anidadas y padre/hijo |

El descubrimiento y la ejecución intersecan los metadatos con los comandos registrados y aplican comprobaciones de destino, bloqueo, solo lectura y recursos. Usa prefijos de negocio para los nombres, pero no infieras permisos ni escrituras a partir de esos prefijos. Consulta [Canvas Bridge](../canvas-agent/) y el [ejemplo del host](../developer-agent-integration/).
