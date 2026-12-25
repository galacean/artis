# Mediengenerierung und -wiederverwendung

Agent Studio verwendet unabhängig konfigurierte Medienanbieter und -modelle für Bilder, Video und Audio. Die verfügbaren Aktionen hängen vom Dienst und Modell ab; Chat- und Medienmodelle ersetzen einander nicht.

## Die Aufgabe dem General Agent beschreiben

Aktivieren Sie Media Generation unter Einstellungen → Plugins und konfigurieren Sie anschließend den Medienanbieter und das Modell. Beschreiben Sie Zweck, Stil, Abmessungen, Referenzbilder oder Dauer im normalen Chat. Beim Deaktivieren verschwinden eigenständige Generierung und erneute Generierung; gespeicherte Medien bleiben zugänglich. UI Design kann weiterhin Bildmodelle aufrufen und Kosten verursachen.

Besprechen Sie bei Bildern die Richtung und nutzen Sie [Beratung und Bestätigung](../studio-creative/) vor der Generierung. Die aktuelle strukturierte Beratung umfasst Bilder und UI; Video/Audio bieten nicht unbedingt denselben Workflow mit Bestätigungskarten.

Wenn eine Aktion nicht verfügbar oder abgelehnt wird, prüfen Sie Anbieter, Ausgabetyp und Modell in den Medieneinstellungen. Unterstützung für Referenzbilder, Masken und Erweiterung variiert; die Bildgenerierung allein impliziert nicht jede Bearbeitungsfunktion.

## Vorschau und Neugenerierung

Abgeschlossene Asset-Karten zeigen Typ, Name, Größe und Ergebnis. Prüfen oder spielen Sie den Inhalt ab, bevor Sie ihn wiederverwenden. Video und Audio verfügen über Wiedergabesteuerungen. Fehlende Anbieterinformationen bedeuten nicht null Nutzung oder erfolgreiche Ausführung.

Regenerate erstellt eine neue Aufgabe und kann mehr Dienstkontingent verbrauchen. Es ersetzt keine Assets, die bereits auf dem Canvas verwendet werden. Verwenden Sie eine unterstützte Aktion zum Ersetzen der Quelle oder fügen Sie das neue Asset hinzu und passen Sie die Komposition an.

![Ergebniskarte des generierten Bildes und Folgeaktionen](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/sXeGS528tVMAAAAAQZAAAAgADuimAQFr/original)

> Ergebniskarte des generierten Bildes und Folgeaktionen

## Assets zum Canvas hinzufügen

Ziehen Sie Bild-/Videoergebnisse auf den Canvas oder importieren Sie unterstützte lokale Dateien über die Hinzufügen-Steuerelemente. Die Ablageposition platziert das neue Element; mehrere Dateien werden in der Nähe versetzt. Prüfen Sie die resultierende Auswahl und den Inhalt.

Audio kann als Projekt-Asset abgespielt und angezeigt, aber nicht wie Bilder/Video abgelegt werden. Unterscheiden Sie das Hinzufügen eines Elements vom Ersetzen seiner Quelle. Ein Chat-Anhang ist Kontext, keine automatische Canvas-Einfügung.

## Zuschneiden und Erweitern

Wählen Sie ein Bild aus, öffnen Sie Crop, passen Sie den Bereich an und wenden Sie die Änderung an. Zuschneiden ändert den angezeigten Canvas-Bereich, statt ein weiteres Bild zu generieren.

Die Erweiterung erfordert ein kompatibles Bildmodell. Wählen Sie das Bild aus, passen Sie den Zielbereich an und prüfen Sie Größe und Modell, bevor Sie **Expansion margin** wählen. Verfolgen Sie den Fortschritt und prüfen Sie das importierte Bild. Prüfen Sie nach dem Stoppen den Aufgaben- und Bildstatus. **Retry Import** stellt die Einfügung eines bereits generierten Ergebnisses wieder her.

![Bildzuschnitt mit Raster, Abmessungen und Zuschneideaktion](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/FGBPRZqp0_8AAAAAQOAAAAgADuimAQFr/original)

> Bildzuschnitt mit Raster, Abmessungen und Zuschneideaktion

Der Zuschneide-Editor zeigt Breite, Höhe, Seitenverhältnis und ein sichtbares Rechteck. Prüfen Sie den beibehaltenen Bereich, bevor Sie **Crop** drücken.

![Bilderweiterungsbereich während der Generierung](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/XdjmTYuUpqsAAAAAQPAAAAgADuimAQFr/original)

> Bilderweiterungsbereich während der Generierung

Der Fortschrittsstatus zeigt **Stop** und einen Fortschrittsbalken. Prüfen Sie das importierte Bild, nachdem die Generierung abgeschlossen ist.

Die Generierung ist externe Arbeit. Canvas-Rückgängig betrifft den unterstützten Bearbeitungsverlauf und macht akzeptierte Anfragen oder Abrechnungen nicht rückgängig. Zurückgegebene Abmessungen, Seitenverhältnis und Format bestimmen die tatsächliche Ausgabe.

## Animation und Chat-Anhänge

Canvas-Bilder können GIFs abspielen, während statische Screenshots und Bildexporte die Animation nicht beibehalten. Der Video-zu-GIF-Export ist eine separate Funktion.

Pro Nachricht können Sie bis zu 8 Dateien anhängen. Prüfen Sie bei Bildreferenzen, ob der Agent das Format und visuelle Eingaben unterstützt. Für Animationen können Sie statische Schlüsselbilder verwenden. Siehe [Chat-Anhänge](../studio-chat/).

## Wenn ein Ergebnis nicht verfügbar ist

Prüfen Sie nach Stufe: Dienst/Modell vor der Generierung; Fehler- und Annahmestatus nach einem Aufgabenfehler; Asset-Typ, Zugänglichkeit und Canvas-Sperren bei fehlgeschlagenen Ablagen; und ob die Generierung bereits erfolgreich war, bevor Sie den Import erneut versuchen. Vermeiden Sie doppelte kostenpflichtige Anfragen, solange die Konfiguration oder der Aufgabenstatus unklar ist. Siehe [FAQ](../faq/) und [Lieferung](../studio-delivery/).

[Plugins, Folien und eigene Skills](../studio-plugins/)
