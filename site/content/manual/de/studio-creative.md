# Kreative Beratung und Bestätigung

Ein kreativer Prozess muss nicht mit einem vollständigen Prompt beginnen. Sie können zunächst mit dem Agenten Zweck und Richtung besprechen, dann Anforderungen ergänzen, den Plan bestätigen und generieren. Agent Studio trennt das Sammeln von Antworten von der Generierung; strukturierte Abläufe gibt es derzeit für UI-Design und Bilder.

## Mit dem Ziel beginnen

Beschreiben Sie, welches Problem das Werk lösen soll, für wen und wo es eingesetzt wird, welche Referenzen vorliegen und was erhalten bleiben muss. Zum Beispiel:

```text
我想为创作工作坊做一张活动海报。
请先建议两种视觉方向，确认用途、比例和文案后再生成。
我已经确定活动名称，不要改写；其他细节可以给建议。
```

Der Agent kann zunächst Vorschläge erläutern und anschließend eine Fragekarte anzeigen; bei ausreichenden Informationen kann er auch direkt ausführen. Wenn Sie den Plan zuerst prüfen möchten, sagen Sie dies ausdrücklich. Das Absenden einer Fragekarte kann die Generierung fortsetzen. Wenn Sie nur diskutieren möchten, prüfen Sie vorher die Kartenbeschreibung oder wählen Sie „Aufgabe abbrechen“.

## Fragekarten beantworten

Fragekarten können Text-, Einfachauswahl-, Mehrfachauswahl- und Zahlenfelder enthalten. Füllen Sie Pflichtfelder aus und prüfen Sie Empfehlungen. Für andere Antworten nutzen Sie die gegebenenfalls verfügbare freie Eingabe. Eine Empfehlung trifft keine Auswahl für Sie.

„Bestätigen“ sendet die aktuellen Antworten, „Aufgabe abbrechen“ beendet die Beratung. Eingereichte Karten bleiben als solche erhalten; alte Karten können keine neue Version der Anforderungen ändern. Wurde dieselbe Frage bereits in einem anderen Fenster bearbeitet, aktualisieren Sie den Status und senden Sie alte Antworten nicht wiederholt.

![Fragekarte mit Bildauswahl, eigenen Antworten und Bestätigung](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/SHVlSL3N1NEAAAAAQXAAAAgADuimAQFr/original)

> Fragekarte mit Bildauswahl, eigenen Antworten und Bestätigung

Prüfen Sie vor dem Absenden Pflichtangaben wie Zweck, Seitenverhältnis und Text.

Wenn nur eine Frage offen ist und keine Anhänge oder Elementreferenzen vorliegen, können Sie auch direkt im Eingabefeld in natürlicher Sprache antworten; der Arbeitsbereich leitet die Antwort an die Beratung weiter. Bei mehreren offenen Fragen, erforderlichen exakten Optionen oder Validierungsfehlern verwenden Sie vorzugsweise die jeweilige Karte.

## Nach Bestätigung des Plans generieren

Prüfen Sie vor dem Absenden einer Fragekarte oder einer ausdrücklichen Generierungsanfrage Werktyp, Anzahl, Seitenverhältnis bzw. Maße, Inhalt, Stil und Referenzen. Aktuell werden Antworten über Fragekarten gesammelt und eingereicht; es gibt keinen festen separaten Schritt mit einer Karte zur „abschließenden Bestätigung“. Prüfen Sie beim UI-Design auch interaktiven Prototyp oder visuellen Entwurf, Gerät, Designrichtlinien und Bildstrategie: Generierte Bilder oder Platzhalter beeinflussen Ergebnis und Generierungsaufrufe.

Senden Sie bei Änderungsbedarf eindeutige neue Anforderungen, damit der Agent sie aktualisiert und erneut bestätigt. Bestätigen Sie geänderte Pläne nicht mit alten Karten. Abbrechen beendet nur die aktuelle Aufgabe; bestehende Werke werden nicht gelöscht und bereits angenommene Generierungsanfragen nicht zurückgezogen.

![Bildgenerierung nach dem Absenden der Anforderungen](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/5AHURY70OLkAAAAAQWAAAAgADuimAQFr/original)

> Bildgenerierung nach dem Absenden der Anforderungen

Beim Senden über den Schnelleinstieg „UI-Design“ werden gewähltes Ergebnis, Gerät und Richtlinien direkt mit der Nachricht übermittelt, ohne zusätzlichen Bestätigungsdialog. Die Bilderweiterung auf der Leinwand wird über ihre Anwenden-Schaltfläche übermittelt. Solche ausdrücklichen Aktionen erfordern nicht jedes Mal einen neuen Fragebogen; prüfen Sie Eingaben und Einstellungen vor der Ausführung.

## Drei Aktionen unterscheiden

| Aktion | Was bestätigt wird | Was danach zu prüfen ist |
| --- | --- | --- |
| Kreativanforderungen bestätigen | Werk und Umfang der aktuellen Generierung | Status und Ergebnis der Generierungsaufgabe |
| Leinwandvorschlag bestätigen | Konkrete Änderungen an aktuellen Elementen | Ausführungsstatus und Änderungen der Leinwand |
| Ergebnis hinzufügen oder wechseln | Ein generiertes Ergebnis bzw. eine Version auf der Leinwand verwenden | Aktueller Einbindungsstatus und Version auf der Leinwand |

Die Bestätigung der Anforderungen bedeutet weder, dass ein Leinwandvorschlag angewendet wurde, noch dass das Ergebnis hinzugefügt ist. Leinwandvorschläge ohne zusätzliche Bestätigung können automatisch ausgeführt werden; siehe [Vorschläge prüfen und anwenden](../agent-proposals/).

## Nach einer Unterbrechung fortfahren

Öffnen Sie das ursprüngliche Projekt und den Dialog erneut und prüfen Sie offene Fragen und Aufgabenstatus. Eingereichte Antworten erscheinen im Verlauf; verwenden Sie für offene Fragen die neueste Karte. Eine wiederhergestellte Verbindung macht eine alte Bestätigung nicht zur Autorisierung eines neuen Plans.

Prüfen Sie bei fehlgeschlagener Übermittlung zuerst Status und Fehler. Die Aufgabe wurde möglicherweise bereits angenommen, aber das Ergebnis noch nicht synchronisiert; erstellen Sie kostenpflichtige Generierungen nicht vorschnell erneut. „Erneut generieren“ für Bilder ist eine neue Aufgabe; „Fortsetzen“ für unfertige UI-Entwürfe ist ein anderer Wiederherstellungsweg, siehe [Speichern, Wiederherstellen und Exportieren](../studio-delivery/).

## Nach der Generierung weiterarbeiten

Prüfen Sie zuerst das Ergebnis und entscheiden Sie dann, ob Sie es zur Leinwand hinzufügen, Medien wiederverwenden oder Teile ändern. Bei UI-Prototypen können Sie Zielversion und zu erhaltende Bereiche angeben; bei Bildern sollten Sie klären, ob neues Material erzeugt, das aktuelle Bild ersetzt oder nur das Leinwandlayout geändert werden soll. Je genauer Sie Objekt und Vorgaben beschreiben, desto leichter lässt sich das Ergebnis prüfen.

Lesen Sie weiter unter [Vollständiges Praxisbeispiel](../studio-quickstart/), [UI-Design](../studio-ui-design/) und [Mediengestaltung](../studio-media/).
