# Consulta creativa y confirmación

Puedes discutir el propósito y la dirección antes de proporcionar un prompt completo. Agent Studio separa la recopilación de requisitos de la generación. Sus flujos de trabajo creativos estructurados actuales abarcan diseño de UI e imágenes.

## Comienza con el objetivo

Describe el problema, la audiencia, la ubicación, las referencias y el contenido que debe conservarse. Por ejemplo:

```text
我想为创作工作坊做一张活动海报。
请先建议两种视觉方向，确认用途、比例和文案后再生成。
我已经确定活动名称，不要改写；其他细节可以给建议。
```

Agent puede explicar sus recomendaciones y presentar una tarjeta de preguntas, o ejecutar directamente si hay suficiente información. Indica expresamente si quieres revisar primero el plan. Enviar una tarjeta puede continuar la generación; si solo quieres conversar, revisa su descripción o utiliza «Cancelar tarea».

## Responde las tarjetas de preguntas

Las tarjetas pueden contener campos de texto, de opción única, de opción múltiple o numéricos. Completa los campos obligatorios e inspecciona las recomendaciones. Usa una respuesta personalizada cuando esté disponible; una recomendación no selecciona una respuesta por ti.

Elige Confirmar para enviar las respuestas o Cancelar tarea para finalizar la consulta. Las tarjetas enviadas permanecen en el historial y no pueden modificar una versión de requisitos más reciente. Si otra ventana ya gestionó la pregunta, actualiza su estado actual en lugar de enviar repetidamente una respuesta antigua.

![Tarjeta de preguntas con imágenes, respuestas propias y confirmación](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Tarjeta de preguntas con imágenes, respuestas propias y confirmación

Revisa todos los campos obligatorios, incluidos el propósito, la relación de aspecto y el texto, antes de confirmar.

Con exactamente una interacción pendiente y sin adjuntos ni referencias de elementos, también puedes responder en el compositor. El espacio de trabajo dirige el texto a esa consulta. Usa la tarjeta para múltiples preguntas pendientes, opciones precisas o errores de validación.

## Confirma el plan antes de la generación

Antes de enviar respuestas o una solicitud de generación explícita, revisa el tipo de salida, la cantidad, las dimensiones o la relación de aspecto, el contenido, el estilo y las referencias. Las interacciones actuales recopilan y envían respuestas mediante tarjetas de preguntas; no hay una tarjeta final de confirmación separada obligatoria. Para el diseño de UI, revisa también prototipo frente a visual, dispositivo, sistema de diseño y política de imágenes: las imágenes generadas y los marcadores de posición dan lugar a resultados y llamadas de generación diferentes.

Para cambiar el plan, describe el nuevo requisito y deja que el agente lo actualice para su confirmación. No confirmes un plan modificado mediante una tarjeta antigua. La cancelación finaliza la tarea actual; no elimina el trabajo existente ni retira una solicitud ya aceptada por un proveedor.

![Generación de imagen tras enviar los requisitos](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/5AHURY70OLkAAAAAQWAAAAgADuimAQFr/original)

> Generación de imagen tras enviar los requisitos

El atajo de Diseño de UI envía la salida, el dispositivo y el sistema seleccionados directamente con el mensaje, sin un diálogo adicional de confirmación de diseño. La expansión de Canvas se envía mediante su acción Aplicar. Revisa la configuración antes de estas acciones explícitas; no requieren repetir un cuestionario de consulta.

## Distingue tres operaciones

| Operación | Qué confirma | Qué comprobar después |
| --- | --- | --- |
| Requisitos creativos | La salida y el alcance a generar | El estado de generación y los artefactos |
| Propuesta de Canvas | Modificaciones específicas a los elementos actuales | El estado de ejecución y los cambios en el canvas |
| Añadir o cambiar un artefacto | El resultado o la versión a usar en el canvas | El estado de montaje y la versión |

Confirmar los requisitos no aplica una propuesta de Canvas ni inserta un artefacto. Las operaciones de Canvas validadas sin un requisito de confirmación adicional pueden ejecutarse automáticamente. Consulta [Revisar y aplicar sugerencias](../agent-proposals/).

## Continúa tras una interrupción

Vuelve a abrir el proyecto y la conversación originales, luego inspecciona las preguntas pendientes y el estado de la tarea. Las respuestas enviadas permanecen como historial; usa la tarjeta pendiente más reciente para continuar. Reconectarse no convierte una confirmación antigua en autorización para un nuevo plan.

Tras un error de envío, comprueba el estado antes de reintentar. Es posible que una solicitud se haya aceptado mientras su resultado aún se está sincronizando. No crees inmediatamente otra generación de pago. Regenerar crea una nueva tarea de imagen; Continuar para un borrador de UI sin terminar es una ruta de recuperación distinta. Consulta [Guardar, recuperar y exportar](../studio-delivery/).

## Sigue iterando después de la generación

Inspecciona el resultado y luego añádelo al canvas, reutiliza sus recursos o solicita una revisión enfocada. Para un prototipo, identifica la versión y las regiones que deben conservarse. Para una imagen, distingue entre nueva generación, sustitución de la fuente y cambios de diseño en el canvas. Los objetivos y las restricciones claros facilitan la revisión de los resultados.

Continúa con el [tutorial](../studio-quickstart/), el [diseño de UI](../studio-ui-design/) o la [creación de medios](../studio-media/).
