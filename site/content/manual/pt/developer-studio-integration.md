# Crie um Produto Criativo com o Studio

O Agent Studio em `apps` combina canvas, chat, projetos, design de UI e serviços de mídia. Execute-o para obter a experiência completa ou adote e substitua módulos em um produto existente. Para uma integração apenas de canvas ou de agente, comece pelos [caminhos de integração](../developer-overview/).

## Execute o Aplicativo de Referência

Instale as dependências do repositório conforme descrito no [guia de desenvolvimento](https://github.com/galacean/artis/blob/HEAD/docs/developing.md) e, em seguida, execute a partir da raiz:

```sh
pnpm dev:agent
```

A URL Web padrão é `http://localhost:3001/`; o daemon usa `http://127.0.0.1:4000`. Configure um runtime e um modelo e, depois, qualquer provedor de mídia necessário. Um frontend iniciado separadamente pode apontar para o serviço por meio de `VITE_ARTIS_SERVER_URL`.

O diretório de dados local padrão é `.aa/`. Instâncias de desenvolvimento independentes podem usar um novo `ARTIS_AGENT_DATA_DIR` e portas de daemon/Web sem conflito. Não apague dados existentes para resolver problemas de esquema ou de exemplo. Mantenha chaves, ativos gerados e conversas fora do Git.

## Mapa de Módulos

Os caminhos abaixo são relativos à raiz do repositório. Eles são guias de implementação, não pontos de entrada estáveis de pacotes públicos.

| Módulo | Implementação | Responsabilidade a preservar |
| --- | --- | --- |
| Produto e projetos | `apps/web/src/app/`, `features/projects/` | Propriedade de projeto/conversa, roteamento, carregamento e erros |
| Chat e interações | `apps/web/src/features/chat/` | Mensagens em streaming, cartões de pergunta, propostas, tarefas e recibos |
| Integração com canvas | `features/canvas/use-artis-canvas-bridge.ts`, `use-canvas-proposals.ts` | Ciclo de vida, contexto, política, confirmação e resultados de execução |
| Contratos da aplicação | `packages/app-protocol/src/` | Acordo cliente/servidor para REST, SSE, interações, mídia e persistência |
| Execuções e modelos | `packages/app-server/src/runs/`, `runtimes/`, `providers/` | Agendamento, runtimes, cancelamento, eventos ordenados e chamadas de modelo |
| Consultoria criativa | `packages/app-server/src/creative/` | Requisitos, proveniência, coleta, confirmação, autorização e continuação |
| UI e sistemas de design | `packages/plugins/src/ui-design/`, `apps/design-systems/` | Fluxo de trabalho, revisões de artefatos, ativos e referências de sistema |
| Geração de mídia | `packages/app-server/src/media/` | Capacidades do provedor, tarefas, resultados, cancelamento e erros |
| Colaboração e armazenamento | `apps/web/src/features/collaboration/`, `packages/app-server/src/storage/` | Vinculação Yjs, versões compartilhadas, commits condicionais e dados do projeto |

`@galacean/artis-agent-sdk` fornece o protocolo de operações do canvas e a Bridge. A aplicação e o serviço compartilham `@galacean/artis-app-protocol`; `@galacean/artis-app-client` fornece o cliente do navegador e `@galacean/artis-app-server` o núcleo de serviço com executores, espaços de trabalho e políticas de acesso injetáveis. Os pacotes públicos não dependem de SDKs internos de sandbox. O daemon local e o backend separado usam a mesma interface. Consulte os limites dos pacotes e o arranque no [guia do App Service](https://github.com/galacean/artis/blob/HEAD/docs/app-services.md).

## Acompanhe uma Solicitação Criativa

1. O Web aguarda a sincronização do canvas, captura um snapshot e a versão compartilhada e envia a tarefa.
2. O daemon cria uma Run. A saída do runtime torna-se eventos ordenados, exibidos via SSE.
3. Quando faltam requisitos, o serviço criativo persiste o briefing e a pergunta, suspendendo a execução.
4. A resposta é aceita condicionalmente em relação à versão atual. O serviço atualiza o briefing e a prontidão de execução, enquanto uma caixa de saída de continuação conecta a Run subsequente.
5. O Web valida e executa propostas de canvas por meio do Bridge, relata recibos e confirma condicionalmente o estado compartilhado do canvas.
6. Fluxos de UI/mídia retornam saídas para pré-visualização, reutilização ou inserção. Geração, montagem, salvamento e exportação permanecem distintos.

Em cada limite assíncrono, distinga a execução da sincronização de resultado com falha. Repita a reprodução de eventos ou o relato de recibos em vez de presumir que a geração ou uma modificação de canvas deve ser executada novamente.

## Substitua o Runtime de Modelo

A interface pública `AgentRuntimeAdapter` pode ser importada de `@galacean/artis-app-server/runtime` e está definida em `packages/app-server/src/runtimes/types.ts`:

| Interface | Finalidade |
| --- | --- |
| `descriptor` / `detect()` | Identidade, capacidades, disponibilidade e escolhas de modelo |
| `start(input, sink, context)` | Iniciar usando a mensagem, o contexto e informações limitadas da execução |
| `sink.emit/fail/end` | Persistir eventos, erros e estados terminais; use suspenso enquanto aguarda interação |
| Métodos de contexto/resultado de Handle | Receber contexto de canvas e recibos de comando, renderização ou exportação |
| `cancel(handle, reason)` | Interromper solicitações ou processos, distinguindo cancelamento, falha e suspensão |

Use as implementações compatíveis com OpenAI e Codex CLI como referências. Um novo adaptador precisa de capacidades, orçamentos, timeouts, cancelamento, ferramentas e feedback de resultado, além de uma solicitação de conclusão de texto. As modalidades de entrada do modelo também determinam se os anexos são realmente entregues como entrada visual.

## Estenda Cenários Criativos e Skills

O serviço criativo compartilhado fornece o cenário de imagem; os restantes cenários são registados por plugins. Os plugins validam campos, interpretam respostas e decidem quando continuar. O anfitrião gere autorização, versões, suspensão e retoma. `CreativeScenarioId` é uma cadeia extensível; os cenários incorporados atuais incluem `image` e `ui-design`. O protocolo de UI Design encontra-se em `packages/plugins/src/ui-design/protocol.ts`.

Os Skills gerais ficam em `skills/`; os Skills oficiais de domínio são distribuídos com `packages/plugins`. Em cada execução, o anfitrião fornece as ferramentas e instruções atuais. Os Skills instalados pelo usuário contêm apenas texto. O navegador apresenta modos e visualizadores segundo as declarações dos plugins. Consulte [Plugins](../studio-plugins/).

Para capacidades de canvas personalizadas, use [extensões Artis](../developer-extensions/) e [Canvas Bridge](../canvas-agent/) sem adicionar um cenário criativo ou adotar todo o protocolo da aplicação.

## Integre Mídia e Artefatos de UI

Os provedores de mídia declaram tipos de saída e capacidades de modelo e tratam solicitações, resultados armazenados e URLs acessíveis. O suporte apenas a imagens não implica suporte a referência, máscara ou expansão. Rejeite solicitações não suportadas no limite. A aceitação e o faturamento do provedor nem sempre podem ser revertidos por cancelamento; evite reenvios automáticos ambíguos.

Os fluxos de UI gerenciam protótipos, visuais, sistemas de design e histórico de artefatos. Preserve pré-visualizações, inserção explícita, seleção de versão, estado de montagem e exportação. Vincule os sistemas selecionados a uma revisão/hash: consultar o sistema mais recente pelo nome pode alterar uma tarefa confirmada.

Substitua o serviço de ativos pelo seu armazenamento conforme necessário, adaptando upload, controle de acesso, CORS, domínios permitidos e recursos de exportação. Um caminho do sistema de arquivos do daemon não é uma URL de download do frontend.

## Persistência, Colaboração e Recuperação

O estado Yjs do canvas atualmente reside no SQLite, com metadados de versão e recibos de commit condicional tratados nas transações correspondentes. Mensagens, eventos de execução e ativos gerados têm seu próprio armazenamento. Migrar apenas o JSON dos elementos não preserva projetos, interações ou semântica de tarefas.

Com outro banco de dados ou serviço de colaboração, defina revisões compartilhadas, tratamento de duplicatas, origem das operações, consultas de recuperação e recibos duráveis. Mantenha seleções e viewports independentes e impeça que propostas obsoletas substituam edições mais recentes.

O SSE retoma a partir dos números de sequência de eventos; perguntas pendentes são recarregadas a partir do estado persistido. Continuar um rascunho de UI, regenerar mídia e reenviar um recibo de execução são ações de recuperação separadas e precisam de apresentação distinta.

## Implantação e Verificações de Integração

O daemon tem como alvo um workspace local em loopback, com verificações de Host/Origin, caminho de projeto e token de ferramenta de curta duração. A implantação na internet exige adicionalmente identidade, autorização de projeto, isolamento de tenant, ativos compartilhados, gerenciamento de segredos, serviços de tarefas e política de rede. Alterar o endereço de escuta não o torna um serviço multi-tenant de produção.

Verifique que o chat comum não modifica o canvas; que a confirmação necessária precede a execução; que falhas de relato não repetem ações já aplicadas; que propostas obsoletas preservam edições mais recentes; que a atualização recarrega o estado persistido; e que geração, montagem e exportação têm estados de sucesso distintos.

Consulte o [tutorial do produto](../studio-quickstart/), a [arquitetura](../developer-ai-native-architecture/) e a [solução de problemas para desenvolvedores](../developer-troubleshooting/).
