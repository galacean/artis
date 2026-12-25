# Tutorial: De una idea a un entregable

Crea un cartel editable y un prototipo de inscripción para el taller creativo Luma. Para entregar el código fuente de una página web que se pueda seguir modificando, consulta [Ejemplo de obras de archivos](../studio-file-works/).

## 1. Preparar el espacio de trabajo

El modelo de conversación y el servicio de imágenes del [espacio de trabajo](../studio-workspace/) se configuran por separado. Si no tienes un servicio de imágenes, puedes practicar con una imagen local. Introduce la API key únicamente en los ajustes.

## 2. Crear un proyecto y discutir una dirección

Primero pide a Agent que confirme la dirección del diseño.

```text
为 Luma 创作工作坊设计一张竖版活动海报。
主题是“把灵感变成作品”，面向初次尝试 AI 创作的人。
先讨论视觉方向，用问题卡确认缺少的关键需求，再生成素材。
标题和说明文字需要在画布上单独编辑。
```

La imagen principal, el título y la descripción deben ser tres elementos independientes. Una vez que el texto está dibujado en un mapa de bits, no se puede editar por separado como capa de texto.

## 3. Completar y confirmar los requisitos

Por ejemplo, solicita una imagen principal vertical y luminosa, sin texto y con espacio arriba para el título. Antes de generar, revisa la cantidad y el texto que debe conservarse. Agent puede ejecutar directamente si los requisitos están claros; si quieres [revisar el plan](../studio-creative/) primero, indícalo en la solicitud.

![Tarjeta de preguntas con imágenes, respuestas propias y confirmación](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Tarjeta de preguntas con imágenes, respuestas propias y confirmación

## 4. Construir una composición editable

Después de generar, revisa la tarjeta del recurso y el lienzo. Si la imagen principal ya aparece en el lienzo, no la añadas de nuevo; si aún no aparece, arrástrala al lienzo. La generación, la incorporación al lienzo y el guardado son tres estados distintos.

Coloca el título y la descripción encima de la imagen principal. Si la imagen tapa el texto, comprueba el [orden de las capas](../canvas-editing/).

![Tarjeta de resultado de imagen y acciones siguientes](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Tarjeta de resultado de imagen y acciones siguientes

![Póster generado en el lienzo en inglés](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/cWnDTaEKoTAAAAAAQWAAAAgADuimAQFr/original)

> Póster generado en el lienzo en inglés

Un cuadro de selección y una barra de texto propios indican texto editable por separado; la imagen principal sigue siendo un mapa de bits. Revisa capas y legibilidad antes de exportar.

Envía el título como referencia a Agent y delimita los cambios.

```text
把引用的标题向上移动一点，并提高字号。
保持主图、背景和说明文字不变。
```

Los cambios que no requieren confirmación se aplican automáticamente. Cuando sea necesario [revisar](../agent-proposals/), comprueba que la propuesta solo afecte al título.

Recorte una imagen desde su barra de herramientas de selección. La expansión requiere un servicio de imágenes compatible; revise primero la capacidad configurada y el área de expansión. Deshacer una edición del lienzo no deshace una solicitud de generación enviada. Consulte [Generación y reutilización de medios](../studio-media/).

## 5. Comprobar la sincronización y exportar el póster

Varias ventanas comparten el contenido del lienzo, pero cada una mantiene su propia selección, zoom e historial de deshacer.

Compruebe el estado de guardado de la barra de título antes de cerrar o actualizar. Si la reconexión o el guardado fallan, mantenga la página abierta y resuelva el problema; actualizar no puede preservar las ediciones no sincronizadas.

Seleccione el contenido del entregable y abra Exportar selección. Elija un formato de imagen y dimensiones; exporte las imágenes por separado o juntas según corresponda. Abra la descarga para comprobar la claridad y la composición. Guardar preserva el estado editable del proyecto; exportar crea un archivo de entrega. Consulte [Guardar, recuperar y exportar](../studio-delivery/).

## 6. Crear un prototipo de registro de eventos

Inicie una nueva conversación en el mismo proyecto y discuta los requisitos con el agente general:

```text
为 Luma 创作工作坊制作桌面端报名页面，包含活动介绍、课程安排和报名表单。
先确认设计方向与图片策略，再生成交互原型。
表单仅用于演示，不连接真实报名服务。
```

Las preferencias de diseño de UI permiten especificar el dispositivo y la especificación de diseño. La vista predeterminada es 1440×900 para escritorio y 390×844 para móvil.

Previsualiza el diseño y las interacciones y comprueba si el artefacto ya está en el lienzo. Para otro diseño, referencia el prototipo, describe los cambios y elige actualizar el original o crear una alternativa. Comprueba nombres y menús de versión. Previsualizar una versión histórica no cambia la montada en el lienzo.

![Controles de UI Design para prototipo, escritorio y sistema de diseño](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pDSETYLJ5NsAAAAAQEAAAAgADuimAQFr/original)

> Controles de UI Design para prototipo, escritorio y sistema de diseño

![Sistemas de diseño integrados y vista de Artis Standard](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/IRFTT6K0SykAAAAAQJAAAAgADuimAQFr/original)

> Sistemas de diseño integrados y vista de Artis Standard

![Prototipo de inscripción mostrado en el lienzo](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PhOBSpMHDV4AAAAAQXAAAAgADuimAQFr/original)

> Prototipo de inscripción mostrado en el lienzo

![Tarjeta del artefacto con v1 y Añadido al lienzo](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/idcUQKXBJtUAAAAAQHAAAAgADuimAQFr/original)

> Tarjeta del artefacto con v1 y Añadido al lienzo

Exporte HTML o ZIP y compruebe la página descomprimida y los recursos. Las interacciones de demostración no implican un backend de negocio conectado. Consulte [Prototipos de UI, visuales y sistemas de diseño](../studio-ui-design/) para los otros tipos de salida.

![Opciones de prototipo HTML en Exportar selección](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> Opciones de prototipo HTML en Exportar selección

Continúe con la [consulta creativa](../studio-creative/) o las [ventanas múltiples](../studio-collaboration/), o consulte las [preguntas frecuentes](../faq/).
