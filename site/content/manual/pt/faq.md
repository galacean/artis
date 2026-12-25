# Perguntas frequentes

Encontre uma resposta por fluxo de trabalho. As etapas nesta página descrevem o Agent Studio; os hosts integrados expõem as ferramentas e configurações definidas pela respetiva integração.

## Canvas e edição

### Porque é que algumas ferramentas não estão disponíveis?

No Agent Studio, as ferramentas ficam disponíveis após o carregamento do canvas e de acordo com a seleção atual. Limpe a seleção ou escolha um item que suporte a ação e verifique se um agente está a aplicar uma operação no canvas. Os hosts integrados mostram apenas as ferramentas que têm configuradas.

### Perdi conteúdo após o zoom. O que devo fazer?

No Agent Studio, utilize “Ajustar canvas” para ver a composição geral ou selecione um item e utilize “Focar seleção”. Escolha um nível de zoom no menu no topo do canvas. Os hosts integrados colocam os controlos de acordo com a sua própria interface.

### Porque é que o desfazer não restaurou o estado que eu esperava?

O desfazer reverte as operações registadas no histórico de edição. No Agent Studio, as tarefas de geração e o carregamento de recursos externos não são registados como comandos únicos de edição do canvas; os hosts integrados definem o seu próprio âmbito de histórico. Verifique o canvas atual antes de desfazer repetidamente para evitar reverter alterações não relacionadas.

### Uma imagem ou vídeo importado não apareceu. O que devo fazer?

Confirme que o formato é suportado, que o ficheiro está acessível e que o canvas está desbloqueado. Aguarde o carregamento do recurso; se continuar a falhar, selecione novamente o ficheiro e verifique os limites do produto.

## Colaboração com o agente

### O agente respondeu, mas o canvas não mudou. É esperado?

Sim. A conversa comum não modifica o canvas. As propostas têm de passar a validação; as operações válidas sem requisito de confirmação são executadas automaticamente, enquanto as restantes aguardam Aplicar ou Rejeitar. Um artefacto gerado não é montado automaticamente.

### Porque é que uma sugestão indica que o canvas foi alterado?

Quando a revisão do canvas muda após a criação de uma proposta, a proposta fica desatualizada e não pode ser aplicada. Verifique o canvas atual e peça ao agente para criar uma proposta a partir do seu estado mais recente.

### Porque é que uma operação requer confirmação?

A proposta lista os alvos de eliminações, substituições e alterações em massa. Verifique cada alvo e o impacto e, em seguida, siga a confirmação do produto. Rejeite a proposta se não tiver a certeza.

### Porque é que o canvas está bloqueado enquanto o agente trabalha?

O Agent Studio bloqueia os controlos de edição na janela atual enquanto aplica operações no canvas. Aguarde a conclusão e inspecione o resultado. Outras janelas em colaboração podem continuar a editar, e a confirmação de propostas tem uma verificação de versão separada. Após uma falha, inspecione quaisquer alterações parciais antes de continuar. Os hosts integrados definem o seu próprio comportamento de bloqueio.

## Área de trabalho e geração

### Como mudo o idioma ou o tema?

Abra “Configurações → Geral”, escolha um idioma de apresentação e um tema, ou siga o sistema. O idioma segue o navegador por predefinição. A mudança preserva rascunhos e tarefas em execução sem traduzir mensagens ou trabalhos artísticos existentes. Consulte [Configurações da área de trabalho](../studio-workspace/#idioma-de-exibição-tema-e-notificações).

### Porque é que não consigo enviar uma mensagem?

Verifique primeiro a ligação ao serviço e confirme se o Agent selecionado está disponível. Ao usar API Providers, confira se a API key, o endereço do serviço e o modelo estão configurados corretamente.

### Qual agente pode editar arquivos do projeto?

Escolha um agente com acesso a arquivos, como Codex local ou um agente remoto que ofereça espaço de trabalho. Confira a sessão e a permissão de execução. API Providers ajudam no chat e na tela sem ler ou gravar seus arquivos diretamente.

### Porque desapareceu o meu projeto ao ligar a outro serviço?

Cada serviço salva seus próprios projetos. Confira o endereço e reconecte o serviço original. Se usou um `--data-dir` personalizado, reutilize-o. Criar outro projeto com o mesmo nome mantém os dados antigos no serviço anterior. Para migrar, use o método fornecido pelo operador.

### Porque continua o canvas a mostrar conteúdo antigo depois de gerar o ficheiro?

Selecione o trabalho e abra “Informações do trabalho” na barra flutuante para consultar a sincronização e os diagnósticos. O canvas pode ainda mostrar o último conteúdo guardado; aguarde “Sincronizado com o projeto e o canvas” antes de confirmar o resultado. Se o novo trabalho ainda não aparecer ou o estado do espaço de trabalho não estiver disponível, peça ao Agent da conversa original que verifique e repare. Em caso de conflito, preserve e combine os rascunhos. Veja [Exemplo de página de evento](../studio-file-works/).

### Posso ligar ao Artis online com um único comando npx?

Se a página de emparelhamento mostrar `npx`, copie o comando completo. Se mostrar `pnpm app:connect`, execute-o na raiz do repositório Artis com as dependências instaladas. Nenhum dos métodos exige instalar a CLI globalmente. Veja o [guia de ligação do Artis Connect](../artis-connect/).

### Porque é que não há nenhum modelo disponível após configurar um fornecedor?

Verifique a chave de API, o Base URL e se a conta consegue listar modelos. Se um fornecedor predefinido não conseguir descobrir modelos, introduza um ID de modelo personalizado quando as configurações o permitirem. Aguarde o estado guardado antes de enviar uma tarefa.

### Porque é que a geração de imagem, vídeo ou áudio não está disponível?

Os serviços de media são configurados separadamente do serviço de agente. Verifique o fornecedor de media, o modelo e o suporte para o tipo de saída pretendido e, em seguida, aguarde que as configurações sejam guardadas antes de tentar novamente.

### Porque é que um artefacto de UI gerado não apareceu no canvas?

A geração e a anexação são passos separados. Pré-visualize o artefacto e, em seguida, escolha adicioná-lo ou mudar para a revisão pretendida. Aguarde o estado de anexado antes de assumir que o canvas mudou.

### O que devo fazer se uma tarefa de conversa ou de design de UI for interrompida?

Verifique primeiro a ligação ao serviço local. Recupere uma conversa a partir do respetivo histórico ou reconecte o controlo. Um rascunho de design de UI inacabado pode ser retomado ou abandonado.

## Guardar e exportar

### Como confirmo que as edições de várias janelas estão guardadas?

As edições do canvas no mesmo projeto são fundidas através da sincronização. Verifique a contagem de utilizadores online e o estado de guardar no cabeçalho. Se a colaboração estiver a reconectar ou a guardar falhar, mantenha a janela aberta, verifique o serviço local e aguarde a recuperação. Evite fechar ou atualizar antes de a sincronização terminar. Consulte [Colaboração no canvas entre janelas](../studio-collaboration/).

### Porque é que uma proposta do agente falhou ao ser confirmada após outra janela ter editado o canvas?

As edições manuais podem ser fundidas, mas as propostas do agente continuam a verificar a versão e o conteúdo no momento da confirmação. Se o canvas partilhado mudar após a criação de uma proposta, sincronize e inspecione o resultado atual e, em seguida, peça ao agente para gerar uma nova proposta.

### Porque é que a minha seleção não aparece nas opções de exportação?

A caixa de diálogo de exportação lista os formatos suportados por tipo de item. Os artefactos de UI inacabados e os sistemas de design não são exportações de seleção do canvas. Verifique os grupos de itens da caixa de diálogo e confirme a seleção.

### O que devo fazer se a exportação falhar?

Verifique se o conteúdo e o formato selecionados são suportados, se as dimensões necessárias estão completas e se leu o erro da caixa de diálogo. Os efeitos e protótipos têm de terminar a geração antes da exportação.

Se o problema persistir, registe a versão do produto, os passos de reprodução e o erro da interface e, em seguida, contacte a equipa de suporte do produto host.

## Requisitos, versões e utilização

### Porque é que algumas alterações não têm botão Aplicar?

O Studio executa automaticamente operações válidas que não requerem confirmação. Solicite explicitamente uma discussão sem edições quando necessário. As operações que requerem confirmação, como eliminação ou substituição, aguardam uma decisão. Consulte [propostas](../agent-proposals/).

### Porque adicionar um artefacto após confirmar os requisitos?

Os requisitos autorizam a geração, a confirmação no canvas revê edições específicas, e adicionar/mudar de artefacto seleciona a saída utilizada no canvas. São decisões separadas; consulte [consulta](../studio-creative/).

### Onde gero um sistema de design?

Pergunte ao agente geral e conclua a consulta e a confirmação e, em seguida, selecione o resultado a partir dos sistemas do projeto numa tarefa de UI posterior. As saídas de atalho são apenas protótipo/visuais. Consulte [sistemas de design](../studio-ui-design/).

### Porque é que a utilização está parcial ou desconhecida?

Alguns serviços de modelo ou de media não comunicam estatísticas completas. Desconhecido não é zero nem um valor de faturação exato. Parar ou desfazer edições no canvas não retira uma geração paga aceite.

### O meu produto tem de adotar o Studio completo?

Não. Utilize o Artis isoladamente ou adicione o Agent SDK público e o seu serviço de modelo. O Studio completo é outro caminho de referência. Consulte a [visão geral para programadores](../developer-overview/).
