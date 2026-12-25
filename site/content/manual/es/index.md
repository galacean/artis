# Manual de Artis

Artis incorpora la edición de lienzo en tiempo real a los flujos de trabajo creativos y puede combinarse con agentes y aplicaciones nativas de IA. Este manual ayuda a quienes utilizan estas capacidades a encontrar el punto de entrada adecuado del producto y la ruta de lectura para su tarea.

Agent Studio guarda los proyectos y archivos en el servicio conectado. La conversación de Inicio sigue un guion. Para hacer una edición real con tu agente, empieza por [Artis Connect](./artis-connect/).

## Qué puedes hacer con Artis

- **Editar una composición**: Organiza texto, imágenes, vídeo y otros elementos en un lienzo; ajusta el diseño, el orden y la vista.
- **Colaborar con un agente**: Permite que un agente use el lienzo actual como contexto, proponga cambios y los ejecute según la política del host, con tu revisión cuando sea necesario.
- **Crear en un espacio de trabajo nativo de IA**: Gestiona proyectos, conversa con un agente, genera prototipos de UI o elementos visuales, y crea o reutiliza recursos multimedia en Agent Studio.
- **Integrar y ampliar**: Los desarrolladores pueden usar la [Documentación para desarrolladores](./developer-overview/) independiente para la arquitectura del runtime, la configuración de Artis/SceneArtis y Canvas Bridge.

## Elige un punto de partida

| Tu objetivo | Empieza aquí | Qué aprenderás |
| --- | --- | --- |
| Entender Artis y dónde se aplica | [Primeros pasos](./getting-started/) · [Entornos y rutas de lectura](./product-environments/) | En qué se diferencian Artis, Agent Studio y los productos host |
| Conocer el lienzo y editar elementos | [Capacidades del lienzo de Artis](./canvas/) · [Editar y organizar una composición](./canvas-editing/) · [Ventana gráfica, historial y atajos](./canvas-viewport/) | Modos de lienzo, además de temas de edición, vista y escena |
| Pedir al agente que cambie elementos concretos | [Descripción general de la colaboración](./agent-collaboration/) · [Revisar y aplicar sugerencias](./agent-proposals/) | Contexto, revisión de propuestas, aplicación de cambios y límites de confirmación |
| Crear con el espacio de trabajo | [Aplicaciones nativas de IA de Artis](./ai-native-apps/) · [Plugins, diapositivas y Skills personalizados](./studio-plugins/) | Proyectos, chat, diseño, multimedia y plugins opcionales |
| Crear una página de inscripción que puedas revisar | [Crear una página de inscripción](./studio-file-works/) · [Guardar, recuperar y exportar](./studio-delivery/) | Acceso a archivos, sincronización, snapshots, conflictos, recuperación y exportación |
| Diseñar un póster y un prototipo interactivo | [Tutorial: De una idea a un entregable](./studio-quickstart/) · [Consulta creativa y confirmación](./studio-creative/) · [Prototipos de UI, elementos visuales y sistemas de diseño](./studio-ui-design/) | Consulta, sistemas de diseño, generación y entrega |
| Configurar Studio y compartir el lienzo | [Espacio de trabajo, servicios y proyectos](./studio-workspace/) · [Colaboración en el lienzo entre ventanas](./studio-collaboration/) | Servicios locales o remotos, estado compartido del proyecto y preferencias personales |
| Resolver un problema o consultar un término | [FAQ](./faq/) · [Glosario](./glossary/) | Solución de problemas en un solo artículo o consulta de conceptos del producto |
| Integrar Artis en un producto | [Descripción general de la documentación para desarrolladores](./developer-overview/) · [Referencia de API](../api/) | Solo lienzo, tu propio agente o un espacio de trabajo completo |

## Ventanas múltiples y preferencias personales

En Agent Studio, usa la [colaboración en el lienzo](./studio-collaboration/) para sincronizar el mismo proyecto entre ventanas, y la [configuración del espacio de trabajo](./studio-workspace/) para elegir el idioma de visualización, el tema y las notificaciones de tareas.

## Rutas de lectura sugeridas

1. **Usuarios primerizos**: [Primeros pasos](./getting-started/) → [Lienzo de Artis](./canvas/) → [Vista, historial y atajos](./canvas-viewport/). Averigua qué capacidades expone tu producto antes de explorar las operaciones del lienzo.
2. **Creación asistida por agentes**: [Artis y colaboración con agentes](./agent-collaboration/) → [Aplicaciones nativas de IA de Artis](./ai-native-apps/) → [FAQ](./faq/). Cada descripción general enlaza a temas que se pueden leer de forma independiente.
3. **Solución de problemas**: Empieza por las [FAQ](./faq/). Encuentra el flujo de trabajo relevante de lienzo, agente, configuración del servicio, generación, guardado o exportación y, después, vuelve a su guía según sea necesario.
4. **Integrar o ampliar Artis**: Empieza por la [Documentación para desarrolladores](./developer-overview/) independiente y, después, lee sobre Artis, SceneArtis o Canvas Bridge y la [referencia de la API](../api/).

## Antes de empezar

- Artis es un runtime de edición de lienzo basado en el navegador. Galacean Effects proporciona el renderizado en tiempo real y el runtime de escena subyacentes. Los creadores trabajan a través de la interfaz del producto host; el procesamiento del runtime gestiona los datos de la escena. Consulta la documentación para desarrolladores sobre la integración y los datos de la escena.
- Artis, el SDK de Agent y Agent Studio son capas diferentes. El SDK proporciona una interfaz controlada de colaboración en el lienzo; Agent Studio combina conversaciones, edición de lienzo, diseño y flujos de trabajo multimedia en una aplicación.
- El lienzo del sitio público es una demostración de funciones, no el editor completo de Agent Studio ni una representación de todos los productos integrados.
- Los hosts integrados configuran sus propias herramientas de lienzo y tipos de elementos. El comportamiento de guardado, recuperación y exportación sigue la implementación de cada host. Sigue su interfaz y sus mensajes.

## Entornos de producto

Artis puede integrarse en otros productos creativos. Agent Studio es el espacio de trabajo creativo nativo de IA del directorio `apps` del repositorio, con una interfaz de navegador que se conecta a un App Service local o remoto. Los proyectos y archivos permanecen en el servicio conectado; cambiar de servicio no migra los proyectos. Consulta [Espacio de trabajo, servicios y proyectos](./studio-workspace/) para ver cómo conectarte.

Los servicios de agentes y de generación multimedia se configuran por separado. Los modelos y las tareas de generación disponibles dependen del proveedor, el modelo y las capacidades compatibles configurados. Otros productos integrados utilizan sus propios servicios y almacenamiento; consulta [Entornos y rutas de lectura](./product-environments/).

## Empieza con una tarea completa

Para crear archivos de páginas web que puedas seguir revisando, empieza por el [tutorial de la página de evento](./studio-file-works/). Para un póster y un prototipo interactivo, sigue el [tutorial de la idea a la entrega](./studio-quickstart/) y después explora la [consulta](./studio-creative/) y los [sistemas de diseño de UI](./studio-ui-design/). Los desarrolladores pueden elegir solo el lienzo, su propio agente o un espacio de trabajo completo en las [rutas de integración](./developer-overview/).
