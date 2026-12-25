# Szenen und Vorschau

Die Vorschau von Szenen und Animationen sind Funktionen von SceneArtis, nicht allgemeine Werkzeuge des Artis-Geschäftsobjektmodus. Verwenden Sie den folgenden Workflow, wenn der Host SceneArtis integriert und dessen Szenensteuerungen bereitstellt.

## Artis und SceneArtis

Der reguläre Artis-Modus konzentriert sich auf Geschäftsobjekte für die direkte Bearbeitung der Komposition. SceneArtis arbeitet mit Galacean Effects-Szenen und kann Workflows wie das Wechseln von Szenen, die Anzeige mehrerer Viewport-Größen und die Vorschau von Animationen unterstützen.

## Prüfen Sie vor dem Start

- Verwendet das aktuelle Produkt den SceneArtis-Modus?
- Bietet es Steuerungen zum Wechseln von Szenen oder Viewport-Größen?
- Sind Wiedergabe-, Pause- oder Vorschau-Steuerungen verfügbar?
- Können Sie die Bearbeitung fortsetzen, während die Vorschau aktiv ist?

## Überprüfen Sie die Vorschau

Bestätigen Sie nach dem Aufrufen der Vorschau die aktive Szene, die Viewport-Größe und den Wiedergabestatus. Prüfen Sie, ob die Animation vollständig abläuft, Elemente nicht abgeschnitten werden und Layouts über Viewport-Varianten hinweg korrekt bleiben. Wenn sich der Inhalt nach dem Wechseln von Szenen nicht ändert, warten Sie, bis der Wechsel abgeschlossen ist, und prüfen Sie die Ansicht erneut.

Wenn diese Steuerungen fehlen, hat der Host die SceneArtis-Steuerungen nicht integriert oder bereitgestellt; dies weist nicht auf einen Canvas-Fehler hin. Szenendateiformate und Integration gehören in die Entwicklerdokumentation; siehe die API- und Integrationsleitfäden.

## Wenn Ihr Produkt diese Steuerungen bereitstellt

1. Wählen Sie eine Szene aus der Szenenliste des Hosts.
2. Wählen Sie die Canvas-Größe oder Ansicht aus, die Sie prüfen möchten.
3. Verwenden Sie die Wiedergabe-Steuerungen, um Animationen zu überprüfen und Änderungen an Elementen oder der Timeline zu beobachten.
4. Beenden Sie die Vorschau vor der Bearbeitung. Wenn die Bearbeitung während der Wiedergabe deaktiviert ist, wechseln Sie wie aufgefordert zurück in den Bearbeitungsmodus.

Speichern Sie aktuelle Änderungen, bevor Sie Szenen oder Größen wechseln. Das Host-Produkt definiert die Persistenz des Szenenstatus und das Wechselverhalten.
