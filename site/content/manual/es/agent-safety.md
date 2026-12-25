# Cambios en el lienzo y confirmación

Una propuesta está vinculada a la revisión del lienzo utilizada para crearla. Cuando esa revisión cambia, la propuesta queda obsoleta y debe recrearse a partir del lienzo más reciente para evitar sobrescribir ediciones más nuevas.

## Propuestas tras cambios en el lienzo

Si usted u otra operación edita el lienzo después de crear una propuesta, inspeccione el resultado actual. Si la interfaz indica que la propuesta está obsoleta o que la revisión del lienzo ya no coincide, no vuelva a aplicar la propuesta antigua. Solicite al agente que cree una nueva sugerencia a partir del lienzo actual.

La revisión del lienzo protege las ediciones más nuevas de ser sobrescritas por una propuesta anterior. Cuando vea un estado de lienzo modificado, confirme qué ediciones ya están presentes y, a continuación, solicite de nuevo el cambio restante. No omita la comprobación de revisión ni fuerce la ejecución de una propuesta antigua.

## Operaciones de alto riesgo

Eliminar quita los elementos de destino, reemplazar sobrescribe el contenido de destino y los cambios masivos se aplican a varios elementos. Compruebe los destinos y el impacto de la operación y, después, siga el aviso de confirmación del host. Si tiene dudas, rechace la propuesta o reduzca su alcance.

Para los cambios difíciles de revertir, solicite propuestas más pequeñas e inspeccione el lienzo después de cada una. Si una confirmación enumera varios destinos, compruebe cada uno antes de decidir.

## Mientras el agente está trabajando

Agent Studio bloquea los controles de edición en la ventana actual mientras aplica operaciones del lienzo. Otras ventanas colaborativas aún pueden cambiar el lienzo del proyecto. Las confirmaciones de propuestas comprueban la versión y el contenido compartidos del lienzo; si cambian, sincronice e inspeccione el resultado antes de solicitar una nueva propuesta. Espere a que finalice la ejecución antes de volver a editar y compruebe si hay cambios parciales tras un fallo. Los hosts integrados definen su propia política de bloqueo.

Agent Studio conserva los mensajes y la actividad mientras se ejecuta una tarea. Bloquea el cambio de proyecto o de conversación mientras el agente espera el resultado de un comando del lienzo o aplica una propuesta. Finalice o detenga la ejecución, luego cambie e inspeccione el lienzo.

## Los requisitos y la confirmación del lienzo tienen alcances separados

La confirmación de requisitos abarca el plan de generación; no autoriza ediciones arbitrarias del lienzo. Las operaciones del lienzo tienen su propia política y requisitos de confirmación. Los artefactos generados aún pueden requerir una inserción explícita o un cambio de versión. Consulte [Consulta creativa y confirmación](../studio-creative/).

El producto host establece los permisos y los niveles de riesgo; el texto de un agente no puede sustituir la confirmación del producto. Para la integración de desarrolladores, consulte [Integración de Canvas Bridge](../canvas-agent/).
