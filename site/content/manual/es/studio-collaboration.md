# Colaboración en el lienzo entre ventanas

Las ventanas que abren el mismo proyecto en un mismo servicio comparten el contenido del lienzo. Puedes mostrar la composición completa en una ventana y ampliar el título para editarlo en otra. Los cambios de texto se sincronizan entre ambas, mientras que el zoom, el desplazamiento y la selección son independientes.

![Dos ventanas del mismo proyecto con zoom independiente](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/mivyTKkMSB4AAAAAQWAAAAgADuimAQFr/original)

> Dos ventanas del mismo proyecto con zoom independiente

El recuento en línea representa las ventanas de lienzo conectadas al proyecto. Si una persona abre dos ventanas, se cuentan dos conexiones.

## Ediciones y deshacer

Las ediciones manuales se fusionan mediante un documento compartido, sin elegir un lienzo completo para sobrescribir otro. Las ediciones de propiedades distintas pueden fusionarse; cuando la misma propiedad se edita de forma concurrente, inspeccione el resultado sincronizado.

Deshacer y rehacer rastrean los cambios iniciados en la ventana actual. No deshacen directamente las ediciones de otra ventana. Los cambios provocados por deshacer también se sincronizan con las otras ventanas. Las tareas de generación son independientes del historial del lienzo, y volver a abrir una ventana no restaura su pila de deshacer anterior.

## Propuestas del agente y ediciones concurrentes

Antes de enviar una tarea de lienzo, el espacio de trabajo espera a que se sincronicen las ediciones pendientes y proporciona el lienzo del proyecto guardado como contexto. Las confirmaciones de propuestas también comprueban la versión y el contenido del lienzo compartido para proteger las ediciones más recientes.

La ventana actual bloquea temporalmente la edición mientras aplica una propuesta; otra ventana aún puede cambiar el lienzo compartido. Si el estado cambia antes del envío, el espacio de trabajo vuelve a sincronizar el lienzo actual. Inspeccione el resultado y pida al agente que regenere su propuesta a partir del estado más reciente. Consulte [Cambios en el lienzo y confirmación](../agent-safety/).

## Interrupciones de conexión

Cuando el encabezado muestra que la colaboración se está reconectando, es posible que las ediciones locales aún estén pendientes de sincronización. Mantenga la ventana abierta, compruebe el servicio local y la red, y espere a que se recupere la conexión. Las ediciones pendientes se envían durante la resincronización; confirme el estado de guardado antes de cerrar la ventana.

Si la sincronización falla, inspeccione el error del indicador de estado y utilice el control de reintento disponible. Una composición visible localmente no es prueba de que se haya persistido. Actualizar una página puede perder ediciones que no se hayan sincronizado.

A continuación, lea [Guardar, recuperar y exportar](../studio-delivery/) y [Vista, historial y atajos](../canvas-viewport/).
