# Architektur einer AI Native Kreativinfrastruktur

Artis + Agent verbindet die Gestaltung in natürlicher Sprache und direkte Bearbeitung an demselben Werk: Der Agent liest den Leinwandkontext, schlägt kontrollierte Aktionen vor oder startet Generierungsabläufe. Kreative prüfen das Ergebnis, bearbeiten es weiter und übergeben den neuen Zustand an die nächste Runde. So eignet sich die Kombination als Infrastruktur für AI Native Kreativprodukte und unterstützt den fortlaufenden Prozess von Anforderungen über Generierung bis zur editierbaren Auslieferung.

Die Infrastruktur besteht aus kombinierbaren Schichten. Das öffentliche Artis und das Agent SDK lassen sich unabhängig integrieren; Studio in `apps` ist eine Referenzimplementierung, die diese Schichten zu einem vollständigen Produkt verbindet.

## Schichten und Zuständigkeiten

![Rollen und Verbindungen von Host, Agentendienst, Canvas Bridge und Artis](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/0XHiQbuNSAoAAAAAQEAAAAgADuimAQFr/original)

> Rollen und Verbindungen von Host, Agentendienst, Canvas Bridge und Artis

Das Hostprodukt verbindet Kreative, Agentendienst und Canvas Bridge und verwaltet den Projektzustand. Die Leinwand stellt über die Bridge begrenzte Funktionen bereit; der Agentenablauf ruft Modell- und Mediendienste abhängig von der Aufgabe auf.

| Schicht | Funktionen | Integrationsgrenze |
| --- | --- | --- |
| Galacean Effects | Echtzeit-Rendering sowie Ausführung von Szenen und Ressourcen | Übernimmt weder Geschäftsautorisierung noch Projektverwaltung des Hosts |
| `@galacean/artis` | Elemente, Interaktion, Befehle, Auswahl, Verlauf und Screenshots | Ist nicht vom Agenten abhängig und speichert weder Modellzugangsdaten noch Agentenberechtigungen |
| `@galacean/artis-agent-sdk` | JSON-safe Canvas-Protokoll, Snapshots, Änderungsabonnements, Validierung und Befehlsausführung | Enthält weder Studio REST/SSE noch Datenbank oder Medien-API |
| Hostprodukt und Agentendienst | Modellkommunikation, Bestätigungsrichtlinien, Ergebnisanzeige sowie Persistenz von Aufgaben und Daten | Eigenes Backend möglich; Nutzerentscheidungen und Ausführungsbestätigungen müssen selbst angebunden werden |
| Agent Studio | Web, lokaler daemon, Beratung, UI/Medien, Projekte und Zusammenarbeit in mehreren Fenstern | Referenzimplementierung im Repository; interne Protokolle gehören nicht zum öffentlichen SDK |

## Das Werk als Kontext für fortlaufende Gestaltung

Eine einzelne Generierung liefert üblicherweise nur eine Ausgabe. Artis erhält Elemente, Ebenen, Texte, Ressourcen und Auswahl auf der Leinwand, sodass spätere Anforderungen auf Objekte im Werk verweisen können, etwa „Nur die ausgewählte Überschrift ändern, Hintergrund beibehalten“.

Die Bridge wandelt die Leinwand in versionierte Snapshots um und stellt tatsächlich aufrufbare Befehle, schreibgeschützten Zustand und Aktionsgrenzen bereit. Änderungsabonnements benachrichtigen den Host zur Aktualisierung des Kontexts; vor dem Senden einer Aufgabe sollte trotzdem der neueste Snapshot gelesen werden. Das Modell erhält begrenzte Daten vom Host, keinen beliebigen Zugriff auf Browser und Projekt.

Die Granularität der Bearbeitung hängt vom Ergebnis ab: Unabhängige Texte und Anwendungselemente lassen sich einzeln ändern, HTML-Prototypen haben eigene Versionen und Bearbeitungswege. Objekte innerhalb einer Bitmap werden nicht allein durch das Hinzufügen zur Leinwand zu strukturierten Elementen.

## Von der Modellabsicht zur überprüfbaren Ausführung

![Canvas-Snapshot, Vorschlag, Prüfung, Hostentscheidung, Ausführung und Ergebnis](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Canvas-Snapshot, Vorschlag, Prüfung, Hostentscheidung, Ausführung und Ergebnis

Ein typischer Kreislauf:

1. Der Host ruft aktuellen Snapshot und Nutzerziel ab und beauftragt seinen Agenten.
2. Der Agent liefert einen strukturierten `CanvasCommandProposal`.
3. Der Host verarbeitet die Antwort; die Bridge prüft Befehl, Parameter, Ziele, Ressourcenrichtlinien und Leinwandversion.
4. Der Host zeigt erforderliche Bestätigungen entsprechend dem Prüfergebnis; Aktionen ohne Bestätigung können gemäß Produktrichtlinie automatisch ausgeführt werden.
5. Die Bridge gibt nach der Ausführung `CanvasCommandResult` zurück; der Host protokolliert das Ergebnis und übermittelt es dem Agenten.
6. Der neue Leinwandzustand geht in die nächste Dialogrunde ein; auch für Fehler, veraltete Zustände und teilweise Wiederherstellung gibt es klare Abläufe.

`valid` bedeutet, dass die aktuelle Prüfung bestanden wurde, nicht dass der Nutzer autorisiert hat, die Ausführung erfolgreich war oder das Projekt persistiert wurde. Die Bridge zeigt keine Bestätigungsoberfläche für den Host an; vor `execute()` muss der Host alle erforderlichen Entscheidungen einholen.

Befehlsberechtigungen ergeben sich aus der Schnittmenge der SDK-/Host-metadata und der in Artis registrierten Befehle. Die Registrierung einer Befehlsfabrik allein erteilt dem Agenten keine Berechtigung; vom Modell erzeugte `risk`- oder Bestätigungsfelder können die Hostrichtlinie nicht abschwächen. Siehe [Canvas Bridge](../canvas-agent/).

## Anforderungsbestätigung und Generierung trennen

Studio hält Anforderungen und ihre Herkunft in CreativeBrief fest und sammelt Informationen und Planbestätigungen über interaktive Karten. Strukturierte Szenarien gibt es derzeit für UI-Design und Bilder; allgemeine Felder oder Medientypen bedeuten nicht, dass jede Medienart dieselbe Beratungsunterstützung besitzt.

Nach einer Frage wechselt die Ausführung in `suspended` und wartet auf eine persistierte Nutzerantwort. Die Antwort ist mit der aktuellen brief/interaction-Version verknüpft; die Anforderungen speichern einen Inhalts-hash und Faktenquellen. Daraus ermittelt der Dienst die Ausführungsbereitschaft und übermittelt den passenden Gestaltungskontext. Ein vom Modell behauptetes „bestätigt“ ersetzt weder eine echte Nutzerantwort noch eine direkte Aktion. UI-Schnellaufgaben und Bilderweiterungen gelangen durch ausdrückliche Hostaktionen auf den direkten Ausführungspfad. Die aktuelle Interaktionsanfrage ist collect; nach der Antwort kann weiteres Sammeln oder Ausführung folgen, nicht zwingend zwei Karten collect→confirm.

Die Übermittlung verwendet versionsbedingte Updates; die continuation outbox verbindet eingereichte Antworten mit nachfolgenden Ausführungen. Sie gewährleistet Konsistenz zwischen interner Interaktion und Fortsetzung, garantiert aber nicht, dass alle externen Provider Idempotenz, Erstattung oder Abbruch unterstützen. Siehe [Vollständige Studio-Integration](../developer-studio-integration/).

## Was die verschiedenen Versionen schützen

| Kennung | Geltungsbereich | Behandlung durch den Host |
| --- | --- | --- |
| `canvasRevision` / `baseCanvasRevision` | Bridge-Snapshots und Vorschläge | Veraltete Vorschläge anhand eines neuen Snapshots neu erzeugen |
| Studio `canvasVersion` / content hash | Übermittlungen der gemeinsamen Projektleinwand | Gemeinsamen Zustand prüfen und Konflikte bedingter Übermittlungen behandeln |
| interaction/brief version und hash | Fragen, Anforderungen und Generierungsautorisierung | Alte Karten können neue Pläne nicht bestätigen; wiederholte Übermittlungen müssen dedupliziert werden |
| artifact revision | Verlauf generierter UI-Ergebnisse | Aktuelle Vorschau von der auf der Leinwand eingebundenen Version unterscheiden |

Der proposal-Bestätigungscache der Bridge ist eine begrenzte instanzinterne Funktion. Geschäftsseitige Deduplizierung, Ausführungsprotokolle und Persistenz über Seiten, Prozesse und Neustarts hinweg implementiert der Host. Das SDK bietet nicht automatisch eine dauerhafte exactly-once-Ausführung.

## Manuelle Bearbeitung und Zusammenarbeit

Studio synchronisiert Leinwandänderungen desselben Projekts mit Yjs; Ansichtsfenster und Auswahl bleiben lokal, Rückgängig wird je auslösendem Fenster erfasst. Agentenänderungen benötigen zusätzlich Versions- und Inhaltsprüfungen. Dass ein kollaboratives Dokument zusammengeführt werden kann, macht die Ausgangsbasis eines Vorschlags nicht irrelevant.

Einige synchrone Befehle lassen sich zu einem rückgängig machbaren atomaren Plan aus 2–4 Schritten zusammenfassen. Das ist jedoch keine globale Transaktion über Modell, Medien und Datenbank. Bei Fehlern müssen snapshot, persistierte Änderungen und Wiederherstellungsstatus in der Bestätigung geprüft werden; Nebenwirkungsfreiheit darf nicht pauschal angenommen werden.

Das aktuelle Studio demonstriert Zusammenarbeit in mehreren Fenstern über denselben lokalen Dienst. Ein öffentliches Mehrnutzerprodukt benötigt zusätzlich Konzepte für Identität, Berechtigungen, Mandantentrennung, Ressourcenspeicherung und Deployment.

## Kombination und Erweiterung

| Produktziel | Integration | Erweiterungsmöglichkeiten |
| --- | --- | --- |
| Editierbare Leinwand hinzufügen | Artis und Werkzeug-UI des Hosts | Elementeditoren, Szenen, Ressourcen und Export |
| Vorhandenen Agenten die Leinwand bedienen lassen | Öffentliches Protokoll, Bridge, eigene Kommunikation und Bestätigungs-UI | Befehls-metadata, Kontextbegrenzung und Hostabläufe |
| Vollständigen Kreativarbeitsbereich aufbauen | Web/daemon, Projekte und Fachdienste als Referenz | runtime, Provider, Beratungsszenarien, Ergebnisse und Persistenz |

Der Wert dieser Kombination liegt darin, Generierung, Bearbeitung, Entscheidungen und Zustandsübergänge als einzeln integrierbare Mechanismen bereitzustellen. Modell, Oberfläche und Geschäftsabläufe können sich weiterentwickeln, während die Leinwandausführung klare Grenzen für Objekte, Richtlinien und Bestätigungen behält. Zum Einstieg siehe [Entwicklerüberblick](../developer-overview/) und [Anleitung zur Integration eines eigenen Agenten](../developer-agent-integration/).
