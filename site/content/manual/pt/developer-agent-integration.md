# Conecte Seu Próprio Agente

Produtos que já possuem um serviço de chat e modelo podem adotar apenas o Artis e o SDK público do Agent. Este tutorial não requer o daemon do Studio, SQLite ou `packages/app-protocol`. Primeiro [monte o canvas](../developer-artis/), depois revise o [contrato do Bridge](../canvas-agent/).

## Atribua Responsabilidades de Cliente e Servidor

O navegador é responsável pelo Artis, snapshots, validação, confirmação e execução. Seu serviço é responsável pelas credenciais do modelo, prompts, chamadas de ferramentas e registros de conversa. Troque contexto, propostas e recibos como JSON.

![Snapshot, proposta, validação, decisão do hospedeiro, execução e recibo](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Snapshot, proposta, validação, decisão do hospedeiro, execução e recibo

Seu backend precisa de operações para obter uma proposta a partir de uma mensagem e snapshot, e para aceitar um recibo de execução e continuar a tarefa do modelo. Estas são operações definidas pelo host, não endpoints HTTP do SDK.

## Crie um Bridge e Acompanhe o Contexto

Crie um Bridge após o Artis ter concluído com sucesso `run()`:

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

Substitua `assets.example.com` pelos seus domínios de assets HTTPS e trate acesso, redirecionamentos e ciclo de vida. Mantenha as chaves do modelo fora do frontend, dos snapshots e dos argumentos de ferramentas.

Snapshots incluem elementos, seleção, viewport, revisão e capacidades de comandos. Limite o contexto preservando IDs e campos de protocolo. Um snapshot truncado não é um documento completo. Alterações de seleção não incrementam a revisão do documento, e assinaturas não substituem uma leitura recente antes do envio.

## Analise, Revise e Execute

`HostAgentTransport` abaixo é implementado pela sua aplicação. O exemplo trata uma proposta; `confirm()` fornece sua UI de revisão. Um modelo pode retornar uma resposta comum primeiro, então distinga respostas de propostas na aplicação circundante.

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

O exemplo executa automaticamente operações que não requerem confirmação. Você pode exigir confirmação para todas as operações, mas nunca deve pular `validation.requiresConfirmation`. Mostre alvos, escopo e alterações validadas em vez de apenas o resumo do modelo.

Um host de produção também deve vincular respostas recebidas ao usuário, projeto, execução e proposta pendente atuais. A análise não estabelece identidade de negócio. Reanalise se a política ou os alvos mudarem durante a confirmação: a validação em tempo de execução não obtém autorização adicional do usuário.

## Formato da Proposta e Ferramentas do Modelo

Use o tipo e parser públicos `CanvasCommandProposal` como contrato de ferramenta. Este exemplo de comando único tem como alvo um título no snapshot atual:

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

`title` deve existir. Descubra os comandos permitidos a partir das capacidades do snapshot; não deixe o modelo inventá-los. A política do SDK/host valida risco, alvos, argumentos e confirmação. Mantenha respostas, chamadas de ferramentas e recibos separados: uma afirmação de que o canvas mudou não é um recibo de execução.

## Trate Falhas, Concorrência e Retentativas

| Resultado | Ação do host |
| --- | --- |
| `stale` | Leia um novo snapshot e solicite uma proposta atualizada; nunca force uma proposta antiga alterando sua revisão |
| `unsupported` / `rejected` | Explique o resultado e ajuste comandos ou alvos; reporte a rejeição do usuário para que o modelo não permaneça aguardando |
| `failed` | Inspecione snapshot, `persistent` e `recovery` para alterações ou rollback incompleto |
| `applied` com reporte com falha | Retenha o recibo e tente reportar novamente, em vez de regenerar a operação |

Deduplique por `proposalId`; nunca reutilize um ID para payloads diferentes. O cache do Bridge é limitado e local à instância. Persista registros de proposta/recibo, serialize escritas locais e use um registro de tarefa ou outbox quando necessário. Cancelamento, desconexão, troca de projeto e desmontagem também exigem cancelar requisições ou descartar respostas tardias.

Múltiplos comandos formam um plano atômico apenas onde as capacidades permitem; efeitos assíncronos arbitrários não são transacionais. Hosts multiusuário também precisam de revisões compartilhadas e commits condicionais além de um `canvasRevision` local ao navegador.

## Estenda Ainda Mais

Comandos personalizados precisam tanto do registro no Artis quanto de metadados do SDK/host; veja [Estenda o Artis](../developer-extensions/). Para cards de consulta, revisões de UI, mídia e serviços de projeto, leia [Integração com o Studio](../developer-studio-integration/). Esses módulos são opcionais para uma conexão básica de agente.
