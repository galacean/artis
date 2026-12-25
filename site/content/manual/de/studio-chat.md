# Agentendialog und Kontext

Beschreiben Sie Ihr kreatives Ziel im Dialog des Projektarbeitsbereichs. Der Agent kann anhand des vom Produkt bereitgestellten Projekt- und Leinwandkontexts antworten oder Leinwandaktionen vorschlagen.

## Aufgaben senden

Beschreiben Sie die Aufgabe im Eingabefeld und senden Sie sie ab. Beobachten Sie während der Ausführung Nachrichten und Aufgabenstatus; zum Beenden verwenden Sie die Stoppfunktion. Gewöhnliche Fragen und Antworten ändern die Leinwand nicht automatisch.

[Plugins](../studio-plugins/) können auf der Startseite und im Projektchat Modi hinzufügen. Beim Wechsel bleiben ungesendete Einstellungen erhalten. Nach dem Senden gelten für den verwendeten Modus wieder die Standardwerte.

In Agent Studio sendet Enter die Nachricht, Shift+Enter fügt einen Zeilenumbruch ein. Während der Ausführung ist das Eingabefeld vorübergehend deaktiviert und die Senden-Schaltfläche wird zur Stoppschaltfläche. Prüfen Sie nach Abschluss Antwort und Aufgabenaktivität sowie Leinwand- und Werkstatus; „Abgeschlossen“ im Dialog ersetzt das Speichern nicht.

Enthält die Antwort anklickbare Handlungsvorschläge, wird die Auswahl als Folgeaufgabe gesendet. Füllen Sie bei einer Fragekarte zuerst die Pflichtfelder aus. Vergewissern Sie sich vor einem Wechsel des Agenten oder Modelldienstes, dass die aktuelle Aufgabe beendet ist.

## Anhänge und Leinwandreferenzen

Fügen Sie Dateien über die Oberfläche hinzu oder referenzieren Sie relevante Leinwandelemente als Kontext. Referenzen helfen dem Agenten, das Objekt zu finden; prüfen Sie vor dem Senden, ob Anhänge und Referenzen zur Aufgabe passen.

Über die Büroklammer wählen Sie Dateien aus; Sie können Dateien auch hineinziehen oder Bilder einfügen. Pro Nachricht sind höchstens 8 Anhänge mit jeweils maximal 100 MiB zulässig. Danach erscheinen Dateinamen oder Vorschaubilder, die Sie vor dem Senden entfernen können. Chatanhänge erzeugen nicht automatisch Leinwandkarten. Über „Zum Dialog hinzufügen“ werden Dateikarten der Leinwand mit der Nachricht übermittelt; beim Dialogwechsel werden Referenzen geleert.

Zum Lesen von PDF-, Tabellen- und ähnlichen Dateien wählen Sie einen Agenten mit Dateiunterstützung. Agenten ohne Dateizugriff können nur unterstützte Bilder und insgesamt höchstens 64 KiB Text empfangen. Wird eine Datei als nicht lesbar gemeldet, wechseln Sie den Agenten oder fügen Sie den relevanten Text ein; die Originaldatei bleibt im Projekt. Dass die Leinwand eine Datei anzeigen kann, bedeutet nicht, dass der gewählte Agent sie lesen kann.

## Dialogsprache

Neue Aufgaben verwenden für Erklärungen, Zusammenfassungen und interaktive Fragen standardmäßig die Anzeigesprache unter „Einstellungen → Allgemein“. Sie können ausdrücklich eine andere Dialogsprache oder eine eigene Sprache für das Werk vorgeben. Ein Wechsel der Oberflächensprache übersetzt weder bestehende Nachrichten noch gespeicherte Werke; nach dem Wechsel eingereichte interaktive Formulare setzen den Dialog in der aktuellen Anzeigesprache fort.

## Dialogverlauf und Unterbrechungen

Ein Projekt kann mehrere Dialoge enthalten; über den Verlauf wechseln Sie zwischen ihnen oder setzen sie fort. Stellen Sie bei einer Unterbrechung zuerst wie angegeben die Verbindung wieder her und prüfen Sie letzte Nachrichten und Ausführungsstatus, um dieselbe Aufgabe nicht doppelt zu senden.

Während der Agent auf ein Befehlsergebnis wartet oder ein Vorschlag geprüft bzw. angewendet wird, verhindert Agent Studio den Wechsel von Projekt und Dialog. Prüfen Sie nach dem Stoppen, ob bereits Aktionen abgeschlossen wurden, bevor Sie fortfahren oder erneut senden.

Gibt der Agent einen Leinwandvorschlag zurück, lesen Sie [Vorschläge prüfen und anwenden](../agent-proposals/). Ergänzen Sie bei strukturierten Fragen oder interaktiven Karten die angeforderten Angaben.

## Von der Diskussion zur Ausführung

Ein allgemeiner Agent eignet sich für Beratung, Leinwandänderungen und Medienanfragen. „UI-Design“ bietet Einstellungen für Ergebnis, Gerät und Richtlinien; auch danach sind Begrüßung und Diskussion möglich. Erst eine ausdrückliche Aufforderung zum Erstellen oder Ändern einer Seite startet den Designprozess. Sobald ein Entwurf vorliegt, erscheint eine Leinwandvorschau; bei fortsetzbarem Fortschritt wird eine Wiederherstellungsfunktion angeboten. Für eine reine Diskussion können Sie ausdrücklich sagen: „Nur Vorschläge, noch nichts generieren oder ändern.“ Bei Fragekarten folgen Sie [Kreative Beratung und Bestätigung](../studio-creative/), bei Leinwandvorschlägen [Vorschläge prüfen und anwenden](../agent-proposals/).

Gültige Vorschläge ohne Bestätigungsbedarf werden automatisch ausgeführt; eine „Anwenden“-Schaltfläche erscheint nicht immer. Ein fertig generiertes Ergebnis ist außerdem nicht zwangsläufig zur Leinwand hinzugefügt.

Agenten mit Unterstützung für Dateierstellung können etwa Webseiten erzeugen, die nach erfolgreicher Prüfung automatisch mit der Leinwand synchronisiert werden, ohne jedes Ergebnis einzeln hinzuzufügen. Für weitere Änderungen geben Sie an: „Das ursprüngliche Werk aktualisieren und das Leinwandlayout beibehalten.“ Alle Schritte stehen unter [Praxisbeispiel Veranstaltungswebseite](../studio-file-works/).

![Fragekarte mit Bildauswahl, eigenen Antworten und Bestätigung](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Fragekarte mit Bildauswahl, eigenen Antworten und Bestätigung

![Rot markierte Canvas-Referenz und Entfernen-Aktion](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Rot markierte Canvas-Referenz und Entfernen-Aktion

Prüfen Sie vor dem Senden eines Bildes die Vorschau und ob der gewählte Agent Bilder verstehen kann.

## Ausführungsnutzung ansehen

Der Fußbereich einer Assistentennachricht zeigt verfügbare Nutzungsdaten, darunter Modellein- und -ausgabe sowie Medienstatistiken. „Teilweise“ oder „Unbekannt“ bedeutet, dass Dienste keine vollständigen Daten gemeldet haben; es bedeutet weder null Verbrauch noch einen Rechnungsbetrag. Erneutes Generieren ist eine neue Aufgabe. Auch das Stoppen garantiert nicht, dass ein externer Dienst die Anfrage nicht bereits angenommen hat.
