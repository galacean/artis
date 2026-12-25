# Ein kreatives Produkt mit Studio erstellen

Agent Studio in `apps` kombiniert Canvas, Chat, Projekte, UI-Design und Mediendienste. Führen Sie es für das vollständige Erlebnis aus oder übernehmen und ersetzen Sie Module in einem bestehenden Produkt. Für eine reine Canvas- oder Agent-Integration beginnen Sie mit den [Integrationspfaden](../developer-overview/).

## Die Referenzanwendung ausführen

Installieren Sie die Repository-Abhängigkeiten wie im [Entwicklungsleitfaden](https://github.com/galacean/artis/blob/HEAD/docs/developing.md) beschrieben und führen Sie dann im Stammverzeichnis aus:

```sh
pnpm dev:agent
```

Die Standard-Web-URL ist `http://localhost:3001/`; der Daemon verwendet `http://127.0.0.1:4000`. Konfigurieren Sie eine Laufzeit und ein Modell und anschließend einen erforderlichen Medienanbieter. Ein separat gestartetes Frontend kann über `VITE_ARTIS_SERVER_URL` auf den Dienst verweisen.

Das standardmäßige lokale Datenverzeichnis ist `.aa/`. Unabhängige Entwicklungsinstanzen können ein neues `ARTIS_AGENT_DATA_DIR` und nicht kollidierende Daemon-/Web-Ports verwenden. Löschen Sie keine vorhandenen Daten, um Schema- oder Beispielprobleme zu beheben. Halten Sie Schlüssel, generierte Assets und Konversationen aus Git heraus.

## Modulübersicht

Die folgenden Pfade sind relativ zum Repository-Stamm. Sie sind Implementierungsleitfäden, keine stabilen öffentlichen Paketeinstiegspunkte.

| Modul | Implementierung | Zu erhaltende Verantwortung |
| --- | --- | --- |
| Produkt und Projekte | `apps/web/src/app/`, `features/projects/` | Projekt-/Konversationszuordnung, Routing, Laden und Fehler |
| Chat und Interaktionen | `apps/web/src/features/chat/` | Streaming-Nachrichten, Fragekarten, Vorschläge, Aufgaben und Belege |
| Canvas-Integration | `features/canvas/use-artis-canvas-bridge.ts`, `use-canvas-proposals.ts` | Lebenszyklus, Kontext, Richtlinie, Bestätigung und Ausführungsergebnisse |
| Anwendungsverträge | `packages/app-protocol/src/` | Client-/Server-Vereinbarung für REST, SSE, Interaktionen, Medien und Persistenz |
| Runs und Modelle | `packages/app-server/src/runs/`, `runtimes/`, `providers/` | Planung, Laufzeiten, Abbruch, geordnete Ereignisse und Modellaufrufe |
| Kreative Beratung | `packages/app-server/src/creative/` | Anforderungen, Provenienz, Erfassung, Bestätigung, Autorisierung und Fortsetzung |
| UI und Designsysteme | `packages/plugins/src/ui-design/`, `apps/design-systems/` | Workflow, Artefakt-Revisionen, Assets und Systemreferenzen |
| Mediengenerierung | `packages/app-server/src/media/` | Anbieterfähigkeiten, Aufgaben, Ergebnisse, Abbruch und Fehler |
| Zusammenarbeit und Speicherung | `apps/web/src/features/collaboration/`, `packages/app-server/src/storage/` | Yjs-Bindung, gemeinsame Versionen, bedingte Commits und Projektdaten |

`@galacean/artis-agent-sdk` stellt das Protokoll für Canvas-Operationen und die Bridge bereit. App und Dienst teilen `@galacean/artis-app-protocol`. `@galacean/artis-app-client` bietet den Browserclient, `@galacean/artis-app-server` den Dienstkern mit austauschbaren Ausführern, Arbeitsbereichen und Zugriffsregeln. Die öffentlichen Pakete benötigen kein internes Sandbox-SDK; lokaler daemon und separater backend verwenden dieselbe Schnittstelle. Paketgrenzen und Startbefehle beschreibt der [App-Service-Leitfaden](https://github.com/galacean/artis/blob/HEAD/docs/app-services.md).

## Einer kreativen Anfrage folgen

1. Web wartet auf die Canvas-Synchronisierung, erfasst einen Snapshot und eine gemeinsame Version und übermittelt die Aufgabe.
2. Der Daemon erstellt einen Run. Die Laufzeitausgabe wird zu geordneten Ereignissen, die über SSE angezeigt werden.
3. Wenn Anforderungen fehlen, persistiert der kreative Dienst das Briefing und die Frage und setzt den Run aus.
4. Die Antwort wird bedingt gegen die aktuelle Version akzeptiert. Der Dienst aktualisiert das Briefing und die Ausführungsbereitschaft, während eine Fortsetzungs-Outbox den nachfolgenden Run verbindet.
5. Web validiert und führt Canvas-Vorschläge über die Bridge aus, meldet Belege und committet den gemeinsamen Canvas-Zustand bedingt.
6. UI-/Medien-Workflows liefern Ausgaben zur Vorschau, Wiederverwendung oder Einfügung zurück. Generierung, Mounting, Speichern und Export bleiben getrennt.

Unterscheiden Sie an jeder asynchronen Grenze die Ausführung von der fehlgeschlagenen Ergebnis-Synchronisierung. Wiederholen Sie die Ereigniswiedergabe oder die Belegmeldung, statt anzunehmen, dass die Generierung oder eine Canvas-Änderung erneut ausgeführt werden muss.

## Die Modell-Laufzeit ersetzen

Die öffentliche Schnittstelle `AgentRuntimeAdapter` wird über `@galacean/artis-app-server/runtime` importiert und in `packages/app-server/src/runtimes/types.ts` definiert:

| Schnittstelle | Zweck |
| --- | --- |
| `descriptor` / `detect()` | Identität, Fähigkeiten, Verfügbarkeit und Modellauswahl |
| `start(input, sink, context)` | Start mit der Nachricht, dem Kontext und begrenzten Run-Informationen |
| `sink.emit/fail/end` | Ereignisse, Fehler und Endzustände persistieren; bei Warten auf Interaktion „suspended“ verwenden |
| Kontext-/Ergebnis-Methoden behandeln | Canvas-Kontext und Befehls-, Render- oder Export-Belege empfangen |
| `cancel(handle, reason)` | Anfragen oder Prozesse stoppen und dabei Abbruch, Fehler und Aussetzung unterscheiden |

Verwenden Sie die OpenAI-kompatiblen und Codex-CLI-Implementierungen als Referenzen. Ein neuer Adapter benötigt Fähigkeiten, Budgets, Timeouts, Abbruch, Tools und Ergebnis-Feedback, die über eine Text-Completion-Anfrage hinausgehen. Die Eingabemodalitäten des Modells bestimmen außerdem, ob Anhänge tatsächlich als visuelle Eingabe übermittelt werden.

## Kreative Szenarien und Skills erweitern

Das Bildszenario wird vom gemeinsamen Kreativdienst bereitgestellt; weitere Szenarien werden durch Plugins registriert. Plugins prüfen Felder, interpretieren Antworten und entscheiden über die Fortsetzung. Der Host verwaltet Berechtigungen, Versionen, Unterbrechung und Wiederaufnahme. `CreativeScenarioId` ist eine erweiterbare Zeichenfolge; zu den aktuellen eingebauten Szenarien gehören `image` und `ui-design`. Das UI-Design-Protokoll liegt in `packages/plugins/src/ui-design/protocol.ts`.

Allgemeine Skills liegen unter `skills/`, offizielle fachliche Skills werden mit `packages/plugins` ausgeliefert. Für jeden Lauf stellt der Host die aktuellen Werkzeuge und Anweisungen bereit. Vom Benutzer installierte Skills enthalten nur Text. Der Browser zeigt Modi und Viewer anhand der Plugin-Deklarationen an. Siehe [Plugins](../studio-plugins/).

Für benutzerdefinierte Canvas-Fähigkeiten verwenden Sie [Artis-Erweiterungen](../developer-extensions/) und die [Canvas Bridge](../canvas-agent/), ohne ein kreatives Szenario hinzuzufügen oder das gesamte Anwendungsprotokoll zu übernehmen.

## Medien und UI-Artefakte integrieren

Medienanbieter deklarieren Ausgabetypen und Modellfähigkeiten und verarbeiten Anfragen, gespeicherte Ergebnisse und zugängliche URLs. Bildunterstützung allein impliziert keine Unterstützung für Referenzen, Masken oder Erweiterung. Lehnen Sie nicht unterstützte Anfragen an der Grenze ab. Anbieterakzeptanz und Abrechnung können nicht immer durch Abbruch rückgängig gemacht werden; vermeiden Sie mehrdeutige automatische erneute Übermittlungen.

UI-Workflows verwalten Prototypen, Visuals, Designsysteme und Artefaktverlauf. Erhalten Sie Vorschauen, explizite Einfügung, Versionsauswahl, Mounting-Zustand und Export. Binden Sie ausgewählte Systeme an eine Revision/einen Hash: Das Nachschlagen des neuesten Systems nach Namen kann eine bestätigte Aufgabe verändern.

Ersetzen Sie den Asset-Dienst nach Bedarf durch Ihren Speicher und passen Sie Upload, Zugriffskontrolle, CORS, erlaubte Domains und Exportressourcen an. Ein Dateisystempfad des Daemons ist keine Frontend-Download-URL.

## Persistenz, Zusammenarbeit und Wiederherstellung

Der Canvas-Yjs-Zustand liegt derzeit in SQLite, wobei Versionsmetadaten und Belege für bedingte Commits in entsprechenden Transaktionen behandelt werden. Nachrichten, Run-Ereignisse und generierte Assets haben ihre eigene Speicherung. Die Migration von Element-JSON allein bewahrt keine Projekte, Interaktionen oder Aufgabensemantik.

Definieren Sie bei einer anderen Datenbank oder einem anderen Kollaborationsdienst gemeinsame Revisionen, Duplikatbehandlung, Operationsherkunft, Wiederherstellungsabfragen und dauerhafte Belege. Halten Sie Auswahlen und Viewports unabhängig und verhindern Sie, dass veraltete Vorschläge neuere Bearbeitungen ersetzen.

SSE wird anhand von Ereignissequenznummern fortgesetzt; ausstehende Fragen werden aus dem persistierten Zustand neu geladen. Das Fortsetzen eines UI-Entwurfs, das Neugenerieren von Medien und das erneute Übermitteln eines Ausführungsbelegs sind separate Wiederherstellungsaktionen und erfordern eine unterschiedliche Darstellung.

## Bereitstellungs- und Integrationsprüfungen

Der Daemon zielt auf einen lokalen Loopback-Workspace mit Host-/Origin-, Projektpfad- und kurzlebigen Tool-Token-Prüfungen ab. Eine Internetbereitstellung erfordert zusätzlich Identität, Projektautorisierung, Mandantentrennung, gemeinsame Assets, Secret-Management, Aufgabendienste und Netzwerkrichtlinien. Das Ändern der Listen-Adresse macht ihn nicht zu einem produktiven Multi-Tenant-Dienst.

Stellen Sie sicher, dass gewöhnlicher Chat den Canvas nicht verändert; eine erforderliche Bestätigung der Ausführung vorausgeht; Meldungsfehler angewendete Aktionen nicht wiederholen; veraltete Vorschläge neuere Bearbeitungen bewahren; eine Aktualisierung den persistierten Zustand neu lädt; und Generierung, Mounting und Export unterschiedliche Erfolgszustände haben.

Siehe das [Produkt-Tutorial](../studio-quickstart/), die [Architektur](../developer-ai-native-architecture/) und die [Entwickler-Fehlerbehebung](../developer-troubleshooting/).
