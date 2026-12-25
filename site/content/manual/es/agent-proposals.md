# Revisar y aplicar sugerencias

Una propuesta contiene una o más operaciones de lienzo. Agent Studio ejecuta automáticamente las propuestas válidas que no requieren confirmación. Las operaciones que requieren confirmación esperan a Aplicar o Rechazar. Los hosts integrados pueden usar otra política.

## Revisar una sugerencia

Comprueba los destinos, los cambios esperados y el alcance. La fila de estado de la propuesta de Studio muestra el estado de validación/ejecución y la intención; las confirmaciones pendientes también muestran el riesgo y las acciones. Los hosts integrados presentan sus propios detalles. La validación no es el éxito de la ejecución: comprueba el estado final y el lienzo.

Las propuestas que requieren confirmación muestran una tarjeta para aplicar o rechazar, y la decisión corresponde al usuario.

## Entender el estado de la propuesta

| Estado de la interfaz | Significado | Qué hacer |
| --- | --- | --- |
| Validando | El producto está comprobando las operaciones y los destinos | Espera a la validación; no vuelvas a enviar |
| Se puede aplicar / requiere confirmación | La validación se superó; sigue una ejecución automática o una decisión del usuario | Espera, o revisa los destinos, el alcance y el riesgo antes de confirmar |
| Aplicando | La operación se ha enviado al lienzo | Espera a que termine y evita editar simultáneamente |
| Aplicado | El lienzo informa de que la operación se completó | Inspecciona el resultado antes de continuar |
| Lienzo modificado | La propuesta se basa en un estado obsoleto | Revisa el lienzo actual y solicita una nueva propuesta |
| No compatible | El host o la selección actual no pueden realizar esta operación | Cambia el destino o usa una acción manual del producto |
| Fallido | Falló la ejecución o la sincronización del resultado | Comprueba el error y el lienzo actual antes de reintentar |

## Aplicar o rechazar

Para una confirmación pendiente, elige Aplicar si coincide con tu intención, o Rechazar y describe el cambio necesario. Espera a Aplicado e inspecciona el lienzo. Confirmar requisitos creativos o previsualizar un artefacto de interfaz es un paso independiente y no aplica esta propuesta.

Rechazar aparece solo para confirmación explícita. Las operaciones válidas sin ese requisito se ejecutan automáticamente; esperar un botón no impedirá la ejecución. Para debatir primero, solicita sugerencias sin modificación. Tras la ejecución, inspecciona el resultado y usa la función de deshacer del lienzo compatible o solicita una revisión.

## Si una operación falla

Si una propuesta falla o solo se completan algunos cambios, lee primero el error de la interfaz y el estado. Comprueba el lienzo actual antes de decidir si reintentar, dividir la tarea o solicitar una nueva sugerencia. Evita repetir una operación mientras su estado no esté claro.

Reintentar envío y Reintentar sincronización recuperan la notificación y la persistencia del resultado; no significan regenerar. El cambio en el lienzo puede existir ya mientras la notificación está pendiente. Inspecciona el estado y usa el control de recuperación en lugar de reenviar la modificación para sustituir la notificación de resultado faltante.

Para los cambios en el lienzo que ocurren después de crear una propuesta, consulta [Cambios en el lienzo y confirmación](../agent-safety/).
