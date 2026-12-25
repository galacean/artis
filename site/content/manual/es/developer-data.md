# Contratos de datos, arquitectura y requisitos de tiempo de ejecución

Artis combina datos de negocio, Command/History, interacciones de lienzo basadas en State, proyección del Player y exportación de escenas en una sola instancia. El host es responsable de la UI, los permisos, las cargas y la persistencia en red; Artis mantiene la consistencia dentro de una sesión de edición. Los States de solo lectura y la reproducción son restricciones de interacción, no autorización del lado del servidor.

## Fuentes de verdad de Artis y SceneArtis

| Modo | Entrada inicial | Fuente de verdad de edición | Salida de persistencia |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`, URL o múltiples fuentes | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

Artis es adecuado para productos que poseen un arreglo de elementos. SceneArtis es adecuado para salidas de Effects reutilizadas, múltiples escenas y variantes de tamaño. Ambos modos usan Commands para mantener el History y la sincronización en tiempo de ejecución; no mute directamente JSONScene, Store y Player de forma conjunta.

## IDs y límites de escritura

Artis tiene IDs de Item de negocio, IDs de Item de tiempo de ejecución de Effects e IDs de Scene. La selección pública, los eventos, los argumentos de Command y las APIs de item usan IDs de negocio; los IDs del Player son mapeos de tiempo de ejecución y no deben persistirse. Los IDs de Scene admiten `activeSceneId`, el cambio de escena y la exportación por escena; los índices de arreglo solo son válidos para la instantánea actual.

Los cambios de ruta que requieren deshacer, rehacer y persistencia deben realizarse a través de Commands:

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

Las escrituras directas en Store, Player o propiedades de objetos no entran automáticamente en el History. Espere a `completion` antes de confirmar cambios de recursos asíncronos en el servidor.

## Eventos y persistencia

- Use `scene.datachange` para activar la persistencia, pero aplique debounce, throttle o fusión por versión, ya que puede dispararse con frecuencia durante el arrastre y las actualizaciones asíncronas de recursos.
- Use `item.propertychange` para la actualización local del panel de propiedades y `selection.change` para la UI de selección.
- `SceneArtis`: El payload de `scene.datachange` es `ArtisData`. Guarda el estado de edición, incluidas las reglas, con `exportSnapshot()` y restáuralo con `reproduce()`. `exportScene*()` exporta JSON de reproducción sin reglas.
- `exportScene*()` devuelve una copia aislada; modificarla no muta el Store interno.

## Límite de lienzo compartido de Agent Studio

Agent Studio usa un documento Yjs en la capa de aplicación para sincronizar ventanas del mismo proyecto, con la persistencia gestionada por el daemon. Un binding de navegador proyecta los elementos compartidos en Artis; el viewport, la selección y las cachés de renderizado permanecen locales. El deshacer rastrea los cambios iniciados en la ventana actual.

El daemon almacena documentos de lienzo, versiones y recibos de commit condicionales en `app.sqlite`. La base de datos usa el esquema 1 y registra el origen de los títulos de proyecto y conversación. Use un `ARTIS_AGENT_DATA_DIR` independiente para la verificación de desarrollo; consulte la [referencia del daemon](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README.md) para detalles de despliegue y almacenamiento.

Esta es una integración de Agent Studio, no un soporte automático de multijugador en Artis ni en el Canvas Bridge público. Los hosts personalizados siguen implementando el transporte, la persistencia, los permisos y la política de historial. Los commits de propuestas de Agent Studio verifican la versión guardada y el hash de contenido; la fusión de ediciones manuales no omite la validación de propuestas.

## Ciclo de vida y límites del sistema

La raíz de composición `BaseArtis` ensambla Item, Command, History, State, Gizmo, Selection, View, Preferences y características opcionales. El Effects Player es una proyección en tiempo de ejecución. SceneArtis sincroniza las ediciones de vuelta a JSONScene después de los Commands y de deshacer/rehacer. La eliminación libera el Player, los Gizmos, los listeners del DOM, las suscripciones y los recursos de GPU; una instancia no puede reutilizarse después de `dispose()`.

Las extensiones de negocio deben depender de las APIs de la raíz del paquete, no de Store, Renderer, adaptadores del Player ni del cableado interno. Consulte la [API de Artis](../../api/artis/) para los tipos y miembros públicos.

## Requisitos de navegador y recursos

Artis requiere módulos ES modernos, DOM, Canvas y WebGL. Monte el contenedor con dimensiones distintas de cero antes de la construcción; reevalúe el diseño cuando un contenedor oculto se vuelva visible. Las políticas del navegador o los controladores pueden impedir la creación o recuperación del contexto WebGL.

Las imágenes remotas, videos, fuentes y recursos de JSONScene deben cumplir con los requisitos de CORS y MIME del navegador. El host debe gestionar los tiempos de espera de recursos, los fallbacks, la recuperación de pérdida de contexto, la presión de memoria y la eliminación. El Browserslist del repositorio es una línea base estática de lint, no una garantía de compatibilidad. Valide los navegadores, dispositivos, DPR, condiciones de red y recuperación de WebGL reales antes del lanzamiento.

## Límites de datos de Agent y de la aplicación

Las instantáneas de Canvas públicas, las propuestas y los resultados son contratos de transporte seguros para JSON, no una base de datos completa del proyecto. Las instantáneas pueden truncarse y no son copias de seguridad sin pérdida; persista el trabajo a través de su contrato de datos de negocio.

La revisión del Bridge, la versión del lienzo compartido, la versión de brief/interacción y la revisión del artefacto protegen límites diferentes. Gestione la concurrencia y la persistencia por separado. Consulte [arquitectura](../developer-ai-native-architecture/) y [flujo de datos de Studio](../developer-studio-integration/).
