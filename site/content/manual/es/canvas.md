# Conceptos y modos del lienzo

Artis proporciona un lienzo interactivo en el navegador para productos creativos. Úsalo para organizar elementos y revisar ediciones. Agent Studio proporciona los controles descritos en este manual; los hosts integrados definen sus propias barras de herramientas, paneles de propiedades, controles de guardado y opciones de exportación. Identifica el modo y las herramientas que expone tu producto antes de seguir [Editar y organizar una composición](../canvas-editing/).

## Lienzo, viewport y elementos

- El **lienzo** es el área donde se organiza y edita el contenido creativo.
- La **vista** determina qué parte del lienzo es visible y a qué escala; el zoom y el desplazamiento cambian la forma de verlo.
- Los **elementos** son objetos editables como texto, imágenes, vídeo, animaciones y contenedores. Sus tipos y propiedades dependen del modo actual y del producto anfitrión.

## Tipos de elemento comunes

- **Texto**: Títulos, descripciones y otros textos. Agent Studio proporciona controles de fuente, tamaño, grosor, alineación, color y contorno; los hosts integrados definen sus propias propiedades de texto.
- **Imágenes y vídeo**: Elementos de lienzo independientes que se pueden posicionar. Agent Studio admite el recorte de imágenes y exporta los elementos de lienzo compatibles; los hosts integrados definen su propio alcance de importación, edición y exportación.
- **Marcos, grupos y tarjetas**: Organizan elementos o contienen artefactos como prototipos y sistemas de diseño. Algunas acciones aparecen solo en un menú contextual.
- **Efectos**: Contenido de Galacean Effects con un comportamiento de vista previa y exportación distinto del de las imágenes estáticas. Agent Studio previsualiza efectos y exporta un único efecto como JSON.

Tras seleccionar un elemento, la barra de herramientas cambia según su tipo y el número de elementos seleccionados. Si una acción no está disponible, comprueba que el lienzo esté listo, que la selección admita la acción y que Agent no lo haya bloqueado temporalmente.

## Imágenes GIF

Los recursos de imagen de Artis admiten la decodificación y reproducción de GIF en el lienzo, a la vez que siguen siendo elementos de imagen para la maquetación. La reproducción sigue los retrasos de fotograma y los metadatos de bucle. Las capturas de pantalla estáticas y las exportaciones en PNG, JPEG o WebP no conservan la animación. En Studio puedes añadir el archivo a la conversación; que Agent pueda leerlo o interpretar la imagen depende de su acceso a archivos y sus capacidades visuales. Consulta [Adjuntos y referencias a elementos del lienzo](../studio-chat/).

## Artis y SceneArtis

- **Artis** trabaja con datos de elementos de negocio y es adecuado para experiencias de edición como carteles, pizarras, tarjetas y composiciones de recursos.
- **SceneArtis** trabaja con datos de escena de Galacean Effects y puede admitir varias escenas, tamaños de viewport y vistas previas de animación.

Artis y SceneArtis son modos de lienzo independientes. Un producto integrado selecciona su modo y las herramientas expuestas durante la integración. Las funciones de escena y animación de SceneArtis no son controles generales del modo de elementos de negocio de Artis.

| Tipo de contenido | Modo | Confirmar |
| --- | --- | --- |
| Una composición formada por texto, imágenes y elementos de negocio | Artis | El host expone los tipos de elemento y las propiedades de edición que necesitas |
| Una escena de Galacean Effects existente | SceneArtis | Los controles de escena, viewport y reproducción están disponibles |

Esta tabla explica los modos; no significa que los usuarios puedan cambiar de modo en tiempo de ejecución en todos los hosts.

## Galacean Effects y Artis

Galacean Effects proporciona el renderizado en tiempo real y el entorno de ejecución de escenas subyacentes. Artis construye sobre ello las capacidades de edición de elementos, selección, viewport e historial orientadas al creador. Los creadores editan a través de la interfaz del producto host. Para obtener detalles sobre los datos de escena o la integración, consulta la [referencia para desarrolladores](../canvas-agent/) y la documentación de la API.

![Capas del entorno de ejecución del lienzo](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/L0n1QZmxf9kAAAAAQCAAAAgADuimAQFr/original)

> Capas del entorno de ejecución del lienzo

## Uso del lienzo en Agent Studio

El lienzo de Agent Studio se sitúa junto a la conversación del agente en un espacio de trabajo de proyecto. Una vez que el lienzo está listo:

1. Usa **Seleccionar** en la barra de herramientas izquierda para elegir un elemento; cambia a **Mano** para mover el viewport.
2. Usa las herramientas de la izquierda para crear un marco o texto, o abre **Añadir** para subir una imagen, un vídeo o un efecto.
3. Selecciona un elemento para usar su barra de herramientas flotante o su menú contextual y editarlo, agruparlo, reordenarlo, añadirlo al chat o exportarlo.
4. Usa los controles superiores para deshacer, rehacer, hacer zoom, ajustar el lienzo, enfocar la selección o ejecutar la maquetación automática.

Algunas acciones aparecen solo para elementos o selecciones específicos. El lienzo se bloquea temporalmente mientras un agente aplica una propuesta; espera a que termine e inspecciona el resultado antes de continuar.

## Leer a continuación

- [Editar y organizar una composición](../canvas-editing/)
- [Viewport, historial y atajos](../canvas-viewport/)
- [Escenas y vista previa](../canvas-scenes/)
