# Dateiprojekt: Eine Veranstaltungsseite erstellen und weiterbearbeiten

Üben Sie mit einer Anmeldeseite für den „Wochenend-Kreativworkshop“ das Überarbeiten desselben Werks, Wiederherstellen von Snapshots und Zusammenführen fremder Änderungen. Für einen interaktiven Prototyp siehe [UI-Design](../studio-ui-design/).

## 1. Dateirechte und Projektort prüfen

Sie benötigen einen angemeldeten Agenten mit Dateizugriff, etwa lokalen Codex. API Providers unterstützen Chat und Canvas-Operationen, bearbeiten aber keine Webdateien direkt. Projekte liegen im [verbundenen Dienst](../studio-workspace/); ein Dienstwechsel überträgt sie nicht.

## 2. Projekt und erstes Werk erstellen

Beschreiben Sie dem allgemeinen Agenten die gewünschte Webseite.

> Erstelle eine einfache Anmeldeseite für eine Veranstaltung.
> Name: „Wochenend-Kreativworkshop“, Samstag nachmittags, Ort: „Wird bekannt gegeben“.
> Mit Beschreibung, Ablauf und Anmeldebutton, ohne echte Anmeldung oder Zahlung.
> Erzeuge Webdateien und platziere sie als ein Werk auf der aktuellen Canvas, das ich weiterbearbeiten kann.

Die App prüft die erzeugten Dateien und synchronisiert sie zur Canvas. Prüfen Sie dieses Ergebnis vor der nächsten Änderung, um den Auftrag nicht doppelt zu senden.

## 3. Werk und Speicherstatus prüfen

Wählen Sie das Dateiwerk und öffnen Sie „Werkinformationen“ in der schwebenden Werkzeugleiste. Prüfen Sie Synchronisierung und Diagnose.

| Anzeige | Bedeutung | Nächster Schritt |
| --- | --- | --- |
| Wird geprüft | Dateien werden geprüft | Ergebnis abwarten |
| Prüfung bestanden, Synchronisierung ausstehend | Wartet auf Speicherung im Dienst | Verbindung halten und warten |
| Mit Projekt und Canvas synchronisiert | Änderung gespeichert und angezeigt | Inhalt und Darstellung prüfen |
| Reparatur erforderlich | Neue Änderung kann nicht übernommen werden | Diagnose an den Agenten geben; bisher gültiger Inhalt kann bleiben |
| Konflikt | Andere Änderungen oder neue Projektversion | Entwurf sichern und Versionen vergleichen |
| Aktueller Bearbeitungsstatus nicht verfügbar | Fortschritt lässt sich nicht abfragen | Gespeicherten Inhalt prüfen und ursprünglichen Agenten fragen |

Prüfen Sie zusätzlich den Canvas-Speicherstatus im Kopfbereich. Eine alte Vorschau belegt keine Speicherung der neuen Änderung. Fehlt ein neues Werk, lassen Sie die Diagnose im ursprünglichen Gespräch untersuchen.

## 4. Inhalt oder Canvas-Position ändern

Setzen Sie im ursprünglichen Gespräch fort:

> Mache den Anmeldebutton grün und ändere den Titel zu „Aus Ideen werden Werke“.
> Aktualisiere das ursprüngliche Werk und behalte Position und Größe auf der Canvas bei.

Die App aktualisiert dieselbe Karte und erhält das angepasste Layout. Bedienung siehe [Canvas-Bearbeitung](../canvas-editing/).

Wählen Sie eine Webseite aus und klicken Sie in der schwebenden Werkzeugleiste auf **Werkdateien bearbeiten**. Im integrierten HTML-Viewer können Sie eine Überschrift in der statischen Vorschau anklicken und Text, Farbe oder Schriftgröße ändern. Unter **Quelltext** bearbeiten Sie HTML und CSS gemeinsam. Speichern Sie vor dem Wechsel des Bearbeitungsmodus. Markdown und Klartext öffnen sich im allgemeinen Editor. PDFs und Tabellen sind schreibgeschützt.

Wenn die Quelldatei geändert wurde oder Speichern fehlschlägt, sichern Sie Ihren Text und gleichen Sie ihn mit der neuesten Version ab.

Bei Seiten aus React- oder Vue-Projekten ist die Dateibearbeitung ausgeblendet. Bitten Sie den Agenten, die Quellkomponente zu ändern, die Seite neu zu bauen und dieselbe Karte zu aktualisieren. Bei einem Fehler bleibt die zuletzt gespeicherte Seite sichtbar. Sie können das Projekt in einem anderen Gespräch weiterbearbeiten.

## 5. „Veranstaltungsentwurf“ speichern und wiederherstellen

Speichern Sie nach vollständiger Synchronisierung unter „Projekt-Snapshots“ den „Veranstaltungsentwurf“. „Aktuelle Version“ bedeutet gleichen Inhalt wie das Projekt; derselbe Inhalt kann mehrere Namen haben.

Verschieben Sie die Karte und stellen Sie anschließend den Entwurf wieder her. Ein noch nicht als Snapshot gespeichertes neues Layout erscheint als automatischer Snapshot vor der Wiederherstellung. Haben Sie es bereits als „Layout 2“ gespeichert, wird kein Duplikat angelegt; stellen Sie diesen Snapshot wieder her.

Das Löschen eines Snapshots entfernt nur diesen Eintrag. Aktuelles Werk, Canvas und andere Snapshots bleiben erhalten.

Die Wiederherstellung aktualisiert gespeicherte Werke und die gemeinsame Canvas in allen verbundenen Fenstern. Kopieren Sie ungespeicherte Änderungen und stimmen Sie sich vorher mit Kollegen ab. Bitten Sie den Agenten im ursprünglichen Gespräch, vor dem Fortsetzen das aktualisierte Projekt zu lesen. Snapshots enthalten keine unsynchronisierten Entwürfe. Der Chatverlauf bleibt erhalten und alte Aufgaben werden nicht neu gestartet. Siehe [Speichern, Wiederherstellen und Exportieren](../studio-delivery/).

## 6. Gleichzeitige Änderungen zusammenführen

Zhou bearbeitet dieselbe Anmeldeseite, während Ihr Entwurf noch nicht synchronisiert ist. Sichern Sie eigene Texte und Anweisungen und bitten Sie dann einen Agenten mit Dateizugriff, die Versionen zu vergleichen.

> Die Anmeldeseite hat einen Konflikt. Vergleiche meinen Entwurf mit dem gespeicherten Projektstand.
> Behalte meinen grünen Button und übernimm den ergänzten Veranstaltungsort. Frage nach, wenn dieselbe Textstelle widersprüchliche Anforderungen hat.
> Prüfe die Zusammenführung und melde, ob sie mit dem Projekt synchronisiert ist.

Ändert sich die Datei erneut, muss der Vergleich wiederholt werden. Nicht zusammenführbare Dateien und widersprüchliche Anforderungen entscheiden Sie. Warten Sie danach erneut auf Prüfung und Synchronisierung.

## 7. Nach Abbruch oder Sandbox-Neuaufbau fortfahren

- **Verbindung unterbrochen**: Sichern Sie ausstehende Änderungen, halten Sie die Seite offen und verbinden Sie denselben Dienst erneut. Prüfen Sie Projekt und Gespräch vor der Fortsetzung.
- **Manuell gestoppt**: Prüfen Sie bereits gespeicherte Ergebnisse. Stoppen nimmt diese nicht zurück; begonnene Generierungen können Nutzung verursachen.
- **Sandbox neu erstellt**: Die ursprüngliche Aufgabe endet. Unterstützte Dienste können gespeicherte Werke und Eingabedateien wieder laden; ungespeicherte Entwürfe und abgebrochene Aufgaben sind nicht garantiert wiederherstellbar. Prüfen Sie das Werk und senden Sie eine neue Aufgabe.
- **Modell oder Werkzeug fehlt**: Prüfen Sie Dienstfunktionen, Agent-Anmeldung, Kontorechte und nötige Produktlizenzen. Wiederverbinden allein behebt diese Bedingungen nicht.
