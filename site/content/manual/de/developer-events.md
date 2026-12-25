# Artis-Ereignisse und Host-Integration

Artis-Ereignisse auf oberster Ebene folgen der Namenskonvention `<domain>.<action>`. `BaseArtisEvents` wird von Artis und SceneArtis gemeinsam genutzt; reguläres Artis stellt zusätzlich Ereignisse zum Bearbeitungs-State bereit. Vollständige Payload-Typen finden Sie in der [Artis-API](../../api/artis/).

## Abonnieren und Bereinigen

Abonnieren Sie vor `run()`, wenn Sie die Initialisierung oder das Laden beobachten möchten. Übergeben Sie dieselbe Funktionsreferenz an `on()` und `off()`. Entfernen Sie beim Unmounten die Host-Listener, bevor Sie `dispose()` aufrufen. Die Instanz bereinigt ihre eigenen Abonnements; der Host muss zusätzlich Closures, Timer und Persistenzwarteschlangen leeren.

```ts
import type { Artis, ArtisEvents } from '@galacean/artis'

export function bindEditorEvents (artis: Artis): () => void {
  const onSelection = (ids: ArtisEvents['selection.change'][0]): void => {
    updateSelectionPanel(ids)
  }
  const onReady = (): void => hideEditorLoading()

  artis.on('selection.change', onSelection)
  artis.on('artis.ready', onReady)
  return () => {
    artis.off('selection.change', onSelection)
    artis.off('artis.ready', onReady)
  }
}
```

`artis.init` wird synchron während der Konstruktion ausgelöst, bevor Aufrufer normalerweise die Instanz erhalten. Verwenden Sie `artis.ready` für die Anwendungsinitialisierung.

## Persistenz und lokale UI

`scene.datachange` wird nach der Befehlssynchronisierung, asynchronen Ressourcenaktualisierungen und Undo/Redo ausgelöst. Es kann während des Ziehens häufig ausgelöst werden. Das Ereignis liefert `ArtisData`. Wie der Bearbeitungszustand gespeichert wird, beschreibt der [Datenleitfaden](../developer-data/).

Entprellen, drosseln oder schreiben Sie nach Version, anstatt für jedes Ereignis eine Netzwerkanfrage zu senden. Trennen Sie lokale UI-Aktualisierungen von der vollständigen Persistenz: Verwenden Sie `item.propertychange` für Eigenschaftsbereiche, `selection.change` / `selection.preselectchange` für Auswahl und Hover sowie `view.transform` für Zoom und Translation.

## Verlauf, Fehler und WebGL-Wiederherstellung

`history.change` meldet Ausführen, Rückgängigmachen, Wiederholen und andere Verlaufsänderungen. Die Payloads für `item.dragstart`, `item.drag` und `item.dragend` sind Interaktionstyp-Strings, keine Item-IDs; fragen Sie Auswahl-APIs für ausgewählte Elemente ab.

`artis.error` stellt einen tatsächlichen Fehler dar und enthält einen Diagnose-Snapshot. `artis.warning` bedeutet, dass die Laufzeit beeinträchtigt wurde und weiterlief; behandeln Sie beide nicht mit derselben Fehlerrichtlinie. `renderer.contextlost` und `renderer.contextrestored` melden die WebGL-Wiederherstellung; das wiederhergestellte Ereignis kann Synchronisierungsfehler enthalten. Wenn die Konstruktoroption `contextRecovery` aktiviert ist, eignen sich ihre Callbacks für die Wiederherstellungsorchestrierung, während Renderer-Ereignisse auf oberster Ebene für UI-Aktualisierungen geeignet sind.

| Ereignis | Payload | Zweck |
| --- | --- | --- |
| `artis.ready` | Keine | Die Instanz ist interaktiv. Das Ereignis wird ausgelöst, bevor das Promise von `run()` erfüllt ist. |
| `scene.loaded` | Keine | Player-Szene geladen; kann bei Szenenwechseln von SceneArtis wiederholt ausgelöst werden |
| `scene.datachange` | `ArtisData` | Bearbeitete Daten geändert |
| `selection.change` | `string[]` | Geschäfts-Element-IDs ausgewählt |
| `selection.preselectchange` | `string \| undefined` | Hover-Vorauswahl geändert |
| `item.propertychange` | `{ id, propertyKeys }` | Geändertes Element und Felder |
| `history.change` | `HistoryOperation` | Verlaufsstatus geändert |
| `renderer.contextlost` | Keine | WebGL-Kontext verloren |
| `renderer.contextrestored` | `{ syncFailures: string[] }` | Kontextwiederherstellung und Synchronisierungsergebnis |
| `artis.error` / `artis.warning` | Diagnosedaten | Fehler und behebbare Probleme getrennt behandeln |
| `font.loadfailed` | `FontLoadFailedEventInfo` | Wiederherstellung, nachdem alle Schriftladeversuche fehlgeschlagen sind |

`item.errorCreate` gilt nur für Ressourcenfehler während der Elementerstellung. Der Fehlerstatus wird gesetzt und das Laden bleibt aktiv, wenn es ausgelöst wird. Der Fehlerstatus ist nur zur Laufzeit vorhanden und wird nicht im Schema gespeichert; benutzerdefinierter Fehlertext wird gespeichert. Bevor Sie einen Schrift-Fallback anwenden, prüfen Sie, ob das Element noch existiert und die Schriftwerte unverändert sind. Verwenden Sie denselben Befehl, damit ein verspäteter Fallback eine spätere Benutzerbearbeitung nicht überschreiben kann.

`item.errorCreate` und `font.loadfailed` können optionalen HTTP-Status und Ressourcen-URLs enthalten. Befehle stellen außerdem `failure` / `failures` (`CommandFailureInfo`) mit Phase, Klassifizierung, Element und Anforderungskontext bereit. Gewöhnliche Medienfehler lehnen `completion` nicht unbedingt ab; prüfen Sie die Diagnose, bevor Sie persistieren oder Erfolg melden. Siehe [Fehlerbehandlung bei Ressourcen](../developer-troubleshooting/).

## Nur-Artis-Ereignisse

Reguläres Artis stellt außerdem State- und Bildbearbeitungsereignisse bereit:

| Ereignis | Payload | Zweck |
| --- | --- | --- |
| `state.change` | `previousState, currentState, source` | Bearbeitungs-State geändert |
| `image-cut.change` | `{ box: Box2 }` | Pixelgrenzen des Bildzuschnitts geändert |
| `image-expand.change` | `{ box: Box2 }` | Pixelgrenzen der Bilderweiterung geändert |

`source` ist Host-Kontext, der an `states.activate/push/pop` übergeben wird. Der anfängliche State wird während der Konstruktion aktiviert, sodass externe Konsumenten normalerweise nur spätere Übergänge erhalten.

SceneArtis leitet diese State-Ereignisse auf oberster Ebene nicht weiter. Abonnieren Sie den öffentlichen `StateManager` nur, wenn Sie erweiterte State/Gizmo-Erweiterungen implementieren:

```ts
artis.states.on('stateChange', onStateChange)
return () => artis.states.off('stateChange', onStateChange)
```

Wiedergabe, Stoppen und schreibgeschützter Szenenwechsel können ebenfalls StateManager-Ereignisse auslösen. Die vollständige Ereignisform finden Sie in der [Artis-API](../../api/artis/).

## Wiederherstellung nach fehlgeschlagenem Schriftladen

`fontLoadMaxAttempts` ist standardmäßig auf drei Versuche eingestellt, einschließlich der ersten Anforderung. `font.loadfailed` wird erst ausgelöst, nachdem alle Versuche fehlgeschlagen sind. Nachdem Sie eine Fallback-URL aufgelöst haben, führen Sie denselben Schriftbefehl aus und warten Sie auf dessen `completion`:

```ts
artis.on('font.loadfailed', async info => {
  const item = artis.item.getArtisItem(info.itemId)
  if (item?.type !== ArtisItemType.TEXT ||
      item.property.fontFamily !== info.fontFamily ||
      item.property.fontUrl !== info.fontUrl) return

  const fontUrl = await resolveFallbackFont(info)
  const current = artis.item.getArtisItem(info.itemId)
  if (current?.type !== ArtisItemType.TEXT ||
      current.property.fontFamily !== info.fontFamily ||
      current.property.fontUrl !== info.fontUrl) return

  const command = artis.command.execute('item.setFontFamily', {
    itemId: info.itemId,
    fontFamily: info.fontFamily,
    fontUrl,
  })
  await command.completion
})
```

Prüfen Sie das Element und die Schriftwerte erneut, bevor Sie einen asynchronen Fallback anwenden, damit eine verspätete Antwort eine spätere Bearbeitung nicht überschreiben kann. Widerrufen Sie eine `blob:`-URL nicht, solange Undo/Redo sie noch referenzieren könnte.

## Ereignisse auf anderen Objekten

Diese sind keine Artis-Ereignisse auf oberster Ebene:

- Fortschritts- und Abschlussereignisse auf `artis.operations.exporter`.
- StateManager `stateChange`, `transitionError` und Registry-Ereignisse auf `artis.states`.
- `activate/deactivate`-Callbacks von einem benutzerdefinierten `PluginSystem`.
- Native DOM-, Effects Player- und benutzerdefinierte Gizmo-Ereignisse.

## Unterschiede zwischen Artis und SceneArtis

Reguläres Artis leitet `state.change`, `image-cut.change` und `image-expand.change` weiter. SceneArtis leitet diese Ereignisse auf oberster Ebene nicht weiter; erweiterte State/Gizmo-Erweiterungen können `sceneArtis.states` abonnieren. Bevorzugen Sie die öffentlichen Namespaces und gemeinsamen Ereignisse für Wiedergabe, Szenenladen und Datenänderungen.

Siehe [Erweiterungen und Interaktionen](../developer-extensions/) für Tastaturbelegungen und State/Command-Integration sowie die [Artis-API](../../api/artis/) für vollständige Ereignistypen.

## Ereignisse mit dem Agent-Kontext verbinden

Canvas-Ereignisse lösen Host-Kontext und Speicherwarteschlangen aus; Bridge `subscribe()` stellt normalisierte Änderungen bereit. Lesen Sie vor einer Aufgabe einen frischen Snapshot und verarbeiten Sie anschließend die zugehörige Bestätigung. Auswahl-/Ansichtsereignisse begründen kein Speichern, und jedes Ereignis sollte keine neue Modellaufgabe starten.

Brechen Sie beim Unmounten laufende Host-Anfragen ab, heben Sie Abonnements auf, entsorgen Sie die Bridge und entsorgen Sie anschließend Artis. Binden Sie nach der Neukonstruktion erneut und verhindern Sie, dass alte Antworten den neuen Canvas erreichen. Siehe [Agent-Integration](../developer-agent-integration/).
