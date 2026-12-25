# Arquitectura para infraestructura creativa nativa de IA

Artis + Agent conecta la creación en lenguaje natural y la edición directa sobre el mismo trabajo. Un agente lee el contexto del lienzo, propone operaciones controladas o inicia flujos de generación, y el creador revisa y edita el resultado. El estado actualizado se convierte en contexto para la siguiente iteración. Estos mecanismos proporcionan infraestructura para productos creativos nativos de IA en requisitos, generación, edición y entrega.

Las capas son componibles. Los paquetes públicos del SDK de Artis y Agent pueden integrarse de forma independiente; Studio en `apps` demuestra un producto completo construido a partir de ellos.

## Capas y responsabilidades

![Responsabilidades y conexiones del host, servicio del agente, Canvas Bridge y Artis](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/0XHiQbuNSAoAAAAAQEAAAAgADuimAQFr/original)

> Responsabilidades y conexiones del host, servicio del agente, Canvas Bridge y Artis

El anfitrión conecta al creador, el servicio de agente y Canvas Bridge, y es propietario del estado del proyecto. El Bridge expone capacidades acotadas del lienzo; los flujos de agente invocan a proveedores de modelos y medios según sea necesario.

| Capa | Capacidades | Límite |
| --- | --- | --- |
| Galacean Effects | Renderizado en tiempo real, escenas y runtime de recursos | No es propietario de la autorización de negocio ni de la gestión de proyectos |
| `@galacean/artis` | Elementos, interacciones, comandos, selección, historial y capturas de pantalla | Independiente de los agentes; no almacena credenciales de modelos ni políticas de agente |
| `@galacean/artis-agent-sdk` | Protocolo de Canvas seguro para JSON, instantáneas, suscripciones, validación y ejecución | Excluye REST/SSE de Studio, bases de datos y API de medios |
| Producto anfitrión y servicio de agente | Comunicación con modelos, confirmación, presentación, tareas y persistencia | Puede usar un backend existente; debe conectar las decisiones del usuario y los recibos |
| Agent Studio | Web, daemon local, consulta, UI/medios, proyectos y múltiples ventanas | Referencia de aplicación del repositorio; su protocolo interno no es el SDK público |

## Convertir el trabajo en contexto para la creación posterior

Una solicitud de generación normalmente devuelve una salida. Artis conserva elementos, jerarquía, texto, recursos y selección para que las solicitudes posteriores puedan dirigirse al trabajo: «Cambia solo el titular seleccionado y conserva el fondo».

El Bridge expone instantáneas versionadas, comandos invocables, estado de solo lectura y límites. Las suscripciones notifican al anfitrión los cambios de contexto; lee una instantánea nueva antes de enviar una tarea. El modelo recibe datos acotados proporcionados por el anfitrión en lugar de acceso arbitrario al navegador o al proyecto.

La granularidad de edición depende de la salida. El texto y los elementos de negocio pueden modificarse individualmente; los prototipos HTML tienen sus propias rutas de revisión y edición. Añadir un mapa de bits no convierte su contenido en elementos estructurados.

## Convertir la intención del modelo en ejecución inspeccionable

![Instantánea, propuesta, validación, decisión del host, ejecución y recibo](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Instantánea, propuesta, validación, decisión del host, ejecución y recibo

El bucle típico es:

1. El anfitrión lee una instantánea actual y envía el objetivo a su agente.
2. El agente devuelve un `CanvasCommandProposal` estructurado.
3. El anfitrión lo analiza; el Bridge valida comandos, argumentos, objetivos, recursos y revisión.
4. El anfitrión obtiene la confirmación requerida o aplica su política para la ejecución automática.
5. La ejecución devuelve un `CanvasCommandResult`, que el anfitrión registra y envía de vuelta al agente.
6. El estado actualizado informa el siguiente turno; los fallos, las solicitudes obsoletas y la recuperación incompleta permanecen explícitos.

`valid` significa que la validación pasó. No significa que la autorización, la ejecución o la persistencia del proyecto se hayan completado. El Bridge no muestra un diálogo de confirmación; el anfitrión debe obtener las decisiones requeridas antes de llamar a `execute()`.

Los permisos del agente intersecan los metadatos del SDK/anfitrión con los comandos registrados de Artis. Registrar una fábrica por sí sola no la expone a un agente, y los campos `risk` o de confirmación proporcionados por el modelo no pueden debilitar la política del anfitrión. Consulta [Canvas Bridge](../canvas-agent/).

## Separar los requisitos de la generación

Studio registra los requisitos y su procedencia en CreativeBrief, usando tarjetas de interacción para la recopilación y la confirmación. Los escenarios estructurados actuales cubren diseño de UI e imágenes. Los campos genéricos o los tipos de medios no implican adaptadores de consulta equivalentes para cada medio.

Después de hacer una pregunta, la ejecución pasa a `suspended` hasta que llegue la respuesta persistida del usuario. Las respuestas se vinculan a las versiones actuales del brief/interacción; los briefs conservan hashes y la procedencia de los hechos. El servicio deriva la preparación para la ejecución y proporciona el contexto creativo correspondiente. Una afirmación de confirmación del modelo no reemplaza las respuestas del usuario ni las acciones directas explícitas. Los atajos de UI y la expansión del lienzo usan rutas explícitas de acción directa. Las solicitudes de interacción actuales son tarjetas de recopilación; las respuestas enviadas pueden conducir a una recopilación adicional o a la ejecución en lugar de una secuencia fija de tarjetas recopilar→confirmar.

Las actualizaciones condicionales y una bandeja de salida de continuación conectan las respuestas aceptadas con las ejecuciones posteriores. Estos mecanismos protegen el estado de la aplicación; no garantizan la idempotencia de proveedores externos, reembolsos ni cancelaciones. Consulta [Integración con Studio](../developer-studio-integration/).

## Qué protege cada versión

| Identificador | Alcance | Acción del anfitrión |
| --- | --- | --- |
| `canvasRevision` / `baseCanvasRevision` | Instantánea y propuesta del Bridge | Generar una nueva propuesta a partir de un contexto nuevo cuando esté obsoleta |
| `canvasVersion` de Studio / hash de contenido | Confirmación del lienzo del proyecto compartido | Verificar el estado compartido y gestionar los conflictos de escritura condicional |
| Versión y hash de interacción/brief | Preguntas, requisitos y autorización | Rechazar confirmaciones antiguas para planes nuevos y deduplicar respuestas |
| Revisión de artefacto | Historial de UI generada | Distinguir versiones previsualizadas y montadas |

El almacenamiento en caché de recibos de propuestas es acotado y local a una instancia del Bridge. El anfitrión es propietario de los registros de ejecución duraderos y de la deduplicación entre páginas, procesos y reinicios; el SDK no garantiza una ejecución exactamente una vez de forma permanente.

## Combinar edición directa y colaboración

Studio sincroniza las ediciones del proyecto con Yjs mientras conserva viewports locales, selecciones y deshacer específico de cada ventana. Las propuestas del agente siguen requiriendo comprobaciones de revisión y contenido: la edición fusionable no elimina la línea base de la propuesta.

Los comandos síncronos admitidos pueden formar un plan atómico deshacible de 2 a 4 pasos. Esto no es una transacción global entre modelos, proveedores de medios y bases de datos. Tras un fallo, inspecciona la instantánea del recibo, los cambios persistentes y el estado de recuperación en lugar de asumir que no ocurrieron efectos.

Actualmente Studio demuestra múltiples ventanas conectadas al mismo servicio local. Un producto multiusuario orientado a Internet todavía necesita identidad, autorización, aislamiento de inquilinos, almacenamiento de activos y diseño de despliegue.

## Componer y extender

| Objetivo del producto | Integración | Puntos de extensión |
| --- | --- | --- |
| Añadir un lienzo editable | Artis y la UI de herramientas del anfitrión | Editor de elementos, escenas, recursos y exportación |
| Conectar un agente existente | Protocolo público, Bridge, transporte y UI de confirmación | Metadatos de comandos, contexto acotado y flujos del anfitrión |
| Construir un espacio de trabajo creativo | Web/daemon de referencia, proyectos y servicios de dominio | Runtime, proveedor, consulta, artefactos y persistencia |

Estos mecanismos conectan generación, edición, decisiones y estado mediante componentes que pueden adoptarse de forma independiente. Los modelos, las interfaces y los flujos pueden evolucionar mientras la ejecución conserva objetivos, políticas y recibos explícitos. Comienza con la [descripción general para desarrolladores](../developer-overview/) y el [tutorial de integración de agentes](../developer-agent-integration/).
