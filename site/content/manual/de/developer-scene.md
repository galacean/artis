# SceneArtis-Szenen integrieren

Verwenden Sie `SceneArtis`, wenn die Eingabe ein Galacean Effects `JSONScene` ist oder wenn eine Instanz Szenen wechseln, Viewport-Varianten verwalten oder die Wiedergabe auf Szenenebene steuern muss. Für unternehmenseigene `ItemSchema[]` verwenden Sie die [Artis Canvas-Integration](../developer-artis/).

## Minimale Integration

```ts
import { SceneArtis } from '@galacean/artis'
import type { SceneArtisRunInput, spec } from '@galacean/artis'

export async function mountScene (
  container: HTMLElement,
  scene: spec.JSONScene,
): Promise<() => void> {
  const artis = new SceneArtis(container)
  const input: SceneArtisRunInput = {
    sources: [{ url: scene, views: [{ viewSize: [1080, 1920] }] }],
  }
  try {
    await artis.run(input)
  } catch (error) {
    artis.dispose()
    throw error
  }
  return () => artis.dispose()
}
```

Der Container muss eingebunden sein und nicht-null Abmessungen aufweisen. Remote-URLs werden vom Browser abgerufen und müssen CORS zulassen. Übergeben Sie ein bereits geladenes JSONScene-Objekt, um eine zweite Anfrage zu vermeiden.

## Eingaben und Viewport-Varianten

`run()` akzeptiert eine oder mehrere Quellen:

```ts
type SceneArtisRunInput = {
  sources: SceneSourceInput[]
  activeSceneId?: string
  typeTable?: ArtisItemTypeTable
  showStandardProduct?: boolean
}

type SceneSourceInput = {
  url: spec.JSONScene | string
  ruler?: Partial<RulerSceneData>
  views?: SceneView[]
}
```

Jede Quelle erzeugt eine Originalszene. Jeder `views`-Eintrag fügt eine Größenvariante hinzu, sodass eine Quelle `1 + views.length` Szenen erzeugt. `activeSceneId` ist standardmäßig auf die erste Szene gesetzt. Verwenden Sie `typeTable`, um Typmehrdeutigkeiten bei Generator, Card, Effects und ähnlichen Elementen aufzulösen. `showStandardProduct` kann die erste Originalszene als schreibgeschützt markieren.

| `SceneView`-Feld | Beschreibung |
| --- | --- |
| `viewSize` | Canvas-Abmessungen `[width, height]` |
| `safeArea` | Innenabstände `[top, bottom, left, right]` |
| `direction` | Größenanpassungsrichtung, `x` oder `y` |
| `tick` | Abtastzeit, die nach der Konstruktion an `gotoAndStop` übergeben wird |
| `ruler` | Lineal dieser Ansicht; standardmäßig leer, ohne Übernahme der Hilfslinien der Originalszene |

Der SizeAdapt-Reflow wird durch `preferences.sizeAdapt.enabled` gesteuert, nicht durch eine `run()`-Option.

## Wiedergabe, Wechsel und Bearbeitung

| API | Zweck |
| --- | --- |
| `activeScene` / `exportSnapshot().entries` | Isolierte Kopien der aktiven Szene oder Szenenliste lesen |
| `switchScene(sceneId)` | Einen Szenenwechsel einreihen und in Rückgängig/Wiederholen einbeziehen |
| `play(time?)` / `stop(time?)` / `seek(time)` | Szene abspielen, stoppen oder spulen |
| `setPlaying(playing)` | Wiedergabe festlegen; rufen Sie zuerst `seek()` auf, wenn eine Zeit erforderlich ist |
| `setSafeAreaEnabled(enabled)` | Den sicheren Bereich ein- oder ausblenden |
| `exportScene*()` | Geklonte Daten der aktuellen, ausgewählten oder aller JSONScene exportieren |
| `recreate()` / `reproduce(input)` | Aus dem aktuellen Zustand oder einem erfassten Snapshot neu aufbauen |

`switchScene()` gibt `Promise<SceneSwitchResult>` zurück. Warten Sie darauf und prüfen Sie `result.ok`. Szenenwechsel werden intern eingereiht. Rufen Sie `run()` und `reproduce()` nicht gleichzeitig auf.

Verwenden Sie `command.execute()` oder `operations`, um Daten zu bearbeiten, anstatt in Store oder den Runtime-Player zu schreiben. SceneArtis synchronisiert Item-Bearbeitungen zurück in JSONScene, einschließlich Rückgängig/Wiederholen.

## Persistenz, Wiederherstellung und Freigabe

Die Nutzlast von `scene.datachange` ist `ArtisData`. Speichern Sie den Bearbeitungszustand einschließlich Linealen mit `exportSnapshot()` und stellen Sie ihn mit `reproduce()` wieder her. `exportScene*()` exportiert Wiedergabe-JSON ohne Lineale. Entprellen, bündeln oder versionieren Sie häufige Speichervorgänge.

```ts
const onDataChange = (): void => queuePersist(artis.exportSnapshot())
artis.on('scene.datachange', onDataChange)
```

Abonnieren Sie `scene.loaded`, `artis.ready`, `artis.error` und `renderer.contextlost` vor `run()`. Rufen Sie `dispose()` auf und entfernen Sie Host-Listener nach Initialisierungsfehlern oder beim Unmounten. Wiedergabe- und Schreibschutzmarker ersetzen keine Host-Autorisierung.

## Integrations-Checkliste

- `sources`: Stellen Sie mindestens eine Quelle bereit; erlauben Sie CORS für Remote-Assets oder übergeben Sie ein geparstes Objekt.
- Die Reihenfolge von `safeArea` ist `[top, bottom, left, right]`.
- Bearbeiten Sie über Commands/Operations und persistieren Sie mit `exportSnapshot()`.
- Führen Sie `run()` und `reproduce()` nicht gleichzeitig aus; geben Sie beim Abbau frei.

Vollständige Typen finden Sie in der [Artis-API-Referenz](../../api/artis/).
