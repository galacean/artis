# Espacio de trabajo, servicios y proyectos

Los proyectos se guardan en el servicio conectado. Un servicio local almacena los archivos en tu equipo; uno remoto, en el entorno del operador. Cambiar de servicio cambia los proyectos y agentes visibles. Los proyectos con el mismo nombre en servicios distintos son independientes.

## Conectar el agente local con la página online

[Artis Connect](../artis-connect/) conecta Studio online con tu agente local. Mantén abierto el terminal y reutiliza el directorio de datos al reconectar.

## Reutilizar archivos en una nueva conversación

En el mismo proyecto puedes pedir «Usa el logo de ayer en la cabecera de la página». Los agentes con herramientas de proyecto encuentran materiales y obras guardadas por nombre. Si hay varias versiones, indica el archivo original o referencia la tarjeta del lienzo.

Dos ventanas de la misma conversación comparten espacio de trabajo. Las conversaciones distintas mantienen sus propios borradores y comparten las obras guardadas. Los espacios inactivos pueden detenerse y reiniciarse al acceder a archivos. Los entornos remotos pueden caducar: comprueba que la obra se haya guardado.

## Configuración de servicios y modelos

| Objetivo | Requisito |
| --- | --- |
| Conversar o editar el lienzo | Agente con sesión iniciada o proveedor de API configurado |
| [Crear o editar archivos de página](../studio-file-works/) | Agente con acceso a archivos, como Codex local. API Providers no lee ni escribe archivos del proyecto directamente |
| Generar imágenes, vídeo o audio | Servicio multimedia independiente y un ID de modelo para ese tipo de salida |

Si la lista está vacía, comprueba la clave API, la Base URL y los permisos, o introduce un ID de modelo manualmente. Guarda las claves solo en los ajustes. Si falta un agente local, comprueba que funciona desde el terminal con sesión iniciada y repite la detección. Consulta las [preguntas frecuentes](../faq/).

## Subir archivos del proyecto

Sube hasta 8 archivos a la vez, cada uno de hasta 100 MiB. Subir al lienzo crea tarjetas; referenciarlas en el chat las entrega con el mensaje. Reintenta solo las subidas incompletas. Quitar una tarjeta no elimina inmediatamente el original del proyecto.

PDF, hojas de cálculo, Markdown, texto, modelos y HTML autónomo usan lectores compatibles; otros formatos pueden descargarse. La subida no descomprime ZIP ni recoge archivos vecinos. Entrega páginas con varios archivos como [obras en archivos](../studio-file-works/).

### Ver modelos 3D

Haz doble clic en una tarjeta GLB/glTF; arrastra para girar y desplaza la rueda para ampliar. Con movimiento reducido, la animación empieza pausada. Incluye texturas y búferes que referencie el glTF. Si faltan dependencias o no hay vista previa, aún puedes descargar el original.

### Elegir lector por formato

En Ajustes → Abrir con, definir `.md` como texto sin formato muestra el código en todas las tarjetas Markdown que sigan el valor predeterminado. Extensiones en la misma fila, como `.htm` y `.html`, comparten ajuste. Restablecer todos los valores también afecta a formatos fuera de los resultados de búsqueda.

Las preferencias se sincronizan entre pestañas del mismo origen en el mismo navegador. No modifican los originales, los ajustes de colaboradores ni las imágenes nativas del lienzo.

### Instalar un lector y cambiar una tarjeta

Elige un archivo o URL en Ajustes → Plugins → Instalar plugin. Actívalo para usar el lector en navegadores conectados a este servicio.

Usa Markdown Outline en una de dos tarjetas Markdown y conserva el texto en la otra. Seguir el valor predeterminado quita la elección individual. Desactivar conserva las elecciones; desinstalar las borra.

## Idioma de visualización, tema y notificaciones

El navegador guarda estas preferencias. Los cambios de idioma se sincronizan entre pestañas del mismo origen y conservan borradores, tareas activas y texto existente. Las tareas nuevas usan el idioma de la interfaz salvo que indiques otro para la conversación o el resultado. El árabe cambia la dirección de la interfaz y conserva las coordenadas del lienzo.

Las notificaciones de escritorio requieren permiso del navegador. Ajustes → General también muestra el directorio local de datos del proyecto.

## Crear y gestionar proyectos

Enviar una solicitud desde Inicio crea un proyecto. Si falla una subida, comprueba si ya existe antes de repetirla. Las conversaciones de un proyecto comparten lienzo y materiales. Crea otro proyecto para empezar con un lienzo vacío. Comprueba el nombre antes de eliminarlo.

## Crear Skills del espacio de trabajo

Pide al agente que empaquete reglas de actas o redacción de marca como Skill instalable. Una vez activo, se aplica a todos los usuarios del servicio. Para probarlo en un solo proyecto, proporciona las reglas en la conversación actual. Consulta [Plugins, diapositivas y Skills](../studio-plugins/).

## Editar en varias ventanas

Las ventanas del mismo proyecto comparten el contenido del lienzo. Cada una mantiene selección, ventana gráfica e historial de deshacer propios. Consulta [colaboración entre ventanas](../studio-collaboration/).

Para ejecutar desde el código o desplegar Studio, consulta la [guía de desarrollo](https://github.com/galacean/artis/blob/HEAD/docs/developing.md).
