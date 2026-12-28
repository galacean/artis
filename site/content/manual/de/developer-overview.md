# Überblick über die Entwicklerdokumentation

Artis bietet eine bearbeitbare Arbeitsfläche für KI-native Kreativprodukte. Das Agent SDK verbindet den Kontext der Arbeitsfläche und kontrollierte Ausführung mit einem Agenten. Nutzen Sie die Arbeitsfläche allein, binden Sie einen bestehenden Agenten an oder verwenden Sie `apps` als vollständige Workspace-Referenz. Für den Produktbetrieb siehe das [Tutorial](../studio-quickstart/).

## Integrationspfad wählen

| Pfad | Komponenten | Verantwortlichkeiten des Hosts | Hier starten |
| --- | --- | --- | --- |
| Nur Arbeitsfläche | `@galacean/artis`, optionale UI-/Export-Module | Container, Elemente, Werkzeuge, Assets, Speichern, Lebenszyklus | [Artis-Integration](../developer-artis/) |
| Arbeitsfläche + bestehender Agent | Artis + `@galacean/artis-agent-sdk` | Modelltransport, Bestätigungs-UI, Belege, Sitzungen, Deduplizierung | [Eigener Agent](../developer-agent-integration/) |
| Vollständige Kreativanwendung | Referenz `apps/web`, `apps/daemon`, `packages/app-protocol` | Produkt, Laufzeiten, Workflows, Speicherung, Bereitstellung | [Studio-Integration](../developer-studio-integration/) |

Eine Arbeitsfläche benötigt kein Modell, keinen Daemon und kein Studio-Projektprotokoll. Eine Agentenverbindung erfordert keine UI-/Medien-Workflows. Vollständige Anwendungsmodule sind Quellreferenzen, keine Dienste, die automatisch vom öffentlichen SDK bereitgestellt werden.

## Pakete nach Einsatzzweck auswählen

Beginnen Sie für eine eingebettete Canvas mit `@galacean/artis`. Ergänzen Sie das Agent SDK, wenn Ihr Agent die Canvas bearbeiten soll. Für Projektspeicherung, gemeinsame Canvas oder Dateiauslieferung binden Sie App Service ein.

| Gruppe | Paket oder CLI | Zweck |
| --- | --- | --- |
| `canvas-sdk` | [`@galacean/artis`](../../api/artis/) | Canvas und Animationsszenen im Browser bearbeiten |
|  | [`@galacean/artis-agent-sdk`](../../api/agent-sdk/) | Agenten die Canvas lesen, Vorschläge prüfen und Befehle ausführen lassen |
|  | [`@galacean/export-media`](../../api/export-media/) | Szenen als Video, Animation oder Bild exportieren |
| `design-sdk` | [`@galacean/design-system`](../../api/design-system/) | `DESIGN.md` parsen und Designthemen erzeugen |
|  | [`@galacean/design-system-ui`](../../api/design-system-ui/) | Themen in React anzeigen und bearbeiten |
|  | [`@galacean/ppt-editor`](../../api/ppt-editor/) | Folien und SVG-Elemente in React bearbeiten |
| `document-sdk` | [`@galacean/artis-document-renderers`](https://github.com/galacean/artis/tree/main/packages/document-renderers) | Viewer für PDF, Webseiten, Tabellen und 3D-Modelle in Dokumentkarten bereitstellen |
| `app-service-sdk` | [`@galacean/artis-app-protocol`](../../api/app-protocol/) | Anfragen, Ereignisse und Dateiformate zwischen Client und Server abstimmen |
|  | [`@galacean/artis-app-client`](https://github.com/galacean/artis/tree/main/packages/app-client) | Projektdienst verbinden, Ereignisse abonnieren und Dokumente über `/renderer` einbinden |
|  | [`@galacean/artis-app-server`](https://github.com/galacean/artis/tree/main/packages/app-server) | Projekt-, Kollaborations- und Aufgabendienste mit eigenem Agenten bereitstellen |
|  | [`@galacean/artis-workspace`](https://github.com/galacean/artis/tree/main/packages/workspace) | Arbeitsbereichsdateien deklarieren und prüfen, Werke ausliefern; CLI `artis-workspace` |
|  | [`@galacean/artis-plugins`](https://github.com/galacean/artis/tree/main/packages/plugins) | UI-Design, Mediengenerierung und SVG-Folien nach Bedarf aktivieren; Werkzeuge, Modi und Viewer registrieren |
| `cli` | [`@galacean/artis-connect`](../artis-connect/) | Lokalen Dienst starten und die Webseite mit dem eigenen Agenten koppeln |

## Systembeziehungen

Galacean Effects übernimmt das Rendering und die Szenenausführung. Artis verwaltet Elemente, Interaktionen, Befehle und den Verlauf. Canvas Bridge liest Snapshots und validiert und führt zulässige Befehle aus. Der Host verwaltet Modelle, Benutzerentscheidungen, Projekte und Persistenz. Siehe [KI-native Kreativinfrastruktur](../developer-ai-native-architecture/).

## Empfohlene Reihenfolge

1. Wählen Sie einen Datenmodus: Artis für Geschäftselemente; SceneArtis für vorhandene Effects-JSONScene-Daten oder Szenenanimation.
2. Initialisieren Sie in einem Container mit einer Größe ungleich null und verbinden Sie Bearbeitung, Speichern und Freigabe.
3. Fügen Sie bei Bedarf Bridge-Kontext, Validierung, Bestätigung, Ausführung und Beleg-Feedback hinzu.
4. Ergänzen Sie Generierung, Beratung, Artefakte, Zusammenarbeit und Wiederherstellung für Ihr Geschäft. Gemeinsame Versionen und Host-Autorisierung erfordern eine explizite Gestaltung.

## Referenzen zu Arbeitsfläche und Erweiterungen

- [Artis-Arbeitsfläche](../developer-artis/) und [SceneArtis-Szenen](../developer-scene/)
- [Ereignisse und Host-Integration](../developer-events/) und [Datenverträge](../developer-data/)
- [Erweiterungen](../developer-extensions/), [Tastaturkürzel](../developer-keybindings/) und [Gizmo-Konfiguration](../developer-gizmo-config/)
- [Element-Editor-UI](../developer-element-editor/) und [Fehlerbehebung](../developer-troubleshooting/)
- [Canvas Bridge](../canvas-agent/), [eigener Agent](../developer-agent-integration/) und [Studio](../developer-studio-integration/)

Siehe die [Artis-API](../../api/artis/) und die [Agent SDK-API](../../api/agent-sdk/) für Exporte. Befehle finden Sie im [Entwicklungsleitfaden](https://github.com/galacean/artis/blob/HEAD/docs/developing.md). Prüfen Sie Versionen und Peer-Abhängigkeiten anhand der Pakete, die Sie tatsächlich verwenden.
