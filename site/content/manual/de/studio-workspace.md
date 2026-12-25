# Arbeitsbereich, Dienste und Projekte

Projekte liegen im aktuell verbundenen Dienst. Ein lokaler Dienst speichert Dateien auf Ihrem Computer, eine entfernte Bereitstellung beim Betreiber. Ein Dienstwechsel ändert sichtbare Projekte und Agenten; gleichnamige Projekte in verschiedenen Diensten sind unabhängig.

## Lokalen CLI-Agenten mit der Website verbinden

[Artis Connect](../artis-connect/) verbindet Online-Studio mit Ihrem lokalen Agenten. Lassen Sie das Terminal offen und verwenden Sie beim Wiederverbinden dasselbe Datenverzeichnis.

## Projektdateien in einem neuen Gespräch verwenden

Bitten Sie im selben Projekt etwa: „Verwende das gestrige Logo im Kopf der Anmeldeseite.“ Agenten mit Projektwerkzeugen finden Materialien und gespeicherte Werke nach Dateinamen. Bei mehreren Versionen nennen Sie die Originaldatei oder referenzieren die Canvas-Karte.

Zwei Fenster desselben Gesprächs teilen einen Arbeitsbereich. Verschiedene Gespräche behalten eigene Entwürfe und teilen gespeicherte Werke. Inaktive Arbeitsbereiche können stoppen und beim nächsten Dateizugriff neu starten. Entfernte Umgebungen können ablaufen; prüfen Sie daher den Speichererfolg.

## Dienst- und Modellkonfiguration

| Ziel | Voraussetzung |
| --- | --- |
| Chat oder Canvas bearbeiten | Angemeldeter Agent oder konfigurierter API-Anbieter |
| [Webdateien erstellen oder bearbeiten](../studio-file-works/) | Agent mit Dateizugriff wie lokaler Codex. API Providers lesen oder schreiben Projektdateien nicht direkt |
| Bilder, Video oder Audio erzeugen | Separater Mediendienst und Modell-ID für den Ausgabetyp |

Prüfen Sie bei leerer Modellliste API-Schlüssel, Base URL und Kontorechte oder geben Sie eine Modell-ID ein. Schlüssel gehören nur in Einstellungen. Fehlt ein lokaler Agent, prüfen Sie dessen Aufruf im angemeldeten Terminal und wiederholen Sie die Erkennung. Siehe [FAQ](../faq/).

## Projektdateien hochladen

Laden Sie bis zu 8 Dateien gleichzeitig mit jeweils höchstens 100 MiB hoch. Canvas-Uploads erzeugen Karten, die erst nach Referenzierung mit einer Nachricht gesendet werden. Wiederholen Sie nur fehlgeschlagene Uploads. Das Löschen einer Karte entfernt nicht sofort die Projektdatei.

PDF, Tabellen, Markdown, Text, Modelle und eigenständiges HTML nutzen passende Viewer; andere Formate bleiben herunterladbar. Uploads entpacken keine ZIPs und sammeln keine Nachbardateien. Mehrteilige Webseiten liefern Sie als [Dateiwerk](../studio-file-works/).

### 3D-Modell ansehen

Doppelklicken Sie auf GLB/glTF-Karten; Ziehen dreht, Scrollen zoomt. Bei reduzierten Bewegungen starten Animationen pausiert. Geben Sie referenzierte Texturen und Puffer mit. Bei fehlenden Abhängigkeiten oder nicht möglicher Vorschau bleibt die Originaldatei herunterladbar.

### Viewer nach Dateiformat wählen

Stellen Sie unter Einstellungen → Öffnen mit `.md` auf Klartext, um auf allen Markdown-Karten mit Standardeinstellung den Quelltext zu sehen. Erweiterungen derselben Zeile wie `.htm` und `.html` teilen eine Einstellung. Alle Standards zurücksetzen betrifft auch Formate außerhalb der Suchergebnisse.

Diese Einstellungen synchronisieren sich zwischen Tabs desselben Ursprungs im selben Browser. Originaldateien, andere Beteiligte und native Canvas-Bilder bleiben unverändert.

### Viewer installieren und nur eine Karte umstellen

Wählen Sie unter Einstellungen → Plugins → Plugin installieren eine Datei oder URL. Nach Aktivierung ist der Viewer in Browsern dieses Dienstes verfügbar.

Nutzen Sie etwa Markdown Outline für eine von zwei Markdown-Karten und behalten Sie auf der anderen die Textansicht. Standard folgen entfernt die Einzelwahl. Deaktivieren behält Auswahlen, Deinstallieren löscht sie.

## Anzeigesprache, Theme und Benachrichtigungen

Der Browser speichert diese Einstellungen. Sprachänderungen synchronisieren sich zwischen Tabs desselben Ursprungs und bewahren Entwürfe, laufende Aufgaben und vorhandenen Text. Neue Aufgaben verwenden die Anzeigesprache, sofern keine andere Sprache für Gespräch oder Ergebnis angegeben ist. Arabisch ändert die UI-Richtung, nicht die Canvas-Koordinaten.

Desktopbenachrichtigungen erfordern die Browserfreigabe. Einstellungen → Allgemein zeigt auch das lokale Projektdatenverzeichnis.

## Projekte erstellen und verwalten

Eine Anfrage auf der Startseite erstellt ein Projekt. Prüfen Sie bei fehlgeschlagenem Upload vor dem Wiederholen, ob das Projekt bereits existiert. Gespräche eines Projekts teilen Canvas und Materialien. Erstellen Sie für eine leere Canvas ein neues Projekt. Prüfen Sie den Namen vor dem Löschen.

## Eigene Arbeitsbereichs-Skills

Lassen Sie Regeln für Besprechungsnotizen oder Markentexte als installierbaren Skill verpacken. Aktivierte Skills gelten für alle Benutzer desselben Dienstes. Für einen Versuch in einem Projekt geben Sie die Regeln direkt im Gespräch an. Siehe [Plugins, Folien und Skills](../studio-plugins/).

## In mehreren Fenstern bearbeiten

Fenster desselben Projekts teilen Canvas-Inhalt; Auswahl, Viewport und Undo-Verlauf bleiben getrennt. Siehe [Zusammenarbeit in mehreren Fenstern](../studio-collaboration/).

Für Quellcodebetrieb und Bereitstellung siehe [Entwicklungsleitfaden](https://github.com/galacean/artis/blob/HEAD/docs/developing.md).
