# Editar y organizar una composición

La integración del host define los elementos y herramientas de lienzo disponibles. Los pasos siguientes describen Agent Studio; otros hosts integrados utilizan sus controles expuestos para el mismo flujo de trabajo de selección, edición y revisión.

## Seleccionar y transformar

Haz clic en un elemento para seleccionarlo y, a continuación, arrástralo para moverlo. En Agent Studio, los tiradores de escala y rotación aparecen para los tipos de elemento y estados de herramienta compatibles. La selección múltiple puede transformar los elementos seleccionados en conjunto. Comprueba los límites de la selección antes de arrastrar para que los elementos cercanos no se incluyan de forma involuntaria.

En Agent Studio, al seleccionar texto, una imagen o un marco se muestran controles flotantes específicos del tipo. Los campos numéricos se confirman al confirmar o al perder el foco. Usa el panel de propiedades para realizar cambios precisos en la posición, el tamaño o el contenido y, después, comprueba el lienzo.

## Interactuar dentro de una tarjeta HTML

Haz doble clic en una tarjeta HTML interactiva para usar sus botones, campos y enlaces; haz clic en un espacio vacío del lienzo o en «Salir de la interacción» para volver. Para modificar el contenido web, selecciona la obra y abre «Editar archivos de la obra» desde la barra flotante, o pide a Agent que la modifique.

## Añadir y organizar elementos

En Agent Studio, usa la barra de herramientas izquierda para crear texto o un marco, o abre **Añadir** para subir una imagen, un vídeo o un efecto. Las imágenes y los vídeos locales también se pueden arrastrar al lienzo. Las importaciones se colocan cerca del punto de destino y se seleccionan; los archivos múltiples se desplazan para evitar una superposición exacta. Espera a que los recursos se carguen antes de continuar editando.

Cuando un recurso no se carga, Agent Studio muestra un estado de error en el elemento del lienzo. Comprueba el formato, el archivo y el acceso a la red y, después, vuelve a intentarlo o impórtalo de nuevo según se indique.

## Controles específicos de cada elemento

- **Texto**: Define la fuente, el tamaño, el grosor, la alineación, el color y el contorno. Espera a que se cargue una fuente recién seleccionada antes de comprobar el diseño final.
- **Marcos**: Agent Studio permite alternar entre diseño automático y libre. El ancho y el alto se pueden editar en el diseño libre; las dimensiones no válidas se revierten a sus valores anteriores.
- **Imágenes**: Selecciona una imagen y usa la herramienta de recorte para ajustar sus límites antes de aplicar. La expansión de imágenes requiere un modelo multimedia que admita la expansión; configúralo en los ajustes multimedia antes de usar el control.
- **Contenedores y grupos**: Agent Studio muestra las capas secundarias de un marco, grupo o contenedor de efectos. Contrae los nodos del árbol, alterna la visibilidad o selecciona un elemento secundario. Los elementos secundarios generados en tiempo de ejecución no se pueden seleccionar directamente.

Si falta el control esperado, confirma que el elemento seleccionado admite la acción y comprueba si su servicio o modelo requerido está disponible.

## Copiar y pegar

En Agent Studio, copiar y pegar funcionan cuando el lienzo tiene el foco; las mismas acciones también están disponibles en su menú contextual. Mientras se edita un campo de texto, los atajos de teclado se aplican al texto en lugar de al lienzo. Pegar archivos externos solo admite los tipos de recurso reconocidos por el producto.

## Organizar el diseño y el orden

La alineación y la distribución ayudan a organizar varios elementos de forma coherente; el orden determina qué elementos aparecen delante. La barra de selección múltiple de Agent Studio ofrece agrupación, alineación, distribución y diseño inteligente; las mesas de trabajo, los grupos y los contenedores de animación ofrecen un panel de jerarquía. Comprueba la selección antes de eliminar, agrupar o ajustar varios elementos.

En Agent Studio, haz clic con el botón derecho en los elementos seleccionados para acceder a acciones como copiar, pegar, agrupar, desagrupar, reordenar, enfocar la selección y exportar. Con varios elementos seleccionados, la barra de herramientas flotante proporciona agrupación, alineación, distribución y diseño inteligente. Las acciones no compatibles con la selección actual están deshabilitadas u ocultas.

## Siguiente

Consulta [Vista, historial y atajos](../canvas-viewport/) para el zoom, deshacer y rehacer, o [Escenas y vista previa](../canvas-scenes/) para los límites de SceneArtis.

## Edición directa alternativa y tareas del agente

En Studio, usa una imagen como elemento visual principal y añade texto, marcos u otros elementos por separado. El contenido de mapa de bits no se convierte automáticamente en objetos editables. Selecciona y referencia un objetivo, indica los cambios y las restricciones y, después, continúa la edición directa tras la ejecución.

![Póster generado en el lienzo en inglés](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> Póster generado en el lienzo en inglés

Un cuadro independiente identifica texto editable por separado. Al seleccionar una imagen y abrir Recortar aparecen la cuadrícula, dimensiones y acción de recorte. Revisa el área que conservarás antes de aplicar.

![Cuadrícula, dimensiones y acción de recorte de imagen](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Cuadrícula, dimensiones y acción de recorte de imagen

Las ediciones de diseño y la generación de recursos son operaciones independientes. El recorte no regenera; la expansión requiere capacidades multimedia. Consulta el [tutorial](../studio-quickstart/) y la [reutilización de medios](../studio-media/).
