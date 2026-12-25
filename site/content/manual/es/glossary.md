# Glosario

- **Artis**: Un entorno de ejecución de edición de lienzo basado en navegador.
- **SceneArtis**: Un modo de Artis que utiliza escenas de Galacean Effects como fuente de datos y puede admitir flujos de trabajo de escena y de viewport.
- **Galacean Effects**: El framework subyacente que proporciona a Artis capacidades de renderizado en tiempo real y de ejecución de escenas.
- **Producto anfitrión**: Una aplicación creativa que integra Artis y proporciona su propia interfaz, alcance de funcionalidades y comportamiento de persistencia de datos.
- **Agent Studio**: El espacio de trabajo creativo nativo de IA en el directorio `apps` del repositorio, que combina un lienzo, conversaciones con agentes, diseño de UI y generación de medios.
- **Canvas Bridge**: La interfaz controlada del Agent SDK que conecta un agente con un lienzo de Artis. Consulte [Colaboración entre Artis y Agent](../agent-collaboration/) para los flujos de trabajo de usuario y [Documentación para desarrolladores](../developer-overview/) para la integración.
- **Propuesta**: Un conjunto de operaciones de lienzo solicitadas por un agente. Superar la validación no significa que se haya aplicado; la ejecución sigue la política del producto, con confirmación del usuario cuando sea necesario.
- **Revisión del lienzo**: Identifica el estado del lienzo sobre el que se basó una propuesta. Cuando la revisión cambia, la propuesta queda obsoleta y debe recrearse a partir del estado más reciente.
- **Artefacto de UI**: Un prototipo, visual o sistema de diseño generado por un flujo de trabajo de UI. La generación, la vista previa y su adición al lienzo son pasos independientes.

Los productos anfitriones integrados pueden personalizar los nombres de las funcionalidades y las capacidades expuestas. Este glosario utiliza la terminología de Artis y Agent Studio; siga las etiquetas que se muestran en su producto anfitrión.

- **Lienzo compartido**: Los elementos del proyecto y las ediciones sincronizados entre ventanas de Agent Studio; la selección y el viewport permanecen locales en cada ventana. Consulte [Colaboración de lienzo entre ventanas](../studio-collaboration/).

- **CreativeBrief**: Objetivos, restricciones y procedencia estructurados para una tarea creativa; consulte [arquitectura](../developer-ai-native-architecture/).
- **Tarjeta de interacción**: Una interfaz de recopilación de requisitos o de confirmación; el historial enviado y las interacciones pendientes actuales tienen estados diferentes.
- **Recibo**: Un resultado de ejecución con estado, elementos afectados y snapshot; una declaración del modelo no puede reemplazarlo.
- **Revisión montada**: La versión del artefacto de UI realmente utilizada en el lienzo, que puede diferir de una versión histórica previsualizada.
