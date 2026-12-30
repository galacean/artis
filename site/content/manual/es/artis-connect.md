# Conectar tu agente local con Artis Connect

Tras emparejar, Studio puede acceder a proyectos locales e iniciar tareas. Empareja solo sitios de confianza. Los proyectos y archivos se guardan en tu equipo; el agente puede enviar instrucciones y archivos relacionados al servicio de modelos y consumir la cuota de tu cuenta.

## Primera conexión

1. Ejecuta `node -v` y comprueba que sea la versión 24 o superior. Con nvm, puedes ejecutar primero `nvm use 24`. Verifica que el agente tenga la sesión iniciada y funcione en el mismo terminal.
2. Abre Artis App y copia el comando. El sitio oficial usa `npx @galacean/artis-connect` para la versión estable de npm. Conserva `@beta`, `@alpha` o `--app-url` si aparecen, con la dirección completa y las comillas.
3. Elige el lugar de ejecución según la tabla. Mantén abierto el terminal, comprueba el sitio en la nueva pestaña y permite el acceso a la red local cuando lo solicite el navegador.

| Inicio del comando | Dónde ejecutarlo |
| --- | --- |
| `pnpm app:connect` | En la raíz del repositorio Artis. Requiere pnpm 10+. Primero ejecuta `pnpm install --frozen-lockfile`. Los artefactos que falten se compilan automáticamente; no hace falta enlazar globalmente. |
| `npx` | Ejecuta el comando en cualquier carpeta. No hace falta clonar el repositorio ni instalar Artis globalmente. Comprueba el nombre del paquete antes de aceptar la primera descarga de npm. |

Si el proyecto tiene una versión anterior, usa una carpeta vacía o elige la estable con `npx @galacean/artis-connect@latest`. Conserva `--app-url` para tu propio sitio.

### Conexión sin npx · `npx: command not found`

Si `node -v` muestra la versión 24 o posterior y `npm -v` devuelve una versión, sustituye solo el `npx` inicial del comando copiado por `npm exec --`. Para la versión estable oficial, ejecuta el siguiente comando.

```sh
npm exec -- @galacean/artis-connect
```

Conserva el doble guion `--` para que npm pase los argumentos a Connect. Para una versión preliminar o un sitio propio, mantén la etiqueta de versión, `--app-url` y la dirección completa con las comillas.

Si Node.js es antiguo o falta npm, [instala Node.js 24 o posterior](https://nodejs.org/en/download), vuelve a abrir la terminal y ejecuta `node -v` y `npx --version`.

## Verificar con una modificación real

La conversación y el lienzo de la demo se quedan en la página de inicio. El botón de la demo abre Studio para que escribas tu propia petición.

En un proyecto nuevo, adjunta una imagen y pide al agente que la coloque como imagen principal en el lienzo y añada el título «Primavera» en verde. Recarga la página y comprueba que puedes mover la imagen y el título por separado.

Para probar la [confirmación de sustitución](../agent-proposals/), adjunta una imagen y pide: «Sustituye la imagen principal por el archivo adjunto, conservando posición y ángulo». Al aceptar, debe aparecer la nueva imagen sin cambiar el número de capas; al rechazar, debe mantenerse la original.

## Guardar, respaldar y trasladar proyectos

Connect crea la carpeta de datos al iniciarse por primera vez y muestra la ruta en la terminal bajo `Project data directory`. La opción `--data-dir` tiene prioridad sobre `ARTIS_CONNECT_DATA_DIR`. Sin ellas, la CLI usa estas rutas.

- macOS · `~/Library/Application Support/Artis`
- Windows · `%LOCALAPPDATA%\Artis`
- Linux · `$XDG_DATA_HOME/artis`

En Linux se usa `~/.local/share/artis` si no se define `XDG_DATA_HOME`. Borrar la caché de npm conserva los proyectos de la carpeta predeterminada.

Pulsa Ctrl+C en la terminal original y espera a que Connect se detenga. Copia la carpeta de datos completa en un lugar seguro. Para restaurarla, copia el respaldo en una carpeta nueva y añade `--data-dir "/path/to/restored-copy"` al comando original con la ruta real. Conserva el original hasta comprobar los proyectos y sus recursos.

### Si Connect no puede abrir los datos

Cuando reconoce datos de una versión preliminar compatible, Connect muestra la carpeta y el número de proyectos. Escribe `y` para mover los datos a una copia de seguridad junto a la carpeta original. La terminal muestra su ruta. Los proyectos anteriores quedan en la copia. Pulsa Enter o Ctrl+C para cancelar sin mover nada.

Con `--json` o sin terminal interactiva no se crean copias automáticas. Para probar por separado, añade `--data-dir "./artis-new"` y elige una carpeta nueva y vacía. Si la versión es desconocida, busca actualizaciones o usa la versión original. Mantén la copia en privado porque puede contener credenciales.

## Desconectar y reconectar

- **No aparece el proyecto**: comprueba `Project data directory` en el terminal y reutiliza el mismo `--data-dir`. Ctrl+C detiene el servicio y conserva los proyectos guardados.
- **La página no se abre**: usa el enlace de emparejamiento del terminal. Es de un solo uso, caduca a los 5 minutos y no debes compartirlo. La autorización del navegador dura 8 horas por defecto y termina al detener el servicio. Ejecuta otra vez el comando para obtener un enlace nuevo.
- **No aparece el agente**: comprueba la instalación y la sesión y repite la detección en Ajustes → Modelos y proveedores.
