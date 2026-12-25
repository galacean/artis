# UI-Prototypen, Visuals und Designsysteme

UI-Workflows erzeugen Prototypen, Visuals oder Designsysteme. Die Verknüpfung wählt einen Prototyp oder ein Visual aus; Designsysteme werden über den Agent-Workflow generiert und in späteren Aufgaben wiederverwendet. Generierung, Vorschau und Canvas-Einfügung sind getrennte Zustände; die Verknüpfung kann ein fertiges Artefakt automatisch einfügen.

## Einstiegspunkt wählen

Aktivieren Sie UI Design unter Einstellungen → Plugins, damit der Modus in den Eingabefeldern auf der Startseite und im Projekt erscheint. Er liefert Vorgaben für Ausgabe, Gerät und Designsystem. Begrüßungen und Fragen bleiben normale Gespräche; erst die Bitte, eine Seite zu erstellen oder zu ändern, startet den Workflow. Sie können den Auftrag auch direkt dem allgemeinen Agenten geben.

Die Ausgaben der Verknüpfung sind ein interaktiver Prototyp oder ein Visual. Standard-Viewports sind 1440×900 für Desktop und 390×844 für Mobil. Dies sind Designmaße, keine Screenshot-Maße für die Dokumentation.

![UI-Design-Einstellungen für Prototyp, Desktop und Designsystem](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pDSETYLJ5NsAAAAAQEAAAAgADuimAQFr/original)

> UI-Design-Einstellungen für Prototyp, Desktop und Designsystem

## Designsystem auswählen oder generieren

Die Auswahl trennt Projekt- und integrierte Systeme. Zum Vorschauen von Farben und Schriften hovern oder fokussieren, eines für die Aufgabe wählen oder No Design System auswählen. Die Auswahl leitet die spätere Generierung; sie schreibt bestehende Arbeit nicht um.

Für ein eigenes System den allgemeinen Agenten bitten, ein wiederverwendbares Luma Workshop-System zu erstellen, und zuerst Markenfarben, Typografie, Abstände und Komponentenrichtung bestätigen. Das fertige Artefakt prüfen und dann für eine spätere UI-Aufgabe aus den Projektsystemen auswählen. Das Ausgabemenü der Verknüpfung hat keine separate Option Design System.

![Integrierte Designsysteme und Artis-Standard-Vorschau](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/IRFTT6K0SykAAAAAQJAAAAgADuimAQFr/original)

> Integrierte Designsysteme und Artis-Standard-Vorschau

Diese Auswahl wendet eine bestehende Spezifikation an. Eine neue Projektspezifikation über den allgemeinen Agent-Workflow generieren.

Das dedizierte Menü eines Systemartefakts exportiert Markdown oder ZIP. Es ist kein gewöhnliches Bild oder HTML-Prototyp in Export Selection.

## Generierung und Vorschau verfolgen

Die Workflow-Karte zeigt Phasen und Fortschritt. Prototyp-Layout, Text und Demonstrationsinteraktionen prüfen; visuelle Komposition und Klarheit; oder die Stile und den vorgesehenen Einsatz des Systems. Die abschließende Zusammenfassung des Agenten allein belegt weder Einfügung noch Speicherung.

Eine Prototyp-Vorschau ist kein bereitgestellter Geschäftsdienst. Formulare, Anmeldung und Zahlungen erfordern separate Backend-Integration. Platzhalterbilder können verbleiben, wenn diese Richtlinie gewählt ist, und Visuals erfordern einen konfigurierten Bildgenerierungsdienst.

## Hinzufügen, Überarbeiten und Versionen wechseln

Prüfen Sie zuerst Artefaktkarte und Canvas. Verwenden Sie Zur Canvas hinzufügen nur, wenn das Artefakt noch nicht eingefügt ist. Folgen Sie den Hinweisen bei ausstehendem Einfügen, Fehlern oder einer anderen angezeigten Revision.

Wählen und referenzieren Sie den Prototyp, beschreiben Sie Änderungen und zu erhaltende Bereiche und geben Sie Aktualisierung des bestehenden Werks oder eine eigene Alternative an. Prüfen Sie Namen und Versionsverlauf.

Wenn eine Karte mehrere Revisionen hat, zeigt ihr Verlaufsmenü Vorschauen davon; das Einfügen oder Wechseln zu einer gewählten Revision erfordert eine ausdrückliche Aktion. Die eingebundene Revision kann von der zuletzt angezeigten Vorschau abweichen. Bei Einfügefehlern den Fehler prüfen und die Wiederherstellung nutzen, statt die Generierung erneut zu starten.

![Anmeldeprototyp auf der Canvas](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/PhOBSpMHDV4AAAAAQXAAAAgADuimAQFr/original)

> Anmeldeprototyp auf der Canvas

![Artefaktkarte mit v1 und Zur Canvas hinzugefügt](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/idcUQKXBJtUAAAAAQHAAAAgADuimAQFr/original)

> Artefaktkarte mit v1 und Zur Canvas hinzugefügt

## Entwürfe fortsetzen und liefern

Unfertige Designentwürfe bieten Continue oder Abandon. Zuerst Projekt und Entwurfstyp prüfen. Abandon beendet diesen Workflow, statt andere bestehende Arbeit zu löschen.

HTML-Prototypen einzeln oder als ZIP herunterladen und dann Seite und Ressourcen prüfen. Visuals über unterstützte Bildsteuerungen exportieren und Designsysteme über ihr dediziertes Menü. Siehe [Lieferung](../studio-delivery/) und das [Tutorial](../studio-quickstart/).

[Plugins, Folien und eigene Skills](../studio-plugins/)
