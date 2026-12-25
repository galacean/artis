# Artis-Entwickler-Fehlerbehebung

Bestätigen Sie zuerst, dass der Instanz-Lebenszyklus gültig ist, und verwenden Sie dann Symptome und Ereignisse, um die fehlerhafte Phase zu lokalisieren. Browser-Ressourcen und Host-Berechtigungen können außerhalb von Artis selbst fehlschlagen.

## Schnellprüfungen

1. Der Container ist eingebunden und hat bei der Konstruktion nicht-null Abmessungen.
2. Importe stammen aus dem Paketstamm `@galacean/artis`.
3. Rufen Sie `run()` / `reproduce()` nicht gleichzeitig auf; warten Sie auf Promises und Command `completion`.
4. Ressourcen-URLs sind cross-origin von der aktuellen Seite aus erreichbar und verwenden gültige Formate und MIME-Typen.
5. Rufen Sie `dispose()` auf und entfernen Sie Host-Listener beim Wechsel von Routen oder beim Unmounten.

## Probleme mit der Containergröße

Artis liest die Container-Abmessungen während der Initialisierung. Ein nicht eingebundener Container, ein nicht layouteter Parent, `display: none` oder eine undefinierte Parent-Höhe können zu null Abmessungen führen.

- Prüfen Sie `container.getBoundingClientRect()` vor der Konstruktion.
- Geben Sie Parent-Elementen explizite Abmessungen; bewerten Sie den Viewport neu, wenn ein ausgeblendetes Panel sichtbar wird.
- Verwenden Sie öffentliche Viewport-APIs, anstatt Player-Interna zu verändern.

## Hängende Ladevorgänge oder fehlgeschlagene Szenenwechsel

Eine Instanz sollte nur einen Lade- oder Wiederherstellungsvorgang gleichzeitig ausführen. Starten Sie kein weiteres `run()` oder `reproduce()`, bevor der vorherige Vorgang abgeschlossen ist. Prüfen Sie beim SceneArtis-Wechsel das Ergebnis von `switchScene()` und die Ereignisse `scene.loaded` / `artis.error`. Fahren Sie nicht mit der Bearbeitung eines unvollständigen Players fort.

## Fehler beim Laden von Bildern, Videos, Schriften oder JSONScene

Verwenden Sie das Netzwerk-Panel des Browsers, um Antwortstatus, CORS nach Weiterleitungen, MIME-Typen, Schriftformat und JSONScene-Referenzen `dataPath` / Ressourcen-Pool zu prüfen. Bewahren Sie die letzte erfolgreiche Version auf, damit ein fehlgeschlagener Zwischenzustand keine Serverdaten überschreibt.

## Ein Command wird abgeschlossen, aber ein Asset schlägt weiterhin fehl

Ein aufgelöstes `completion` garantiert nicht, dass jede Ressource geladen wurde. Beispielsweise behalten gewöhnliche Medienfehler in `item.create` die Resolve-Semantik bei, während ein eingebetteter Frame-Szenenaufbau weiterhin ablehnen kann. Prüfen Sie nach dem Abschluss `failure` / `failures` des Commands. Wenn ein Batch frühzeitig ablehnt, laufen möglicherweise noch andere Ressourcen-Tasks.

Details können `code`, `stage`, `itemId`, `assetType` sowie optionale `status`, `statusText`, `resourceUrl` und `requestUrl` enthalten. Verwenden Sie sie, um HTTP-Fehler, die ursprüngliche Ressource und die tatsächliche Anfrage-URL zu unterscheiden. Leiten Sie den Importerfolg nicht allein aus dem Promise-Zustand ab. Erstellungsfehler lösen ebenfalls `item.errorCreate` aus; siehe [Events](../developer-events/).

## Undo/Redo funktioniert nicht

Persistente Schreibvorgänge müssen über `artis.command.execute()` oder Command-gestützte `artis.operations` erfolgen. Direkte Schreibvorgänge in Store, Player, Items oder Laufzeitobjekte gelangen nicht automatisch in die History. Verwenden Sie den vorhandenen Batch-/Command-Mechanismus für Batch-Aktionen und speichern Sie erst, nachdem asynchrone Ressourcen abgeschlossen sind.

## Probleme mit HTML-Card-Interaktion oder Screenshots

Bestätigen Sie, dass der Card Type registriert ist, der Host die Overlay-Funktionen `pointer-events`, `z-index` oder `transform` nicht überschrieben hat und die Bereinigung bei Rerender und `dispose()` ausgeführt wird. Warten Sie auf das Render-/Capture-Promise, bevor Sie einen Screenshot erstellen. Verschieben Sie interne Overlay-Knoten nicht direkt.

## WebGL-Kontextverlust

Lauschen Sie auf `renderer.contextlost` und `renderer.contextrestored`. Pausieren Sie Player-abhängige Schreibvorgänge während des Verlusts und zeigen Sie einen Wiederherstellungszustand an. Wenn Sie `await artis.recreate()` verwenden, ersetzen Sie die Referenz durch die zurückgegebene Instanz und binden Sie Host-Listener neu. Eine Instanz kann nach `dispose()` nicht wiederverwendet werden.

## Ein reproduzierbares Problem melden

Geben Sie Artis-/Effects-/Gizmo-/Browser-Versionen, Artis- oder SceneArtis-Modus, Container-Abmessungen, Ressourcen-URL-Typ, relevante Ereignisreihenfolge und den letzten erfolgreichen Vorgang an. Fügen Sie ein minimales, bereinigtes `ItemSchema` / JSONScene bei; laden Sie keine vollständigen Geschäfts-Assets oder Zugriffstoken hoch.

## Agent- und Workflow-Integration diagnostizieren

| Symptom | Zuerst prüfen |
| --- | --- |
| Registrierter Command fehlt | `agentCallable`-Metadaten und die Schnittmenge mit registrierten Fähigkeiten |
| Gültiger Vorschlag wird nicht ausgeführt | Host-Bestätigung, Execute-Aufruf und aktuelle Session-Bindung |
| Ausführung wird veraltet | Bearbeitungen während der Bestätigung und gemeinsame Versionsänderungen; Kontext aktualisieren |
| Canvas geändert, aber Agent wartet | Dauerhafter Beleg und Berichterstattung, bevor die Aktion wiederholt wird |
| Medien oder UI nicht verfügbar | Unabhängiger Provider, Fähigkeiten, Autorisierung, Workflow-/Artefakt-Zustand |
| Fragen oder Ergebnisse verschwinden nach Aktualisierung | Persistierte Abfragen, Ereignis-Replay, Continuation/Outbox |

Verwenden Sie die Vorschlag-/Run-Korrelation für die Diagnose ohne Secrets oder sensible Benutzerinhalte. Siehe [Architektur](../developer-ai-native-architecture/) für Grenzen und [Studio-Integration](../developer-studio-integration/) für Anwendungsmodule.
