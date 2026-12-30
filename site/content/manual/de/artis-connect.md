# Lokalen Agenten mit Artis Connect verbinden

Nach der Kopplung kann Studio auf lokale Projekte zugreifen und Aufgaben starten. Koppeln Sie nur vertrauenswürdige Websites. Projekte und Dateien bleiben lokal; der Agent kann Prompts und zugehörige Dateien an Modelldienste senden und Ihr Kontingent verwenden.

## Erste Verbindung

1. Prüfen Sie mit `node -v`, dass Node.js 24 oder neuer läuft. Mit nvm können Sie zuerst `nvm use 24` ausführen. Der angemeldete Agent muss im selben Terminal verfügbar sein.
2. Öffnen Sie Artis App und kopieren Sie den Befehl. Die offizielle Website verwendet für die stabile npm-Version `npx @galacean/artis-connect`. Behalten Sie ggf. `@beta`, `@alpha` und das gesamte Argument `--app-url` einschließlich Anführungszeichen bei.
3. Wählen Sie den Ausführungsort gemäß der Tabelle. Lassen Sie das Terminal offen, prüfen Sie die Website im automatisch geöffneten Tab und erlauben Sie auf Aufforderung den Zugriff auf das lokale Netzwerk.

| Befehlsanfang | Ausführungsort |
| --- | --- |
| `pnpm app:connect` | Im Stamm des Artis-Quellcode-Repositorys. Erfordert pnpm 10+. Führen Sie zuerst `pnpm install --frozen-lockfile` aus. Fehlende Build-Ergebnisse werden automatisch erzeugt; keine globale Verknüpfung nötig. |
| `npx` | In jedem Verzeichnis ausführbar. Ein Klon des Repositorys oder eine globale Installation ist unnötig. Prüfen Sie den Paketnamen, bevor Sie den ersten Download durch npm bestätigen. |

Ist lokal eine ältere Version installiert, verwenden Sie ein leeres Verzeichnis oder `npx @galacean/artis-connect@latest` für die stabile Version. Behalten Sie bei eigener Bereitstellung `--app-url` bei.

### Verbindung ohne npx · `npx: command not found`

Wenn `node -v` mindestens Version 24 und `npm -v` eine Versionsnummer anzeigt, ersetzen Sie im kopierten Befehl nur das erste `npx` durch `npm exec --`. Für die offizielle stabile Version verwenden Sie diesen Befehl.

```sh
npm exec -- @galacean/artis-connect
```

Das doppelte Minuszeichen `--` sorgt dafür, dass npm die Argumente an Connect weitergibt. Behalten Sie für Vorabversionen oder eigene Websites das Versions-Tag, `--app-url` und die vollständige Adresse samt Anführungszeichen bei.

Falls Node.js zu alt ist oder npm fehlt, [installieren Sie Node.js ab Version 24](https://nodejs.org/en/download), öffnen Sie das Terminal erneut und prüfen Sie `node -v` und `npx --version`.

## Verbindung durch eine echte Änderung prüfen

Der Beispieldialog und die Beispielgrafik bleiben auf der Startseite. Über die Schaltfläche in der Demo öffnen Sie Studio und geben Ihren eigenen Auftrag ein.

Hängen Sie in einem neuen Projekt ein Bild an und bitten Sie Ihren Agenten darum, es als Hauptbild auf der Leinwand zu platzieren und die grüne Überschrift „Frühling“ hinzuzufügen. Laden Sie die Seite neu und prüfen Sie, ob sich Bild und Überschrift einzeln verschieben lassen.

Für eine [Bestätigung des Bildaustauschs](../agent-proposals/) hängen Sie ein Bild an und bitten Sie: „Ersetze das Hauptbild durch den Anhang, behalte Position und Winkel bei.“ Nach Annahme erscheint das neue Bild bei unveränderter Ebenenzahl; nach Ablehnung bleibt das alte Bild.

## Projekte speichern, sichern und übertragen

Connect erstellt beim ersten Start das Datenverzeichnis und zeigt den Pfad im Terminal unter `Project data directory` an. `--data-dir` hat Vorrang vor `ARTIS_CONNECT_DATA_DIR`. Ohne beide Angaben verwendet die CLI folgende Pfade.

- macOS · `~/Library/Application Support/Artis`
- Windows · `%LOCALAPPDATA%\Artis`
- Linux · `$XDG_DATA_HOME/artis`

Unter Linux gilt `~/.local/share/artis`, wenn `XDG_DATA_HOME` fehlt. Beim Leeren des npm-Cache bleiben Projekte im Standardverzeichnis erhalten.

Drücken Sie im ursprünglichen Terminal Ctrl+C und warten Sie, bis Connect beendet ist. Sichern Sie das gesamte Datenverzeichnis an einem sicheren Ort. Kopieren Sie zur Wiederherstellung die Sicherung in ein neues Verzeichnis und ergänzen Sie den ursprünglichen Befehl um `--data-dir "/path/to/restored-copy"` mit dem tatsächlichen Pfad. Behalten Sie das Original, bis Sie die Projekte und Dateien geprüft haben.

### Wenn Connect die Daten nicht öffnen kann

Bei erkannten Daten einer unterstützten Vorabversion zeigt Connect Pfad und Projektanzahl an. Mit `y` verschieben Sie die Daten in ein benachbartes Sicherungsverzeichnis. Das Terminal zeigt den Pfad an. Alte Projekte bleiben in der Sicherung. Enter oder Ctrl+C bricht ab und lässt die Daten am ursprünglichen Ort.

Mit `--json` oder ohne interaktives Terminal erfolgt keine automatische Sicherung. Verwenden Sie zum separaten Start ein neues, leeres Verzeichnis mit `--data-dir "./artis-new"`. Prüfen Sie bei unbekannten Versionen auf Updates oder verwenden Sie die ursprüngliche Version. Schützen Sie Sicherungen, da sie Zugangsdaten enthalten können.

## Trennen und wieder verbinden

- **Projekt fehlt**: Prüfen Sie `Project data directory` im Terminal und verwenden Sie beim Neustart dasselbe `--data-dir`. Ctrl+C stoppt den Dienst, behält gespeicherte Projekte aber bei.
- **Seite öffnet sich nicht**: Verwenden Sie den Kopplungslink aus dem Terminal. Er ist einmalig, läuft nach 5 Minuten ab und darf nicht geteilt werden. Die Browserfreigabe gilt standardmäßig 8 Stunden und endet beim Stoppen des Dienstes. Ein erneuter Befehlsaufruf erzeugt einen neuen Link.
- **Agent fehlt**: Prüfen Sie Installation und Anmeldung und starten Sie unter Einstellungen → Modelle und Anbieter die Erkennung erneut.
