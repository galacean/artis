# Leinwandkonzepte und Modi

Artis bietet Kreativprodukten eine interaktive Browserleinwand. Sie dient zum Anordnen von Elementen und zur Vorschau von Bearbeitungen; Werkzeugleisten, Eigenschaftenbereiche, Speicherfunktionen und Exportwege bestimmt das Hostprodukt. Prüfen Sie zuerst die verfügbaren Modi und Werkzeuge und fahren Sie dann mit [Inhalte bearbeiten und anordnen](../canvas-editing/) fort.

## Leinwand, Ansichtsfenster und Elemente

- Die **Leinwand** ist der Bereich zum Organisieren und Bearbeiten von Inhalten.
- Das **Ansichtsfenster** bestimmt den sichtbaren Leinwandausschnitt und den Darstellungsmaßstab; Zoomen und Verschieben ändern die Ansicht.
- **Elemente** sind bearbeitbare Objekte auf der Leinwand, etwa Texte, Bilder, Videos, Animationen oder Container. Typen und Eigenschaften hängen vom Modus und Hostprodukt ab.

## Häufige Elemente

- **Text**: Für Überschriften, Beschreibungen und weitere Texte. In Agent Studio können Sie nach der Auswahl Schriftart, Größe, Stärke, Ausrichtung, Farbe und Kontur einstellen; integrierende Hosts bieten Eigenschaften entsprechend ihrer Integration an.
- **Bilder und Videos**: Sie lassen sich in Agent Studio als eigenständige Leinwandelemente importieren und platzieren. Bilder können zugeschnitten und unterstützte Leinwandinhalte in verfügbaren Formaten heruntergeladen werden. Der Host definiert den Umfang von Import, Bearbeitung und Export.
- **Zeichenbretter, Gruppen und Karten**: Sie organisieren Elemente oder enthalten Ergebnisse wie Prototypen und Designrichtlinien. Manche Aktionen erscheinen nur in der Werkzeugleiste oder im Kontextmenü bestimmter Auswahlen.
- **Animationen**: Sie enthalten Galacean Effects Inhalte und werden anders als statische Bilder angezeigt und exportiert. Agent Studio kann Animationen anzeigen und einzelne Animationen als JSON exportieren.

Nach der Auswahl passt sich die Werkzeugleiste an Elementtyp und Anzahl an. Fehlt eine Aktion, prüfen Sie, ob die Leinwand bereit ist, der Auswahltyp unterstützt wird und der Agent sie nicht vorübergehend gesperrt hat.

## GIF-Bilder

Artis unterstützt die GIF-Dekodierung und Wiedergabe auf der Leinwand; das GIF bleibt ein Bildelement im Layout. Die Wiedergabe folgt den Bildverzögerungen und Wiederholungsangaben der Ressource. Statische Screenshots und Exporte als PNG, JPEG oder WebP erhalten die Animation nicht. In Studio können Dateien zum Dialog hinzugefügt werden; ob der Agent sie lesen oder Bilder verstehen kann, hängt von seinem Dateizugriff und seinen visuellen Fähigkeiten ab. Mehr dazu unter [Anhänge und Leinwandreferenzen](../studio-chat/).

## Artis und SceneArtis

- **Artis** basiert auf Daten von Anwendungselementen und eignet sich etwa für Plakate, Whiteboards, Karten und Medienlayouts.
- **SceneArtis** arbeitet mit Galacean Effects Szenendaten und unterstützt mehrere Szenen, Ansichten in verschiedenen Größen und Animationsvorschauen.

Artis und SceneArtis sind verschiedene Leinwandmodi. Das integrierende Produkt wählt den Modus bei der Integration; der Host bestimmt, welche Werkzeuge verfügbar sind. Die Szenen- und Animationsfunktionen von SceneArtis gehören nicht zu den allgemeinen Bedienelementen des Artis-Modus.

| Inhaltstyp | Modus | Zu prüfen |
| --- | --- | --- |
| Inhalte aus Texten, Bildern und Anwendungselementen | Artis | Vom Host freigegebene Elemente und Bearbeitungseigenschaften |
| Vorhandene Galacean Effects Szene | SceneArtis | Ob Szenen, Größenansichten und Wiedergabesteuerung verfügbar sind |

Diese Tabelle erklärt die Modi; sie bedeutet nicht, dass Nutzer in jedem Host selbst zwischen ihnen wechseln können.

## Galacean Effects und Artis

Galacean Effects stellt Echtzeit-Rendering und Szenenausführung bereit. Darauf aufbauend bündelt Artis Elementbearbeitung, Auswahl, Ansichtsfenster und Verlauf für Kreativwerkzeuge. Kreative bearbeiten Inhalte über die Oberfläche des Hostprodukts; Informationen zu Szenendaten und Integration stehen in der [Entwicklerreferenz](../canvas-agent/) und der API-Dokumentation.

![Schichten der Canvas-Laufzeit](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/L0n1QZmxf9kAAAAAQCAAAAgADuimAQFr/original)

> Schichten der Canvas-Laufzeit

## Die Leinwand in Agent Studio verwenden

Die Agent-Studio-Canvas befindet sich im Projektarbeitsbereich neben dem Gespräch mit dem Agenten. Sobald die Canvas bereit ist:

1. Wählen Sie Elemente mit dem Auswahlwerkzeug links aus; mit dem Handwerkzeug verschieben Sie das Ansichtsfenster.
2. Erstellen Sie über die linke Werkzeugleiste Zeichenbretter oder Text oder importieren Sie über „Hinzufügen“ Bilder, Videos oder Animationen.
3. Bearbeiten, gruppieren oder exportieren Sie ausgewählte Elemente über die schwebende Werkzeugleiste oder das Kontextmenü, ändern Sie ihre Ebenen oder fügen Sie sie zum Dialog hinzu.
4. Nutzen Sie die Leinwandsteuerung zum Rückgängigmachen, Wiederholen, Zoomen, Einpassen der Leinwand, Fokussieren der Auswahl oder automatischen Anordnen.

Die verfügbaren Aktionen hängen von der Auswahl ab. Während der Agent einen Vorschlag anwendet, ist die Leinwand vorübergehend gesperrt. Prüfen Sie das Ergebnis, bevor Sie fortfahren.

## Weiterlesen

- [Inhalte bearbeiten und anordnen](../canvas-editing/)
- [Ansichtsfenster, Verlauf und Schnellaktionen](../canvas-viewport/)
- [Szenen und Vorschau](../canvas-scenes/)
