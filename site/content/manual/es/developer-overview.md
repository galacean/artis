# Descripción general de la documentación para desarrolladores

Artis proporciona un lienzo editable para productos creativos nativos de IA. El Agent SDK conecta el contexto del lienzo y la ejecución controlada a un agente. Adopte el lienzo por sí solo, conecte un agente existente o utilice `apps` como referencia completa de espacio de trabajo. Para las operaciones del producto, consulte el [tutorial](../studio-quickstart/).

## Elija una ruta de integración

| Ruta | Componentes | Responsabilidades del host | Comience aquí |
| --- | --- | --- | --- |
| Solo lienzo | `@galacean/artis`, módulos opcionales de UI/exportación | Contenedor, elementos, herramientas, recursos, guardado, ciclo de vida | [Integración de Artis](../developer-artis/) |
| Lienzo + agente existente | Artis + `@galacean/artis-agent-sdk` | Transporte del modelo, UI de confirmación, recibos, sesiones, deduplicación | [Su propio agente](../developer-agent-integration/) |
| Aplicación creativa completa | Referencia `apps/web`, `apps/daemon`, `packages/app-protocol` | Producto, entornos de ejecución, flujos de trabajo, almacenamiento, despliegue | [Integración de Studio](../developer-studio-integration/) |

Un lienzo no necesita modelo, daemon ni protocolo de proyecto de Studio. Una conexión de agente no requiere flujos de trabajo de UI/media. Los módulos de aplicación completos son referencias de código fuente, no servicios proporcionados automáticamente por el SDK público.

## Elegir paquetes según el uso

Empieza con `@galacean/artis` para integrar solo el lienzo. Añade el Agent SDK para que tu agente lo modifique. Integra App Service para guardar proyectos, compartir el lienzo o entregar archivos.

| Grupo | Paquete o CLI | Uso |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | Editar el lienzo y escenas animadas en el navegador |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | Permitir que el agente lea el lienzo, valide propuestas y ejecute comandos |
|  | [`@galacean/export-media`](../../api/export-media/) | Exportar escenas como vídeo, animación o imagen |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | Analizar `DESIGN.md` y generar temas de diseño |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | Previsualizar y editar temas en React |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | Editar diapositivas y elementos SVG en React |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | Proporcionar lectores de PDF, páginas, hojas de cálculo y modelos 3D para tarjetas |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | Compartir solicitudes, eventos y formatos de archivo entre cliente y servidor |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | Conectar con el servicio de proyectos, suscribirse a eventos y montar documentos con `/renderer` |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | Proporcionar servicios de proyecto, colaboración y tareas e integrar tu agente |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | Declarar y comprobar archivos del espacio de trabajo y entregar obras; incluye `artis-workspace` |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | Activar diseño de UI, generación multimedia y diapositivas SVG; registrar herramientas, modos y lectores |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | Iniciar el servicio local y emparejar la página con tu agente |

## Relaciones del sistema

Galacean Effects proporciona renderizado y ejecución de escenas. Artis posee elementos, interacciones, comandos e historial. Canvas Bridge lee instantáneas y valida y ejecuta los comandos permitidos. El host posee modelos, decisiones del usuario, proyectos y persistencia. Consulte [Infraestructura creativa nativa de IA](../developer-ai-native-architecture/).

## Orden recomendado

1. Elija un modo de datos: Artis para elementos de negocio; SceneArtis para datos JSONScene de Effects existentes o animación de escenas.
2. Inicialice en un contenedor con dimensiones distintas de cero y conecte la edición, el guardado y la liberación de recursos.
3. Añada contexto de Bridge, validación, confirmación, ejecución y retroalimentación de recibos cuando sea necesario.
4. Añada generación, consulta, artefactos, colaboración y recuperación para su negocio. Las versiones compartidas y la autorización del host requieren un diseño explícito.

## Referencias del lienzo y las extensiones

- [Lienzo de Artis](../developer-artis/) y [escenas de SceneArtis](../developer-scene/)
- [Eventos e integración del host](../developer-events/) y [contratos de datos](../developer-data/)
- [Extensiones](../developer-extensions/), [atajos de teclado](../developer-keybindings/) y [configuración de Gizmo](../developer-gizmo-config/)
- [UI del editor de elementos](../developer-element-editor/) y [solución de problemas](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [su propio agente](../developer-agent-integration/) y [Studio](../developer-studio-integration/)

Consulte la [API de Artis](../../api/artis/) y la [API del Agent SDK](../../api/agent-sdk/) para las exportaciones. Los comandos se encuentran en la [guía de desarrollo](https://github.com/galacean/artis/blob/HEAD/docs/developing.md). Verifique las versiones y las dependencias de pares con los paquetes que realmente consume.
