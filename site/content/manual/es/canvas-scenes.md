# Escenas y vista previa

La vista previa de escenas y animaciones son capacidades de SceneArtis, no herramientas generales del modo de elementos de negocio de Artis. Utilice el flujo de trabajo a continuación cuando el host integre SceneArtis y exponga sus controles de escena.

## Artis y SceneArtis

El modo regular de Artis se centra en elementos de negocio para la edición directa de la composición. SceneArtis trabaja con escenas de Galacean Effects y puede admitir flujos de trabajo como el cambio de escenas, la visualización de múltiples tamaños de ventana gráfica y la vista previa de animaciones.

## Comprobaciones antes de comenzar

- ¿El producto actual utiliza el modo SceneArtis?
- ¿Proporciona controles para cambiar escenas o tamaños de ventana gráfica?
- ¿Están disponibles los controles de reproducción, pausa o vista previa?
- ¿Puede continuar editando mientras la vista previa está activa?

## Revisar la vista previa

Después de entrar en la vista previa, confirme la escena activa, el tamaño de la ventana gráfica y el estado de reproducción. Compruebe que la animación se completa, que los elementos no se recortan y que los diseños siguen siendo correctos en las distintas variantes de ventana gráfica. Si el contenido no cambia tras cambiar de escena, espere a que finalice el cambio e inspeccione la vista de nuevo.

Si estos controles no están presentes, el host no ha integrado ni expuesto los controles de SceneArtis; esto no indica un fallo del lienzo. Los formatos de archivo de escena y la integración corresponden a la documentación para desarrolladores; consulte las guías de API e integración.

## Si su producto proporciona estos controles

1. Elija una escena de la lista de escenas del host.
2. Seleccione el tamaño de lienzo o la vista que desea inspeccionar.
3. Utilice los controles de reproducción para revisar la animación y observar los cambios en elementos o líneas de tiempo.
4. Detenga la vista previa antes de editar. Si la edición está deshabilitada durante la reproducción, vuelva al modo de edición según se le indique.

Guarde las ediciones actuales antes de cambiar de escena o de tamaño. El producto host define la persistencia del estado de la escena y el comportamiento de cambio.
