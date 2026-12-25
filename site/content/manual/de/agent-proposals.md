# Vorschläge prüfen und anwenden

Ein Agentenvorschlag enthält eine oder mehrere Leinwandaktionen. Agent Studio führt geprüfte Vorschläge ohne Bestätigungsbedarf automatisch aus; andernfalls wartet es, bis Sie den Vorschlag anwenden oder ablehnen. Integrierende Hosts können andere Richtlinien verwenden.

## Vorschläge ansehen

Lesen Sie die Beschreibung und prüfen Sie Ziel, erwartete Änderungen und Umfang. In Agent Studio zeigt die Statuszeile eines Vorschlags den Prüf- bzw. Ausführungsstatus und die Aufgabenbeschreibung; bei ausstehender Bestätigung werden Risiken und Handlungsmöglichkeiten angezeigt. Integrierende Hosts stellen die Informationen in ihrer eigenen Oberfläche dar. Eine bestandene Prüfung bedeutet noch keine erfolgreiche Ausführung. Maßgeblich sind der endgültige Status und das Ergebnis auf der Leinwand.

Für bestätigungspflichtige Vorschläge wird eine Karte zum Anwenden oder Ablehnen angezeigt. Die Entscheidung liegt bei Ihnen.

## Bedeutung der Statusanzeigen

| Oberflächenstatus | Bedeutung | Empfohlene Aktion |
| --- | --- | --- |
| Prüfung läuft | Das Produkt prüft Aktionen und Ziele | Warten Sie das Prüfergebnis ab und senden Sie nicht erneut |
| Kann angewendet werden / Bestätigung erforderlich | Die Prüfung war erfolgreich; Aktionen ohne Bestätigungsbedarf werden automatisch ausgeführt, andere warten auf eine Entscheidung | Warten Sie auf die automatische Ausführung oder bestätigen Sie nach Prüfung von Ziel, Umfang und Risiken |
| Wird angewendet | Die Aktion wurde zur Ausführung an die Leinwand übergeben | Warten Sie auf den Abschluss und vermeiden Sie gleichzeitige Bearbeitung |
| Angewendet | Die Leinwand meldet den Abschluss der Aktion | Prüfen Sie das tatsächliche Ergebnis, bevor Sie fortfahren |
| Leinwand wurde bereits geändert | Der Zustand, auf dem der Vorschlag beruht, ist veraltet | Prüfen Sie die aktuelle Leinwand und fordern Sie einen neuen Vorschlag an |
| Auf der aktuellen Leinwand nicht unterstützt | Host oder aktuelle Auswahl kann die Aktion nicht ausführen | Wählen Sie ein anderes Ziel oder nutzen Sie eine manuelle Produktfunktion |
| Aktion fehlgeschlagen | Ausführung oder Ergebnissynchronisierung ist fehlgeschlagen | Prüfen Sie Fehler und aktuellen Leinwandzustand, bevor Sie es erneut versuchen |

## Anwenden oder ablehnen

Entspricht ein bestätigungspflichtiger Vorschlag Ihren Erwartungen, wählen Sie „Anwenden“. Andernfalls wählen Sie „Ablehnen“ und beschreiben die gewünschten Anpassungen. Prüfen Sie die Leinwand, sobald „Angewendet“ angezeigt wird. Die Bestätigung von Gestaltungsanforderungen und die Vorschau eines UI-Ergebnisses sind separate Schritte und wenden den Leinwandvorschlag nicht für Sie an.

Die Ablehnen-Schaltfläche erscheint nur bei ausdrücklich bestätigungspflichtigen Vorschlägen. Gültige Aktionen ohne Bestätigungsbedarf werden automatisch ausgeführt und lassen sich nicht durch Warten auf eine Schaltfläche verhindern. Wenn Sie zunächst diskutieren möchten, formulieren Sie ausdrücklich „Nur Vorschläge machen, noch nichts ändern“. Prüfen Sie bereits ausgeführte Änderungen und machen Sie sie gegebenenfalls über den unterstützten Leinwandverlauf rückgängig oder fordern Sie eine Überarbeitung an.

## Wenn eine Aktion fehlschlägt

Falls ein Vorschlag fehlschlägt oder nur teilweise umgesetzt wird, lesen Sie zunächst Fehlermeldung und Ausführungsstatus. Prüfen Sie den aktuellen Leinwandinhalt und entscheiden Sie dann, ob Sie es erneut versuchen, die Aufgabe aufteilen oder einen neuen Vorschlag anfordern. So vermeiden Sie Wiederholungen bei unklarem Status.

„Übermittlung erneut versuchen“ und „Synchronisierung erneut versuchen“ stellen die Ergebnisübermittlung und Speicherung wieder her; sie starten keine neue Generierung. Eine Aktion kann bereits auf der Leinwand wirksam sein, während ihr Ergebnis noch auf Synchronisierung wartet. Prüfen Sie zuerst Leinwand und Fehler und nutzen Sie dann die Wiederherstellungsfunktion der Oberfläche. Senden Sie nicht dieselbe Änderung erneut, um die Ergebnisübermittlung zu ersetzen.

Was bei einer Änderung der Leinwand nach Erstellung eines Vorschlags gilt, erfahren Sie unter [Versionsänderungen und Bestätigungsgrenzen](../agent-safety/).
