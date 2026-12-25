# Preguntas frecuentes

Encuentre una respuesta por flujo de trabajo. Los pasos de esta página describen Agent Studio; los hosts integrados exponen las herramientas y ajustes definidos por su integración.

## Lienzo y edición

### ¿Por qué algunas herramientas no están disponibles?

En Agent Studio, las herramientas están disponibles una vez que el lienzo se carga y según la selección actual. Borre la selección o elija un elemento que admita la acción, y compruebe si un agente está aplicando una operación en el lienzo. Los hosts integrados muestran solo sus herramientas configuradas.

### Perdí contenido después de hacer zoom. ¿Qué debo hacer?

En Agent Studio, use **Ajustar lienzo** para ver la composición general o seleccione un elemento y use **Enfocar selección**. Elija un nivel de zoom en el menú superior del lienzo. Los hosts integrados colocan los controles según su propia interfaz.

### ¿Por qué deshacer no restauró el estado que esperaba?

Deshacer revierte las operaciones registradas en el historial de edición. En Agent Studio, las tareas de generación y la carga de recursos externos no se registran como comandos únicos de edición del lienzo; los hosts integrados definen su propio alcance del historial. Compruebe el lienzo actual antes de deshacer repetidamente para evitar revertir cambios no relacionados.

### Una imagen o un video importado no apareció. ¿Qué debo hacer?

Confirme que el formato sea compatible, que el archivo sea accesible y que el lienzo esté desbloqueado. Espere a que el recurso se cargue; si aun así falla, seleccione el archivo de nuevo y compruebe los límites del producto.

## Colaboración con el agente

### El agente respondió, pero el lienzo no cambió. ¿Es lo esperado?

Sí. Una conversación normal no modifica el lienzo. Las propuestas deben pasar la validación; las operaciones válidas que no requieren confirmación se ejecutan automáticamente, mientras que las demás esperan a Aplicar o Rechazar. Un artefacto generado no se monta automáticamente.

### ¿Por qué una sugerencia indica que el lienzo ha cambiado?

Cuando la revisión del lienzo cambia después de crear una propuesta, la propuesta queda obsoleta y no se puede aplicar. Compruebe el lienzo actual y pida al agente que cree una propuesta a partir de su estado más reciente.

### ¿Por qué una operación requiere confirmación?

La propuesta enumera los objetivos de las eliminaciones, los reemplazos y los cambios masivos. Compruebe cada objetivo y el impacto, y luego siga la confirmación del producto. Rechace la propuesta si tiene dudas.

### ¿Por qué el lienzo está bloqueado mientras el agente trabaja?

Agent Studio bloquea los controles de edición en la ventana actual mientras aplica operaciones en el lienzo. Espere a que termine e inspeccione el resultado. Otras ventanas colaborativas aún pueden editar, y las confirmaciones de propuestas tienen una verificación de versión independiente. Tras un fallo, inspeccione cualquier cambio parcial antes de continuar. Los hosts integrados definen su propio comportamiento de bloqueo.

## Espacio de trabajo y generación

### ¿Cómo cambio el idioma o el tema?

Abra **Ajustes → General**, elija un idioma de visualización y un tema, o siga el sistema. El idioma sigue al navegador de forma predeterminada. El cambio conserva los borradores y las tareas en ejecución sin traducir los mensajes ni las ilustraciones existentes. Consulte [Ajustes del espacio de trabajo](../studio-workspace/#idioma-de-visualización-tema-y-notificaciones).

### ¿Por qué no puedo enviar un mensaje?

Compruebe la conexión con el servicio y confirme que el Agent seleccionado esté disponible. Si utiliza API Providers, verifique la API key, la dirección del servicio y el modelo.

### ¿Qué agente puede editar archivos del proyecto?

Elige un agente con acceso a archivos, como Codex local o un agente remoto con espacio de trabajo. Comprueba la sesión y los permisos de ejecución. API Providers puede ayudar en el chat y el lienzo sin leer ni escribir tus archivos directamente.

### ¿Por qué desapareció mi proyecto al conectar otro servicio?

Cada servicio guarda sus propios proyectos. Comprueba la dirección y vuelve al servicio original. Si usaste un `--data-dir` personalizado, reutilízalo. Crear otro proyecto con el mismo nombre deja los datos antiguos en el servicio anterior. Para migrar, usa el método del operador.

### ¿Por qué el lienzo sigue mostrando contenido antiguo después de generar un archivo?

Seleccione la obra y abra «Información de la obra» desde la barra flotante para consultar la sincronización y los diagnósticos. El lienzo puede mostrar todavía la última versión guardada; espere a que aparezca «Sincronizado con el proyecto y el lienzo» antes de comprobar el resultado. Si la nueva obra no aparece o el estado del espacio de trabajo no está disponible, pida al Agent de la conversación original que lo revise y repare; ante conflictos, conserve y combine el borrador. Consulte [Ejemplo de página para un evento](../studio-file-works/).

### ¿Puedo conectar Artis en línea con un solo comando npx?

Si la página de vinculación muestra `npx`, copie el comando completo. Si muestra `pnpm app:connect`, ejecútelo desde la raíz del repositorio de Artis con las dependencias instaladas. Ninguna de las dos opciones requiere instalar el CLI globalmente. Consulte la [guía de conexión de Artis Connect](../artis-connect/).

### ¿Por qué no hay ningún modelo disponible después de configurar un proveedor?

Compruebe la clave de API, la URL base y si la cuenta puede listar modelos. Si un proveedor predefinido no puede descubrir modelos, introduzca un ID de modelo personalizado cuando los ajustes lo permitan. Espere al estado guardado antes de enviar una tarea.

### ¿Por qué la generación de imagen, video o audio no está disponible?

Los servicios multimedia se configuran por separado del servicio del agente. Compruebe el proveedor multimedia, el modelo y la compatibilidad con el tipo de salida solicitado, y luego espere a que se guarden los ajustes antes de reintentar.

### ¿Por qué un artefacto de interfaz generado no apareció en el lienzo?

La generación y la vinculación son pasos independientes. Previsualice el artefacto y luego elija añadirlo o cambiar a la revisión prevista. Espere al estado de vinculado antes de suponer que el lienzo cambió.

### ¿Qué debo hacer si se interrumpe una conversación o una tarea de diseño de interfaz?

Compruebe primero la conexión con el servicio local. Recupere una conversación desde su historial o vuelva a conectar el control. Un borrador de diseño de interfaz sin terminar se puede reanudar o abandonar.

## Guardado y exportación

### ¿Cómo confirmo que se guardan las ediciones de varias ventanas?

Las ediciones del lienzo en el mismo proyecto se fusionan mediante sincronización. Compruebe el recuento de usuarios en línea y el estado de guardado del encabezado. Si la colaboración se está reconectando o el guardado falla, mantenga la ventana abierta, compruebe el servicio local y espere a que se recupere. Evite cerrar o actualizar antes de que termine la sincronización. Consulte [Colaboración en el lienzo entre ventanas](../studio-collaboration/).

### ¿Por qué falló la confirmación de una propuesta del agente después de que otra ventana editara el lienzo?

Las ediciones manuales se pueden fusionar, pero las propuestas del agente aún verifican la versión y el contenido en el momento de la confirmación. Si el lienzo compartido cambia después de crear una propuesta, sincronice e inspeccione el resultado actual, y luego pida al agente que genere una nueva propuesta.

### ¿Por qué falta mi selección en las opciones de exportación?

El diálogo de exportación enumera los formatos compatibles según el tipo de elemento. Los artefactos de interfaz sin terminar y los sistemas de diseño no son exportaciones de selección del lienzo. Compruebe los grupos de elementos del diálogo y confirme la selección.

### ¿Qué debo hacer si falla la exportación?

Compruebe que el contenido y el formato seleccionados sean compatibles, que las dimensiones requeridas estén completas y que haya leído el error del diálogo. Los efectos y los prototipos deben terminar de generarse antes de exportarlos.

Si el problema persiste, registre la versión del producto, los pasos de reproducción y el error de la interfaz, y luego comuníquese con el equipo de soporte del producto host.

## Requisitos, versiones y uso

### ¿Por qué algunos cambios no tienen un botón Aplicar?

Studio ejecuta automáticamente las operaciones válidas que no requieren confirmación. Solicite explícitamente una conversación sin ediciones cuando sea necesario. Las operaciones que requieren confirmación, como la eliminación o el reemplazo, esperan una decisión. Consulte [propuestas](../agent-proposals/).

### ¿Por qué añadir un artefacto después de confirmar los requisitos?

Los requisitos autorizan la generación, la confirmación en el lienzo revisa ediciones específicas, y añadir o cambiar un artefacto selecciona la salida que se usa en el lienzo. Son decisiones independientes; consulte [consulta](../studio-creative/).

### ¿Dónde genero un sistema de diseño?

Pregunte al agente general y complete la consulta y la confirmación, y luego seleccione el resultado de los sistemas del proyecto en una tarea de interfaz posterior. Las salidas de los atajos son solo de prototipo o visuales. Consulte [sistemas de diseño](../studio-ui-design/).

### ¿Por qué el uso es parcial o desconocido?

Algunos servicios de modelos o multimedia no informan estadísticas completas. Desconocido no es cero ni un importe de facturación exacto. Detener o deshacer ediciones del lienzo no retira una generación de pago aceptada.

### ¿Mi producto debe adoptar todo Studio?

No. Use Artis por sí solo, o añada el Agent SDK público y su servicio de modelos. Studio completo es otra ruta de referencia. Consulte la [descripción general para desarrolladores](../developer-overview/).
