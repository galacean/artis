# Datenverträge, Architektur und Laufzeitanforderungen

Artis vereint Geschäftsdaten, Command/History, zustandsbasierte Canvas-Interaktionen, Player-Projektion und Szenenexport in einer Instanz. Der Host verantwortet UI, Berechtigungen, Uploads und Netzwerkpersistenz; Artis gewährleistet Konsistenz innerhalb einer Bearbeitungssitzung. Schreibgeschützte States und Wiedergabe sind Interaktionsbeschränkungen, keine serverseitige Autorisierung.

## Artis- und SceneArtis-Quellen der Wahrheit

| Modus | Erste Eingabe | Bearbeitungsquelle der Wahrheit | Persistenzausgabe |
| --- | --- | --- | --- |
| `Artis` | `ArtisRunInput` | `items` / `ruler` | `artis.item.getItemSchemas(undefined, true)` + `artis.operations.rulerData` |
| `SceneArtis` | `JSONScene`, URL oder mehrere Quellen | `JSONScene` + `items` / `ruler` | `exportSnapshot()` |

Artis eignet sich für Produkte, die ein Element-Array besitzen. SceneArtis eignet sich für wiederverwendete Effects-Ausgaben, mehrere Szenen und Größenvarianten. Beide Modi verwenden Commands, um History und Laufzeitsynchronisation aufrechtzuerhalten; JSONScene, Store und Player dürfen nicht gemeinsam direkt mutiert werden.

## IDs und Schreibgrenzen

Artis kennt geschäftliche Item-IDs, Effects-Laufzeit-Item-IDs und Szenen-IDs. Öffentliche Selektion, Events, Command-Argumente und Item-APIs verwenden geschäftliche IDs; Player-IDs sind Laufzeitzuordnungen und sollten nicht persistiert werden. Szenen-IDs unterstützen `activeSceneId`, Szenenwechsel und Export nach Szene; Array-Indizes sind nur für den aktuellen Snapshot gültig.

Änderungen, die Undo, Redo und Persistenz erfordern, müssen über Commands geleitet werden:

```ts
const command = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [280, 180] },
})
await command.completion
```

Direkte Schreibzugriffe auf Store, Player oder Objekteigenschaften gelangen nicht automatisch in die History. Warten Sie auf `completion`, bevor Sie asynchrone Ressourcenänderungen auf dem Server festschreiben.

## Events und Persistenz

- Verwenden Sie `scene.datachange`, um Persistenz auszulösen, aber entprellen, drosseln oder führen Sie sie nach Version zusammen, da sie während des Ziehens und bei asynchronen Ressourcenaktualisierungen häufig ausgelöst werden kann.
- Verwenden Sie `item.propertychange` für die lokale Aktualisierung des Eigenschaften-Panels und `selection.change` für die Auswahl-UI.
- `SceneArtis`: Die Nutzlast von `scene.datachange` ist `ArtisData`. Speichern Sie den Bearbeitungszustand einschließlich Linealen mit `exportSnapshot()` und stellen Sie ihn mit `reproduce()` wieder her. `exportScene*()` exportiert Wiedergabe-JSON ohne Lineale.
- `exportScene*()` gibt eine isolierte Kopie zurück; deren Änderung mutiert nicht den internen Store.

## Gemeinsame Canvas-Grenze von Agent Studio

Agent Studio verwendet auf Anwendungsebene ein Yjs-Dokument, um Fenster desselben Projekts zu synchronisieren, wobei die Persistenz vom Daemon übernommen wird. Eine Browser-Bindung projiziert gemeinsame Items in Artis; Viewport, Selektion und Render-Caches bleiben lokal. Undo verfolgt Änderungen, die im aktuellen Fenster initiiert wurden.

Der Daemon speichert Canvas-Dokumente, Versionen und bedingte Commit-Belege in `app.sqlite`. Die Datenbank verwendet Schema 1 und erfasst die Quelle von Projekt- und Konversationstiteln. Verwenden Sie ein separates `ARTIS_AGENT_DATA_DIR` für die Entwicklungsverifikation; siehe die [Daemon-Referenz](https://github.com/galacean/artis/blob/HEAD/apps/daemon/README.md) für Deployment- und Speicherdetails.

Dies ist eine Agent-Studio-Integration, keine automatische Multiplayer-Unterstützung in Artis oder der öffentlichen Canvas Bridge. Benutzerdefinierte Hosts implementieren weiterhin Transport, Persistenz, Berechtigungen und History-Richtlinien. Agent-Studio-Proposal-Commits prüfen die gespeicherte Version und den Content-Hash; das Zusammenführen manueller Bearbeitungen umgeht die Proposal-Validierung nicht.

## Lebenszyklus und Systemgrenzen

Die Kompositionswurzel `BaseArtis` setzt Item, Command, History, State, Gizmo, Selection, View, Preferences und optionale Features zusammen. Der Effects Player ist eine Laufzeitprojektion. SceneArtis synchronisiert Bearbeitungen nach Commands und Undo/Redo zurück in die JSONScene. Die Freigabe gibt den Player, Gizmos, DOM-Listener, Subscriptions und GPU-Ressourcen frei; eine Instanz kann nach `dispose()` nicht wiederverwendet werden.

Geschäftliche Erweiterungen sollten von APIs der Paketwurzel abhängen, nicht von Store, Renderer, Player-Adaptern oder interner Verdrahtung. Siehe die [Artis-API](../../api/artis/) für öffentliche Typen und Member.

## Browser- und Ressourcenanforderungen

Artis erfordert moderne ES-Module, DOM, Canvas und WebGL. Montieren Sie den Container mit nicht-null Abmessungen vor der Konstruktion; bewerten Sie das Layout neu, wenn ein verborgener Container sichtbar wird. Browser-Richtlinien oder Treiber können die Erstellung oder Wiederherstellung des WebGL-Kontexts verhindern.

Remote-Bilder, Videos, Schriftarten und JSONScene-Ressourcen müssen die CORS- und MIME-Anforderungen des Browsers erfüllen. Der Host sollte Ressourcen-Timeouts, Fallbacks, Kontextverlust-Wiederherstellung, Speicherdruck und Freigabe behandeln. Die Browserslist des Repositories ist eine statische Lint-Basislinie, keine Kompatibilitätsgarantie. Validieren Sie tatsächliche Zielbrowser, Geräte, DPR, Netzwerkbedingungen und WebGL-Wiederherstellung vor der Veröffentlichung.

## Agent- und Anwendungsdatengrenzen

Öffentliche Canvas-Snapshots, Proposals und Ergebnisse sind JSON-sichere Transportverträge, keine vollständige Projektdatenbank. Snapshots können gekürzt sein und sind keine verlustfreien Backups; persistieren Sie Arbeit über ihren Geschäftsdatenvertrag.

Bridge-Revision, gemeinsame Canvas-Version, Brief-/Interaktionsversion und Artefakt-Revision schützen unterschiedliche Grenzen. Behandeln Sie Nebenläufigkeit und Persistenz getrennt. Siehe [Architektur](../developer-ai-native-architecture/) und [Studio-Datenfluss](../developer-studio-integration/).
