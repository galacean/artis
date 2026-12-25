# Zusammenarbeit auf der Leinwand in mehreren Fenstern

Fenster, die dasselbe Projekt auf demselben Dienst öffnen, teilen den Leinwandinhalt. Ein Fenster kann das Gesamtbild zeigen, während Sie im anderen die Überschrift vergrößert bearbeiten. Textänderungen werden in beide Fenster synchronisiert; Zoom, Verschiebung und Auswahl bleiben unabhängig.

![Zwei Fenster desselben Projekts mit eigenem Zoom](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/mivyTKkMSB4AAAAAQWAAAAgADuimAQFr/original)

> Zwei Fenster desselben Projekts mit eigenem Zoom

Die Online-Anzahl zählt die mit dem Projekt verbundenen Leinwandfenster. Öffnet eine Person zwei Fenster, zählt dies als zwei Verbindungen.

## Bearbeiten und rückgängig machen

Bearbeitungen aus allen Fenstern werden automatisch synchronisiert. Änderungen verschiedener Eigenschaften können zusammengeführt werden; bei gleichzeitigen Änderungen derselben Eigenschaft ist die synchronisierte Ansicht maßgeblich. Prüfen Sie danach das Endergebnis.

Rückgängig und Wiederholen arbeiten anhand der im aktuellen Fenster ausgelösten Bearbeitungen: Sie setzen dessen Änderungen zurück, nicht direkt die eines anderen Fensters. Die dadurch entstehenden Inhaltsänderungen werden ebenfalls synchronisiert. Generierungsaufgaben gehören nicht zum Leinwandverlauf; nach erneutem Öffnen eines Fensters sollten Sie sich zur Wiederherstellung nicht auf den vorherigen Rückgängig-Stapel verlassen.

## Agentenvorschläge und gleichzeitige Bearbeitung

Vor dem Senden einer Leinwandaufgabe wartet der Arbeitsbereich auf die Synchronisierung der aktuellen Änderungen und stellt den gespeicherten Leinwandzustand des Projekts als Kontext bereit. Beim Anwenden eines Vorschlags werden Version und Inhalt der gemeinsamen Leinwand geprüft, damit alte Vorschläge keine neueren Änderungen überschreiben.

Während ein Vorschlag angewendet wird, ist die Bearbeitung im aktuellen Fenster vorübergehend gesperrt; andere Fenster können die gemeinsame Leinwand weiterhin ändern. Hat sich der Zustand bei der Übermittlung geändert, synchronisiert der Arbeitsbereich die Leinwand erneut. Prüfen Sie das Ergebnis und lassen Sie den Agenten einen Vorschlag auf Grundlage des aktuellen Zustands erstellen. Senden Sie veraltete Aktionen nicht wiederholt. Siehe [Versionsänderungen und Bestätigungsgrenzen](../agent-safety/).

## Verbindungsunterbrechung

Zeigt die Titelleiste „Zusammenarbeit wird erneut verbunden“, warten Änderungen im aktuellen Fenster möglicherweise noch auf Synchronisierung. Lassen Sie das Fenster geöffnet, prüfen Sie lokalen Dienst und Netzwerk und warten Sie auf die Wiederherstellung. Danach werden ausstehende Bearbeitungen erneut synchronisiert und gesendet. Prüfen Sie den Speicherstatus, bevor Sie das Fenster schließen.

Bei fehlgeschlagener Synchronisierung prüfen Sie die Fehlermeldung am Statuspunkt und nutzen Sie die verfügbare Wiederholungsfunktion. Während einer Unterbrechung ist der aktuelle Stand möglicherweise nicht gespeichert. Laden Sie die Seite nicht neu, damit unsynchronisierte Änderungen nicht verloren gehen.

Lesen Sie als Nächstes [Speichern, Wiederherstellen und Exportieren](../studio-delivery/) und [Ansichtsfenster, Verlauf und Schnellaktionen](../canvas-viewport/).
