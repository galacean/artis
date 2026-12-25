# Ventana gráfica, historial y atajos

Los controles de la ventana gráfica cambian cómo ves el lienzo; no modifican directamente los elementos. El historial de edición permite deshacer o rehacer los cambios registrados por el producto.

## Desplazamiento y zoom

Usa los controles de zoom para ampliar o reducir el lienzo y desplázate para ver otra área. **Ajustar lienzo** muestra la composición general; **Enfocar selección** trae los elementos seleccionados a la vista. En Agent Studio, el menú de zoom superior ofrece 50%, 100%, 150% y 200%, y los botones más/menos ajustan el zoom en un 5%. Los hosts integrados colocan estos controles según su propia interfaz. El zoom cambia la ventana gráfica, no las dimensiones de los elementos; el desplazamiento mueve el área visualizada.

Si no encuentras un elemento, usa primero **Ajustar lienzo**. Para inspeccionar solo la selección actual, elige **Enfocar selección**. Restablecer el zoom no mueve ni elimina elementos.

## Deshacer y rehacer

Deshacer y rehacer invierten o restauran comandos registrados en el historial de edición. En Agent Studio, las tareas generadas y la carga de recursos externos no se registran como comandos únicos deshacibles del lienzo. Los hosts integrados definen su propio alcance del historial. Revisa el lienzo antes de deshacer repetidamente para evitar revertir cambios no relacionados.

En Agent Studio, usa los botones de deshacer/rehacer superiores o sus atajos. Aplicar una propuesta del agente modifica el lienzo. Si el resultado no es el esperado, inspecciona el lienzo y deshaz la operación correspondiente antes de solicitar otro cambio.

En ventanas que colaboran en el mismo proyecto, deshacer rastrea los cambios iniciados en la ventana actual. Las ediciones de otra ventana no entran directamente en su pila de deshacer; el resultado de deshacer se sincroniza con el lienzo compartido. La selección, el desplazamiento y el zoom permanecen locales. Consulta [Colaboración en el lienzo entre ventanas](../studio-collaboration/).

## Atajos

Los atajos forman parte de la interacción con el lienzo de Artis. Los valores predeterminados comunes incluyen:

| Acción | macOS | Windows |
| --- | --- | --- |
| Deshacer | Cmd+Z | Ctrl+Z |
| Rehacer | Cmd+Shift+Z | Ctrl+Shift+Z |
| Eliminar selección | Delete | Delete |
| Agrupar / desagrupar | Cmd+G / Cmd+Shift+G | Ctrl+G / Ctrl+Shift+G |
| Seleccionar todo | Cmd+A | Ctrl+A |
| Acercar / alejar | Cmd+= / Cmd+- | Ctrl+= / Ctrl+- |
| Restablecer zoom | Cmd+0 | Ctrl+0 |
| Ajustar ventana gráfica | Cmd+Shift+0 | Ctrl+Shift+0 |
| Salir del estado de edición actual | Esc | Esc |

Agent Studio usa `Cmd` en macOS y `Ctrl` en Windows. Los hosts integrados pueden cambiar o deshabilitar los valores predeterminados; sigue los atajos que muestre el producto.

En Agent Studio, `V` selecciona la herramienta Selección, `H` selecciona la herramienta Mano y `Esc` sale del estado de edición actual. Cuando un campo de entrada tiene el foco, sus atajos de edición de texto tienen prioridad. Los hosts integrados muestran los atajos reasignados en la interfaz.

## Protecciones de edición

Revisa la selección antes de eliminar o hacer cambios masivos. Agent Studio bloquea los controles de edición en la ventana actual mientras aplica operaciones del lienzo; espera a que termine e inspecciona el resultado antes de continuar. Los hosts integrados definen su propio comportamiento de bloqueo.
