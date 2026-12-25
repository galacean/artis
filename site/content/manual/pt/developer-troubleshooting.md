# Resolução de Problemas do Desenvolvedor Artis

Confirme primeiro se o ciclo de vida da instância é válido; em seguida, use sintomas e eventos para localizar o estágio com falha. Recursos do navegador e permissões do host podem falhar fora do próprio Artis.

## Verificações Rápidas

1. O contêiner está montado e possui dimensões diferentes de zero na construção.
2. As importações vêm da raiz do pacote `@galacean/artis`.
3. Não chame `run()` / `reproduce()` simultaneamente; aguarde as promises e o Command `completion`.
4. As URLs de recursos são acessíveis via cross-origin a partir da página atual e usam formatos e tipos MIME válidos.
5. Chame `dispose()` e remova os listeners do host ao alterar rotas ou desmontar.

## Problemas de Tamanho do Contêiner

O Artis lê as dimensões do contêiner durante a inicialização. Um contêiner não montado, um pai sem layout, `display: none` ou uma altura de pai indefinida podem resultar em dimensões zero.

- Verifique `container.getBoundingClientRect()` antes da construção.
- Atribua dimensões explícitas aos elementos pai; reavalie o viewport quando um painel oculto se tornar visível.
- Use as APIs públicas de viewport em vez de modificar os internos do Player.

## Carregamentos Travados ou Falhas na Troca de Cena

Uma instância deve ter apenas uma operação de carregamento ou recuperação em andamento. Não inicie outro `run()` ou `reproduce()` antes que a operação anterior seja concluída. Para a troca do SceneArtis, inspecione o resultado de `switchScene()` e os eventos `scene.loaded` / `artis.error`. Não continue editando um Player incompleto.

## Falhas de Carregamento de Imagem, Vídeo, Fonte ou JSONScene

Use o painel Network do navegador para verificar o status da resposta, CORS após redirecionamentos, tipos MIME, formato de fonte e referências `dataPath` / resource-pool do JSONScene. Preserve a última versão bem-sucedida para que um estado intermediário com falha não sobrescreva os dados do servidor.

## Um Comando é Concluído, mas um Recurso Ainda Falha

Um `completion` resolvido não garante que todos os recursos foram carregados. Por exemplo, falhas comuns de mídia em `item.create` mantêm a semântica de resolve, enquanto a construção de uma cena Frame incorporada ainda pode ser rejeitada. Após a conclusão, inspecione `failure` / `failures` do comando. Se um lote for rejeitado antecipadamente, outras tarefas de recursos ainda podem estar em execução.

Os detalhes podem incluir `code`, `stage`, `itemId`, `assetType` e, opcionalmente, `status`, `statusText`, `resourceUrl` e `requestUrl`. Use-os para distinguir erros HTTP, o recurso original e a URL real da requisição. Não inferir o sucesso da importação apenas pelo estado da Promise. Falhas de criação também emitem `item.errorCreate`; consulte [Events](../developer-events/).

## Desfazer/Refazer Não Funciona

Gravações persistentes devem passar por `artis.command.execute()` ou por `artis.operations` com suporte de Command. Gravações diretas no Store, Player, Items ou objetos de runtime não entram automaticamente no History. Use o mecanismo existente de batch/Command para ações em lote e salve somente após a conclusão dos recursos assíncronos.

## Problemas de Interação ou Captura de Tela em Cards HTML

Confirme que o Card Type está registrado, que o host não sobrescreveu o overlay `pointer-events`, `z-index` ou `transform`, e que a limpeza é executada na re-renderização e em `dispose()`. Aguarde a promise de renderização/captura antes de tirar uma captura de tela. Não mova nós internos do overlay diretamente.

## Perda de Contexto WebGL

Escute `renderer.contextlost` e `renderer.contextrestored`. Pause gravações dependentes do Player durante a perda e exiba um estado de recuperação. Se estiver usando `await artis.recreate()`, substitua a referência pela instância retornada e reconecte os listeners do host. Uma instância não pode ser reutilizada após `dispose()`.

## Relatar um Problema Reproduzível

Inclua as versões do Artis/Effects/Gizmo/navegador, o modo Artis ou SceneArtis, as dimensões do contêiner, o tipo de URL do recurso, a ordem relevante dos eventos e a última operação bem-sucedida. Anexe um `ItemSchema` / JSONScene mínimo e sanitizado; não envie recursos de negócio completos nem tokens de acesso.

## Diagnosticar a Integração de Agent e Workflow

| Sintoma | Verifique primeiro |
| --- | --- |
| Comando registrado está ausente | Metadados de `agentCallable` e a interseção com as capacidades registradas |
| Proposta válida não é executada | Confirmação do host, chamada de execução e vinculação da sessão atual |
| A execução fica desatualizada | Edições durante a confirmação e alterações de versão compartilhada; atualize o contexto |
| O canvas mudou, mas o agent aguarda | Recibo durável e relatório, antes de refazer a ação |
| Mídia ou UI indisponível | Provider independente, capacidades, autorização, estado de workflow/artifact |
| Perguntas ou resultados desaparecem após atualizar | Consultas persistidas, replay de eventos, continuação/outbox |

Use a correlação proposta/execução para diagnósticos sem segredos ou conteúdo sensível do usuário. Consulte [architecture](../developer-ai-native-architecture/) para limites e [Studio integration](../developer-studio-integration/) para módulos de aplicação.
