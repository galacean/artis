# Speichern, Wiederherstellen und Exportieren

Prüfen Sie nach der Bearbeitung oder Generierung den Projektstatus und wählen Sie die auszuliefernden Inhalte. Speichern und Exportieren sind unterschiedliche Vorgänge: Speichern erhält den Projekt- bzw. Leinwandzustand, Exportieren erzeugt herunterladbare Dateien.

## Automatisches Speichern und Synchronisieren

Agent Studio synchronisiert und speichert Bearbeitungen automatisch über die gemeinsame Projektleinwand. Der Statuspunkt in der Titelleiste zeigt den Lade- oder Speicherstatus. Bei fehlgeschlagener Synchronisierung können Sie den Mauszeiger darüber halten, Fehlerdetails ansehen und das Speichern erneut versuchen. Oben rechts erscheint zudem die Anzahl verbundener Leinwände oder „Zusammenarbeit wird erneut verbunden“.

Mehrere Fenster desselben Projekts führen manuelle Änderungen zusammen; eine Leinwand muss die andere nicht vollständig überschreiben. Auswahl und Ansichtsfenster bleiben unabhängig, und Rückgängig verwendet die im aktuellen Fenster ausgelösten Bearbeitungen. Einzelheiten stehen unter [Zusammenarbeit auf der Leinwand in mehreren Fenstern](../studio-collaboration/).

Prüfen Sie vor dem Schließen den Speicherstatus. Bei einer Unterbrechung bleiben ausstehende Änderungen in der aktuellen Sitzung; lassen Sie die Seite offen, stellen Sie die Verbindung wieder her und warten Sie die Synchronisierung ab. Agentenvorschläge prüfen weiterhin Leinwandversion und Inhalt. Prüfen Sie bei veralteten oder fehlgeschlagenen Vorschlägen die aktuelle Leinwand und erzeugen Sie den Vorschlag erneut.

## Unterbrochene Aufgaben wiederherstellen

Prüfen Sie bei einem unterbrochenen Dialog zunächst die Dienstverbindung und öffnen Sie dann den ursprünglichen Dialog im Verlauf. Für unfertige UI-Designentwürfe erscheinen „Fortsetzen“ oder „Verwerfen“: Fortsetzen verwendet den Projektentwurf weiter, Verwerfen beendet dessen Arbeitsablauf. Der Status von Medienaufgaben bleibt im ursprünglichen Dialog. Der Arbeitsbereich setzt Medienaufgaben nicht fort; „Erneut generieren“ erstellt eine neue Aufgabe.

## Dateibasierte Werke synchronisieren und Projekte archivieren

Prüfen Sie bei dateibasierten Werken Synchronisierung und Diagnose unter „Werkinformationen“. Warten Sie auf „Mit Projekt und Leinwand synchronisiert“ und prüfen Sie den Speicherstatus in der Titelleiste, bevor Sie ein Archiv speichern.

Öffnen Sie „Projektarchiv“ im Projektmenü oben links, um synchronisierte Werke und Leinwände zu speichern oder wiederherzustellen. Die Wiederherstellung betrifft alle verbundenen Fenster; prüfen Sie ihren Umfang. Nicht synchronisierte Entwürfe sind nicht im Archiv enthalten. Auch Chatverlauf und laufende Aufgaben werden nicht auf den Archivstand zurückgesetzt.

Lassen Sie den Agenten nach der Wiederherstellung die Projektänderungen abrufen. Bewahren Sie bei Konflikten den Entwurf auf und vergleichen und vereinen Sie die Änderungen. Schritte und Sandbox-Wiederherstellung finden Sie unter [Praxisbeispiel dateibasierte Werke](../studio-file-works/).

## Auswahl exportieren

Wählen Sie Leinwandinhalte und öffnen Sie „Auswahl exportieren“. Der Dialog bietet Formate und Einstellungen passend zum Elementtyp.

| Inhalt | Formate und Aktionen | Einstellmöglichkeiten |
| --- | --- | --- |
| Bilder | PNG, JPEG, WebP; mehrere Bilder einzeln oder zusammen exportieren | Original-, voreingestellte oder benutzerdefinierte Größe; JPEG/WebP-Qualität |
| Gruppe | PSD oder Bild | Einstellungen je nach Format |
| Video | MP4, GIF, JPEG-Vorschau | Benutzerdefinierte Größe; GIF-Bildrate |
| Animation | Effects JSON | Optionen im Dialog |
| Fertiger HTML-Prototyp | Einzeln herunterladen oder als ZIP | Seiten und benötigte Ressourcen prüfen |

Designrichtlinien werden über ihr eigenes Ergebnismenü als Markdown oder ZIP exportiert; unfertige UI-Entwürfe können nicht als fertiges Produkt exportiert werden. Für Projekte zur weiteren Bearbeitung verwenden Sie Projektspeicherung und Archiv.

Während des Exports können Sie den Fortschritt sehen oder abbrechen. Prüfen Sie bei Fehlern Meldung und Parameter; öffnen Sie nach Erfolg die Datei und kontrollieren Sie Größe, Ausschnitt und Inhalt. Hinweise zur Fehlersuche stehen in den [häufigen Fragen](../faq/#speichern-und-exportieren).

![HTML-Prototypoptionen beim Auswahl-Export](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> HTML-Prototypoptionen beim Auswahl-Export
