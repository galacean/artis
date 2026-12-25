# Obras em arquivos: criar e continuar a editar uma página de evento

Use a inscrição para o «Workshop Criativo de Fim de Semana» para praticar revisões da mesma obra, recuperação de snapshots e integração de alterações de colegas. Para um protótipo interativo, consulte [Design de UI](../studio-ui-design/).

## 1. Confirmar permissões e localização

Precisa de um agente autenticado com criação de arquivos, como Codex local. API Providers permitem conversa e operações na tela, mas não editam arquivos Web diretamente. O projeto fica no [serviço conectado](../studio-workspace/); mudar de serviço não o transfere.

## 2. Criar o projeto e a primeira obra

Descreva a página ao agente geral:

> Crie uma página simples de inscrição.
> Evento: «Workshop Criativo de Fim de Semana», sábado à tarde, local «A anunciar».
> Inclua apresentação, programa e botão de inscrição, sem serviços reais de inscrição ou pagamento.
> Gere os arquivos Web e coloque-os como uma obra na tela atual para eu continuar a editar.

A aplicação verifica os arquivos e sincroniza-os com a tela. Confirme o resultado antes de continuar e evite repetir a tarefa completa.

## 3. Verificar a obra e a gravação

Selecione a obra e abra «Informações da obra» na barra flutuante para consultar sincronização e diagnóstico.

| Estado | Significado | Ação |
| --- | --- | --- |
| A verificar | Arquivos em verificação | Aguardar o resultado |
| Verificação aprovada, a aguardar sincronização | Aguarda gravação no serviço | Manter a conexão |
| Sincronizada com projeto e tela | Alteração salva e apresentada | Verificar conteúdo e aspecto |
| Precisa de correção | A alteração nova não pode ser aplicada | Dar o diagnóstico ao agente; o conteúdo válido anterior pode manter-se |
| Conflito | Outra edição ou mudança de versão | Preservar o rascunho e comparar |
| Estado de criação indisponível | Não é possível consultar o progresso | Verificar o conteúdo salvo e pedir diagnóstico na conversa original |

Confira também o indicador de gravação no cabeçalho. Uma pré-visualização antiga não prova que a alteração foi salva. Se a nova obra não aparecer, peça ao agente original que consulte o diagnóstico.

## 4. Alterar conteúdo ou posição

Continue na conversa original:

> Torne o botão verde e mude o título para «Transformar inspiração em obras».
> Atualize a obra original, mantendo posição e tamanho na tela.

A aplicação atualiza o mesmo cartão e preserva a disposição ajustada. Consulte [Edição da tela](../canvas-editing/).

Selecione uma página web e clique em **Editar arquivos da obra** na barra flutuante. No visualizador HTML integrado, clique em um título na prévia estática para alterar texto, cor ou tamanho da fonte. Em **Código-fonte**, edite HTML e CSS juntos. Salve antes de mudar o modo de edição. Markdown e texto simples abrem no editor genérico. PDFs e planilhas são somente leitura.

Se a origem mudou ou a gravação falhou, preserve o texto e compare com a versão mais recente antes de integrar.

Nas páginas compiladas com React ou Vue, a edição direta fica oculta. Peça ao agente para alterar o componente original, recompilar e atualizar o mesmo cartão. Se a compilação falhar, a última página salva continua disponível. Você pode retomar o projeto em outra conversa.

## 5. Salvar e restaurar «Primeiro rascunho»

Após a sincronização, salve «Primeiro rascunho» em «Snapshots do projeto». «Versão atual» indica conteúdo igual ao projeto; o mesmo conteúdo pode ter vários nomes.

Mova o cartão e restaure o rascunho. Se a nova disposição ainda não tinha um snapshot, surge um snapshot automático anterior à restauração, que permite recuperá-la. Se já a guardou como «Disposição 2», restaure esse snapshot; não é criada outra cópia.

Eliminar um snapshot remove apenas esse registro, preservando a obra, a tela e os restantes snapshots.

A restauração atualiza as obras salvas e a tela compartilhada em todas as janelas conectadas. Copie as edições não salvas e combine a ação com os colegas primeiro. Antes de continuar, peça ao agente na conversa original para ler o projeto atualizado. Snapshots não incluem rascunhos sem sincronização. A restauração preserva o histórico do chat e não reinicia tarefas antigas. Consulte [Salvar, recuperar e exportar](../studio-delivery/).

## 6. Integrar edições simultâneas

Zhou edita a mesma página de inscrição enquanto seu rascunho ainda não foi sincronizado. Preserve seu texto e suas instruções e depois peça a um agente com acesso a arquivos para comparar as versões.

> Há um conflito na página. Compare o meu rascunho com a versão salva no projeto.
> Mantenha o meu botão verde e integre o local acrescentado pelo colega. Pergunte primeiro se houver pedidos contraditórios para o mesmo texto.
> Verifique a integração e informe se foi sincronizada com o projeto.

Se o arquivo voltar a mudar, compare novamente. Cabe-lhe decidir sobre arquivos não integráveis e requisitos incompatíveis. Aguarde nova verificação e sincronização.

## 7. Continuar após interrupção ou reconstrução

- **Ligação perdida**: preserve alterações pendentes, mantenha a página aberta e recupere o serviço original. Confirme o projeto e a conversa antes de continuar.
- **Paragem manual**: veja o que já foi salvo. Parar não desfaz resultados salvos e a geração iniciada pode consumir quota.
- **Sandbox reconstruída**: a tarefa original termina. Serviços compatíveis podem recuperar obras salvas e arquivos de entrada; rascunhos não salvos e tarefas interrompidas não têm recuperação garantida. Confira a obra e envie uma nova tarefa.
- **Modelo ou ferramenta indisponível**: verifique capacidades do serviço, autenticação, permissões e licenças necessárias. Voltar a conectar não resolve essas condições por si só.
