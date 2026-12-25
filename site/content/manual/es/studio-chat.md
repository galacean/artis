# Conversaciones del agente y contexto

En el espacio de trabajo de un proyecto, describe tu objetivo creativo en una conversación. El agente puede usar el contexto del proyecto y del lienzo que proporciona el producto para responder o proponer operaciones sobre el lienzo.

## Enviar una tarea

Describe lo que deseas en el compositor y envíalo. Revisa los mensajes y el estado de la tarea mientras se ejecuta; usa la acción de detener para finalizar la ejecución actual. Las preguntas ordinarias no modifican automáticamente el lienzo.

Los [complementos](../studio-plugins/) pueden añadir modos al inicio y al chat del proyecto. Si cambias de modo y vuelves, se conservan las opciones sin enviar. Tras el envío, el modo utilizado recupera sus valores predeterminados.

En Agent Studio, pulsa Enter para enviar y Shift+Enter para insertar un salto de línea. Durante la ejecución se deshabilita la entrada y el botón de envío pasa a ser el botón de detener. Al terminar, revisa la respuesta, la actividad, el lienzo y el estado de la obra; que la conversación indique «completado» no sustituye al guardado.

Si una respuesta contiene acciones sugeridas en las que se puede hacer clic, elegir una la envía como tarea de seguimiento. Si contiene una tarjeta de pregunta estructurada, completa sus campos obligatorios antes de enviarla. Espera a que finalice la ejecución actual antes de cambiar el entorno de ejecución o el proveedor, para que la siguiente tarea vaya al entorno previsto.

## Adjuntos y referencias a elementos del lienzo

Usa los controles disponibles para adjuntar archivos o referenciar elementos relevantes del lienzo como contexto. Las referencias a elementos ayudan al agente a centrarse en un objeto. Antes de enviar, confirma que los adjuntos y las referencias coinciden con la tarea.

El clip permite seleccionar archivos generales; también puedes arrastrar archivos o pegar imágenes. Cada envío admite hasta 8 adjuntos de 100 MiB como máximo cada uno. Una vez añadidos se muestra el nombre o la miniatura, y puedes eliminarlos antes de enviar. Los adjuntos del chat no crean tarjetas en el lienzo automáticamente. Las tarjetas de archivo del lienzo añadidas a la conversación se entregan con el mensaje; al cambiar de conversación se borran las referencias.

Para leer PDF, hojas de cálculo y otros archivos, elige un Agent que admita lectura de archivos. Un Agent que no la admita solo puede recibir imágenes compatibles y un máximo total de 64 KiB de texto. Si aparece un aviso de que no puede leer, cambia de Agent o pega el texto relevante; el archivo original permanece en el proyecto. Que el lienzo pueda previsualizar un archivo no garantiza que el Agent seleccionado pueda leerlo.

## Idioma de la conversación

Las tareas nuevas usan el idioma de visualización de **Ajustes → General** para explicaciones, resúmenes y preguntas interactivas de forma predeterminada. Puedes solicitar otro idioma de conversación y especificar un idioma distinto para la obra. Cambiar la interfaz no traduce los mensajes existentes ni la salida guardada; enviar un formulario interactivo después del cambio continúa con el idioma de visualización actual.

## Historial de conversaciones e interrupciones

Un proyecto puede contener varias conversaciones. Usa el control de historial para cambiar a una conversación existente o continuarla. Si la conexión se interrumpe, sigue la indicación de reconexión y comprueba los mensajes recientes y el estado de la ejecución antes de reenviar una tarea.

Agent Studio bloquea el cambio de proyecto y de conversación mientras el agente espera el resultado de un comando o se está validando o aplicando una propuesta. Tras detener una ejecución, comprueba si ya se completó alguna operación antes de continuar o reenviar.

Si el agente devuelve una propuesta de lienzo, continúa con [Revisar y aplicar sugerencias](../agent-proposals/). Para preguntas estructuradas o tarjetas de interacción, proporciona la información solicitada en la interfaz.

## Pasar de la conversación a la ejecución

El Agent general sirve para consultas, cambios en el lienzo y solicitudes de medios. «Diseño de UI» ofrece preferencias de resultado, dispositivo y especificación; después de seleccionarlas aún puedes saludar y conversar. El flujo de diseño comienza cuando solicitas expresamente crear o modificar una página. Cuando existe un borrador se muestra una vista previa en el lienzo y, si hay progreso que continuar, se ofrece una opción para recuperarlo. Para debatir primero, puedes pedir «solo ofrece propuestas, sin generar ni modificar todavía». Para las tarjetas de preguntas sigue [Asesoramiento creativo y confirmación](../studio-creative/); para las propuestas del lienzo, [Revisión y aplicación de sugerencias](../agent-proposals/).

Las propuestas válidas que no requieren confirmación se ejecutan automáticamente, por lo que Aplicar no aparece en todos los cambios. Los artefactos generados no están necesariamente montados en el lienzo.

Los Agent que admiten creación de archivos pueden generar páginas web y otras obras, que se sincronizan automáticamente con el lienzo tras superar las comprobaciones, sin tener que añadirlas una por una. Para seguir modificando, indica «actualiza la obra original y conserva la disposición del lienzo». Consulta los pasos completos en [Ejemplo de página para un evento](../studio-file-works/).

![Tarjeta de preguntas con imágenes, respuestas propias y confirmación](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Tarjeta de preguntas con imágenes, respuestas propias y confirmación

![Referencia del lienzo y control de eliminación resaltados en rojo](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Referencia del lienzo y control de eliminación resaltados en rojo

Antes de enviar imágenes, revisa las miniaturas y confirma que el Agent seleccionado pueda interpretarlas.

## Consultar el uso

Los pies de página del asistente muestran el uso cuando se informa, con detalles de entrada/salida del modelo y de medios cuando están disponibles. Parcial o Desconocido significa que algunos proveedores no informaron datos completos, no un consumo cero ni un importe de facturación. La regeneración inicia una nueva tarea, y detenerla no garantiza que un proveedor no la haya aceptado.
