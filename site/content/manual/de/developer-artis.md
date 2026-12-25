# Integrieren des Artis Canvas

Artis läuft im Browser und erfordert einen eingebundenen Container mit von Null abweichenden Abmessungen. Dieses Beispiel zeigt den minimalen Lebenszyklus: eine Instanz erstellen, Elemente laden und sie freigeben.

## Integrationshinweise

- Erstellen Sie die Instanz auf dem Client; warten Sie in einer SSR-Seite, bis der Container eingebunden ist.
- Geben Sie dem Container vor der Konstruktion stabile, von Null abweichende Abmessungen.
- Rufen Sie `run()` einmal pro Instanz auf. Um das gesamte Dokument zu ersetzen, geben Sie die alte Instanz frei und erstellen Sie eine neue.
- Verwenden Sie Commands/Operations für rückgängig machbare Schreibvorgänge. Persistieren Sie geschäftliche Schemas statt Laufzeit-Player-IDs.
- Rufen Sie `dispose()` auf und entfernen Sie Host-Event-Listener, wenn die Komponente ausgehängt wird oder die Route wechselt.

Zur Modusauswahl und zu Laufzeiteingaben siehe die [Artis-API](../../api/artis/) und das [SceneArtis-Integrationsthema](../developer-scene/).

## Installation und Browserumgebung

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` ist eine Peer-Abhängigkeit; verwenden Sie die vom Paket deklarierte Version. Artis erfordert Browser-DOM, Canvas und WebGL. Erstellen Sie die Instanz in SSR-Anwendungen, nachdem der Client-Container eingebunden ist. Geben Sie dem Container stabile, von Null abweichende Abmessungen:

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## Minimale Integration

Abonnieren Sie benötigte Ereignisse vor `run()`. Rufen Sie `run()` nur einmal je Instanz auf; geben Sie die alte Instanz frei und erstellen Sie eine neue, wenn Sie das gesamte Dokument ersetzen.

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

Geben Sie die Instanz frei, wenn die Initialisierung fehlschlägt, sowie beim Aushängen.

## Konstruktionsoptionen

Verwenden Sie `ArtisOptions` für den anfänglichen Instanzzustand. Verwenden Sie den relevanten Namespace für Laufzeitänderungen.

| Feld | Standard | Zweck |
| --- | --- | --- |
| `background` | Nicht gesetzt | `color`, `image`, `chess-board` oder `dot-board` Hintergrund |
| `enableHistory` | `true` | Rückgängig machbare Befehle aufzeichnen |
| `maxHistoryLength` | `100` | Verlaufslimit; muss eine ganze Zahl von mindestens 1 sein |
| `states` / `defaultState` | `[]` / `move` | Zusätzliche States und die ID des Anfangszustands |
| `preferences` | Integrierte Standardwerte | Anfängliche Einstellungen für Seite, Element, Lineal, Screenshot, Größenanpassung und asynchrones Laden |
| `gizmoConfigs` | `[]` | Produktspezifische Gizmo-Überschreibungen, in Array-Reihenfolge zusammengeführt |
| `perf` | `false` | Leistungserfassung während der Konstruktion aktivieren; ein Monitor ist dennoch erforderlich, um Berichte zu empfangen |
| `fallbackSize` | `[1024, 1024]` | Fallback für fehlende oder ungültige Ressourcenabmessungen; beide Werte müssen positive endliche Zahlen sein |
| `fontLoadMaxAttempts` | `3` | Maximale Anzahl von Schriftladeversuchen, einschließlich des ersten; Minimum ist 1 |
| `editGotoPlaying` | `true` | Ob der Renderer die Wiedergabe nach einer Bearbeitungsaktualisierung fortsetzt |
| `assetImportProvider` | Nicht gesetzt | Host-Fähigkeit für Datei-Upload und Effect-Vorverarbeitung |
| `contextRecovery` | Nicht gesetzt | WebGL-Kontextverlust- und Wiederherstellungs-Callbacks; das Setzen aktiviert die Wiederherstellung |

`preferences` sind Endbenutzerpräferenzen; `gizmoConfigs` sind Produktinteraktionsstandards. Sie sind nicht austauschbar. Siehe [Gizmo-Konfiguration](../developer-gizmo-config/) und die [Artis-API](../../api/artis/).

## Schreibvorgänge, Verlauf und Persistenz

Leiten Sie Änderungen, die in den Verlauf eingehen sollen, über `artis.command` oder Command-gestützte `artis.operations`-Methoden und warten Sie asynchrone Command-`completion` ab:

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

`artis.command.executePlan()` gruppiert zwei bis vier unterstützte synchrone Befehle in eine rückgängig machbare Transaktion. Der `commandId` jedes Schritts bestimmt die Fertigstellung und Typprüfung für `args`. Verwenden Sie `AtomicCommandStep`, um ein Array von Schritten zu typisieren, und `getAtomicPlanCommands()`, um die auf der aktuellen Instanz registrierten unterstützten Befehle zu finden.

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

Speichern Sie sowohl `items` aus `artis.item.getItemSchemas(undefined, true)` als auch `ruler` aus `artis.operations.rulerData`. Das direkte Ändern von Low-Level-Elementen, Items, Store oder Player-Objekten geht nicht in den Verlauf ein und kann die Synchronisierung umgehen. `scene.datachange` kann während des Ziehens und bei asynchronen Ressourcenaktualisierungen häufig ausgelöst werden; entprellen, drosseln oder nach Version persistieren.

Geschäftliche IDs können sich von Laufzeit-Player-IDs unterscheiden. Persistieren Sie nur stabile, eindeutige geschäftliche IDs. Häufige Namespaces umfassen `element`, `operations`, `item`, `command`, `history`, `selection`, `view`, `states`, `gizmos`, `preferences`, `keybinding` und `screenshot`. Siehe die [API-Referenz](../../api/artis/) für vollständige Symbole und Typen.

## Ereignisse, Fehler und Wiederherstellung

Abonnieren Sie `artis.ready`, `scene.loaded` und geschäftliche Ereignisse, bevor Sie `run()` aufrufen. Verwenden Sie `scene.datachange`, um die Persistenz einzureihen, und `artis.error` / `artis.warning` für Host-Diagnosen. Siehe [Ereignisse und Zustand](../developer-events/) für Payloads, Zeitverhalten und Wiederherstellungsverhalten.

Wenn `contextRecovery` konfiguriert ist, behandelt Artis WebGL-Kontextverlust und -Wiederherstellung. Schreibvorgänge können während der Wiederherstellung blockiert sein. `recreate()` gibt eine neue Instanz zurück; geschäftliche Listener werden nicht von der alten Instanz migriert, daher müssen Sie die Referenz ersetzen und sie neu binden. Warten Sie, bis Befehle und asynchrone Ressourcenarbeit abgeschlossen sind, bevor Sie neu erstellen.

## Assets, Screenshots und UMD

Der Host stellt `assetImportProvider` für lokale Bild-, Video- und Effect-Importe bereit. Verwenden Sie `artis.screenshot.generateByItemIds()` für Teil-Screenshots. HTML Cards werden in ihrer aktuellen Größe gerastert, bevor sie mit anderen Elementen kombiniert werden.

### Screenshots von Karten

Für ein Poster brauchst du meist Drehung und Zuschnitt der Leinwand, für eine Web-Schaltfläche den beim Klick sichtbaren Kartenausschnitt. Beides liefert `artis.screenshot`.

```ts
const card = await artis.screenshot.captureCard(id, {
  cardCaptureMode: 'viewport',
  cardPixelRatio: 2,
});

const preview = await artis.screenshot.generateByItemIds(ids, {
  cardCaptureMode: 'viewport',
  onCardCaptureFailure: 'placeholder',
});
```

`captureCard` liefert eine PNG-Daten-URL vor den Szenentransformationen. Scheitert eine Aufnahme, gibt die betroffene Gruppe standardmäßig mit `fail` den Wert `undefined` zurück. Andere Gruppen können weiter exportiert werden. `placeholder` zeichnet an der ursprünglichen Stelle ein Symbol für das fehlende Bild. `cardCaptureStyle` gilt nur während der Aufnahme.

Isolierte HTML-Karten des SDK benötigen Skripte und Blob-Module. Liefere bei ESM `dist/capture/` für das Nachladen bei der ersten Aufnahme mit aus. Node-Hosts mit eigener HTTP-Vorschau importieren `captureAssets` aus `@galacean/artis/capture`. Hänge den Inhalt von `bridge` als Inline-Skript an die Einstiegsantwort des iframe an und liefere `renderer` an derselben URL mit `?__artis_capture=v1` als JavaScript-Modul aus. Verwende für beides die Zugriffskontrolle und CSP der Vorschau. Isolierte Drittseiten müssen das Aufnahmeskript einbinden.

Laden Sie für UMD-Bereitstellungen zuerst die GE-Laufzeit, dann Plugins in Abhängigkeitsreihenfolge und Artis zuletzt. `editor-gizmo` hängt von den GUI-, Rich-Text- und Multimedia-Plugins ab. Siehe die [Paket-UMD-Referenz](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn) für globale Namen und ein vollständiges Skriptbeispiel. Hosten Sie CDN-Assets in der Produktion selbst.

### Anmerkungen im Viewer der Artis App

Nutze beim Mounten eines vertrauenswürdigen Viewers die optionale Schnittstelle `DocumentContext.annotation`. Nutzer können die aktuelle Folie auf der Leinwand markieren oder im Viewer eine Schaltfläche anklicken. `request()` öffnet einen bearbeitbaren Entwurf. Erst beim Absenden entsteht ein Auftrag.

```ts
const current = () => ({
  id: pages[index],
  label: title,
  role: 'slide',
  metadata: { page: index + 1, source: pages[index] },
});
const surface = context.annotation?.registerSurface({
  id: 'slides.page',
  hitTest: () => current(),
});
button.onclick = () => surface?.request({ target: current() });
return () => surface?.dispose();
```

Registriere eine Surface pro Karte und behalte Objekt-IDs innerhalb einer Dokumentversion bei. `hitTest([x, y], signal)` erhält relative Koordinaten von `[0, 0]` oben links bis `[1, 1]` unten rechts im sichtbaren Bereich. Die Antwort darf asynchron erfolgen. Nach 350 ms greift die normale Leinwandmarkierung. Das optionale `rect` gibt links, oben, Breite und Höhe in denselben Einheiten an. Beschränke `metadata` auf freigegebene Angaben.

Über `controls` im Treffer lassen sich Farbe, Schieberegler, Auswahl und Schalter anbieten. Verarbeite in `applyControl(id, value, phase)` die Phasen `preview`, `preview-original` und `reset` für Vorschau, Originalvergleich und Wiederherstellung. Speichere Vorschauen nicht im Werk. Die Nachricht enthält die alten und vorgeschlagenen Werte der geänderten Felder.

## Integrationscheckliste

- Der Container ist eingebunden und hat vor der Konstruktion von Null abweichende Abmessungen.
- Element-IDs sind eindeutig und stabil; die geschäftliche Persistenz speichert keine Player-IDs.
- Schreibvorgänge laufen über Commands/Operations; asynchrone Arbeit wird abgewartet.
- Hochfrequente Datenereignisse werden zusammengefasst.
- Host-Listener werden entfernt und `dispose()` wird beim Aushängen aufgerufen.
- Importe stammen aus dem Paketwurzelverzeichnis `@galacean/artis`.

## Was ein reines Canvas-Produkt dennoch benötigt

Der obige Lebenszyklus erfordert keinen Agenten, Daemon, Modell-Anmeldedaten oder Studio-Kollaborationsdienst. Fügen Sie nach Bedarf eigene Tools, Persistenz, Assets und Export hinzu.

Speichern Sie `items` und `ruler` in Ihrem Dienst und übergeben Sie beide beim erneuten Öffnen mit `run({ items, ruler })` an eine neue Instanz, um geschäftliche Elemente und Linealdaten wiederherzustellen. Ein `scene.datachange`-Ereignis beweist nicht, dass das Backend gespeichert hat; behandeln Sie Drosselung, fehlgeschlagene Anfragen und Versionsreihenfolge und zeigen Sie den Speicherstatus an.

Verwenden Sie stabile Ressourcen-URLs. Screenshots ersetzen keine bearbeitbaren Schemas. Stellen Sie Exportfähigkeiten nach Elementtyp zusammen, ohne ein Modell einzuführen. Folgen Sie später der [Agent-Integration](../developer-agent-integration/), um eine Bridge hinzuzufügen, ohne die Produkthülle neu zu erstellen.
