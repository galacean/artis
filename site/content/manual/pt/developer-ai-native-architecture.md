# Arquitetura para Infraestrutura Criativa Nativa em IA

Artis + Agent conecta a criação em linguagem natural e a edição direta ao mesmo trabalho. Um agente lê o contexto do canvas, propõe operações controladas ou inicia fluxos de geração, e o criador revisa e edita o resultado. O estado atualizado torna-se contexto para a próxima iteração. Esses mecanismos fornecem infraestrutura para produtos criativos nativos em IA em requisitos, geração, edição e entrega.

As camadas são composáveis. Os pacotes públicos do SDK Artis e Agent podem ser integrados de forma independente; o Studio em `apps` demonstra um produto completo construído a partir deles.

## Camadas e Responsabilidades

![Responsabilidades e conexões de hospedeiro, serviço de agente, Canvas Bridge e Artis](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/0XHiQbuNSAoAAAAAQEAAAAgADuimAQFr/original)

> Responsabilidades e conexões de hospedeiro, serviço de agente, Canvas Bridge e Artis

O hospedeiro conecta o criador, o serviço de agente e o Canvas Bridge e é responsável pelo estado do projeto. O Bridge expõe capacidades de canvas delimitadas; os fluxos de agente chamam provedores de modelo e mídia conforme necessário.

| Camada | Capacidades | Limite |
| --- | --- | --- |
| Galacean Effects | Renderização em tempo real, cenas e runtime de recursos | Não é responsável por autorização de negócio ou gerenciamento de projeto |
| `@galacean/artis` | Elementos, interações, comandos, seleção, histórico e capturas de tela | Independente de agentes; não armazena credenciais de modelo ou política de agente |
| `@galacean/artis-agent-sdk` | Protocolo Canvas seguro para JSON, snapshots, assinaturas, validação e execução | Exclui REST/SSE do Studio, bancos de dados e APIs de mídia |
| Produto hospedeiro e serviço de agente | Comunicação com modelo, confirmação, apresentação, tarefas e persistência | Pode usar um backend existente; deve conectar decisões do usuário e recibos |
| Agent Studio | Web, daemon local, consulta, UI/mídia, projetos e múltiplas janelas | Referência de aplicação do repositório; seu protocolo interno não é o SDK público |

## Torne o Trabalho Contexto para Criação Adicional

Uma solicitação de geração geralmente retorna uma saída. O Artis retém elementos, hierarquia, texto, recursos e seleção para que solicitações posteriores possam direcionar o trabalho: "Altere apenas o título selecionado e preserve o plano de fundo."

O Bridge expõe snapshots versionados, comandos chamáveis, estado somente leitura e limites. As assinaturas notificam o hospedeiro sobre mudanças de contexto; leia um snapshot atualizado antes de enviar uma tarefa. O modelo recebe dados delimitados fornecidos pelo hospedeiro em vez de acesso arbitrário ao navegador ou ao projeto.

A granularidade de edição depende da saída. Texto e elementos de negócio podem ser modificados individualmente; protótipos HTML têm seus próprios caminhos de revisão e edição. Adicionar um bitmap não transforma seu conteúdo em elementos estruturados.

## Transforme a Intenção do Modelo em Execução Inspecionável

![Snapshot, proposta, validação, decisão do hospedeiro, execução e recibo](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/tUzPSZmsrJcAAAAAQDAAAAgADuimAQFr/original)

> Snapshot, proposta, validação, decisão do hospedeiro, execução e recibo

O ciclo típico é:

1. O hospedeiro lê um snapshot atual e envia o objetivo ao seu agente.
2. O agente retorna um `CanvasCommandProposal` estruturado.
3. O hospedeiro o analisa; o Bridge valida comandos, argumentos, alvos, recursos e revisão.
4. O hospedeiro obtém a confirmação necessária ou aplica sua política para execução automática.
5. A execução retorna um `CanvasCommandResult`, que o hospedeiro registra e envia de volta ao agente.
6. O estado atualizado informa o próximo turno; falhas, solicitações obsoletas e recuperação incompleta permanecem explícitas.

`valid` significa que a validação foi aprovada. Não significa que a autorização, a execução ou a persistência do projeto foram concluídas. O Bridge não exibe um diálogo de confirmação; o hospedeiro deve obter as decisões necessárias antes de chamar `execute()`.

As permissões do Agent resultam da interseção dos metadados do SDK/anfitrião com os comandos Artis registrados. Registrar apenas uma fábrica de comandos não concede permissões ao Agent; o campo `risk` ou campos de confirmação gerados pelo modelo não podem enfraquecer a política do anfitrião. Consulte [Canvas Bridge](../canvas-agent/).

## Separe Requisitos de Geração

O Studio registra requisitos e sua proveniência no CreativeBrief, usando cartões de interação para coleta e confirmação. Os cenários estruturados atuais cobrem design de UI e imagens. Campos genéricos ou tipos de mídia não implicam adaptadores de consulta equivalentes para cada meio.

Após fazer uma pergunta, a execução torna-se `suspended` até que a resposta persistida do usuário chegue. As respostas vinculam-se às versões atuais do brief/interação; os briefs retêm hashes e proveniência de fatos. O serviço deriva a prontidão de execução e fornece o contexto criativo correspondente. Uma afirmação de confirmação do modelo não substitui respostas do usuário ou ações diretas explícitas. Atalhos de UI e expansão de canvas usam caminhos explícitos de ação direta. As solicitações de interação atuais são cartões de coleta; respostas enviadas podem levar a coleta adicional ou execução, em vez de uma sequência fixa de cartões coletar→confirmar.

Atualizações condicionais e uma caixa de saída de continuação conectam respostas aceitas a execuções subsequentes. Esses mecanismos protegem o estado da aplicação; eles não garantem idempotência de provedores externos, reembolsos ou cancelamento. Consulte [Integração com o Studio](../developer-studio-integration/).

## O que Cada Versão Protege

| Identificador | Escopo | Ação do hospedeiro |
| --- | --- | --- |
| `canvasRevision` / `baseCanvasRevision` | Snapshot e proposta do Bridge | Gerar uma nova proposta a partir de contexto atualizado quando obsoleto |
| `canvasVersion` do Studio / hash de conteúdo | Commit do canvas de projeto compartilhado | Verificar o estado compartilhado e tratar conflitos de escrita condicional |
| Versão e hash de interação/brief | Perguntas, requisitos e autorização | Rejeitar confirmações antigas para novos planos e deduplicar respostas |
| Revisão de artefato | Histórico de UI gerada | Distinguir versões pré-visualizadas e montadas |

O cache de recibos de proposta é delimitado e local a uma instância do Bridge. O hospedeiro é responsável por registros de execução duráveis e deduplicação entre páginas, processos e reinicializações; o SDK não garante execução exactly-once permanente.

## Combine Edição Direta e Colaboração

O Studio sincroniza edições de projeto com Yjs enquanto retém viewports locais, seleções e desfazer específico de janela. As propostas do agente ainda exigem verificações de revisão e conteúdo: a edição mesclável não remove a linha de base da proposta.

Comandos síncronos suportados podem formar um plano atômico desfazível de 2 a 4 etapas. Isso não é uma transação global entre modelos, provedores de mídia e bancos de dados. Após uma falha, inspecione o snapshot do recibo, as mudanças persistentes e o estado de recuperação em vez de assumir que nenhum efeito ocorreu.

O Studio atualmente demonstra múltiplas janelas conectadas ao mesmo serviço local. Um produto multiusuário voltado à Internet ainda precisa de identidade, autorização, isolamento de tenant, armazenamento de ativos e design de implantação.

## Componha e Estenda

| Objetivo do produto | Integração | Pontos de extensão |
| --- | --- | --- |
| Adicionar um canvas editável | Artis e UI de ferramentas do hospedeiro | Editor de elementos, cenas, recursos e exportação |
| Conectar um agente existente | Protocolo público, Bridge, transporte e UI de confirmação | Metadados de comando, contexto delimitado e fluxos do hospedeiro |
| Construir um workspace criativo | Referência Web/daemon, projetos e serviços de domínio | Runtime, provedor, consulta, artefatos e persistência |

Esses mecanismos conectam geração, edição, decisões e estado por meio de componentes que podem ser adotados independentemente. Modelos, interfaces e fluxos podem evoluir enquanto a execução mantém alvos, política e recibos explícitos. Comece pela [visão geral do desenvolvedor](../developer-overview/) e pelo [tutorial de integração de agente](../developer-agent-integration/).
