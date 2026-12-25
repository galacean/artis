# Artis-Handbuch

Artis bringt Echtzeit-Canvas-Bearbeitung in kreative Workflows und lässt sich mit Agenten und KI-nativen Apps kombinieren. Dieses Handbuch hilft Personen, die diese Funktionen nutzen, den richtigen Produkteinstieg und Lesepfad für ihre Aufgabe zu finden.

Agent Studio speichert Projekte und Dateien im verbundenen Dienst. Der Dialog auf der Startseite folgt einem Skript. Für eine echte Änderung mit Ihrem Agenten beginnen Sie mit [Artis Connect](./artis-connect/).

## Was Sie mit Artis tun können

- **Eine Komposition bearbeiten**: Ordnen Sie Text, Bilder, Videos und andere Elemente auf einer Canvas an; passen Sie Layout, Reihenfolge und Viewport an.
- **Mit einem Agenten zusammenarbeiten**: Lassen Sie einen Agenten die aktuelle Canvas als Kontext verwenden, Änderungen vorschlagen und gemäß der Host-Richtlinie ausführen – mit Ihrer Prüfung, sofern erforderlich.
- **In einem KI-nativen Arbeitsbereich erstellen**: Verwalten Sie Projekte, chatten Sie mit einem Agenten, generieren Sie UI-Prototypen oder Visuals und erstellen oder verwenden Sie Medien-Assets in Agent Studio.
- **Integrieren und erweitern**: Entwickler können die separate [Entwicklerdokumentation](./developer-overview/) für Laufzeitarchitektur, Artis/SceneArtis-Einrichtung und Canvas Bridge nutzen.

## Einen Einstiegspunkt wählen

| Ihr Ziel | Hier beginnen | Was Sie lernen |
| --- | --- | --- |
| Artis verstehen und wissen, wo es zum Einsatz kommt | [Erste Schritte](./getting-started/) · [Umgebungen und Lesepfade](./product-environments/) | Wie sich Artis, Agent Studio und Host-Produkte unterscheiden |
| Die Canvas kennenlernen und Elemente bearbeiten | [Artis-Canvas-Funktionen](./canvas/) · [Komposition bearbeiten und anordnen](./canvas-editing/) · [Ansichtsfenster, Verlauf und Tastenkürzel](./canvas-viewport/) | Canvas-Modi sowie Themen zu Bearbeitung, Viewport und Szene |
| Bestimmte Elemente vom Agenten ändern lassen | [Zusammenarbeit: Überblick](./agent-collaboration/) · [Vorschläge prüfen und anwenden](./agent-proposals/) | Kontext, Vorschlagsprüfung, Anwenden von Änderungen und Bestätigungsgrenzen |
| Mit dem Arbeitsbereich erstellen | [Artis KI-native Apps](./ai-native-apps/) · [Plugins, Folien und eigene Skills](./studio-plugins/) | Projekte, Chat, Design, Medien und optionale Plugins |
| Eine weiter bearbeitbare Anmeldeseite erstellen | [Eine Anmeldeseite erstellen](./studio-file-works/) · [Speichern, Wiederherstellen und Exportieren](./studio-delivery/) | Dateizugriff, Synchronisierung, Snapshots, Konflikte, Wiederherstellung und Export |
| Poster und interaktiven Prototyp gestalten | [Tutorial: Von der Idee zum Ergebnis](./studio-quickstart/) · [Kreative Beratung und Bestätigung](./studio-creative/) · [UI-Prototypen, visuelle Entwürfe und Designsysteme](./studio-ui-design/) | Beratung, Designsysteme, Generierung und Auslieferung |
| Studio konfigurieren und die Canvas teilen | [Arbeitsbereich, Dienste und Projekte](./studio-workspace/) · [Canvas-Zusammenarbeit über Fenster](./studio-collaboration/) | Lokale oder entfernte Dienste, gemeinsamer Projektzustand und persönliche Einstellungen |
| Ein Problem lösen oder einen Begriff nachschlagen | [FAQ](./faq/) · [Glossar](./glossary/) | Fehlerbehebung in einem Artikel oder Nachschlagen von Produktkonzepten |
| Artis in ein Produkt integrieren | [Entwicklerdokumentation: Überblick](./developer-overview/) · [API-Referenz](../api/) | Nur Canvas, eigener Agent oder vollständiger Arbeitsbereich |

## Mehrere Fenster und persönliche Einstellungen

In Agent Studio können Sie die [Canvas-Zusammenarbeit](./studio-collaboration/) verwenden, um dasselbe Projekt fensterübergreifend zu synchronisieren, und die [Arbeitsbereichseinstellungen](./studio-workspace/), um Anzeigesprache, Theme und Aufgabenbenachrichtigungen auszuwählen.

## Empfohlene Lesepfade

1. **Erstmalige Nutzer**: [Erste Schritte](./getting-started/) → [Artis-Canvas](./canvas/) → [Viewport, Verlauf und Tastenkürzel](./canvas-viewport/). Finden Sie zunächst heraus, welche Funktionen Ihr Produkt bereitstellt, bevor Sie Canvas-Operationen erkunden.
2. **Agentenunterstützte Erstellung**: [Artis und Agent-Zusammenarbeit](./agent-collaboration/) → [Artis KI-native Apps](./ai-native-apps/) → [FAQ](./faq/). Jede Übersicht verlinkt auf unabhängig lesbare Themen.
3. **Fehlerbehebung**: Beginnen Sie mit der [FAQ](./faq/). Finden Sie den relevanten Workflow für Canvas, Agent, Dienstkonfiguration, Generierung, Speichern oder Export und kehren Sie bei Bedarf zu dessen Anleitung zurück.
4. **Artis integrieren oder erweitern**: Beginnen Sie mit der separaten [Entwicklerdokumentation](./developer-overview/) und lesen Sie dann über Artis, SceneArtis oder Canvas Bridge sowie die [API-Referenz](../api/).

## Bevor Sie beginnen

- Artis ist eine browserbasierte Laufzeitumgebung zur Canvas-Bearbeitung. Galacean Effects stellt das zugrunde liegende Echtzeit-Rendering und die Szenen-Laufzeit bereit. Ersteller arbeiten über die UI des Host-Produkts; die Laufzeitverarbeitung verarbeitet Szenendaten. Informationen zu Integration und Szenendaten finden Sie in der Entwicklerdokumentation.
- Artis, das Agent SDK und Agent Studio sind unterschiedliche Ebenen. Das SDK bietet eine kontrollierte Schnittstelle zur Canvas-Zusammenarbeit; Agent Studio kombiniert Konversationen, Canvas-Bearbeitung, Design und Medien-Workflows in einer Anwendung.
- Die Canvas auf der öffentlichen Website ist eine Funktionsdemo, nicht der vollständige Agent-Studio-Editor und keine Darstellung jedes integrierten Produkts.
- Integrierte Hosts konfigurieren ihre eigenen Canvas-Werkzeuge und Elementtypen. Verhalten beim Speichern, bei der Wiederherstellung und beim Export folgt der jeweiligen Host-Implementierung. Befolgen Sie deren Oberfläche und Meldungen.

## Produktumgebungen

Artis lässt sich in andere Kreativprodukte einbetten. Agent Studio ist der KI-native kreative Arbeitsbereich im Verzeichnis `apps` des Repositorys. Seine Browseroberfläche verbindet sich mit einem lokalen oder entfernten App Service. Projekte und Dateien bleiben im verbundenen Dienst; ein Dienstwechsel migriert keine Projekte. Verbindungsdetails finden Sie unter [Arbeitsbereich, Dienste und Projekte](./studio-workspace/).

Agenten- und Mediengenerierungsdienste werden separat konfiguriert. Verfügbare Modelle und Generierungsaufgaben hängen vom konfigurierten Anbieter, Modell und den unterstützten Funktionen ab. Andere integrierte Produkte verwenden eigene Dienste und Datenspeicher; siehe [Umgebungen und Lesepfade](./product-environments/).

## Mit einer vollständigen Aufgabe beginnen

Für Webseitendateien, die Sie weiter bearbeiten können, beginnen Sie mit dem [Tutorial für eine Veranstaltungsseite](./studio-file-works/). Für ein Poster und einen interaktiven Prototyp folgen Sie dem [Tutorial von der Idee bis zur Auslieferung](./studio-quickstart/) und erkunden anschließend [Beratung](./studio-creative/) und [UI-Designsysteme](./studio-ui-design/). Entwickler können in den [Integrationspfaden](./developer-overview/) nur die Canvas, einen eigenen Agenten oder einen vollständigen Arbeitsbereich wählen.
