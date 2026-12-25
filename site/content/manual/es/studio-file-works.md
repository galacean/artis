# Práctica con obras de archivos: crear y modificar una página de eventos

Usa una página de inscripción para un taller creativo de fin de semana para practicar la modificación de una misma obra, la restauración de una instantánea y la combinación de cambios de un compañero. Si solo necesitas un prototipo interactivo, consulta [Diseño de UI](../studio-ui-design/).

## 1. Comprueba los permisos de archivos y la ubicación del proyecto

Necesitas un Agent con sesión iniciada que pueda crear archivos, como Codex local. API Providers admite conversaciones y operaciones de lienzo, pero no puede modificar directamente archivos de páginas web. El proyecto se guarda en el [servicio actual](../studio-workspace/); cambiar de servicio no lo migra.

## 2. Crea un proyecto y genera la primera obra

Describe la página que quieres entregar en una conversación general con Agent.

> Crea una página sencilla de inscripción para un evento.
> El evento se llama «Taller creativo de fin de semana», será el sábado por la tarde y su ubicación es «Por anunciar».
> Incluye una presentación, un programa y un botón de inscripción, sin conectarlos a servicios reales de inscripción o pago.
> Genera los archivos de la página y colócalos en el lienzo actual como una obra que pueda seguir modificando.

Después de que Agent genere los archivos, la aplicación los comprueba y sincroniza con el lienzo. Revisa el resultado de sincronización antes de continuar para no enviar toda la tarea de nuevo.

## 3. Comprueba la obra y su estado de guardado

Selecciona la obra de archivos en el lienzo y abre «Información de la obra» en la barra flotante para consultar «Sincronización de la obra» y los diagnósticos.

| Estado | Qué significa | Qué hacer |
| --- | --- | --- |
| Comprobando | Se están comprobando los archivos de la obra | Espera el resultado de esta obra |
| Comprobaciones superadas, esperando sincronización | Los archivos son válidos y esperan a que el servicio los guarde | Mantén la conexión y espera el resultado |
| Sincronizado con el proyecto y el lienzo | La modificación se guardó y aparece en el lienzo | Revisa el contenido y el aspecto |
| Los cambios necesitan reparación | La nueva modificación no se puede aplicar en esta actualización | Entrega el diagnóstico a Agent; el contenido válido anterior puede conservarse |
| Aviso de conflicto | Otra persona modificó la obra o cambió la versión del proyecto | Conserva el borrador y compara ambas versiones como se indica más abajo |
| Estado de creación no disponible | No se puede consultar el progreso de esta modificación | El lienzo conserva el contenido guardado; pide a Agent que lo compruebe en la conversación original |

Comprueba también el estado de guardado del lienzo en la barra de título. Una vista previa anterior no demuestra que la modificación actual se haya guardado; si la obra nueva aún no aparece, pide a Agent que revise el diagnóstico en la conversación original.

## 4. Sigue modificando el contenido o ajusta su posición en el lienzo

Continúa en la conversación original:

> Cambia a verde el botón de inscripción de la página anterior y cambia el título a «Convierte las ideas en obras».
> Actualiza la obra original y conserva su posición y tamaño en el lienzo.

La aplicación actualiza la tarjeta original y conserva la disposición que hayas ajustado. Consulta [Edición del lienzo](../canvas-editing/) para interactuar con páginas y organizar el lienzo.

Selecciona una página web y pulsa **Editar archivos de la obra** en la barra flotante. En el visor HTML integrado, haz clic en un título de la vista previa estática para cambiar el texto, el color o el tamaño de fuente. En **Código fuente** puedes editar HTML y CSS juntos. Guarda antes de cambiar de modo de edición. Markdown y texto sin formato se abren en el editor genérico. Los PDF y las hojas de cálculo son de solo lectura.

Si se indica que el archivo de origen cambió o que falló el guardado, conserva el texto del editor y compara la versión más reciente antes de combinarlo.

En páginas compiladas con React o Vue se oculta la edición directa. Pide al agente que modifique el componente original, compile de nuevo y actualice la misma tarjeta. Si falla, podrás ver la última página guardada y seguir trabajando en otra conversación.

## 5. Guarda y restaura el primer borrador

Cuando termine la sincronización, guarda «Primer borrador» en «Instantáneas del proyecto». Una instantánea marcada como «Versión actual» coincide con el contenido del proyecto; varias instantáneas pueden tener nombres distintos para un mismo contenido.

Supongamos que mueves la tarjeta de inscripción y después restauras «Primer borrador». Si aún no guardaste la nueva disposición, aparecerá una instantánea automática previa a la restauración; restáurala para recuperarla. Si ya guardaste la disposición como «Segunda disposición», restaura esa instantánea y el sistema no creará un duplicado.

Eliminar una instantánea solo elimina ese registro; la obra actual, el lienzo y las demás instantáneas permanecen.

La restauración actualiza las obras guardadas y el lienzo compartido en todas las ventanas conectadas. Copia los cambios sin guardar y coordínate primero con tus compañeros. Antes de continuar, pide al agente en la conversación original que lea el proyecto actualizado. Las instantáneas no incluyen borradores sin sincronizar. Restaurar conserva el historial del chat y no reinicia tareas antiguas. Consulta [Guardar, recuperar y exportar](../studio-delivery/).

## 6. Qué hacer si un compañero modifica la obra al mismo tiempo

Zhou edita la misma página de inscripción mientras tu borrador sigue sin sincronizar. Conserva tu texto y tus instrucciones y después pide a un agente con acceso a archivos que compare las versiones.

> Hay un conflicto en la página de inscripción. Compara primero mi borrador con la versión guardada en el proyecto.
> Conserva mi botón verde e incorpora la ubicación añadida por Zhou; si hay requisitos distintos para un mismo texto, pregúntame antes de decidir.
> Después de combinar, vuelve a comprobar la página y dime si ya se sincronizó con el proyecto.

Si los archivos cambian después de la comparación, vuelve a compararlos. Tú decides cómo resolver archivos que no se puedan combinar automáticamente o requisitos contradictorios. Tras combinar, espera a que terminen la comprobación y la sincronización.

## 7. Continúa después de una desconexión, una detención o una reconstrucción del sandbox

- **Desconexión entre la página y el servicio**: conserva las ediciones sin sincronizar y mantén la página abierta; recupera la conexión con el servicio original, abre el proyecto y la conversación originales y comprueba su estado antes de continuar.
- **Detención voluntaria de la tarea**: comprueba primero qué contenido se guardó. Detenerla no revierte los resultados ya guardados y una generación iniciada puede seguir consumiendo cuota.
- **Sandbox reconstruido**: el entorno remoto se reconstruyó y la tarea anterior terminó. Los servicios compatibles con recuperación pueden volver a leer las obras guardadas y los archivos de entrada; no se garantiza la recuperación de borradores sin guardar ni de tareas interrumpidas. Comprueba la obra antes de enviar una tarea nueva.
- **Modelo o herramienta no disponible**: comprueba las capacidades del servicio conectado, la sesión de Agent y los permisos de la cuenta; resuelve primero cualquier falta de licencia. Recuperar la conexión no soluciona automáticamente estos problemas.
