# Glossar

- **Artis**: Eine browserbasierte Laufzeitumgebung zum Bearbeiten von Canvas-Inhalten.
- **SceneArtis**: Ein Artis-Modus, der Galacean-Effects-Szenen als Datenquelle verwendet und Szenen- sowie Viewport-Workflows unterstützen kann.
- **Galacean Effects**: Das zugrunde liegende Framework, das Artis Echtzeit-Rendering- und Szenen-Laufzeitfunktionen bereitstellt.
- **Host-Produkt**: Eine kreative Anwendung, die Artis integriert und eine eigene Oberfläche, einen eigenen Funktionsumfang und ein eigenes Datenpersistenzverhalten bereitstellt.
- **Agent Studio**: Der KI-native kreative Arbeitsbereich im Verzeichnis `apps` des Repositorys, der Canvas, Agent-Konversationen, UI-Design und Mediengenerierung kombiniert.
- **Canvas Bridge**: Die kontrollierte Schnittstelle im Agent SDK, die einen Agent mit einem Artis-Canvas verbindet. Benutzer-Workflows finden Sie unter [Zusammenarbeit von Artis und Agent](../agent-collaboration/), Integrationsdetails in der [Entwicklerdokumentation](../developer-overview/).
- **Proposal**: Eine Reihe von Canvas-Operationen, die von einem Agent angefordert werden. Das Bestehen der Validierung bedeutet nicht, dass es angewendet wurde; die Ausführung folgt der Produktrichtlinie, bei Bedarf mit Benutzerbestätigung.
- **Canvas-Revision**: Identifiziert den Canvas-Zustand, auf dem ein Proposal basierte. Wenn sich die Revision ändert, wird das Proposal veraltet und muss aus dem aktuellen Zustand neu erstellt werden.
- **UI-Artefakt**: Ein Prototyp, ein visuelles Element oder ein Designsystem, das von einem UI-Workflow generiert wurde. Generierung, Vorschau und Hinzufügen zum Canvas sind separate Schritte.

Integrierte Hosts können Funktionsnamen und bereitgestellte Fähigkeiten anpassen. Dieses Glossar verwendet die Terminologie von Artis und Agent Studio; folgen Sie den Bezeichnungen, die in Ihrem Host-Produkt angezeigt werden.

- **Gemeinsamer Canvas**: Die Projektobjekte und Bearbeitungen, die zwischen Agent-Studio-Fenstern synchronisiert werden; Auswahl und Viewport bleiben für jedes Fenster lokal. Siehe [Canvas-Zusammenarbeit über Fenster hinweg](../studio-collaboration/).

- **CreativeBrief**: Strukturierte Ziele, Einschränkungen und Herkunft für eine kreative Aufgabe; siehe [Architektur](../developer-ai-native-architecture/).
- **Interaktionskarte**: Eine Schnittstelle zum Sammeln oder Bestätigen von Anforderungen; übermittelte Verläufe und aktuelle ausstehende Interaktionen haben unterschiedliche Zustände.
- **Receipt**: Ein Ausführungsergebnis mit Status, betroffenen Elementen und Snapshot; eine Modellaussage kann es nicht ersetzen.
- **Eingebundene Revision**: Die tatsächlich auf dem Canvas verwendete Version des UI-Artefakts, die von einer in der Vorschau betrachteten historischen Version abweichen kann.
