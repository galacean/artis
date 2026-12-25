# Häufige Fragen

Finden Sie Antworten nach Aufgabenbereich. Die Schritte auf dieser Seite gelten für Agent Studio; integrierende Hosts beschreiben Werkzeuge und Einstellungen in ihren eigenen Produkthandbüchern.

## Leinwand und Bearbeitung

### Warum sind manche Werkzeuge nicht verfügbar?

Nach dem Laden der Leinwand aktiviert Agent Studio die für die aktuelle Auswahl unterstützten Werkzeuge. Heben Sie die Auswahl auf oder wählen Sie ein Element des passenden Typs und prüfen Sie, ob der Agent gerade eine Leinwandaktion ausführt. Integrierende Hosts zeigen nur angebundene Werkzeuge.

### Was tun, wenn Inhalte nach dem Zoomen nicht mehr sichtbar sind?

Verwenden Sie in Agent Studio „Leinwand einpassen“ für die Gesamtansicht oder wählen Sie ein Element und „Auswahl fokussieren“. Den Zoomfaktor wählen Sie im Menü oben an der Leinwand. Die Position der Steuerung in integrierenden Hosts hängt von deren Oberfläche ab.

### Warum stellt Rückgängig nicht den erwarteten Zustand wieder her?

Rückgängig setzt nur im Bearbeitungsverlauf erfasste Aktionen zurück. Generierungsaufgaben und das Laden externer Ressourcen werden in Agent Studio nicht als einzelne Leinwandbefehle erfasst; integrierende Hosts definieren ihren Verlauf selbst. Prüfen Sie die aktuelle Leinwand, damit wiederholtes Rückgängigmachen nicht versehentlich andere Änderungen entfernt.

### Was tun, wenn ein importiertes Bild oder Video nicht erscheint?

Prüfen Sie, ob das Format unterstützt wird, die Datei zugänglich und die Leinwand nicht gesperrt ist. Warten Sie das Laden ab; schlägt es weiterhin fehl, wählen Sie die Datei erneut und prüfen Sie die Hinweise zu Ressourcenbeschränkungen.

## Zusammenarbeit mit Agenten

### Der Agent hat geantwortet, aber die Leinwand ist unverändert. Ist das normal?

Ja. Gewöhnliche Fragen und Antworten ändern die Leinwand nicht. Leinwandvorschläge müssen geprüft werden; gültige Vorschläge ohne Bestätigungsbedarf werden automatisch ausgeführt, andere warten auf Anwenden oder Ablehnen. Die Generierung eines Ergebnisses bedeutet ebenfalls nicht, dass es zur Leinwand hinzugefügt wurde.

### Warum meldet ein Vorschlag, dass die Leinwand bereits geändert wurde?

Ändert sich nach Erstellung eines Vorschlags die Leinwandversion, ist der Vorschlag veraltet und kann nicht angewendet werden. Prüfen Sie die aktuelle Leinwand und lassen Sie den Agenten anhand des neuesten Zustands einen neuen Vorschlag machen.

### Warum muss eine Aktion bestätigt werden?

Löschen, Überschreiben und Massenänderungen wirken auf die im Vorschlag aufgeführten Ziele. Prüfen Sie Ziele und Auswirkungen einzeln und bestätigen Sie gemäß den Produkthinweisen; lehnen Sie bei Unsicherheit ab.

### Warum ist die Leinwand während einer Agentenaktion gesperrt?

Agent Studio sperrt beim Anwenden einer Leinwandaktion die Bearbeitungssteuerung im aktuellen Fenster. Warten Sie den Abschluss ab und prüfen Sie das Ergebnis. Andere Zusammenarbeitsfenster können weiter bearbeiten; bei der Übermittlung wird die Version zusätzlich geprüft. Prüfen Sie bei einem Fehler zuerst bereits erfolgte Änderungen. Integrierende Hosts implementieren eigene Sperrrichtlinien.

## Arbeitsbereich und Generierung

### Wie wechsle ich Sprache oder helles bzw. dunkles Design?

Öffnen Sie „Einstellungen → Allgemein“ und ändern Sie Anzeigesprache und Oberflächendesign oder wählen Sie die Systemeinstellung. Standardmäßig folgt die Sprache dem Browser. Ein Wechsel erhält Entwürfe und laufende Aufgaben, übersetzt aber keine vorhandenen Nachrichten oder Werke. Siehe [Arbeitsbereichseinstellungen](../studio-workspace/#anzeigesprache-theme-und-benachrichtigungen).

### Warum kann ich keine Nachricht senden?

Prüfen Sie zuerst die Dienstverbindung und ob der gewählte Agent verfügbar ist. Kontrollieren Sie bei API Providers, ob API key, Dienstadresse und Modell korrekt konfiguriert sind.

### Welcher Agent kann Projektdateien bearbeiten?

Wählen Sie einen Agenten mit Dateizugriff, etwa lokalen Codex oder einen Remote-Agenten mit Arbeitsbereich. Prüfen Sie Anmeldung und Ausführungsrechte. API Providers helfen im Chat und auf der Canvas, lesen oder schreiben Ihre Projektdateien aber nicht direkt.

### Warum ist mein ursprüngliches Projekt nach einem Dienstwechsel nicht sichtbar?

Jeder Dienst speichert eigene Projekte. Prüfen Sie die Adresse und verbinden Sie den ursprünglichen Dienst. Verwenden Sie ein eigenes `--data-dir` erneut. Ein gleichnamiges neues Projekt lässt die alten Daten beim früheren Dienst. Für eine Migration nutzen Sie die Verfahren des Betreibers.

### Warum zeigt die Leinwand nach der Dateigenerierung noch alte Inhalte?

Wählen Sie das Werk und öffnen Sie in der schwebenden Werkzeugleiste „Werkinformationen“, um Synchronisierung und Diagnose zu prüfen. Die Leinwand zeigt möglicherweise noch den zuletzt gespeicherten Stand; prüfen Sie das Ergebnis erst nach „Mit Projekt und Leinwand synchronisiert“. Erscheint ein neues Werk nicht oder ist der Arbeitsbereichszustand nicht verfügbar, lassen Sie den Agenten im ursprünglichen Dialog prüfen und reparieren. Bewahren Sie bei Konflikten den Entwurf auf und führen Sie ihn zusammen. Siehe [Praxisbeispiel Veranstaltungswebseite](../studio-file-works/).

### Kann ich Online-Artis mit einem einzigen npx-Befehl verbinden?

Zeigt die Kopplungsseite `npx`, kopieren Sie den vollständigen Befehl. Bei `pnpm app:connect` führen Sie ihn im Stammverzeichnis des Artis-Repositorys mit installierten Abhängigkeiten aus. Beide Wege benötigen keine globale CLI-Installation. Siehe [Artis Connect Verbindungsleitfaden](../artis-connect/).

### Warum erscheinen trotz konfiguriertem Provider keine Modelle?

Prüfen Sie API key, Base URL und ob das Konto die Modellliste lesen darf. Kann ein voreingestellter Provider keine Modelle finden, geben Sie, soweit die Einstellungen es erlauben, eine benutzerdefinierte Modell-ID ein. Prüfen Sie den Speicherstatus vor dem Senden.

### Warum ist die Generierung von Bildern, Videos oder Audio nicht verfügbar?

Medien- und Agentendienste werden getrennt konfiguriert. Prüfen Sie Medien-Provider, zugehöriges Modell und Unterstützung für den Ausgabetyp. Warten Sie auf das Speichern der Konfiguration und versuchen Sie es erneut.

### Warum erscheint ein generiertes UI-Ergebnis nicht auf der Leinwand?

Generieren und Hinzufügen zur Leinwand sind zwei Schritte. Sehen Sie sich das Ergebnis zuerst an und wählen Sie dann Hinzufügen oder wechseln Sie zur Zielversion. Erst der Status „Hinzugefügt“ zeigt, dass die Leinwand aktualisiert wurde.

### Was tun bei einem unterbrochenen Dialog oder einer UI-Designaufgabe?

Prüfen Sie zuerst die Dienstverbindung. Stellen Sie den Dialog über Verlauf oder erneute Verbindung wieder her; unfertige UI-Designentwürfe können Sie fortsetzen oder verwerfen.

## Speichern und Exportieren

### Wie erkenne ich beim Bearbeiten in mehreren Fenstern, dass gespeichert wurde?

Leinwandänderungen desselben Projekts werden synchronisiert und zusammengeführt. Prüfen Sie Online-Anzahl und Speicherstatus in der Titelleiste. Bei „Zusammenarbeit wird erneut verbunden“ oder einem Speicherfehler lassen Sie das Fenster geöffnet, prüfen den lokalen Dienst und warten auf die Wiederherstellung. Schließen oder aktualisieren Sie die Seite nicht vor Abschluss der Synchronisierung. Siehe [Zusammenarbeit in mehreren Fenstern](../studio-collaboration/).

### Warum schlägt ein Agentenvorschlag nach Änderungen in einem anderen Fenster fehl?

Manuelle Änderungen können zusammengeführt werden, aber bei der Übermittlung eines Agentenvorschlags werden Version und Inhalt geprüft. Hat sich die gemeinsame Leinwand nach Erstellung geändert, synchronisieren und prüfen Sie zunächst den aktuellen Stand und lassen Sie den Agenten den Vorschlag neu erzeugen.

### Warum fehlt der ausgewählte Inhalt in den Exportoptionen?

Der Exportdialog zeigt unterstützte Formate nach Elementtyp. Unfertige UI-Ergebnisse und Designrichtlinien gehören nicht zu den von „Auswahl exportieren“ unterstützten Leinwandelementen. Prüfen Sie die Typgruppen im Dialog und die Auswahl.

### Was tun, wenn der Export fehlschlägt?

Prüfen Sie, ob Inhalt und Format unterstützt werden, die Größenangaben vollständig sind und welche Fehlermeldung der Dialog zeigt. Bei manchen Animationen oder Prototypen muss die Generierung vor dem Export abgeschlossen sein.

Besteht das Problem weiter, notieren Sie Produktversion, Schritte zur Reproduktion und Fehlermeldung und kontaktieren Sie das Supportteam des Hostprodukts.

## Anforderungen, Versionen und Nutzung

### Warum haben manche Änderungen keine Anwenden-Schaltfläche?

Studio führt gültige Vorschläge ohne Bestätigungsbedarf automatisch aus. Wenn Sie zuerst diskutieren möchten, verlangen Sie ausdrücklich nur Vorschläge und noch keine Änderungen. Bestätigungspflichtiges Löschen oder Überschreiben wartet auf eine Entscheidung. Siehe [Vorschläge](../agent-proposals/).

### Warum muss ich nach Bestätigung der Anforderungen noch zur Leinwand hinzufügen?

Die Anforderungsbestätigung autorisiert die aktuelle Generierung, die Bestätigung eines Leinwandvorschlags entscheidet über konkrete Änderungen und das Hinzufügen oder Wechseln bestimmt das verwendete Ergebnis. Diese drei Schritte sind unabhängig; siehe [Kreative Beratung](../studio-creative/).

### Wo erstelle ich Designrichtlinien?

Fordern Sie sie über einen allgemeinen Agenten an und schließen Sie Beratung und Bestätigung ab. Wählen Sie sie nach der Generierung in den Projektrichtlinien späterer UI-Aufgaben. Das Schnellergebnismenü bietet nur Prototypen und visuelle Entwürfe; siehe [Designrichtlinien](../studio-ui-design/).

### Warum wird die Nutzung als teilweise oder unbekannt angezeigt?

Manche Modell- oder Mediendienste melden keine vollständigen Statistiken. Unbekannt bedeutet nicht null und erlaubt keine genaue Kostenberechnung. Stoppen oder Rückgängigmachen auf der Leinwand widerruft keine bereits angenommene kostenpflichtige Generierung.

### Muss mein Produkt das vollständige Studio integrieren?

Nein. Sie können nur die Artis-Leinwand oder zusätzlich das öffentliche Agent SDK und einen eigenen Modelldienst verwenden. Das vollständige Studio ist eine weitere Referenzoption. Siehe [Entwicklerüberblick](../developer-overview/).
