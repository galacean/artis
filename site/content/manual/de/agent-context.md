# Leinwandkontext und Dialog

Der Agent erzeugt Antworten oder Vorschläge anhand des Projekt-, Dialog- und Leinwandkontexts, den der Host übermittelt. Ein klar beschriebenes Ziel und Verweise auf relevante Dateien oder Leinwandelemente helfen ihm, sich auf die aktuelle Aufgabe zu konzentrieren.

## Das Ziel beschreiben

Beschreiben Sie, was geändert werden soll, welches Ergebnis Sie erwarten und was unverändert bleiben muss. Größere Ziele lassen sich in mehrere überprüfbare Schritte aufteilen.

Eine gut überprüfbare Anfrage enthält vier Angaben:

1. **Ziel**: Was soll in dieser Runde erreicht werden?
2. **Objekt**: Welches Element oder welcher Bereich soll geändert werden?
3. **Vorgaben**: Welche Texte, Bilder, Positionen oder Stile dürfen nicht verändert werden?
4. **Ergebnis**: Wie soll das fertige Bild aussehen?

```text
目标：
对象：
约束：
期望结果：
```

Beispielsweise lässt sich „Verschiebe die Hauptüberschrift über das Hauptbild und vergrößere die Schrift; Hauptbild und Hintergrund bleiben unverändert“ leichter überprüfen als „Mach das Bild schöner“.

## Kontext bereitstellen

Agent Studio unterstützt das Anhängen von Bilddateien und das Referenzieren aktueller Leinwandelemente. Ein integrierender Host stellt nur die von ihm angebundenen Kontexteingaben bereit. Wählen Sie nur Material aus, das für die aktuelle Aufgabe relevant ist. Elementreferenzen helfen dem Agenten, Objekte zu finden, erteilen aber keine zusätzlichen Berechtigungen.

In Agent Studio können Sie ein Leinwandelement auswählen und über die Funktion zum Hinzufügen zum Dialog als Referenz neben dem Eingabefeld anzeigen lassen. Unterstützte Bilddateien können Sie außerdem über die Anhangsschaltfläche, per Drag-and-drop oder durch Einfügen hinzufügen. Nicht benötigte Referenzen und Anhänge lassen sich vor dem Senden entfernen.

Eine Elementreferenz zeigt, welches Objekt besprochen wird; sie erteilt dem Agenten keine Änderungsberechtigung. Anhänge liefern Referenzmaterial außerhalb der aktuellen Leinwand. Fügen Sie möglichst nur aufgabenbezogene Dateien hinzu und prüfen Sie vor dem Senden die Referenzmarkierungen im Eingabefeld.

Wenn sich Objekte im markierten Bereich verschieben oder die Plätze tauschen, prüfe vor dem Senden die Auswahl. Die Vorschau bleibt bei der Nachricht und erscheint nicht in den Projektdateien.

## Änderungen auf der Leinwand markieren

Wähle links **Anmerken**. Setze per Klick eine Markierung oder ziehe ein Rechteck auf. Beschreibe die Änderung und drücke Enter, um die Notiz zum Chat hinzuzufügen. Markiere etwa die Überschrift und schreibe „Radtour am See“, dann die Schaltfläche mit „Hintergrund orange“. Ergänze im Eingabefeld „Datum und Ort beibehalten“ und sende beide Notizen zusammen.

Wähle eine Nummer oder eine Notiz über dem Eingabefeld, um sie zu bearbeiten oder zu verschieben. Dort kannst du Notizen auch löschen. Nach einem Werkzeugwechsel wähle **Notiz weiterbearbeiten**. Esc bricht die Bearbeitung ab, ein zweiter Druck beendet das Werkzeug. Entwürfe bleiben im aktuellen Tab pro Unterhaltung erhalten, auch bei einem Sendefehler. Lädst du die Seite vor der Bestätigung neu, prüft Artis beim erneuten Senden den ursprünglichen Auftrag und vermeidet eine doppelte Ausführung. Wähle normale Anhänge erneut aus. Pro Nachricht sind bis zu 12 Notizen möglich. Das nummerierte Bild zählt als ein Anhang. Markierungen erscheinen nicht im Export.

Artis erfasst beim Markieren den sichtbaren Seitenausschnitt. Wenn du zwischen Überschrift und Schaltfläche scrollst, erscheinen beide Ansichten getrennt in einem nummerierten Bild. Nenne das Bedienelement oder den ursprünglichen Text. Hat sich die Ansicht nach dem Neuladen geändert, stelle sie wieder her oder verschiebe die Markierung. Artis weist darauf hin, wenn nur eine Positionsskizze verfügbar ist. Bild und Notizen bleiben im Chatverlauf.

Auf veröffentlichten UI Design-Seiten kannst du an Überschriften und Schaltflächen Textfarbe, Schriftgröße, Fettdruck und Ausrichtung ausprobieren. Halte **Original anzeigen** zum Vergleich gedrückt. Beim Hinzufügen zum Chat kehrt die Seite zum Original zurück. Der Agent erhält beide Werte. Bei Folien sendet **Anmerken** in der Seitennavigation auch Seitenzahl und Dateipfad.

## Ein Dialog ändert nicht automatisch die Leinwand

Der Agent kann Fragen beantworten, Lösungen besprechen oder Leinwandvorschläge machen. Gewöhnliche Antworten ändern die Leinwand nicht automatisch. Konkrete Vorschläge werden nach der Produktprüfung je nach Hostrichtlinie automatisch ausgeführt oder warten auf Bestätigung. In Agent Studio werden gültige Vorschläge ohne Bestätigungsbedarf automatisch ausgeführt.

![Ausgewählter Anmeldeprototyp mit Zum Chat hinzufügen](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/HDVKQ7sNHYAAAAAAQTAAAAgADuimAQFr/original)

> Ausgewählter Anmeldeprototyp mit Zum Chat hinzufügen

![Rot markierte Canvas-Referenz und Entfernen-Aktion](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/TefzQpmeLEwAAAAAQFAAAAgADuimAQFr/original)

> Rot markierte Canvas-Referenz und Entfernen-Aktion

Im englischen Beispiel ist der Anmeldeprototyp ausgewählt. Dieselbe Aktion kann auch ausgewählte Text- oder Bildelemente referenzieren.

Beobachten Sie nach dem Senden den Ausführungsstatus. Während einer Aufgabe können Sie die Ausführung stoppen. Falls die Eingabe nicht gesendet werden konnte, prüfen Sie zuerst, ob der lokale Dienst und die gewählte Ausführungsart verfügbar sind. Abgeschlossene Antworten finden Sie im Dialogverlauf. Beim Wechsel des Dialogs werden die aktuellen Referenzen geleert, damit sie nicht versehentlich in eine andere Arbeit übernommen werden.

Enter sendet die Nachricht, Shift+Enter fügt einen Zeilenumbruch ein. Während der Ausführung ist das Eingabefeld deaktiviert und eine Stoppschaltfläche wird angezeigt. Prüfen Sie nach dem Stoppen zuerst die letzte Nachricht und den Leinwandstatus, bevor Sie erneut senden, um eine doppelte Ausführung zu vermeiden.

Welche Informationen und Werkzeuge dem Agenten zur Verfügung stehen, legt die Hostintegration fest. Die Zugänge und Bedienung in Agent Studio sind hier beschrieben; bei integrierenden Hosts definiert das jeweilige Produkt die Zugänge. Lesen Sie als Nächstes [Vorschläge prüfen und anwenden](../agent-proposals/), um mehr über Aktionsvorschläge zu erfahren.
