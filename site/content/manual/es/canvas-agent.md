# Integración de Canvas Bridge

Canvas Bridge es la capa de conexión pública `@galacean/artis-agent-sdk` para instantáneas, suscripciones, validación de propuestas y ejecución. Consulta [Conecta tu propio agente](../developer-agent-integration/) para ver un ejemplo de host, o [revisión de propuestas](../agent-proposals/) para conocer el comportamiento del producto.

## Puntos de entrada y ciclo de vida

| Punto de entrada | Propósito |
| --- | --- |
| `@galacean/artis-agent-sdk` | Punto de entrada del navegador para Bridge y el protocolo |
| `@galacean/artis-agent-sdk/bridge` | API de Bridge y tipos de políticas |
| `@galacean/artis-agent-sdk/protocol` | DTOs seguros para JSON y analizadores sin cargar el entorno de ejecución de Artis |

Ejecuta Artis antes de crear la Bridge. Al reemplazar o desmontar, cancela solicitudes del host, elimina suscripciones, llama a `bridge.dispose()` y después libera Artis. No permitas que propuestas tardías de una sesión anterior afecten al lienzo nuevo.

| Método | Propósito |
| --- | --- |
| `getSnapshot()` | Volver a leer el contexto actual antes de enviar una tarea |
| `subscribe(listener)` | Rastrear documento, selección, viewport y disponibilidad; devuelve una función para cancelar la suscripción |
| `validate(proposal)` | Comprobar el estado y la política actuales, devolviendo el estado y los requisitos de confirmación |
| `execute(proposal)` | Revalidar y ejecutar; no muestra la interfaz de confirmación del host |
| `locate(target)` | Localizar los objetivos relevantes del lienzo |
| `dispose()` | Liberar los listeners del Bridge y los recursos del ciclo de vida |

## Analizar primero la entrada externa

Usa `parseCanvasCommandProposal()` en los límites del modelo y de la red. Informa de los fallos de análisis en lugar de ejecutar cargas útiles no verificadas. Los consumidores del backend también pueden usar `parseCanvasSnapshot()` y `parseCanvasCommandResult()`.

La validación devuelve `valid/rejected/stale/unsupported`. Solo `valid` entra en la decisión de ejecución; obtén la confirmación del usuario cuando `requiresConfirmation` sea true. La validación no establece consentimiento. Consulta el [bucle del host](../developer-agent-integration/) para el análisis, los recibos de rechazo y la ejecución.

## Descubrimiento de contexto y capacidades

El snapshot incluye elementos, selección, ventana gráfica, revisión y capacidades, y puede estar truncado. Los deltas `document.changed` se agrupan y usan debounce; la revisión avanza antes de la espera para proteger cambios recientes. La selección no incrementa la revisión del documento.

`capabilities.commands` intersecta los comandos registrados de Artis con la política del agente. `atomicCommands`, `maxCommands`, el estado de solo lectura y la política de recursos restringen aún más la ejecución. No expongas todos los comandos del SDK al modelo de forma incondicional.

## La política pertenece al SDK y al host

`CommandAgentMetadata` define `agentCallable`, `risk`, `changesDocument`, `requiresConfirmation`, `argsSchema` y `resolveTargetIds`. El registro de Artis registra, ejecuta y deshace comandos; no almacena la política de autorización del agente.

Proporciona metadatos personalizados mediante `agentCommandMetadata`; inspecciona los integrados con `getBuiltInAgentCommandMetadata()`. Resuelve todos los objetivos de lectura y escritura, incluidas las referencias anidadas, para que se apliquen las comprobaciones de existencia, bloqueos y solo lectura. El riesgo proporcionado por el modelo no puede debilitar la política del host. Consulta las [extensiones de Artis](../developer-extensions/).

Usa una lista de dominios HTTPS permitidos explícita y excluye tokens, cookies y secretos de los argumentos. `allowedResourceDomains` restringe los recursos; no sustituye la autorización del servidor ni la gestión del ciclo de vida de los recursos.

## Recibos, concurrencia y recuperación

Si `baseCanvasRevision` no coincide, devuelve `stale`. Lee el contexto actual y solicita otra propuesta. `execute()` revalida, por lo que los cambios durante la confirmación pueden impedir ejecutarla. No fuerces una propuesta antigua cambiando su revisión.

Los recibos incluyen resultados, elementos afectados y snapshot. Un fallo puede dejar cambios persistentes o una reversión incompleta. Comprueba `persistent`, `documentDiff` y `recovery`; `failed` no implica que nada haya cambiado.

El almacenamiento en caché de recibos está acotado y es local a la instancia. No reutilices un `proposalId` para contenido diferente. El host es responsable de la deduplicación duradera, la persistencia y la notificación de resultados. Si la notificación falla, reintenta el recibo antes de repetir un cambio ya aplicado.

Los planes atómicos solo admiten de 2 a 4 comandos síncronos elegibles como una única transacción de historial deshacible. Los efectos de medios externos quedan fuera de ella. Los hosts multiusuario necesitan versiones compartidas y confirmaciones condicionales; consulta los [límites de la arquitectura](../developer-ai-native-architecture/).

Lee la [API del Agent SDK](../../api/agent-sdk/), el [tutorial del agente](../developer-agent-integration/) y la [implementación de Studio](../developer-studio-integration/).
