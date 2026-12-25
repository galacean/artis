# Artis-Tastaturkürzel konfigurieren

Artis stellt `artis.keybinding` bereit, das Tastenkombinationen Commands oder benutzerdefinierten Handlern zuordnet. Commands können in die History eingehen. Handler eignen sich für Nicht-Command-Aktionen wie Rückgängig/Wiederholen und das Verlassen des Bearbeitungsmodus oder für Aktionen, die Laufzeitkontext benötigen.

## Integrierte Tastaturkürzel

Das Standardprofil ist `default`. `Cmd` ist plattformunabhängig: Es entspricht `metaKey` unter macOS und `ctrlKey` unter Windows/Linux.

| Command | Standard-Tastaturkürzel | Aktion |
| --- | --- | --- |
| `edit.undo` / `edit.redo` | `Cmd+Z` / `Cmd+Shift+Z` | Rückgängig / Wiederholen |
| `item.delete` | `Delete` | Ausgewählte Elemente löschen |
| `item.group` / `item.ungroup` | `Cmd+G` / `Cmd+Shift+G` | Gruppieren / Gruppierung aufheben |
| `align.left/right/top/bottom` | `Cmd+Shift+L/R/T/B` | Ausrichten |
| `align.centerH` / `align.centerV` | `Cmd+Shift+E` / `Cmd+Shift+V` | Horizontal / vertikal zentrieren |
| `distribute.h` / `distribute.v` | `Cmd+Shift+H` / `Cmd+Shift+Alt+V` | Horizontal / vertikal verteilen |
| `order.bringFront` / `order.sendBack` | `Cmd+Shift+]` / `Cmd+Shift+[` | In den Vordergrund / in den Hintergrund |
| `order.forward` / `order.backward` | `Cmd+]` / `Cmd+[` | Eine Ebene nach vorne / nach hinten verschieben |
| `selection.all` | `Cmd+A` | Alles auswählen |
| `state.exitToMove` | `Esc` | Den aktuellen State für Move verlassen |
| `text.exit` | `Esc` während der Textbearbeitung | Textbearbeitung beenden |
| `viewport.zoomIn` / `zoomOut` | `Cmd+=` / `Cmd+-` | Vergrößern / verkleinern |
| `viewport.resetZoom` | `Cmd+0` | Zoom zurücksetzen |
| `viewport.fit` | `Cmd+Shift+0` | Ansichtsfenster einpassen |

`Esc` kann in sich gegenseitig ausschließenden Geltungsbereichen wiederverwendet werden: Außerhalb der Textbearbeitung wird zu Move gewechselt, während der Textbearbeitung wird die Textbearbeitung beendet. Wenn ein textarea/input fokussiert ist, werden `global`-Bindungen übersprungen und nur `editing`-Bindungen zugelassen.

## Bindungen registrieren und verwalten

Registrieren Sie entweder ein `commandId` oder ein `handler`:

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

Die Auswahl eines integrierten Commands ermöglicht Vervollständigung und Typprüfung für dessen `args`. Lassen Sie `args` weg, wenn der Command ein leeres Objekt akzeptiert. Verwenden Sie `KeyBindingSpec<'viewport.move'>`, um die Parametertypen des Commands beizubehalten, wenn eine Bindung separat deklariert wird.

Das Aufheben der Registrierung einer integrierten Bindung deaktiviert sie, anstatt sie zu löschen; benutzerdefinierte Bindungen werden entfernt. `getAll()` liest Bindungen für das aktive Profil. `on()` abonniert Registrierung, Tastenänderungen, Aktivierungszustand und Profiländerungen und gibt eine Abmeldefunktion zurück.

## Konflikte und Profile

- `register` / `setKey` löst `DuplicateComboError` aus, wenn eine andere ID dieselbe Kombination im selben Geltungsbereich verwendet.
- Verschiedene Geltungsbereiche können eine Kombination für sich gegenseitig ausschließende Zustände wie Escape wiederverwenden.
- Es gibt keine `force`-Überschreibung; heben Sie zuerst die Registrierung des aktuellen Inhabers auf oder ändern Sie ihn.
- Verwenden Sie `saveProfile(id)`, `switchProfile(id)` und `deleteProfile(id)` für benutzerdefinierte Profile. Das Profil `default` kann nicht gelöscht werden.

Tastenüberschreibungen und Deaktivierungszustände werden in localStorage gespeichert; das aktive Profil wird separat gespeichert. Umgebungen ohne localStorage, einschließlich Privatmodus oder SSR, fallen auf In-Memory-Speicherung zurück. Handler und Command-IDs werden nicht persistiert; `pauseAll()` ist nur zur Laufzeit verfügbar. `artis.keybinding` verwendet derzeit `LocalStorageKeyBindingStore` und bietet keinen öffentlichen Injektionspunkt für benutzerdefinierte Speicher.

Tastaturereignisse stammen aus dem Laufzeit-`Control`. Eine passende Bindung akzeptiert das Ereignis, sodass es nicht zusätzlich an Gizmos weitergeleitet wird; ein nicht passendes Ereignis folgt dem ursprünglichen Pfad (zum Beispiel Leertaste zum Verschieben der Ansicht).

Siehe die [Artis-API-Referenz](../../api/artis/) für vollständige `KeyBindingStore`- und Bindungstypen.
