# Gizmo-Darstellung und -Interaktion konfigurieren

GizmoConfig steuert Linienbreite, Farbe, Pinsel, Masken, Zoom-Schritte und Handles über eine von `preferences` getrennte Konfigurations-API. Integrierte Definitionen, Standardwerte und Typen folgen den 2D-Exporten aus `@galacean/effects-plugin-editor-gizmo` und der [Artis API](../../api/artis/).

## Standardwerte zur Konstruktionszeit

Verwenden Sie `gizmoConfig(definition, partial)`, um eine Definition mit einer Überschreibung zu kombinieren:

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

Überschreibungen verwenden die Merge-Semantik von `ConfigManager.set`: Nur Felder, die im partiellen Wert vorhanden sind, werden ersetzt; andere Felder behalten ihre Standardwerte. Mehrere Überschreibungen für ein Token werden in Array-Reihenfolge zusammengeführt. Konstruktions-Überschreibungen sind eine produktweite Standardbasis, keine Sperre.

`preferences` und `gizmoConfigs` sind getrennt: Ersteres speichert Endbenutzer-Präferenzen; Letzteres definiert produktweite Interaktions- und visuelle Standardwerte. Bei der Initialisierung stammen `enabled` und `linesVisible` des Lineals aus `preferences.ruler`.

## Zur Laufzeit lesen und aktualisieren

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | Verhalten |
| --- | --- |
| `get(definition)` | Initialisiert Standardwerte beim ersten Lesen und gibt eine eingefrorene, schreibgeschützte Kopie zurück |
| `set(definition, partial)` | Führt ein flaches Merge des partiellen Werts durch; löst kein Ereignis aus, wenn die Werte unverändert sind |
| `reset(definition)` | Stellt die Standardwerte der Definition wieder her |
| `onChange(definition, listener)` | Abonniert ein Token und gibt eine Abmeldefunktion zurück |

Mutieren Sie nicht das von `get()` zurückgegebene Objekt oder dessen verschachtelte Werte. Integrierte Konfigurationen verwenden primär TypeScript zur Feldprüfung; zusätzliche Laufzeitvalidierung läuft nur, wenn eine Definition `validate` deklariert.

## Integrierte Konfigurationsfamilien

Häufig verwendete integrierte Tokens:

| Zweck | Konfiguration |
| --- | --- |
| Mausrad-Zoom und Pan | `viewportNavigationConfig` |
| Linealanzeige, Hilfslinieninteraktion und Einrasten | `rulerConfig` |
| Viewport-Grenzen, äußere Maske und sicherer Bereich | `viewportOverlayConfig` |
| Vorauswahl, Bereichsauswahl und Videovorschau | `selectionPreviewConfig` |
| Einrasthilfen für Verschieben/Größenänderung | `selectionSnapConfig` |
| Transform-Drahtgitter, Handles, Beschriftungen und Element-Symbole | `resizeSelectionConfig` |
| Bildzuschneide- und Erweiterungsraster | `imageCutConfig`, `imageExpandConfig` |
| Pinselmaske | `maskConfig` |
| Präzises Sprite-Textbearbeitungsfeld | `spriteTextEditConfig` |
| Video-/Generator-Feedback-Symbole | `iconConfig` |
| Drahtgitter für Element-Erstellung | `itemCreateConfig` |
| Lade-Shader | `loadingConfig` |
| Bearbeitung von Effects-Unterelementen | `effectsEditModeConfig` |

Verwenden Sie die Konfigurationstypen in der [Artis API](../../api/artis/) für exakte Felder, Standardwerte und Typen, anstatt eine zweite vollständige Feldtabelle im Handbuch zu pflegen.

## Unterschied bei SceneArtis

Nach der Konstruktion erzwingt SceneArtis `viewportOverlayConfig.outerMaskEnabled` auf `false`. Eine Konstruktions-Überschreibung für dieses Feld bleibt nicht bestehen. Wenn das Produkt eine äußere Maske erfordert, legen Sie diese über den Laufzeit-ConfigManager nach dem Erstellen der Instanz fest.

## Benutzerdefinierte Konfigurationen

Benutzerdefinierte Gizmos können ein geschäftsspezifisch präfixiertes Token mit `defineConfig` definieren und es zu `ArtisOptions.gizmoConfigs` hinzufügen. Verschiedene Definitionen mit derselben ID stehen in Konflikt. Farben integrierter Gizmos verwenden das Format `0xRRGGBBAA` (zum Beispiel `0x3B82F6FF` für deckendes Blau). Die letzten beiden Stellen kodieren Alpha: `00` ist vollständig transparent, `FF` ist deckend. Geben Sie für halbtransparente Füllungen Alpha im Farbwert an; separate Alpha-Konfigurationsfelder werden nicht mehr verwendet. Validieren Sie Linienbreiten, Trefferabstände und Handle-Größen bei unterschiedlichen DPR- und Zoom-Stufen.

Siehe [Extensions](../developer-extensions/) für Hinweise zum Lebenszyklus benutzerdefinierter Gizmos und States.
