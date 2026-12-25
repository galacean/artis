# Integração do Canvas Bridge

O Canvas Bridge é a camada de conexão pública `@galacean/artis-agent-sdk` para snapshots, subscrições, validação de propostas e execução. Consulte [Conectar o Seu Próprio Agente](../developer-agent-integration/) para um exemplo de host, ou [revisão de propostas](../agent-proposals/) para o comportamento do produto.

## Pontos de Entrada e Ciclo de Vida

| Ponto de entrada | Finalidade |
| --- | --- |
| `@galacean/artis-agent-sdk` | Ponto de entrada do navegador para o Bridge e o protocolo |
| `@galacean/artis-agent-sdk/bridge` | API do Bridge e tipos de política |
| `@galacean/artis-agent-sdk/protocol` | DTOs seguros para JSON e parsers sem carregar o runtime do Artis |

Execute Artis antes de criar a Bridge. Ao substituir ou desmontar, cancele pedidos do hospedeiro, remova assinaturas, chame `bridge.dispose()` e então descarte Artis. Não deixe propostas atrasadas de uma sessão antiga alterarem a nova tela.

| Método | Finalidade |
| --- | --- |
| `getSnapshot()` | Ler novamente o contexto atual antes de enviar uma tarefa |
| `subscribe(listener)` | Acompanhar documento, seleção, viewport e disponibilidade; devolve uma função de cancelamento de subscrição |
| `validate(proposal)` | Verificar o estado e a política atuais, devolvendo o estado e os requisitos de confirmação |
| `execute(proposal)` | Revalidar e executar; não apresenta a interface de confirmação do host |
| `locate(target)` | Localizar alvos relevantes na tela |
| `dispose()` | Libertar os listeners e os recursos de ciclo de vida do Bridge |

## Analise Primeiro a Entrada Externa

Utilize `parseCanvasCommandProposal()` nos limites do modelo/rede. Comunique as falhas de análise em vez de executar payloads não verificados. Os consumidores de backend também podem utilizar `parseCanvasSnapshot()` e `parseCanvasCommandResult()`.

A validação devolve `valid/rejected/stale/unsupported`. Apenas `valid` entra na decisão de execução; obtenha a confirmação do utilizador quando `requiresConfirmation` for verdadeiro. A validação não estabelece consentimento. Consulte o [ciclo do host](../developer-agent-integration/) para análise, recibos de rejeição e execução.

## Descoberta de Contexto e Capacidades

Um snapshot contém elementos, seleção, viewport, revisão e recursos, e pode ser truncado. Deltas `document.changed` são agrupados e passam por debounce; a revisão avança antes da espera para proteger edições recentes. Alterar a seleção não avança a revisão do documento.

`capabilities.commands` interseta os comandos registados do Artis com a política do agente. `atomicCommands`, `maxCommands`, o estado só de leitura e a política de recursos restringem ainda mais a execução. Não exponha todos os comandos do SDK incondicionalmente ao modelo.

## A Política Pertence ao SDK e ao Host

`CommandAgentMetadata` define `agentCallable`, `risk`, `changesDocument`, `requiresConfirmation`, `argsSchema` e `resolveTargetIds`. O registo do Artis regista, executa e desfaz comandos; não armazena a política de autorização do agente.

Forneça metadados personalizados através de `agentCommandMetadata`; inspecione os incorporados com `getBuiltInAgentCommandMetadata()`. Resolva todos os alvos de leitura/escrita, incluindo referências aninhadas, para que as verificações de existência, bloqueios e só de leitura se apliquem. O risco fornecido pelo modelo não pode enfraquecer a política do host. Consulte [extensões do Artis](../developer-extensions/).

Utilize uma lista de permissões explícita de domínios HTTPS e exclua tokens, cookies e segredos dos argumentos. `allowedResourceDomains` restringe os recursos; não substitui a autorização do servidor nem a gestão do ciclo de vida dos assets.

## Recibos, Concorrência e Recuperação

Quando `baseCanvasRevision` não corresponde, retorna `stale`. Leia o contexto atual e peça uma nova proposta. `execute()` valida novamente; edições durante a confirmação podem impedir a execução. Não force uma proposta antiga alterando sua revisão.

Recibos contêm resultados dos comandos, elementos afetados e snapshot. Falhas podem deixar mudanças persistentes ou reversão incompleta. Confira `persistent`, `documentDiff` e `recovery`; `failed` não prova que nada mudou.

A cache de recibos é limitada e local à instância. Não reutilize um `proposalId` para conteúdo diferente. O host é responsável pela deduplicação durável, persistência e comunicação de resultados. Se a comunicação falhar, repita o recibo antes de repetir uma alteração já aplicada.

Os planos atómicos suportam apenas 2–4 comandos síncronos elegíveis como uma única transação de histórico desfazível. Os efeitos de media externos estão fora deste âmbito. Os hosts multiusuário necessitam de versões partilhadas e commits condicionais; consulte [limites de arquitetura](../developer-ai-native-architecture/).

Leia a [API do Agent SDK](../../api/agent-sdk/), o [tutorial do agente](../developer-agent-integration/) e a [implementação do Studio](../developer-studio-integration/).
