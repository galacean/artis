# Lokalen Agenten mit Artis Connect verbinden

Nach der Kopplung kann Studio auf lokale Projekte zugreifen und Aufgaben starten. Koppeln Sie nur vertrauenswürdige Websites. Projekte und Dateien bleiben lokal; der Agent kann Prompts und zugehörige Dateien an Modelldienste senden und Ihr Kontingent verwenden.

## Erste Verbindung

1. Prüfen Sie mit `node -v`, dass Node.js 24 oder neuer läuft. Mit nvm können Sie zuerst `nvm use 24` ausführen. Der angemeldete Agent muss im selben Terminal verfügbar sein.
2. Öffnen Sie die Artis App der Website und kopieren Sie den Befehl. Behalten Sie die vollständige Adresse samt Anführungszeichen nach `--app-url` bei. Sie enthält Bereitstellungspfad und Port.
3. Wählen Sie den Ausführungsort gemäß der Tabelle. Lassen Sie das Terminal offen, prüfen Sie die Website im automatisch geöffneten Tab und erlauben Sie auf Aufforderung den Zugriff auf das lokale Netzwerk.

| Befehlsanfang | Ausführungsort |
| --- | --- |
| `pnpm app:connect` | Im Stamm des Artis-Quellcode-Repositorys. Erfordert pnpm 10+. Führen Sie zuerst `pnpm install --frozen-lockfile` aus. Fehlende Build-Ergebnisse werden automatisch erzeugt; keine globale Verknüpfung nötig. |
| `npx` | Vollständigen Befehl in einem beliebigen Verzeichnis ausführen. npx lädt die von der Website vorgegebene veröffentlichte Version; der Quellcode ist nicht nötig. |

Derselbe Build verwendet in lokaler Vorschau und auf HTTPS-Websites denselben Befehlsanfang. Kopieren Sie den Befehl beim Wiederverbinden erneut von der aktuellen Kopplungsseite. Hängen Sie bei zuvor verwendetem `--data-dir` wieder dasselbe Verzeichnisargument an.

## Verbindung durch eine echte Änderung prüfen

Der Beispieldialog und die Beispielgrafik bleiben auf der Startseite. Über die Schaltfläche in der Demo öffnen Sie Studio und geben Ihren eigenen Auftrag ein.

Hängen Sie in einem neuen Projekt ein Bild an und bitten Sie Ihren Agenten darum, es als Hauptbild auf der Leinwand zu platzieren und die grüne Überschrift „Frühling“ hinzuzufügen. Laden Sie die Seite neu und prüfen Sie, ob sich Bild und Überschrift einzeln verschieben lassen.

Für eine [Bestätigung des Bildaustauschs](../agent-proposals/) hängen Sie ein Bild an und bitten Sie: „Ersetze das Hauptbild durch den Anhang, behalte Position und Winkel bei.“ Nach Annahme erscheint das neue Bild bei unveränderter Ebenenzahl; nach Ablehnung bleibt das alte Bild.

## Trennen und wieder verbinden

- **Projekt fehlt**: Prüfen Sie `Project data directory` im Terminal und verwenden Sie beim Neustart dasselbe `--data-dir`. Ctrl+C stoppt den Dienst, behält gespeicherte Projekte aber bei.
- **Seite öffnet sich nicht**: Verwenden Sie den Kopplungslink aus dem Terminal. Er ist einmalig, läuft nach 5 Minuten ab und darf nicht geteilt werden. Die Browserfreigabe gilt standardmäßig 8 Stunden und endet beim Stoppen des Dienstes. Ein erneuter Befehlsaufruf erzeugt einen neuen Link.
- **Agent fehlt**: Prüfen Sie Installation und Anmeldung und starten Sie unter Einstellungen → Modelle und Anbieter die Erkennung erneut.
