# Configurar atajos de teclado de Artis

Artis expone `artis.keybinding`, que asigna combinaciones de teclas a Comandos o a controladores personalizados. Los Comandos pueden entrar en el Historial. Los controladores son adecuados para acciones que no son comandos, como deshacer/rehacer y salir del modo de edición, o para acciones que necesitan contexto de ejecución.

## Atajos integrados

El perfil predeterminado es `default`. `Cmd` es independiente de la plataforma: coincide con `metaKey` en macOS y con `ctrlKey` en Windows/Linux.

| Comando | Atajo predeterminado | Acción |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | Deshacer / rehacer |
| `item.delete` | `Delete` | Eliminar los elementos seleccionados |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | Agrupar / desagrupar |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | Alinear |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | Centrar horizontalmente / verticalmente |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | Distribuir horizontalmente / verticalmente |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | Traer al frente / enviar al fondo |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | Avanzar / retroceder una capa |
| `selection.all` | `Cmd+A` | Seleccionar todo |
| `state.exitToMove` | `Esc` | Salir del State actual a Move |
| `text.exit` | `Esc` mientras se edita texto | Salir de la edición de texto |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | Acercar / alejar |
| `viewport.resetZoom` | `Cmd+0` | Restablecer el zoom |
| `viewport.fit` | `Cmd+Shift+0` | Ajustar la vista al viewport |

`Esc` se puede reutilizar en ámbitos mutuamente excluyentes: sale a Move fuera de la edición de texto y sale de la edición de texto mientras se edita. Cuando un textarea/input tiene el foco, se omiten las vinculaciones de `global` y solo se permiten las vinculaciones de `editing`.

## Registrar y gestionar vinculaciones

Registre un `commandId` o un `handler`:

```ts
artis.keybinding.register({
  id: 'vendor.panRight',
  combo: { key: 'arrowright', alt: true },
  commandId: 'viewport.move',
  args: { deltaX: 16, deltaY: 0 },
})

artis.keybinding.register({
  id: 'vendor.save',
  combo: { key: 's', ctrl: true },
  handler: () => saveCurrentScene(),
  label: 'Save',
})

artis.keybinding.setKey('item.delete', { key: 'x', ctrl: true })
artis.keybinding.disable('item.delete')
artis.keybinding.enable('item.delete')
artis.keybinding.unregister('vendor.save')
```

Seleccionar un comando integrado habilita el autocompletado y la comprobación de tipos para su `args`. Omita `args` cuando el comando acepte un objeto vacío. Use `KeyBindingSpec<'viewport.move'>` para conservar los tipos de parámetros del comando al declarar una vinculación por separado.

Anular el registro de una vinculación integrada la deshabilita en lugar de eliminarla; las vinculaciones personalizadas se eliminan. `getAll()` lee las vinculaciones del perfil activo. `on()` se suscribe a los cambios de registro, de teclas, de estado de habilitación y de perfil, y devuelve una función para cancelar la suscripción.

## Conflictos y perfiles

- `register` / `setKey` lanza `DuplicateComboError` cuando otro ID usa la misma combinación en el mismo ámbito.
- Distintos ámbitos pueden reutilizar una combinación para estados mutuamente excluyentes, como Escape.
- No existe una anulación de `force`; anule el registro o cambie primero el propietario actual.
- Use `saveProfile(id)`, `switchProfile(id)` y `deleteProfile(id)` para perfiles personalizados. El perfil `default` no se puede eliminar.

Las anulaciones de teclas y los estados deshabilitados se almacenan en localStorage; el perfil activo se almacena por separado. Los entornos sin localStorage, incluidos el modo de privacidad o SSR, recurren al almacenamiento en memoria. Los controladores y los ID de comando no se conservan; `pauseAll()` solo existe en tiempo de ejecución. `artis.keybinding` usa actualmente `LocalStorageKeyBindingStore` y no tiene ningún punto público de inyección de almacén personalizado.

Los eventos de teclado provienen del `Control` en tiempo de ejecución. Una vinculación coincidente acepta el evento para que no se despache también a los Gizmos; un evento no coincidente sigue la ruta original (por ejemplo, espacio para desplazar).

Consulte la [referencia de la API de Artis](../../api/artis/) para ver los tipos completos de `KeyBindingStore` y de vinculación.
