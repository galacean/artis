# Artis und Canvas-Interaktionen erweitern

Bevorzugen Sie die Komposition öffentlicher Artis-Namespaces. Ändern Sie nicht Store, Player, `GizmoManager.activeGizmos` oder die interne Verdrahtung. Stellen Sie Erweiterungs-IDs das Geschäfts-Namespace voran, etwa `vendor.review.set`, um Kollisionen mit integrierten Commands, States, Gizmos und Configs zu vermeiden.

## Einen Erweiterungspunkt wählen

| Anforderung | Erweiterungspunkt | History |
| --- | --- | --- |
| Geschäfts-Metadaten an einem Element speichern | `item.updateExtension` Command | Rückgängig machbar |
| Eine rückgängig machbare Geschäftsaktion hinzufügen | `artis.command.registerCommand` | Durch den Command definiert |
| Lokale Bilder, Videos oder Effects importieren | `ArtisOptions.assetImportProvider` + `asset.import` | Rückgängig machbar |
| Einen HTML-Card-Typ hinzufügen | `artis.htmlCard.registry.register` | Durch Card-Edit-Commands definiert |
| Einen Tool-State oder eine Canvas-Interaktion hinzufügen | `artis.states` + `artis.gizmos` | State kann History isolieren |
| Ein Tastaturkürzel hinzufügen | `artis.keybinding.register` | Hängt vom gebundenen Command ab |
| Ein nicht entladbares Erweiterungs-Bundle verwalten | Host-Lebenszyklus oder `PluginSystem<Artis>` | Durch die Erweiterung definiert |
| Das Erscheinungsbild integrierter Tools ändern | `ArtisOptions.gizmoConfigs` | Nein |

Erweitern Sie `ArtisItemMap` und rufen Sie vor `run()` die Methode `item.registerItemAdapter()` auf, um neue Elementtypen mit dem bestehenden Befehls- und Verlaufsablauf einzubinden.

### Vererbungsvertrag für Editoren

Leite einen eigenen Editor von `BaseArtis` ab und implementiere `createStore()` und `createInstance()`. Ein eigener `BaseStore` implementiert `items` und `unbind()`. Verwende bei direkter Nutzung von `Artis` oder `SceneArtis` die öffentlichen Erweiterungspunkte.

Verwende den `run()`-Ablauf der Basisklasse. Konstruktions-Hooks laufen innerhalb von `super()`, bevor die Felder der abgeleiteten Klasse initialisiert sind. Erzeuge für jede Instanz eigene State-Objekte und rufe beim Überschreiben von `prepareGizmo()` oder `onReady()` die jeweilige `super`-Methode auf.

Für `recreate()` erzeugt `createInstance()` dieselbe Variante und installiert ihre Instanzerweiterungen erneut. Sichere Bearbeitungen vor der Freigabe mit `captureRecreationInitializer()`. Gib eigene Ressourcen in `disposeVariantResources()` frei und liefere das Promise der Bereinigung zurück.

## Metadaten und Commands

`ItemSchema.extension` speichert JSON-sichere Geschäftsdaten, die keine Render-Eigenschaft sind. Verwenden Sie den integrierten Command, wenn die Änderung in die History eingehen, eine Datensynchronisierung auslösen und in SceneArtis-JSON zurückgeschrieben werden soll:

```ts
const command = artis.command.execute('item.updateExtension', {
  itemId: 'title',
  extension: { 'vendor.review': { status: 'approved' } },
  mode: 'merge',
})
await command.completion
```

`merge` führt Felder der ersten Ebene zusammen; `replace` ersetzt das gesamte Erweiterungsobjekt. Speichern Sie keine DOM-Knoten, Funktionen, zirkulären Referenzen, Player-Items oder großen Binärobjekte. `operations.setItemExtension()` und `deleteItemExtensions()` schreiben direkt und erzeugen keine History-Einträge.

Ein benutzerdefinierter Command sollte seinen Snapshot vor der Ausführung erfassen und `execute()`, `undo()` und `redo()` implementieren. Umschließen Sie die Ausführung mit einer typisierten Geschäftsfunktion: Die Parameterannotation einer benutzerdefinierten Factory schränkt beliebige String-Command-IDs an anderen Aufrufstellen nicht ein. Vermeiden Sie das Überschreiben integrierter IDs. Benutzerdefinierte Commands werden standardmäßig in Diagnose-Traces aufgezeichnet; setzen Sie `recordable: false` für interne technische Commands. `cancelBatch()` bricht nur die History-Aggregation ab; es macht ausgeführte untergeordnete Commands nicht rückgängig.

## Lokale Assets importieren

Lokale `File`-Importe erfordern während der Konstruktion ein `assetImportProvider`:

```ts
const provider: ArtisAssetImportProvider = {
  async uploadAsset ({ kind, file, signal }) {
    const form = new FormData()
    form.append('kind', kind)
    form.append('file', file)
    const response = await fetch('/api/assets', { method: 'POST', body: form, signal })
    if (!response.ok) throw new Error(`upload failed: ${response.status}`)
    return await response.json() as { url: string }
  },
  async prepareEffect ({ file }) {
    return { file, warnings: [] }
  },
}
```

Übergeben Sie `signal` an Netzwerkanfragen, damit Abbruch oder Instanzentsorgung die E/A abbrechen können. Geben Sie eine nicht leere persistente URL zurück; persistieren Sie keine temporäre URL, die nur in der aktuellen Seite gültig ist. Die Effect-Vorbereitung kann eine Ersatzdatei, Abmessungen und Warnungen zurückgeben.

## HTML-Cards

Card-Typen ordnen ein persistiertes `cardType` dem Laufzeit-HTML zu und müssen registriert werden, bevor das entsprechende Card-Item erstellt wird. Die Inhaltsmodi sind `inline`, `dom` und mehrdateiiges `document`. Wenden Sie Aktualisierungen mit `artis.htmlCard.patch()` an; rufen Sie `refresh()` auf, wenn kein Patch-Handler verfügbar ist. Validieren Sie das vereinbarte `source` bei iframe-Nachrichten. Sandboxen Sie nicht vertrauenswürdiges HTML und bereinigen Sie es, bevor Sie es in das DOM einfügen.

Bevor Sie einen Card-Typ abmelden, stellen Sie sicher, dass keine Instanz dieses Typs mehr auf dem Canvas verbleibt, und rufen Sie dann `artis.htmlCard.registry.unregister(type)` auf.

## States und Gizmos

Fügen Sie eigene `BaseState`-Instanzen mit `options.states` hinzu und wählen Sie die anfängliche State-ID mit `defaultState`. State-IDs müssen eindeutig sein. `Artis` stellt die integrierten Werkzeuge `imageCut`, `imageExpand`, `imageMask` und `imageTextEdit` bereit.

State verwaltet den Tool-Lebenszyklus; Gizmo übernimmt Zeichnen, Hit-Testing und Eingabe. Eine einfache Erweiterung kann atomar eine State- und eine Gizmo-Factory registrieren:

```ts
const registration = artis.states.registerBundle({
  gizmos: [['vendor.review-guide', ({ owner }) => new ReviewGuideGizmo(owner)]],
  states: [new BaseState('vendor.review', 'Review', {
    gizmos: ['vendor.review-guide'],
  })],
})

artis.states.activate('vendor.review')
// Leave the bundle's State before disposing the registration.
artis.states.activate('move')
registration.dispose()
```

`registerBundle()` wird zurückgerollt, wenn ein Registrierungsschritt fehlschlägt. Verwenden Sie `replace()` explizit für eine vorhandene ID; verwenden Sie keine lebenszyklusgebundenen Gizmo-Instanzen wieder. Komplexe Tools können `BaseState` erweitern und `onEnter/onExit/onSuspend/onResume` implementieren; verwenden Sie `push()/pop()` für temporäre Überschreibungen. Siehe die [Artis API](../../api/artis/) für die Reihenfolge von State/Gizmo, den Tool-Lebenszyklus und Unterschiede zu SceneArtis.

## Plugin-Lebenszyklus

Komponieren Sie Produkt-Plugins auf der Host-Seite. Plugins können Abhängigkeiten deklarieren und `activate/deactivate` implementieren; deaktivieren Sie sie, bevor Sie Artis entsorgen. Erweitern Sie `BaseArtis` nur, wenn Sie eine neue Datenquellen-Variante implementieren und die vollständigen Verträge für Renderer, Item, State, Gizmo, Events, Wiederherstellung und Entsorgung einhalten.

Siehe [Tastaturkürzel](../developer-keybindings/), [GizmoConfig](../developer-gizmo-config/) und [Events](../developer-events/) für verwandte Integrationsdetails.

## Implementierungshinweise

### Benutzerdefinierte Commands

Für integrierte Command-IDs prüft `registerCommand()` die Argumente der Factory und den konkreten Rückgabetyp gegen `CommandRegistry`. Für benutzerdefinierte IDs annotieren Sie die Factory mit `(args: Args) => ...` oder `CommandFactory<Args, Result>`.

Ein benutzerdefinierter Command sollte seinen Snapshot vor der Ausführung erfassen und `execute()`, `undo()` und `redo()` implementieren. Umschließen Sie die Ausführung nach der Registrierung mit einer typisierten Geschäftsfunktion:

```ts
type SetReviewArgs = { itemId: string; reviewed: boolean }

function setReviewed (artis: Artis, args: SetReviewArgs): Command {
  return artis.command.execute('vendor.review.set', args)
}
```

Die Parameterannotation einer benutzerdefinierten Factory schränkt beliebige String-Command-IDs an anderen Aufrufstellen nicht ein. Überschreiben Sie keine integrierten IDs. Benutzerdefinierte Commands werden standardmäßig in Diagnose-Traces aufgezeichnet; setzen Sie `recordable: false` für interne technische Commands. `cancelBatch()` bricht nur die History-Aggregation ab und macht ausgeführte untergeordnete Commands nicht rückgängig.

### Asset-Import

Übergeben Sie beim Hochladen einer lokalen Datei `signal` an Netzwerkanfragen, damit Abbruch oder Instanzentsorgung die E/A abbrechen können. Geben Sie eine nicht leere persistente URL zurück; persistieren Sie keine seitengebundene temporäre URL als Geschäfts-Asset. Die Effect-Vorbereitung kann eine Ersatzdatei, Abmessungen und Warnungen zurückgeben. Starten Sie Importe über `asset.import` und warten Sie auf den Abschluss:

```ts
const command = artis.command.execute('asset.import', {
  kind: 'image',
  source: { type: 'file', file },
  select: true,
})
await command.completion
```

### State- und Gizmo-Lebenszyklus

State-Übergänge bauen den vollständigen Ziel-Gizmo-Graphen auf, bevor sie die Exit-Hooks des alten States und die Enter-Hooks des neuen States festschreiben. Bei einem Fehler bleiben der alte State und die Gizmos verwendbar. Setzen Sie `isolated = true`, damit Bestätigungs-/Abbruch-Tools ihre eigene History-Sitzung erhalten.

Verwenden Sie `GizmoTool`, wenn Gizmos Instanzen, Konstruktionsabhängigkeiten oder einen dynamischen Tool-Graphen gemeinsam nutzen müssen. Bevorzugen Sie Registrierungsgraphen für gewöhnliche Erweiterungen, da sie einfacher zu komponieren, zu inspizieren und atomar zu entladen sind. Wenn ein Gizmo einen Pointer erfasst hat, wird die Laufzeitzerstörung des alten Satzes verzögert, bis die Eingabesequenz abgeschlossen ist.

## Erweiterungs-Commands für einen Agenten bereitstellen

Artis-Registrierung und Agenten-Autorisierung sind getrennt. Registrieren Sie einen ausführbaren, rückgängig machbaren Command und stellen Sie dann die Richtlinie über `createArtisCanvasBridge`'s `agentCommandMetadata` bereit. Eine Factory allein gewährt keine Agentenberechtigung, und Produktions-SDK-Code liest keine Skill-Dateien.

| Metadatenfeld | Host-Definition |
| --- | --- |
| `agentCallable` | Ob der Agent ihn aufrufen darf |
| `risk` / `requiresConfirmation` | Risiko- und Bestätigungsrichtlinie, die das Modell nicht abschwächen kann |
| `changesDocument` | Ob die Ausführung das Dokument verändert |
| `argsSchema` | Validierung externer Argumente |
| `resolveTargetIds` | Jedes Lese-/Schreibziel, einschließlich verschachtelter und Eltern-/Kind-Referenzen |

Discovery und Ausführung schneiden Metadaten mit registrierten Commands und wenden Ziel-, Sperr-, Nur-Lese- und Ressourcenprüfungen an. Verwenden Sie Geschäftspräfixe für Namen, leiten Sie jedoch keine Berechtigungen oder Schreibvorgänge aus diesen Präfixen ab. Siehe [Canvas Bridge](../canvas-agent/) und das [Host-Beispiel](../developer-agent-integration/).
