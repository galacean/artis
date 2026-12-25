# Canvas-Bridge-Integration

Canvas Bridge ist die öffentliche `@galacean/artis-agent-sdk`-Verbindungsschicht für Snapshots, Subscriptions, Vorschlagsvalidierung und Ausführung. Ein Host-Beispiel finden Sie unter [Eigenen Agenten verbinden](../developer-agent-integration/), das Produktverhalten unter [Vorschlagsprüfung](../agent-proposals/).

## Einstiegspunkte und Lebenszyklus

| Einstiegspunkt | Zweck |
| --- | --- |
| `@galacean/artis-agent-sdk` | Browser-Einstieg für Bridge und Protokoll |
| `@galacean/artis-agent-sdk/bridge` | Bridge-API und Policy-Typen |
| `@galacean/artis-agent-sdk/protocol` | JSON-sichere DTOs und Parser, ohne die Artis-Runtime zu laden |

Führen Sie Artis aus, bevor Sie die Bridge erstellen. Beim Ersetzen oder Unmounten brechen Sie Hostanfragen ab, kündigen Abonnements, rufen `bridge.dispose()` auf und geben zuletzt Artis frei. Verspätete Vorschläge alter Sitzungen dürfen keine neue Canvas ändern.

| Methode | Zweck |
| --- | --- |
| `getSnapshot()` | Aktuellen Kontext erneut lesen, bevor eine Aufgabe gesendet wird |
| `subscribe(listener)` | Dokument, Auswahl, Viewport und Verfügbarkeit verfolgen; gibt eine Unsubscribe-Funktion zurück |
| `validate(proposal)` | Aktuellen Zustand und Policy prüfen; gibt Status und Bestätigungsanforderungen zurück |
| `execute(proposal)` | Erneut validieren und ausführen; zeigt keine Host-Bestätigungsoberfläche an |
| `locate(target)` | Relevante Canvas-Ziele lokalisieren |
| `dispose()` | Bridge-Listener und Lebenszyklusressourcen freigeben |

## Externe Eingaben zuerst parsen

Verwenden Sie `parseCanvasCommandProposal()` an Modell- und Netzwerkgrenzen. Melden Sie Parsing-Fehler, statt ungeprüfte Payloads auszuführen. Backend-Consumer können auch `parseCanvasSnapshot()` und `parseCanvasCommandResult()` verwenden.

Die Validierung gibt `valid/rejected/stale/unsupported` zurück. Nur `valid` gelangt in die Ausführungsentscheidung; holen Sie die Benutzerbestätigung ein, wenn `requiresConfirmation` wahr ist. Die Validierung begründet keine Einwilligung. Siehe [Host-Schleife](../developer-agent-integration/) für Parsing, Ablehnungsbelege und Ausführung.

## Kontext- und Fähigkeitsermittlung

Ein Snapshot enthält Elemente, Auswahl, Viewport, Revision und Fähigkeiten und kann gekürzt sein. `document.changed`-Deltas werden zusammengefasst und verzögert; die Revision steigt vor dem Wartefenster, um neue Änderungen zu schützen. Auswahländerungen erhöhen die Dokumentrevision nicht.

`capabilities.commands` schneidet registrierte Artis-Befehle mit der Agent-Policy. `atomicCommands`, `maxCommands`, schreibgeschützter Zustand und Ressourcen-Policy schränken die Ausführung weiter ein. Stellen Sie nicht jeden SDK-Befehl bedingungslos für das Modell bereit.

## Policy gehört zum SDK und zum Host

`CommandAgentMetadata` definiert `agentCallable`, `risk`, `changesDocument`, `requiresConfirmation`, `argsSchema` und `resolveTargetIds`. Die Artis-Registry registriert, führt aus und macht Befehle rückgängig; sie speichert keine Agent-Autorisierungs-Policy.

Stellen Sie benutzerdefinierte Metadaten über `agentCommandMetadata` bereit; prüfen Sie integrierte Metadaten mit `getBuiltInAgentCommandMetadata()`. Lösen Sie jedes Lese-/Schreibziel auf, einschließlich verschachtelter Referenzen, damit Existenz-, Sperr- und Schreibschutzprüfungen greifen. Vom Modell geliefertes Risiko darf die Host-Policy nicht abschwächen. Siehe [Artis-Erweiterungen](../developer-extensions/).

Verwenden Sie eine explizite HTTPS-Domain-Allowlist und schließen Sie Tokens, Cookies und Secrets aus Argumenten aus. `allowedResourceDomains` schränkt Ressourcen ein; es ersetzt weder die Server-Autorisierung noch die Verwaltung des Asset-Lebenszyklus.

## Belege, Nebenläufigkeit und Wiederherstellung

Ein unpassendes `baseCanvasRevision` ergibt `stale`. Lesen Sie aktuellen Kontext und fordern Sie einen neuen Vorschlag an. `execute()` prüft erneut; Änderungen während der Bestätigung können die Ausführung verhindern. Erzwingen Sie alte Vorschläge nicht durch Ändern der Revision.

Receipts enthalten Befehlsresultate, betroffene Elemente und einen Snapshot. Fehler können bleibende Änderungen oder unvollständigen Rollback hinterlassen. Prüfen Sie `persistent`, `documentDiff` und `recovery`, statt aus `failed` auf keinerlei Änderung zu schließen.

Das Caching von Belegen ist begrenzt und instanzlokal. Verwenden Sie eine `proposalId` nicht für unterschiedliche Inhalte wieder. Der Host ist für dauerhafte Deduplizierung, Persistenz und Ergebnisberichterstattung verantwortlich. Wenn die Berichterstattung fehlschlägt, wiederholen Sie den Beleg, bevor Sie eine bereits angewendete Änderung erneut ausführen.

Atomare Pläne unterstützen nur 2–4 geeignete synchrone Befehle als eine rückgängig machbare Verlaufstransaktion. Externe Medien-Effekte liegen außerhalb davon. Mehrbenutzer-Hosts benötigen gemeinsame Versionen und bedingte Commits; siehe [Architekturgrenzen](../developer-ai-native-architecture/).

Lesen Sie die [Agent SDK API](../../api/agent-sdk/), das [Agent-Tutorial](../developer-agent-integration/) und die [Studio-Implementierung](../developer-studio-integration/).
