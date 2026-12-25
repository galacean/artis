# Crear un producto creativo con Studio

Agent Studio en `apps` combina lienzo, chat, proyectos, diseño de UI y servicios de medios. Ejecútalo para obtener la experiencia completa, o adopta y reemplaza módulos en un producto existente. Para una integración solo de lienzo o de agente, comienza con las [rutas de integración](../developer-overview/).

## Ejecutar la aplicación de referencia

Instala las dependencias del repositorio como se describe en la [guía de desarrollo](https://github.com/galacean/artis/blob/HEAD/docs/developing.md) y luego ejecuta desde la raíz:

```sh
pnpm dev:agent
```

La URL web predeterminada es `http://localhost:3001/`; el daemon usa `http://127.0.0.1:4000`. Configura un runtime y un modelo, y luego cualquier proveedor de medios requerido. Un frontend iniciado por separado puede apuntar al servicio mediante `VITE_ARTIS_SERVER_URL`.

El directorio de datos locales predeterminado es `.aa/`. Las instancias de desarrollo independientes pueden usar un nuevo `ARTIS_AGENT_DATA_DIR` y puertos de daemon/web que no entren en conflicto. No borres datos existentes para resolver problemas de esquema o de ejemplos. Mantén las claves, los recursos generados y las conversaciones fuera de Git.

## Mapa de módulos

Las rutas a continuación son relativas a la raíz del repositorio. Son guías de implementación, no puntos de entrada de paquetes públicos estables.

| Módulo | Implementación | Responsabilidad a preservar |
| --- | --- | --- |
| Producto y proyectos | `apps/web/src/app/`, `features/projects/` | Propiedad de proyecto/conversación, enrutamiento, carga y errores |
| Chat e interacciones | `apps/web/src/features/chat/` | Mensajes en streaming, tarjetas de preguntas, propuestas, tareas y recibos |
| Integración del lienzo | `features/canvas/use-artis-canvas-bridge.ts`, `use-canvas-proposals.ts` | Ciclo de vida, contexto, políticas, confirmación y resultados de ejecución |
| Contratos de aplicación | `packages/app-protocol/src/` | Acuerdo cliente/servidor para REST, SSE, interacciones, medios y persistencia |
| Ejecuciones y modelos | `packages/app-server/src/runs/`, `runtimes/`, `providers/` | Programación, runtimes, cancelación, eventos ordenados y llamadas a modelos |
| Consultoría creativa | `packages/app-server/src/creative/` | Requisitos, procedencia, recopilación, confirmación, autorización y continuación |
| UI y sistemas de diseño | `packages/plugins/src/ui-design/`, `apps/design-systems/` | Flujo de trabajo, revisiones de artefactos, recursos y referencias de sistemas |
| Generación de medios | `packages/app-server/src/media/` | Capacidades del proveedor, tareas, resultados, cancelación y errores |
| Colaboración y almacenamiento | `apps/web/src/features/collaboration/`, `packages/app-server/src/storage/` | Vinculación de Yjs, versiones compartidas, commits condicionales y datos del proyecto |

`@galacean/artis-agent-sdk` proporciona el protocolo de operaciones del lienzo y la Bridge. La aplicación y el servicio comparten `@galacean/artis-app-protocol`; `@galacean/artis-app-client` ofrece el cliente del navegador y `@galacean/artis-app-server` el núcleo de servicio con ejecutores, espacios de trabajo y políticas de acceso inyectables. Los paquetes públicos no dependen de SDK internos de sandbox. El daemon local y el backend independiente usan la misma interfaz. Consulta los límites y el arranque en la [guía de App Service](https://github.com/galacean/artis/blob/HEAD/docs/app-services.md).

## Seguir una solicitud creativa

1. Web espera la sincronización del lienzo, captura una instantánea y la versión compartida, y envía la tarea.
2. El daemon crea una Run. La salida del runtime se convierte en eventos ordenados, mostrados mediante SSE.
3. Cuando faltan requisitos, el servicio creativo persiste el brief y la pregunta, suspendiendo la ejecución.
4. La respuesta se acepta condicionalmente contra la versión actual. El servicio actualiza el brief y la preparación de ejecución, mientras que una bandeja de salida de continuación conecta la Run posterior.
5. Web valida y ejecuta las propuestas del lienzo a través del Bridge, informa los recibos y confirma condicionalmente el estado compartido del lienzo.
6. Los flujos de trabajo de UI/medios devuelven salidas para vista previa, reutilización o inserción. La generación, el montaje, el guardado y la exportación siguen siendo distintos.

En cada límite asíncrono, distingue la ejecución de la sincronización fallida de resultados. Reintenta la reproducción de eventos o el informe de recibos en lugar de asumir que la generación o una modificación del lienzo debe ejecutarse de nuevo.

## Reemplazar el runtime del modelo

La interfaz pública `AgentRuntimeAdapter` se importa desde `@galacean/artis-app-server/runtime` y se define en `packages/app-server/src/runtimes/types.ts`:

| Interfaz | Propósito |
| --- | --- |
| `descriptor` / `detect()` | Identidad, capacidades, disponibilidad y opciones de modelo |
| `start(input, sink, context)` | Iniciar usando el mensaje, el contexto y la información acotada de la ejecución |
| `sink.emit/fail/end` | Persistir eventos, errores y estados terminales; usar suspendido mientras se espera una interacción |
| Métodos de manejo de contexto/resultado | Recibir el contexto del lienzo y los recibos de comando, renderizado o exportación |
| `cancel(handle, reason)` | Detener solicitudes o procesos, distinguiendo cancelación, fallo y suspensión |

Usa las implementaciones compatibles con OpenAI y Codex CLI como referencias. Un nuevo adaptador necesita capacidades, presupuestos, tiempos de espera, cancelación, herramientas y retroalimentación de resultados, más allá de una solicitud de finalización de texto. Las modalidades de entrada del modelo también determinan si los adjuntos se entregan realmente como entrada visual.

## Extender escenarios creativos y habilidades

El servicio creativo compartido proporciona el escenario de imagen; los demás escenarios se registran mediante plugins. Los plugins validan campos, interpretan respuestas y deciden cuándo continuar. El host gestiona permisos, versiones, suspensión y reanudación. `CreativeScenarioId` es una cadena extensible; los escenarios integrados actuales incluyen `image` y `ui-design`. El protocolo de UI Design está en `packages/plugins/src/ui-design/protocol.ts`.

Los Skills generales están en `skills/`; los Skills oficiales de dominio se distribuyen con `packages/plugins`. En cada ejecución, el host proporciona las herramientas e instrucciones actuales. Los Skills instalados por el usuario solo contienen texto. El navegador muestra modos y lectores según las declaraciones de los plugins. Consulta [Plugins](../studio-plugins/).

Para capacidades de lienzo personalizadas, usa las [extensiones de Artis](../developer-extensions/) y [Canvas Bridge](../canvas-agent/) sin agregar un escenario creativo ni adoptar todo el protocolo de la aplicación.

## Integrar medios y artefactos de UI

Los proveedores de medios declaran tipos de salida y capacidades de modelo y gestionan solicitudes, resultados almacenados y URL accesibles. La compatibilidad con imágenes por sí sola no implica compatibilidad con referencias, máscaras o expansión. Rechaza las solicitudes no compatibles en el límite. La aceptación y la facturación del proveedor no siempre pueden revertirse mediante cancelación; evita el reenvío automático ambiguo.

Los flujos de trabajo de UI gestionan prototipos, visuales, sistemas de diseño e historial de artefactos. Preserva las vistas previas, la inserción explícita, la selección de versión, el estado de montaje y la exportación. Vincula los sistemas seleccionados a una revisión/hash: buscar el sistema más reciente por nombre puede cambiar una tarea confirmada.

Reemplaza el servicio de recursos por tu almacenamiento según sea necesario, adaptando la carga, el control de acceso, CORS, los dominios permitidos y los recursos de exportación. Una ruta del sistema de archivos del daemon no es una URL de descarga del frontend.

## Persistencia, colaboración y recuperación

El estado de Yjs del lienzo reside actualmente en SQLite con metadatos de versión y recibos de commit condicional gestionados en las transacciones correspondientes. Los mensajes, los eventos de ejecución y los recursos generados tienen su propio almacenamiento. Migrar solo el JSON de los elementos no preserva los proyectos, las interacciones ni la semántica de las tareas.

Con otra base de datos o servicio de colaboración, define revisiones compartidas, manejo de duplicados, origen de las operaciones, consultas de recuperación y recibos duraderos. Mantén las selecciones y los viewports independientes, y evita que las propuestas obsoletas reemplacen ediciones más recientes.

SSE se reanuda desde los números de secuencia de eventos; las preguntas pendientes se recargan desde el estado persistido. Continuar un borrador de UI, regenerar medios y reenviar un recibo de ejecución son acciones de recuperación separadas y necesitan una presentación distinta.

## Comprobaciones de despliegue e integración

El daemon está orientado a un espacio de trabajo local en loopback, con comprobaciones de Host/Origin, de ruta de proyecto y de tokens de herramientas de corta duración. El despliegue en Internet requiere además identidad, autorización de proyectos, aislamiento de inquilinos, recursos compartidos, gestión de secretos, servicios de tareas y política de red. Cambiar la dirección de escucha no lo convierte en un servicio multiinquilino de producción.

Verifica que el chat ordinario no modifique el lienzo; que la confirmación requerida preceda a la ejecución; que los fallos de informe no repitan acciones ya aplicadas; que las propuestas obsoletas preserven las ediciones más recientes; que la actualización recargue el estado persistido; y que la generación, el montaje y la exportación tengan estados de éxito distintos.

Consulta el [tutorial del producto](../studio-quickstart/), la [arquitectura](../developer-ai-native-architecture/) y la [solución de problemas para desarrolladores](../developer-troubleshooting/).
