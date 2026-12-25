# Generación y reutilización de medios

Agent Studio utiliza proveedores y modelos de medios configurados de forma independiente para imágenes, vídeo y audio. Las acciones disponibles dependen del servicio y del modelo; los modelos de chat y de medios no se sustituyen entre sí.

## Describir la tarea al agente general

Activa Media Generation en Ajustes → Plugins y configura el proveedor multimedia y el modelo. Describe el propósito, estilo, dimensiones, imágenes de referencia o duración en el chat normal. Desactivarlo oculta la generación independiente y la regeneración; los recursos guardados siguen disponibles. UI Design aún puede llamar a modelos de imagen y generar costes.

Para imágenes, hable de la dirección y utilice la [consulta y confirmación](../studio-creative/) antes de generar. La consulta estructurada actual abarca imágenes y UI; vídeo/audio no ofrecen necesariamente el mismo flujo de tarjeta de confirmación.

Si una acción no está disponible o se rechaza, compruebe el proveedor, el tipo de salida y el modelo en los ajustes de medios. La compatibilidad con imágenes de referencia, máscaras y expansión varía; la generación de imágenes por sí sola no implica todas las capacidades de edición.

## Previsualizar y regenerar

Las tarjetas de recursos completados muestran el tipo, el nombre, el tamaño y el resultado. Inspeccione o reproduzca el contenido antes de reutilizarlo. El vídeo y el audio tienen controles de reproducción. La ausencia de información del proveedor no significa un uso nulo ni una ejecución correcta.

Regenerar crea una nueva tarea y puede consumir más cuota del servicio. No sustituye los recursos ya utilizados en el lienzo. Utilice una acción de sustitución de origen compatible o añada el nuevo recurso y ajuste la composición.

![Tarjeta de resultado de imagen y acciones siguientes](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Tarjeta de resultado de imagen y acciones siguientes

## Añadir recursos al lienzo

Arrastre los resultados de imagen/vídeo al lienzo, o importe archivos locales compatibles desde los controles de añadir. La posición de soltar coloca el nuevo elemento; varios archivos se desplazan cerca unos de otros. Inspeccione la selección y el contenido resultantes.

El audio se puede reproducir y ver como recurso del proyecto, pero no se puede soltar como las imágenes/vídeo. Distinga entre añadir un elemento y sustituir su origen. Un archivo adjunto del chat es contexto, no una inserción automática en el lienzo.

## Recortar y expandir

Seleccione una imagen, abra Recortar, ajuste la región y aplique. Recortar cambia su región mostrada en el lienzo en lugar de generar otra imagen.

La expansión requiere un modelo de imagen compatible. Seleccione la imagen, ajuste la región objetivo y compruebe el tamaño y el modelo antes de elegir **Margen de expansión**. Siga su progreso e inspeccione la imagen importada. Tras detenerla, inspeccione el estado de la tarea y de la imagen. **Reintentar importación** restaura la inserción de un resultado generado existente.

![Cuadrícula, dimensiones y acción de recorte de imagen](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Cuadrícula, dimensiones y acción de recorte de imagen

El editor de recorte expone la anchura, la altura, la relación de aspecto y un rectángulo visible. Revise el área conservada antes de pulsar **Recortar**.

![Límites de expansión de imagen durante la generación](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/XdjmTYuUpqsAAAAAQPAAAAgADuimAQFr/original)

> Límites de expansión de imagen durante la generación

El estado de progreso muestra **Detener** y una barra de progreso. Compruebe la imagen importada cuando finalice la generación.

La generación es trabajo externo. Deshacer en el lienzo afecta al historial de edición compatible y no retira las solicitudes aceptadas ni la facturación. Las dimensiones, la relación de aspecto y el formato devueltos determinan la salida real.

## Animación y archivos adjuntos del chat

Las imágenes del lienzo pueden reproducir GIF, mientras que las capturas de pantalla estáticas y las exportaciones de imágenes no conservan la animación. La exportación de vídeo a GIF es una función aparte.

Puedes adjuntar hasta 8 archivos por mensaje. Para usar imágenes como referencia, comprueba que el agente admite el formato y la entrada visual. Al hablar de animación, puedes aportar fotogramas clave estáticos. Consulta los [adjuntos del chat](../studio-chat/).

## Cuando un resultado no está disponible

Compruebe por etapa: servicio/modelo antes de la generación; estado de error y de aceptación tras el fallo de la tarea; tipo de recurso, accesibilidad y bloqueos del lienzo para las colocaciones fallidas; y si la generación ya se completó antes de reintentar la importación. Evite solicitudes de pago duplicadas mientras la configuración o el estado de la tarea no estén claros. Consulte las [preguntas frecuentes](../faq/) y la [entrega](../studio-delivery/).

[Complementos, diapositivas y Skills](../studio-plugins/)
