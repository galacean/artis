# Conecta tu propio agente

Los productos que ya cuentan con un servicio de chat y modelos pueden adoptar únicamente Artis y el SDK público de Agent. Este tutorial no requiere el daemon de Studio, SQLite ni `packages/app-protocol`. Primero [monta el lienzo](../developer-artis/) y después revisa el [contrato de Bridge](../canvas-agent/).

## Asigna responsabilidades al cliente y al servidor

El navegador es responsable de Artis, las instantáneas, la validación, la confirmación y la ejecución. Tu servicio es responsable de las credenciales del modelo, los prompts, las llamadas a herramientas y los registros de conversación. Intercambia contexto, propuestas y recibos como JSON.

![Instantánea, propuesta, validación, decisión del host, ejecución y recibo](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Instantánea, propuesta, validación, decisión del host, ejecución y recibo

Tu backend necesita operaciones para obtener una propuesta a partir de un mensaje y una instantánea, y para aceptar un recibo de ejecución y continuar la tarea del modelo. Estas son operaciones definidas por el host, no endpoints HTTP del SDK.

## Crea un Bridge y rastrea el contexto

Crea un Bridge después de que Artis haya completado correctamente `run()`:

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

Sustituye `assets.example.com` por tus dominios de recursos HTTPS y gestiona el acceso, las redirecciones y el ciclo de vida. Mantén las claves del modelo fuera del frontend, de las instantáneas y de los argumentos de las herramientas.

Las instantáneas incluyen elementos, selección, viewport, revisión y capacidades de comandos. Limita el contexto preservando los IDs y los campos del protocolo. Una instantánea truncada no es un documento completo. Los cambios de selección no incrementan la revisión del documento, y las suscripciones no sustituyen una lectura reciente antes del envío.

## Analiza, revisa y ejecuta

`HostAgentTransport` a continuación lo implementa tu aplicación. El ejemplo gestiona una propuesta; `confirm()` proporciona tu interfaz de revisión. Un modelo puede devolver primero una respuesta ordinaria, así que distingue las respuestas de las propuestas en la aplicación circundante.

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

El ejemplo ejecuta automáticamente las operaciones que no requieren confirmación. Puedes exigir confirmación para todas las operaciones, pero nunca debes omitir `validation.requiresConfirmation`. Muestra los objetivos, el alcance y los cambios validados, no solo el resumen del modelo.

Un host de producción también debe vincular las respuestas entrantes al usuario, proyecto, ejecución y propuesta pendiente actuales. El análisis no establece la identidad de negocio. Vuelve a revisar si la política o los objetivos cambian durante la confirmación: la validación en tiempo de ejecución no obtiene autorización adicional del usuario.

## Forma de la propuesta y herramientas del modelo

Usa el tipo y el analizador públicos `CanvasCommandProposal` como contrato de herramientas. Este ejemplo de comando único apunta a un titular en la instantánea actual:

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

`title` debe existir. Descubre los comandos permitidos a partir de las capacidades de la instantánea; no dejes que el modelo los invente. La política del SDK/host valida el riesgo, los objetivos, los argumentos y la confirmación. Mantén separadas las respuestas, las llamadas a herramientas y los recibos: una afirmación de que el lienzo cambió no es un recibo de ejecución.

## Gestiona fallos, concurrencia y reintentos

| Resultado | Acción del host |
| --- | --- |
| `stale` | Lee una nueva instantánea y solicita una propuesta actualizada; nunca fuerces una propuesta antigua cambiando su revisión |
| `unsupported` / `rejected` | Explica el resultado y ajusta los comandos u objetivos; informa del rechazo del usuario para que el modelo no quede esperando |
| `failed` | Inspecciona la instantánea, `persistent` y `recovery` en busca de cambios o de una reversión incompleta |
| `applied` con notificación fallida | Conserva el recibo y reintenta la notificación, en lugar de regenerar la operación |

Deduplica por `proposalId`; nunca reutilices un ID para cargas útiles diferentes. La caché de Bridge está acotada y es local a la instancia. Persiste los registros de propuestas y recibos, serializa las escrituras locales y usa un registro de tareas o un outbox cuando sea necesario. La cancelación, la desconexión, el cambio de proyecto y el desmontaje también requieren cancelar solicitudes o descartar respuestas tardías.

Varios comandos forman un plan atómico solo donde las capacidades lo permiten; los efectos asíncronos arbitrarios no son transaccionales. Los hosts multiusuario también necesitan revisiones compartidas y confirmaciones condicionales más allá de un `canvasRevision` local al navegador.

## Amplía más

Los comandos personalizados necesitan tanto el registro en Artis como los metadatos del SDK/host; consulta [Extender Artis](../developer-extensions/). Para tarjetas de consulta, revisiones de UI, medios y servicios de proyecto, lee [Integración con Studio](../developer-studio-integration/). Estos módulos son opcionales para una conexión básica de agente.
