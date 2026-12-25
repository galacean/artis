# Conectar tu agente local con Artis Connect

Tras emparejar, Studio puede acceder a proyectos locales e iniciar tareas. Empareja solo sitios de confianza. Los proyectos y archivos se guardan en tu equipo; el agente puede enviar instrucciones y archivos relacionados al servicio de modelos y consumir la cuota de tu cuenta.

## Primera conexión

1. Ejecuta `node -v` y comprueba que sea la versión 24 o superior. Con nvm, puedes ejecutar primero `nvm use 24`. Verifica que el agente tenga la sesión iniciada y funcione en el mismo terminal.
2. Abre Artis App en el sitio y copia el comando. Conserva la dirección completa y las comillas tras `--app-url`. La dirección incluye la ruta de despliegue y el puerto.
3. Elige el lugar de ejecución según la tabla. Mantén abierto el terminal, comprueba el sitio en la nueva pestaña y permite el acceso a la red local cuando lo solicite el navegador.

| Inicio del comando | Dónde ejecutarlo |
| --- | --- |
| `pnpm app:connect` | En la raíz del repositorio Artis. Requiere pnpm 10+. Primero ejecuta `pnpm install --frozen-lockfile`. Los artefactos que falten se compilan automáticamente; no hace falta enlazar globalmente. |
| `npx` | Ejecuta el comando completo en cualquier directorio. npx obtiene la versión publicada indicada por el sitio; no necesitas descargar el código fuente. |

La misma compilación usa el mismo inicio de comando en la vista local y en HTTPS. Al reconectar, cópialo de nuevo desde la página de emparejamiento actual. Si usaste `--data-dir`, añade al final el argumento con el directorio original.

## Verificar con una modificación real

La conversación y el lienzo de la demo se quedan en la página de inicio. El botón de la demo abre Studio para que escribas tu propia petición.

En un proyecto nuevo, adjunta una imagen y pide al agente que la coloque como imagen principal en el lienzo y añada el título «Primavera» en verde. Recarga la página y comprueba que puedes mover la imagen y el título por separado.

Para probar la [confirmación de sustitución](../agent-proposals/), adjunta una imagen y pide: «Sustituye la imagen principal por el archivo adjunto, conservando posición y ángulo». Al aceptar, debe aparecer la nueva imagen sin cambiar el número de capas; al rechazar, debe mantenerse la original.

## Desconectar y reconectar

- **No aparece el proyecto**: comprueba `Project data directory` en el terminal y reutiliza el mismo `--data-dir`. Ctrl+C detiene el servicio y conserva los proyectos guardados.
- **La página no se abre**: usa el enlace de emparejamiento del terminal. Es de un solo uso, caduca a los 5 minutos y no debes compartirlo. La autorización del navegador dura 8 horas por defecto y termina al detener el servicio. Ejecuta otra vez el comando para obtener un enlace nuevo.
- **No aparece el agente**: comprueba la instalación y la sesión y repite la detección en Ajustes → Modelos y proveedores.
