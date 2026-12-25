# Guardar, recuperar y exportar

Después de editar o generar, confirma el estado del proyecto y elige qué entregar. Guardar y exportar son acciones distintas: guardar conserva el estado del proyecto o del lienzo, mientras que exportar crea archivos descargables.

## Guardado y sincronización automáticos

Agent Studio sincroniza y persiste automáticamente las ediciones mediante el lienzo de proyecto compartido. El encabezado del espacio de trabajo indica el estado de carga o de guardado. Pasa el cursor sobre un estado fallido para inspeccionar el error y usa el control de reintentar guardado. La esquina superior derecha también muestra el recuento de lienzos en línea o un estado de reconexión de la colaboración.

Las ediciones manuales de varias ventanas se fusionan en el mismo lienzo de proyecto. El espacio de trabajo ya no te pide elegir entre una copia en disco y una copia en el navegador. La selección y el viewport permanecen locales, y el deshacer rastrea las ediciones iniciadas en la ventana actual. Consulta [Colaboración en el lienzo entre ventanas](../studio-collaboration/).

Confirma el estado de guardado antes de cerrar una ventana. Durante una interrupción, las ediciones pendientes permanecen en la sesión actual: mantén la página abierta, restablece la conexión y espera la sincronización. Las propuestas del agente siguen comprobando la versión y el contenido del lienzo. Si una propuesta queda obsoleta o el envío falla, inspecciona el lienzo actual antes de solicitar una nueva propuesta.

## Recuperar tareas interrumpidas

Si una conversación se interrumpe, comprueba la conexión del servicio y vuelve a abrir la conversación desde el historial. Un borrador de diseño de UI sin terminar ofrece **Continuar** o **Abandonar**; continuar reutiliza el borrador del proyecto, mientras que abandonar finaliza ese flujo de trabajo. El estado de las tareas multimedia permanece en la conversación original; el espacio de trabajo no reanuda tareas multimedia. **Regenerar** crea una nueva tarea.

## Sincronización de obras de archivos y archivos del proyecto

Al crear obras basadas en archivos, consulta la sincronización y los diagnósticos en «Información de la obra». Espera a que indique «Sincronizado con el proyecto y el lienzo» y confirma el estado de guardado del encabezado antes de guardar un archivo del proyecto.

Abre «Archivo del proyecto» desde el menú de proyecto de la esquina superior izquierda para guardar o recuperar las obras y el lienzo sincronizados. La recuperación afecta a todas las ventanas conectadas, por lo que debes confirmar su alcance. Los borradores sin sincronizar no se incluyen en el archivo; el historial de conversaciones y las tareas en ejecución tampoco vuelven al estado que tenían al guardarlo.

Después de recuperar, pide a Agent que obtenga las actualizaciones del proyecto; si hay conflictos, conserva el borrador y compara y combina los cambios. Consulta los pasos y la recuperación del sandbox en [Ejemplo de obras de archivos](../studio-file-works/).

## Exportar una selección

Selecciona contenido del lienzo y abre «Exportar selección». El cuadro de diálogo ofrece formatos y ajustes según el tipo de elemento.

| Contenido | Formatos y acciones | Opciones ajustables |
| --- | --- | --- |
| Imágenes | PNG, JPEG, WebP; varias imágenes por separado o combinadas | Tamaño original, predefinido o personalizado; calidad JPEG/WebP |
| Grupos | PSD o imagen | Opciones del formato elegido |
| Vídeo | MP4, GIF, vista previa JPEG | Tamaño personalizado; frecuencia de fotogramas GIF |
| Animación | Effects JSON | Opciones disponibles en el cuadro de diálogo |
| Prototipo HTML terminado | Descarga individual o ZIP | Revisar la página y sus recursos dependientes |

Las especificaciones de diseño se exportan como Markdown o ZIP desde el menú específico del resultado; los borradores de UI sin terminar no se pueden exportar como productos finales. Para seguir editando, utiliza el guardado y los archivos del proyecto.

Durante la exportación puedes consultar el progreso o cancelar. Si falla, revisa el error y los parámetros; cuando termine, abre los archivos y comprueba dimensiones, alcance y contenido. Consulta [Preguntas frecuentes](../faq/#guardado-y-exportación).

![Opciones de prototipo HTML en Exportar selección](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> Opciones de prototipo HTML en Exportar selección
