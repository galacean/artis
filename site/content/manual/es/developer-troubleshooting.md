# Solución de problemas para desarrolladores de Artis

Confirme primero que el ciclo de vida de la instancia sea válido; luego, use los síntomas y los eventos para localizar la etapa que falla. Los recursos del navegador y los permisos del host pueden fallar fuera de Artis mismo.

## Comprobaciones rápidas

1. El contenedor está montado y tiene dimensiones distintas de cero en el momento de la construcción.
2. Las importaciones provienen de la raíz del paquete `@galacean/artis`.
3. No llame a `run()` / `reproduce()` de forma concurrente; espere las promesas y el Command `completion`.
4. Las URL de los recursos son accesibles entre orígenes desde la página actual y usan formatos y tipos MIME válidos.
5. Llame a `dispose()` y elimine los listeners del host al cambiar de ruta o desmontar.

## Problemas de tamaño del contenedor

Artis lee las dimensiones del contenedor durante la inicialización. Un contenedor no montado, un padre sin layout, `display: none` o una altura de padre indefinida pueden dar como resultado dimensiones cero.

- Compruebe `container.getBoundingClientRect()` antes de la construcción.
- Asigne dimensiones explícitas a los elementos padre; vuelva a evaluar el viewport cuando un panel oculto se vuelva visible.
- Use las API públicas de viewport en lugar de mutar los internals de Player.

## Cargas bloqueadas o cambios de escena fallidos

Una instancia debe tener solo una operación de carga o recuperación en curso. No inicie otro `run()` o `reproduce()` antes de que se resuelva la operación anterior. Para el cambio de SceneArtis, inspeccione el resultado de `switchScene()` y los eventos `scene.loaded` / `artis.error`. No continúe editando un Player incompleto.

## Fallos de carga de imágenes, videos, fuentes o JSONScene

Use el panel Network del navegador para comprobar el estado de la respuesta, CORS después de las redirecciones, los tipos MIME, el formato de fuente y las referencias `dataPath` / resource-pool de JSONScene. Conserve la última versión exitosa para que un estado intermedio fallido no sobrescriba los datos del servidor.

## Un comando se completa pero un recurso sigue fallando

Un `completion` resuelto no garantiza que todos los recursos se hayan cargado. Por ejemplo, los fallos de medios ordinarios en `item.create` conservan la semántica de resolución, mientras que la compilación de una escena Frame embebida aún puede rechazarse. Tras la finalización, inspeccione `failure` / `failures` del comando. Si un lote se rechaza antes de tiempo, otras tareas de recursos pueden seguir en ejecución.

Los detalles pueden incluir `code`, `stage`, `itemId`, `assetType` y, de forma opcional, `status`, `statusText`, `resourceUrl` y `requestUrl`. Úselos para distinguir errores HTTP, el recurso original y la URL de solicitud real. No infiera el éxito de la importación solo a partir del estado de la Promise. Los fallos de creación también emiten `item.errorCreate`; consulte [Events](../developer-events/).

## Deshacer/Rehacer no funciona

Las escrituras persistentes deben pasar por `artis.command.execute()` o por `artis.operations` respaldado por Command. Las escrituras directas en Store, Player, Items u objetos de runtime no entran automáticamente en History. Use el mecanismo existente de batch/Command para acciones por lotes y guarde solo después de que se completen los recursos asíncronos.

## Problemas de interacción o captura de pantalla de tarjetas HTML

Confirme que el Card Type esté registrado, que el host no haya sobrescrito el overlay `pointer-events`, `z-index` o `transform`, y que la limpieza se ejecute al volver a renderizar y en `dispose()`. Espere la promesa de render/captura antes de tomar una captura de pantalla. No mueva directamente los nodos internos del overlay.

## Pérdida del contexto WebGL

Escuche `renderer.contextlost` y `renderer.contextrestored`. Pause las escrituras dependientes de Player durante la pérdida y muestre un estado de recuperación. Si usa `await artis.recreate()`, reemplace la referencia con la instancia devuelta y vuelva a enlazar los listeners del host. Una instancia no se puede reutilizar después de `dispose()`.

## Informar un problema reproducible

Incluya las versiones de Artis/Effects/Gizmo/navegador, el modo Artis o SceneArtis, las dimensiones del contenedor, el tipo de URL del recurso, el orden de eventos relevante y la última operación exitosa. Adjunte un `ItemSchema` / JSONScene mínimo y saneado; no suba recursos de negocio completos ni tokens de acceso.

## Diagnosticar la integración de Agent y Workflow

| Síntoma | Comprobar primero |
| --- | --- |
| Falta un comando registrado | Metadatos de `agentCallable` y la intersección con las capacidades registradas |
| Una propuesta válida no se ejecuta | Confirmación del host, llamada de ejecución y vinculación de la sesión actual |
| La ejecución queda obsoleta | Ediciones durante la confirmación y cambios de versión compartidos; actualice el contexto |
| El canvas cambió pero el agente espera | Receipt duradero y reporte, antes de rehacer la acción |
| Medios o UI no disponibles | Proveedor independiente, capacidades, autorización, estado de workflow/artifact |
| Las preguntas o resultados desaparecen tras actualizar | Consultas persistidas, reproducción de eventos, continuación/outbox |

Use la correlación propuesta/ejecución para diagnósticos sin secretos ni contenido sensible del usuario. Consulte [architecture](../developer-ai-native-architecture/) para los límites y [Studio integration](../developer-studio-integration/) para los módulos de aplicación.
