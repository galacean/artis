# Eigenen Agenten anbinden

Produkte mit einem vorhandenen Chat- und Modelldienst können ausschließlich Artis und das öffentliche Agent SDK übernehmen. Dieses Tutorial erfordert weder den Studio-Daemon noch SQLite oder `packages/app-protocol`. Binden Sie zunächst [die Canvas ein](../developer-artis/) und prüfen Sie anschließend den [Bridge-Vertrag](../canvas-agent/).

## Client- und Server-Verantwortlichkeiten zuweisen

Der Browser besitzt Artis, Snapshots, Validierung, Bestätigung und Ausführung. Ihr Dienst besitzt Modell-Anmeldedaten, Prompts, Tool-Aufrufe und Konversationsaufzeichnungen. Tauschen Sie Kontext, Vorschläge und Belege als JSON aus.

![Canvas-Snapshot, Vorschlag, Prüfung, Hostentscheidung, Ausführung und Ergebnis](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Canvas-Snapshot, Vorschlag, Prüfung, Hostentscheidung, Ausführung und Ergebnis

Ihr Backend benötigt Operationen, um aus einer Nachricht und einem Snapshot einen Vorschlag zu erhalten und um einen Ausführungsbeleg anzunehmen und die Modellaufgabe fortzusetzen. Dies sind host-definierte Operationen, keine SDK-HTTP-Endpunkte.

## Eine Bridge erstellen und Kontext verfolgen

Erstellen Sie eine Bridge, nachdem Artis `run()` erfolgreich abgeschlossen hat:

```ts
import { createArtisCanvasBridge } from '@galacean/artis-agent-sdk'

const bridge = createArtisCanvasBridge(artis, {
  allowedResourceDomains: ['assets.example.com'],
})

const snapshot = await bridge.getSnapshot()
const unsubscribe = bridge.subscribe(delta => {
  // Notify the host context store; send a fresh snapshot before each task.
})

// On unmount: unsubscribe(), bridge.dispose(), then artis.dispose().
```

Ersetzen Sie `assets.example.com` durch Ihre HTTPS-Asset-Domains und behandeln Sie Zugriff, Weiterleitungen und Lebenszyklus. Halten Sie Modellschlüssel aus dem Frontend, aus Snapshots und aus Tool-Argumenten heraus.

Snapshots enthalten Elemente, Auswahl, Viewport, Revision und Befehlskapazitäten. Begrenzen Sie den Kontext, während Sie IDs und Protokollfelder beibehalten. Ein abgeschnittener Snapshot ist kein vollständiges Dokument. Auswahländerungen erhöhen die Dokumentrevision nicht, und Abonnements ersetzen kein frisches Lesen vor dem Senden.

## Parsen, prüfen und ausführen

`HostAgentTransport` unten wird von Ihrer Anwendung implementiert. Das Beispiel behandelt einen Vorschlag; `confirm()` liefert Ihre Prüf-UI. Ein Modell kann zunächst eine gewöhnliche Antwort zurückgeben, daher müssen Sie in der umgebenden Anwendung Antworten von Vorschlägen unterscheiden.

```ts
import type { createArtisCanvasBridge, CanvasCommandValidation } from '@galacean/artis-agent-sdk'
import { parseCanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol'
import type { CanvasCommandProposal, CanvasCommandResult, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol'

type HostAgentTransport = {
  requestProposal(input: { message: string; snapshot: CanvasSnapshot }): Promise<unknown>
  confirm(proposal: CanvasCommandProposal, validation: CanvasCommandValidation): Promise<boolean>
  recordResult(result: CanvasCommandResult): Promise<void>
}

export async function runCanvasTask (
  bridge: ReturnType<typeof createArtisCanvasBridge>,
  host: HostAgentTransport,
  message: string,
): Promise<CanvasCommandResult> {
  const snapshot = await bridge.getSnapshot()
  const raw = await host.requestProposal({ message, snapshot })
  const proposal = parseCanvasCommandProposal(raw)
  const validation = await bridge.validate(proposal)

  async function reportWithoutExecution (
    status: 'rejected' | 'stale' | 'unsupported',
    errorCode: string,
  ): Promise<CanvasCommandResult> {
    const current = await bridge.getSnapshot()
    const result: CanvasCommandResult = {
      proposalId: proposal.proposalId,
      status,
      previousCanvasRevision: current.canvasRevision,
      canvasRevision: current.canvasRevision,
      commands: proposal.commands.map(command => ({
        commandInstanceId: command.commandInstanceId, status, errorCode,
      })),
      affectedElementIds: [],
      snapshot: current,
      errorCode,
    }
    await host.recordResult(result)
    return result
  }

  if (validation.status !== 'valid') {
    return reportWithoutExecution(validation.status, 'HOST_VALIDATION_FAILED')
  }
  if (validation.requiresConfirmation && !await host.confirm(proposal, validation)) {
    return reportWithoutExecution('rejected', 'USER_REJECTED')
  }

  // execute() checks the current canvas again; confirmation is owned by the host.
  const result = await bridge.execute(proposal)
  await host.recordResult(result)
  return result
}
```

Das Beispiel führt automatisch Operationen aus, die keine Bestätigung erfordern. Sie können für alle Operationen eine Bestätigung verlangen, dürfen aber niemals `validation.requiresConfirmation` überspringen. Zeigen Sie Ziele, Umfang und validierte Änderungen an, nicht nur die Zusammenfassung des Modells.

Ein Produktions-Host muss eingehende Antworten außerdem an den aktuellen Benutzer, das Projekt, den Lauf und den ausstehenden Vorschlag binden. Das Parsen begründet keine geschäftliche Identität. Prüfen Sie erneut, wenn sich Richtlinie oder Ziele während der Bestätigung ändern: Die Validierung zum Ausführungszeitpunkt erwirbt keine zusätzliche Benutzerautorisierung.

## Vorschlagsform und Modell-Tools

Verwenden Sie den öffentlichen Typ `CanvasCommandProposal` und den Parser als Tool-Vertrag. Dieses Einzelbefehl-Beispiel zielt auf eine Überschrift im aktuellen Snapshot:

```ts
const proposal: CanvasCommandProposal = {
  proposalId: crypto.randomUUID(),
  runId: 'host-run-1',
  baseCanvasRevision: snapshot.canvasRevision,
  intent: 'Move the existing headline',
  risk: 'low',
  requiresConfirmation: false,
  commands: [{
    commandInstanceId: crypto.randomUUID(),
    commandId: 'transform.move',
    args: { itemIds: ['title'], deltaPosition: [24, 0] },
  }],
}
```

`title` muss existieren. Ermitteln Sie erlaubte Befehle aus den Snapshot-Kapazitäten; lassen Sie das Modell sie nicht erfinden. SDK-/Host-Richtlinien validieren Risiko, Ziele, Argumente und Bestätigung. Halten Sie Antworten, Tool-Aufrufe und Belege getrennt: Eine Behauptung, dass sich die Canvas geändert hat, ist kein Ausführungsbeleg.

## Fehler, Nebenläufigkeit und Wiederholungen behandeln

| Ergebnis | Host-Aktion |
| --- | --- |
| `stale` | Einen neuen Snapshot lesen und einen aktualisierten Vorschlag anfordern; niemals einen alten Vorschlag erzwingen, indem dessen Revision geändert wird |
| `unsupported` / `rejected` | Das Ergebnis erklären und Befehle oder Ziele anpassen; die Benutzerablehnung melden, damit das Modell nicht weiter wartet |
| `failed` | Snapshot, `persistent` und `recovery` auf Änderungen oder unvollständigen Rollback prüfen |
| `applied` mit fehlgeschlagener Meldung | Den Beleg aufbewahren und die Meldung wiederholen, statt die Operation neu zu generieren |

Deduplizieren Sie nach `proposalId`; verwenden Sie niemals eine ID für unterschiedliche Nutzlasten wieder. Das Bridge-Caching ist begrenzt und lokal auf die Instanz beschränkt. Persistieren Sie Vorschlags-/Belegdatensätze, serialisieren Sie lokale Schreibvorgänge und verwenden Sie bei Bedarf einen Aufgaben-Datensatz oder ein Outbox-Muster. Abbruch, Trennung, Projektwechsel und Unmount erfordern ebenfalls das Abbrechen von Anfragen oder das Verwerfen verspäteter Antworten.

Mehrere Befehle bilden nur dann einen atomaren Plan, wenn es die Kapazitäten erlauben; beliebige asynchrone Effekte sind nicht transaktional. Mehrbenutzer-Hosts benötigen außerdem gemeinsame Revisionen und bedingte Commits jenseits einer browserlokalen `canvasRevision`.

## Weiter erweitern

Benutzerdefinierte Befehle benötigen sowohl die Artis-Registrierung als auch SDK-/Host-Metadaten; siehe [Artis erweitern](../developer-extensions/). Für Beratungskarten, UI-Revisionen, Medien und Projektdienste lesen Sie [Studio-Integration](../developer-studio-integration/). Diese Module sind für eine grundlegende Agenten-Anbindung optional.
