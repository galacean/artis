# Contexto del lienzo y conversación

Agent genera respuestas o propuestas a partir del contexto del proyecto, la conversación y el lienzo que proporciona el anfitrión. Explicar claramente el objetivo y adjuntar archivos o referencias a elementos pertinentes ayuda a Agent a centrarse en la tarea.

## Describe el objetivo

Explica qué quieres modificar, cuál es el resultado esperado y qué debe permanecer sin cambios. Los objetivos más amplios pueden dividirse en pasos pequeños que se puedan revisar.

Una solicitud fácil de revisar incluye cuatro aspectos:

1. **Objetivo**: qué quieres conseguir en esta intervención.
2. **Objeto**: qué elemento o zona quieres modificar.
3. **Restricciones**: qué textos, imágenes, posiciones o estilos no deben cambiar.
4. **Resultado**: qué aspecto debe tener el diseño final.

```text
目标：
对象：
约束：
期望结果：
```

Por ejemplo, «Mueve el título principal encima de la imagen y aumenta el tamaño de letra; mantén la imagen y el fondo sin cambios» es más fácil de comprobar que «haz que se vea mejor».

## Proporciona contexto

Agent Studio permite adjuntar archivos de imagen y hacer referencia a elementos del lienzo actual. Los anfitriones integrados solo ofrecen las entradas de contexto que hayan conectado. Selecciona únicamente los materiales pertinentes; las referencias ayudan a Agent a localizar objetos, pero no conceden permisos adicionales.

En Agent Studio, selecciona un elemento del lienzo y usa la opción para añadirlo a la conversación; aparecerá como referencia cerca del cuadro de entrada. También puedes añadir archivos de imagen compatibles mediante el botón de adjuntos, arrastrándolos o pegándolos. Antes de enviar, puedes eliminar las referencias o los adjuntos que no sean relevantes.

Una referencia identifica el objeto del que se está hablando; no autoriza a Agent a modificarlo. Los adjuntos aportan material de referencia externo al lienzo. Incluye solo los archivos necesarios y revisa las etiquetas de referencia antes de enviar.

Si los objetos de una zona marcada se mueven o intercambian posiciones, revisa la selección antes de enviar. La vista previa se guarda con el mensaje y no se agrega a los archivos del proyecto.

## Indica dónde hacer los cambios

Selecciona **Anotar** a la izquierda. Haz clic para colocar un marcador o arrastra para trazar un rectángulo. Escribe el cambio y pulsa Enter para añadirlo al chat. Por ejemplo, marca el título con «Paseo en bici junto al lago» y el botón con «Fondo naranja». Añade «Conserva la fecha y el lugar» y envía las dos notas juntas.

Selecciona un número o una nota sobre el campo de texto para editarla o moverla. También puedes eliminarla allí. Si cambias de herramienta, pulsa **Seguir editando la nota**. Esc cancela la edición y una segunda pulsación cierra la herramienta. Los borradores se conservan por conversación en la pestaña actual, incluso si falla el envío. Si recargas antes de recibir la confirmación, al reintentar se comprueba la tarea original para evitar duplicados. Vuelve a elegir los archivos adjuntos. Cada mensaje admite hasta 12 notas. La imagen numerada cuenta como un adjunto. Las marcas no aparecen al exportar el lienzo.

Artis captura la parte visible de la página al marcarla. Si te desplazas entre el título y el botón, ambas vistas aparecen por separado en una misma imagen numerada. Incluye el nombre del control o el texto original. Si la vista cambia tras recargar, recupera la vista anterior o mueve la nota. Artis avisa si solo puede mostrar un esquema de la ubicación. La imagen y las notas quedan en el historial.

En una página publicada de UI Design, selecciona un título o botón para probar el color del texto, tamaño, negrita y alineación. Mantén pulsado **Ver original** para comparar. Al añadir la nota al chat, la página recupera su aspecto y el agente recibe los valores anteriores y propuestos. En las diapositivas, **Anotar** junto a los controles de navegación incluye el número de página y la ruta del archivo.

## Conversar no equivale a modificar el lienzo

Agent puede responder preguntas, debatir soluciones o presentar propuestas para el lienzo. Una respuesta ordinaria no cambia el lienzo automáticamente; tras la validación del producto, cada propuesta se ejecuta automáticamente o espera confirmación según la política del anfitrión. En Agent Studio, las propuestas válidas que no requieren confirmación se ejecutan automáticamente.

![Prototipo de inscripción seleccionado y control Añadir al chat](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/HDVKQ7sNHYAAAAAAQTAAAAgADuimAQFr/original)

> Prototipo de inscripción seleccionado y control Añadir al chat

![Referencia del lienzo y control de eliminación resaltados en rojo](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Referencia del lienzo y control de eliminación resaltados en rojo

En este ejemplo en inglés está seleccionado el prototipo de inscripción. La misma acción permite referenciar un texto o una imagen seleccionados.

Después de enviar, observa el estado de ejecución. Puedes detener una tarea en curso; si no se envía el mensaje, comprueba que el servicio local y el modo de ejecución estén disponibles. Las respuestas completadas se pueden consultar en el historial. Al cambiar de conversación se borran las referencias actuales para evitar que pasen por error a otra tarea.

Pulsa Enter para enviar y Shift+Enter para insertar un salto de línea. Durante la ejecución, el área de entrada se deshabilita y aparece un botón para detenerla. Tras detenerla, revisa el último mensaje y el estado del lienzo antes de volver a enviar, para evitar ejecutar la misma tarea dos veces.

La configuración de la integración del anfitrión determina la información y las herramientas disponibles para Agent. Aquí se describen las opciones de Agent Studio; cada anfitrión integrado define las suyas. Continúa con [Revisión y aplicación de sugerencias](../agent-proposals/) para conocer las propuestas de operaciones.
