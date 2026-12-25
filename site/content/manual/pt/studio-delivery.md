# Salvar, recuperar e exportar

Após editar ou gerar, confirme o estado do projeto e escolha o conteúdo a entregar. Salvar e exportar são operações diferentes: salvar preserva o estado do projeto e da tela; exportar gera arquivos para download.

## Salvamento automático e sincronização

O Agent Studio sincroniza e salva automaticamente as edições por meio da tela compartilhada do projeto. O indicador na barra de título mostra o estado de carregamento ou salvamento; em caso de falha de sincronização, passe o mouse para ver os detalhes e use a opção de tentar salvar novamente. O canto superior direito também mostra o número de telas online ou “Reconectando colaboração”.

As edições manuais de várias janelas do mesmo projeto são mescladas, sem que seja necessário escolher uma tela inteira para sobrescrever outra. Seleção e viewport são independentes; desfazer acompanha as edições iniciadas na janela atual. Veja [Colaboração na tela em várias janelas](../studio-collaboration/).

Confirme o estado de salvamento antes de fechar a janela. Durante uma interrupção, as alterações pendentes permanecem na sessão atual; mantenha a página aberta, restaure a conexão e aguarde a sincronização. Propostas do Agent ainda verificam a versão e o conteúdo da tela; se estiverem desatualizadas ou o envio falhar, confira a tela atual antes de gerar outra proposta.

## Recuperar tarefas interrompidas

Se uma conversa for interrompida, verifique a conexão do serviço e abra a conversa original pelo histórico. Um rascunho de design de UI inacabado oferece “Continuar” ou “Abandonar”; continuar usa o rascunho do projeto, enquanto abandonar encerra esse fluxo. O estado de tarefas de mídia permanece na conversa original; o ambiente de trabalho não retoma essas tarefas, e “Gerar novamente” cria uma nova tarefa.

## Sincronização de arquivos e arquivo do projeto

Ao criar arquivos, consulte a sincronização e os diagnósticos em “Informações do trabalho”. Aguarde “Sincronizado com o projeto e a tela” e confirme o estado de salvamento na barra de título antes de salvar um arquivo do projeto.

Abra “Arquivo do projeto” no menu de projeto no canto superior esquerdo para salvar ou restaurar trabalhos e tela já sincronizados. A restauração afeta todas as janelas online, portanto confirme seu alcance; rascunhos não sincronizados não estão no arquivo, e o histórico de conversa e as tarefas em execução também não retornam ao estado do arquivamento.

Após restaurar, peça ao Agent que obtenha as atualizações do projeto; em caso de conflito, preserve o rascunho, compare e mescle. Para as etapas e a recuperação do sandbox, veja [Exemplo de trabalho com arquivos](../studio-file-works/).

## Exportar seleção

Selecione o conteúdo da tela e abra “Exportar seleção”; a caixa de diálogo oferece formatos e configurações por tipo de elemento.

| Conteúdo | Formatos e operações | Opções ajustáveis |
| --- | --- | --- |
| Imagem | PNG, JPEG, WebP; várias imagens podem ser exportadas separadamente ou combinadas | Dimensões originais, predefinidas ou personalizadas; qualidade de JPEG/WebP |
| Grupo | PSD ou imagem | Configurações do formato escolhido |
| Vídeo | MP4, GIF, prévia JPEG | Dimensões personalizadas; taxa de quadros do GIF |
| Animação | Effects JSON | Opções oferecidas na caixa de diálogo |
| Protótipo HTML concluído | Download individual ou ZIP | Verificar páginas e recursos dependentes |

Especificações de design são exportadas como Markdown ou ZIP pelo menu próprio do resultado; rascunhos de UI inacabados não podem ser exportados como trabalhos concluídos. Para continuar editando, use o salvamento e o arquivamento do projeto.

Durante a exportação, é possível acompanhar o progresso ou cancelar. Em caso de falha, confira o erro e os parâmetros; após o sucesso, abra o arquivo e verifique dimensões, área e conteúdo. Veja como solucionar problemas em [Perguntas frequentes](../faq/#guardar-e-exportar).

![Opções de protótipo HTML em Exportar seleção](https://mdn.alipayobjects.com/huamei_e8ydlc/afts/img/pH1tQKk_Kq8AAAAAQNAAAAgADuimAQFr/original)

> Opções de protótipo HTML em Exportar seleção
